/**
 * Contract tests for content reports (LIGH-570).
 *
 * - Migration 040 must accept exactly the targets/reasons the app offers, use
 *   the same limits as the client, and keep reports private: reporters see
 *   only their own, admins see all, nobody edits rows directly.
 * - ReportService must group reports per item, explain database errors to the
 *   reporter, and notice storage files that were not actually deleted.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import type { SupabaseClient } from '@supabase/supabase-js';

jest.mock('../../src/lib/supabase', () => ({ supabase: {} }));

import {
  ALREADY_REPORTED_MESSAGE,
  ContentReport,
  REPORT_LIMITS,
  REPORT_REASONS,
  REPORT_TARGET_TYPES,
  ReportService,
  groupReports,
  isReportableId,
  reportErrorMessage,
  validateReport,
} from '../../src/services/ReportService';

const migration = readFileSync(join(__dirname, '../../supabase/migrations/040_content_reports.sql'), 'utf8');
const statements = migration.replace(/--[^\n]*/g, '');

const listIn = (constraint: string): string[] => {
  const match = statements.match(new RegExp(`CONSTRAINT ${constraint} CHECK \\(\\w+ IN \\(([^)]*)\\)\\)`));
  if (!match) throw new Error(`No ${constraint} in migration 040`);
  return match[1].split(',').map((s) => s.trim().replace(/'/g, ''));
};

describe('reports migration (040)', () => {
  it('accepts exactly the targets and reasons the app offers', () => {
    expect(listIn('reports_target_type_check')).toEqual([...REPORT_TARGET_TYPES]);
    expect(listIn('reports_reason_check')).toEqual([...REPORT_REASONS]);
    expect(listIn('reports_status_check')).toEqual(['open', 'removed', 'dismissed']);
  });

  it('allows one report per member and target', () => {
    expect(statements).toContain('CONSTRAINT reports_one_per_reporter UNIQUE (reporter_id, target_type, target_id)');
  });

  it('uses the same limits as the client', () => {
    expect(statements).toContain(`char_length(details) <= ${REPORT_LIMITS.details}`);
    expect(statements).toContain(`char_length(resolution_note) <= ${REPORT_LIMITS.note}`);
    expect(statements).toContain(`char_length(v_note) > ${REPORT_LIMITS.note}`);
    expect(statements).toContain("reason <> 'other' OR coalesce(btrim(details), '') <> ''");
  });

  it('lets reporters read only their own reports and admins read all, with no direct edits', () => {
    expect(statements).toContain('ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;');
    const policies = statements.match(/CREATE POLICY[\s\S]*?;/g) ?? [];
    expect(policies).toHaveLength(2);
    expect(policies.find((p) => /FOR SELECT/.test(p))).toMatch(
      /TO authenticated\s+USING \(reporter_id = auth\.uid\(\) OR public\.is_admin\(\)\)/,
    );
    expect(policies.find((p) => /FOR INSERT/.test(p))).toMatch(
      /TO authenticated\s+WITH CHECK \(reporter_id = auth\.uid\(\)\)/,
    );
    expect(policies.filter((p) => /FOR (UPDATE|DELETE|ALL)/.test(p))).toHaveLength(0);

    expect(statements).toContain('REVOKE ALL ON public.reports FROM anon, authenticated;');
    expect(statements).toContain('GRANT SELECT ON public.reports TO authenticated;');
    expect(statements).toContain(
      'GRANT INSERT (target_type, target_id, reason, details) ON public.reports TO authenticated;',
    );
  });

  it('fills the reporter and status on the server', () => {
    expect(statements).toContain('NEW.reporter_id := auth.uid();');
    expect(statements).toContain("NEW.status := 'open';");
    // Only reviews that are publicly visible can be reported.
    expect(statements).toMatch(/FROM public\.reviews r\s+WHERE r\.id = NEW\.target_id\s+AND r\.status = 'approved'/);
  });

  it('resolves reports only for admins', () => {
    const fn = statements.slice(statements.indexOf('FUNCTION public.resolve_content_reports('));
    expect(fn).toMatch(/SECURITY DEFINER\s+SET search_path = public/);
    expect(fn).toMatch(/IF NOT public\.is_admin\(\) THEN\s+RAISE EXCEPTION 'Only admins can resolve reports\.' USING ERRCODE = '42501'/);
    expect(statements).toContain(
      'REVOKE ALL ON FUNCTION public.resolve_content_reports(text, uuid, text, text) FROM PUBLIC, anon;',
    );
    // Linked files are only returned when the content's author owns them.
    expect(fn).toContain('(o.owner = v_author OR o.owner_id = v_author::text)');
  });
});

describe('validateReport', () => {
  it('needs a reason', () => {
    expect(validateReport(null, '')).toEqual({ ok: false, error: 'Please choose a reason.' });
  });

  it('trims details and makes them optional except for Other', () => {
    expect(validateReport('spam', '  ')).toEqual({ ok: true, reason: 'spam', details: null });
    expect(validateReport('copyright', ' my photo ')).toEqual({ ok: true, reason: 'copyright', details: 'my photo' });
    expect(validateReport('other', '   ').ok).toBe(false);
    expect(validateReport('other', 'fake school')).toEqual({ ok: true, reason: 'other', details: 'fake school' });
  });

  it('limits the details length', () => {
    expect(validateReport('spam', 'a'.repeat(REPORT_LIMITS.details)).ok).toBe(true);
    expect(validateReport('spam', 'a'.repeat(REPORT_LIMITS.details + 1)).ok).toBe(false);
  });
});

describe('isReportableId', () => {
  it('accepts database ids only', () => {
    expect(isReportableId('7b0c1f0e-2d6a-4c1e-9a3b-0f4e5d6c7b8a')).toBe(true);
    expect(isReportableId('1')).toBe(false);
    expect(isReportableId(undefined)).toBe(false);
  });
});

describe('reportErrorMessage', () => {
  it('explains duplicate, missing and unauthenticated reports', () => {
    expect(reportErrorMessage({ code: '23505' })).toBe(ALREADY_REPORTED_MESSAGE);
    expect(reportErrorMessage({ code: 'P0002' })).toBe('This content is no longer available.');
    expect(reportErrorMessage({ code: '42501' })).toBe('Please sign in to report content.');
    expect(reportErrorMessage({ code: '22023', message: 'You cannot report your own content.' })).toBe(
      'You cannot report your own content.',
    );
    expect(reportErrorMessage({ code: '08006' })).toBe('The report could not be sent. Please try again.');
  });
});

const report = (over: Partial<ContentReport>): ContentReport => ({
  id: 'r',
  reporter_id: 'u',
  target_type: 'review',
  target_id: 't1',
  reason: 'spam',
  details: null,
  status: 'open',
  target_author_id: 'a',
  target_snapshot: { title: 'Old title' },
  created_at: '2026-12-01T00:00:00Z',
  resolved_at: null,
  resolved_by: null,
  resolution_note: null,
  ...over,
});

describe('groupReports', () => {
  it('groups by target, counts reasons and orders by report count then recency', () => {
    const groups = groupReports([
      report({ id: '1', target_id: 't1', reason: 'spam', created_at: '2026-12-01T01:00:00Z' }),
      report({ id: '2', target_id: 't2', target_type: 'community_post', created_at: '2026-12-01T05:00:00Z' }),
      report({
        id: '3',
        target_id: 't1',
        reason: 'copyright',
        created_at: '2026-12-01T03:00:00Z',
        target_snapshot: { title: 'New title' },
      }),
      report({ id: '4', target_id: 't1', reason: 'spam', created_at: '2026-12-01T02:00:00Z' }),
    ]);

    expect(groups.map((g) => g.key)).toEqual(['review:t1', 'community_post:t2']);
    const [t1] = groups;
    expect(t1.reports.map((r) => r.id)).toEqual(['3', '4', '1']);
    expect(t1.reasonCounts).toEqual({ spam: 2, copyright: 1 });
    expect(t1.snapshot.title).toBe('New title');
    expect(t1.firstReportedAt).toBe('2026-12-01T01:00:00Z');
    expect(t1.lastReportedAt).toBe('2026-12-01T03:00:00Z');
    expect(t1.status).toBe('open');
  });

  it('shows the latest resolution for closed items', () => {
    const [group] = groupReports([
      report({ id: '1', status: 'dismissed', resolved_at: '2026-12-01T05:00:00Z', resolution_note: 'ok' }),
      report({ id: '2', status: 'removed', resolved_at: '2026-12-01T06:00:00Z', resolution_note: 'gone' }),
    ]);
    expect(group.status).toBe('removed');
    expect(group.resolvedAt).toBe('2026-12-01T06:00:00Z');
    expect(group.resolutionNote).toBe('gone');
  });
});

/** Minimal stand-in for supabase-js: records calls and returns canned results. */
const fakeClient = (opts: {
  insert?: { error: unknown };
  rpc?: { data: unknown; error: unknown };
  remove?: (bucket: string, paths: string[]) => { data: unknown; error: unknown };
}) => {
  const calls: unknown[][] = [];
  const client = {
    from: (table: string) => {
      calls.push(['from', table]);
      return {
        insert: (row: unknown) => {
          calls.push(['insert', row]);
          return Promise.resolve(opts.insert ?? { error: null });
        },
      };
    },
    rpc: (name: string, args: unknown) => {
      calls.push(['rpc', name, args]);
      return Promise.resolve(opts.rpc ?? { data: null, error: null });
    },
    storage: {
      from: (bucket: string) => ({
        remove: (paths: string[]) => {
          calls.push(['remove', bucket, paths]);
          return Promise.resolve(opts.remove ? opts.remove(bucket, paths) : { data: [], error: null });
        },
      }),
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
};

describe('ReportService', () => {
  const target = { type: 'community_post' as const, id: '7b0c1f0e-2d6a-4c1e-9a3b-0f4e5d6c7b8a' };

  it('sends only the columns members may set', async () => {
    const { client, calls } = fakeClient({});
    await expect(new ReportService(client).submitReport(target, 'other', 'fake')).resolves.toBeNull();
    expect(calls).toEqual([
      ['from', 'reports'],
      ['insert', { target_type: 'community_post', target_id: target.id, reason: 'other', details: 'fake' }],
    ]);
  });

  it('turns a duplicate report into the "already reported" message', async () => {
    const { client } = fakeClient({ insert: { error: { code: '23505', message: 'duplicate key' } } });
    await expect(new ReportService(client).submitReport(target, 'spam', null)).resolves.toBe(ALREADY_REPORTED_MESSAGE);
  });

  it('removes content, then deletes the returned files and reports the ones storage kept', async () => {
    const { client, calls } = fakeClient({
      rpc: {
        data: {
          resolved: 2,
          content_deleted: true,
          attachments: [
            { bucket: 'community-uploads', path: 'u1/a.png' },
            { bucket: 'community-uploads', path: 'u1/b.png' },
          ],
        },
        error: null,
      },
      // Storage silently skips files the caller may not delete.
      remove: () => ({ data: [{ name: 'u1/a.png' }], error: null }),
    });

    const result = await new ReportService(client).resolve(target, 'remove', '  copyright claim  ');
    expect(calls).toEqual([
      [
        'rpc',
        'resolve_content_reports',
        { p_target_type: 'community_post', p_target_id: target.id, p_action: 'remove', p_note: 'copyright claim' },
      ],
      ['remove', 'community-uploads', ['u1/a.png', 'u1/b.png']],
    ]);
    expect(result).toEqual({
      resolved: 2,
      contentDeleted: true,
      attachments: [
        { bucket: 'community-uploads', path: 'u1/a.png' },
        { bucket: 'community-uploads', path: 'u1/b.png' },
      ],
      failedAttachments: [{ bucket: 'community-uploads', path: 'u1/b.png' }],
    });
  });

  it('dismisses without touching storage', async () => {
    const { client, calls } = fakeClient({
      rpc: { data: { resolved: 1, content_deleted: false, attachments: [] }, error: null },
    });
    const result = await new ReportService(client).resolve(target, 'dismiss', '');
    expect(calls).toHaveLength(1);
    expect((calls[0][2] as { p_note: unknown }).p_note).toBeNull();
    expect(result.failedAttachments).toEqual([]);
  });

  it('explains a non-admin or stale resolve', async () => {
    const denied = fakeClient({ rpc: { data: null, error: { code: '42501', message: 'denied' } } });
    await expect(new ReportService(denied.client).resolve(target, 'remove', '')).rejects.toThrow(
      'Only admins can resolve reports.',
    );
    const stale = fakeClient({ rpc: { data: null, error: { code: 'P0002', message: 'none' } } });
    await expect(new ReportService(stale.client).resolve(target, 'dismiss', '')).rejects.toThrow(
      'These reports were already resolved. Refresh the list.',
    );
  });
});
