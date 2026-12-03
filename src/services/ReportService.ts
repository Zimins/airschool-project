/**
 * Report Service
 * Members report reviews and community posts; admins resolve the reports
 * (table public.reports and RPC public.resolve_content_reports, migration 040).
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

/** Mirrors reports_target_type_check in migration 040. */
export const REPORT_TARGET_TYPES = ['review', 'community_post'] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_TARGET_LABELS: Record<ReportTargetType, string> = {
  review: 'Review',
  community_post: 'Community post',
};

/** Mirrors reports_reason_check in migration 040, in display order. */
export const REPORT_REASONS = ['copyright', 'spam', 'inappropriate', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_REASON_LABELS: Record<ReportReason, { label: string; description: string }> = {
  copyright: { label: 'Copyright', description: 'Uses material I own or that someone else owns without permission' },
  spam: { label: 'Spam', description: 'Advertising, scams or repeated posts' },
  inappropriate: { label: 'Inappropriate', description: 'Offensive, harassing, misleading or unsafe content' },
  other: { label: 'Other', description: 'Something else (please explain below)' },
};

export type ReportStatus = 'open' | 'removed' | 'dismissed';

/** Same limits as the CHECK constraints in migration 040. */
export const REPORT_LIMITS = {
  details: 1000,
  note: 1000,
} as const;

export interface ReportTarget {
  type: ReportTargetType;
  id: string;
}

export interface ReportSnapshot {
  title?: string | null;
  excerpt?: string | null;
  author_name?: string | null;
  school_id?: string | null;
  category?: string | null;
  rating?: number | null;
  created_at?: string | null;
}

export interface ContentReport {
  id: string;
  reporter_id: string | null;
  target_type: ReportTargetType;
  target_id: string;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  target_author_id: string | null;
  target_snapshot: ReportSnapshot;
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
  resolution_note: string | null;
}

/** All reports about one piece of content, as shown to admins. */
export interface ReportGroup {
  key: string;
  target: ReportTarget;
  /** Newest first. */
  reports: ContentReport[];
  reasonCounts: Partial<Record<ReportReason, number>>;
  /** Snapshot from the newest report (taken when it was filed). */
  snapshot: ReportSnapshot;
  firstReportedAt: string;
  lastReportedAt: string;
  /** 'open' while any report is open, otherwise the newest resolution. */
  status: ReportStatus;
  resolvedAt: string | null;
  resolutionNote: string | null;
}

export interface StorageFile {
  bucket: string;
  path: string;
}

export interface ResolveResult {
  resolved: number;
  contentDeleted: boolean;
  /** Linked files owned by the author that the database asked us to delete. */
  attachments: StorageFile[];
  /** Files that are still in storage after the delete call. */
  failedAttachments: StorageFile[];
}

export type ReportValidation =
  | { ok: true; reason: ReportReason; details: string | null }
  | { ok: false; error: string };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only rows stored in the database can be reported (not mock/fallback data). */
export const isReportableId = (id: string | null | undefined): id is string => !!id && UUID_PATTERN.test(id);

export const ALREADY_REPORTED_MESSAGE = 'You have already reported this. Our team will review it.';

/** Check a report before sending it, using the same rules as the database. */
export const validateReport = (reason: ReportReason | null, details: string): ReportValidation => {
  if (!reason || !(REPORT_REASONS as readonly string[]).includes(reason)) {
    return { ok: false, error: 'Please choose a reason.' };
  }
  const trimmed = details.trim();
  if (trimmed.length > REPORT_LIMITS.details) {
    return { ok: false, error: `Please keep the details under ${REPORT_LIMITS.details} characters.` };
  }
  if (reason === 'other' && !trimmed) {
    return { ok: false, error: 'Please tell us what is wrong.' };
  }
  return { ok: true, reason, details: trimmed || null };
};

interface DbError {
  code?: string;
  message?: string;
}

/** Turn a database error from filing a report into a message for the reporter. */
export const reportErrorMessage = (error: DbError | null | undefined): string => {
  switch (error?.code) {
    case '23505':
      return ALREADY_REPORTED_MESSAGE;
    case 'P0002':
      return 'This content is no longer available.';
    case '42501':
      return 'Please sign in to report content.';
    case '22023':
      return error.message || 'This report could not be sent.';
    default:
      return 'The report could not be sent. Please try again.';
  }
};

const byNewest = (a: ContentReport, b: ContentReport) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0);

/** Group report rows by the content they are about, busiest and newest first. */
export const groupReports = (rows: ContentReport[]): ReportGroup[] => {
  const groups = new Map<string, ContentReport[]>();
  for (const row of rows) {
    const key = `${row.target_type}:${row.target_id}`;
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }

  const result: ReportGroup[] = [];
  for (const [key, list] of groups) {
    const reports = [...list].sort(byNewest);
    const newest = reports[0];
    const oldest = reports[reports.length - 1];
    const reasonCounts: Partial<Record<ReportReason, number>> = {};
    for (const r of reports) reasonCounts[r.reason] = (reasonCounts[r.reason] ?? 0) + 1;

    const open = reports.some((r) => r.status === 'open');
    const resolved = reports
      .filter((r) => r.status !== 'open' && r.resolved_at)
      .sort((a, b) => (a.resolved_at! < b.resolved_at! ? 1 : -1))[0];

    result.push({
      key,
      target: { type: newest.target_type, id: newest.target_id },
      reports,
      reasonCounts,
      snapshot: newest.target_snapshot ?? {},
      firstReportedAt: oldest.created_at,
      lastReportedAt: newest.created_at,
      status: open ? 'open' : resolved?.status ?? newest.status,
      resolvedAt: open ? null : resolved?.resolved_at ?? null,
      resolutionNote: open ? null : resolved?.resolution_note ?? null,
    });
  }

  return result.sort((a, b) => {
    if (b.reports.length !== a.reports.length) return b.reports.length - a.reports.length;
    return a.lastReportedAt < b.lastReportedAt ? 1 : -1;
  });
};

const REPORT_COLUMNS =
  'id, reporter_id, target_type, target_id, reason, details, status, target_author_id, target_snapshot, created_at, resolved_at, resolved_by, resolution_note';

export class ReportService {
  constructor(private client: SupabaseClient = supabase) {}

  /** True if the signed-in user already reported this target (RLS returns only their own reports). */
  async hasReported(target: ReportTarget): Promise<boolean> {
    const { data, error } = await this.client
      .from('reports')
      .select('id')
      .eq('target_type', target.type)
      .eq('target_id', target.id)
      .limit(1);
    if (error) return false;
    return (data ?? []).length > 0;
  }

  /** File a report. Resolves to an error message for the reporter, or null on success. */
  async submitReport(target: ReportTarget, reason: ReportReason, details: string | null): Promise<string | null> {
    const { error } = await this.client.from('reports').insert({
      target_type: target.type,
      target_id: target.id,
      reason,
      details,
    });
    if (error) {
      console.error('Error submitting report:', error.message);
      return reportErrorMessage(error);
    }
    return null;
  }

  /** Admin list. RLS limits non-admins to their own reports, so callers must also gate the UI. */
  async listReports(filter: 'open' | 'resolved'): Promise<ContentReport[]> {
    let query = this.client.from('reports').select(REPORT_COLUMNS).order('created_at', { ascending: false }).limit(500);
    query = filter === 'open' ? query.eq('status', 'open') : query.neq('status', 'open');
    const { data, error } = await query;
    if (error) {
      console.error('Error loading reports:', error.message);
      throw new Error('Could not load reports.');
    }
    return (data ?? []) as ContentReport[];
  }

  /** Number of open reports (rows, not groups), for the dashboard. */
  async countOpenReports(): Promise<number> {
    const { count, error } = await this.client
      .from('reports')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'open');
    if (error) return 0;
    return count ?? 0;
  }

  /**
   * Remove the content (and the storage files it linked to that its author
   * uploaded) or dismiss the reports. Every open report on the target is
   * closed with the same outcome.
   */
  async resolve(target: ReportTarget, action: 'remove' | 'dismiss', note: string): Promise<ResolveResult> {
    const trimmedNote = note.trim();
    if (trimmedNote.length > REPORT_LIMITS.note) {
      throw new Error(`Please keep the note under ${REPORT_LIMITS.note} characters.`);
    }

    const { data, error } = await this.client.rpc('resolve_content_reports', {
      p_target_type: target.type,
      p_target_id: target.id,
      p_action: action,
      p_note: trimmedNote || null,
    });
    if (error) {
      console.error('Error resolving reports:', error.message);
      if (error.code === '42501') throw new Error('Only admins can resolve reports.');
      if (error.code === 'P0002') throw new Error('These reports were already resolved. Refresh the list.');
      throw new Error('Could not update the reports. Please try again.');
    }

    const attachments: StorageFile[] = Array.isArray(data?.attachments) ? data.attachments : [];
    const failedAttachments = await this.deleteFiles(attachments);

    return {
      resolved: Number(data?.resolved ?? 0),
      contentDeleted: !!data?.content_deleted,
      attachments,
      failedAttachments,
    };
  }

  /**
   * Delete files through the Storage API. A file the admin may not delete is
   * not an error there: it is just missing from the returned list, so compare.
   */
  private async deleteFiles(files: StorageFile[]): Promise<StorageFile[]> {
    const byBucket = new Map<string, string[]>();
    for (const f of files) {
      const list = byBucket.get(f.bucket);
      if (list) list.push(f.path);
      else byBucket.set(f.bucket, [f.path]);
    }

    const failed: StorageFile[] = [];
    for (const [bucket, paths] of byBucket) {
      const { data, error } = await this.client.storage.from(bucket).remove(paths);
      if (error) {
        console.error(`Error deleting files from ${bucket}:`, error.message);
        failed.push(...paths.map((path) => ({ bucket, path })));
        continue;
      }
      const removed = new Set((data ?? []).map((o: { name: string }) => o.name));
      failed.push(...paths.filter((p) => !removed.has(p)).map((path) => ({ bucket, path })));
    }
    return failed;
  }
}

export const reportService = new ReportService();
