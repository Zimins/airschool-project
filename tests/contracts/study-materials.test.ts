/**
 * Contract tests for the Study Materials blog (LIGH-571).
 *
 * - Migration 050 must keep writes admin-only (table and storage bucket),
 *   require the upload-rights confirmation for new posts and use the same
 *   limits and slug rules as the client.
 * - The disclaimer and the rights confirmation must use the agreed wording.
 * - StudyMaterialService must surface a non-admin save as an error instead of
 *   silently "succeeding" with 0 rows.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import type { SupabaseClient } from '@supabase/supabase-js';

// The real client reads Expo env at import time; these tests inject a fake.
jest.mock('../../src/lib/supabase', () => ({ supabase: {} }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));

import {
  STUDY_CATEGORIES,
  STUDY_IMAGE_BUCKET,
  STUDY_IMAGE_MAX_BYTES,
  STUDY_IMAGE_TYPES,
  STUDY_MATERIALS_DISCLAIMER,
  STUDY_POST_LIMITS,
  StudyMaterialService,
  StudyPostDraft,
  describeStudyPostError,
  slugifyStudyTitle,
  studyImagePathFromUrl,
  studyImageUrlsIn,
  studyMarkdownForReaders,
  studyPostExcerpt,
  studyPostPath,
  validateStudyPostDraft,
} from '../../src/services/StudyMaterialService';
import { UPLOAD_RIGHTS_LABEL } from '../../src/components/UploadRightsCheckbox';
import { linkingScreens } from '../../src/navigation/linking';

const migration = readFileSync(join(__dirname, '../../supabase/migrations/050_study_materials_blog.sql'), 'utf8');
const storageMigration = readFileSync(join(__dirname, '../../supabase/migrations/031_storage_policies.sql'), 'utf8')
  .replace(/--[^\n]*/g, '');

/** SQL with comments removed, so checks only look at statements. */
const statements = migration.replace(/--[^\n]*/g, '');

const draft = (overrides: Partial<StudyPostDraft> = {}): StudyPostDraft => ({
  title: 'Reading a METAR',
  slug: '',
  author: 'AirSchool Team',
  category: 'Weather',
  summary: '',
  content: '## METAR\n\nWind, visibility, ceiling.',
  cover_image_url: null,
  ...overrides,
});

describe('customer-facing wording', () => {
  it('shows the disclaimer exactly as requested', () => {
    expect(STUDY_MATERIALS_DISCLAIMER).toBe(
      'For educational purposes only; this does not replace official FAA materials.',
    );
  });

  it('asks uploaders to confirm their rights', () => {
    expect(UPLOAD_RIGHTS_LABEL).toBe('I created this material or have permission to share it.');
  });
});

describe('study materials migration (050)', () => {
  it('keeps every write admin-only and reads public', () => {
    expect(statements).toContain('ALTER TABLE public.study_materials ENABLE ROW LEVEL SECURITY;');
    expect(statements).toMatch(/"study_materials_public_read" ON public\.study_materials\s+FOR SELECT USING \(true\)/);
    expect(statements).toMatch(
      /"study_materials_admin_insert" ON public\.study_materials\s+FOR INSERT TO authenticated WITH CHECK \(public\.is_admin\(\)\)/,
    );
    expect(statements).toMatch(
      /"study_materials_admin_update" ON public\.study_materials\s+FOR UPDATE TO authenticated USING \(public\.is_admin\(\)\) WITH CHECK \(public\.is_admin\(\)\)/,
    );
    expect(statements).toMatch(
      /"study_materials_admin_delete" ON public\.study_materials\s+FOR DELETE TO authenticated USING \(public\.is_admin\(\)\)/,
    );
    expect(statements).toContain('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.study_materials FROM anon;');
    // No policy may open writes to anyone else.
    const policies = statements.match(/CREATE POLICY[^;]*ON public\.study_materials[^;]*;/g) ?? [];
    expect(policies).toHaveLength(4);
    for (const policy of policies.filter((p) => !/FOR SELECT/.test(p))) {
      expect(policy).toContain('public.is_admin()');
    }
  });

  it('creates the cover image bucket and leaves write access to the admin-only storage policies (031)', () => {
    expect(statements).toContain(`VALUES ('${STUDY_IMAGE_BUCKET}', '${STUDY_IMAGE_BUCKET}', true, ${STUDY_IMAGE_MAX_BYTES},`);
    const types = statements.match(/ARRAY\[([^\]]*)\]/);
    expect(types![1].split(',').map((t) => t.trim().replace(/'/g, ''))).toEqual([...STUDY_IMAGE_TYPES]);

    // 050 adds no storage policy of its own …
    expect(statements).not.toMatch(/POLICY[^;]*ON storage\.objects/);
    // … because 031 already lets admins (and only admins) write to every bucket
    // that is not opened to member uploads, and none is.
    for (const op of ['INSERT', 'UPDATE', 'DELETE']) {
      expect(storageMigration).toMatch(new RegExp(`"storage_admin_${op.toLowerCase()}" ON storage\\.objects\\s+FOR ${op} TO authenticated[^;]*public\\.is_admin\\(\\)`));
    }
    expect(storageMigration).toMatch(/storage_member_upload_buckets\(\)[\s\S]*?SELECT ARRAY\[\]::text\[\]/);
  });

  it('enforces the same limits as the client', () => {
    expect(statements).toContain(`char_length(NEW.title) > ${STUDY_POST_LIMITS.title}`);
    expect(statements).toContain(`char_length(NEW.author) > ${STUDY_POST_LIMITS.author}`);
    expect(statements).toContain(`char_length(coalesce(NEW.summary, '')) > ${STUDY_POST_LIMITS.summary}`);
    expect(statements).toContain(`char_length(NEW.content) > ${STUDY_POST_LIMITS.content}`);
    expect(statements).toContain(`char_length(slug) <= ${STUDY_POST_LIMITS.slug}`);
  });

  it('slugifies with the same rules as slugifyStudyTitle', () => {
    expect(statements).toContain(`regexp_replace(lower(coalesce(input, '')), '[^a-z0-9]+', '-', 'g')`);
    expect(statements).toContain(`, '-'), ${STUDY_POST_LIMITS.slug}), '-')`);
    expect(statements).toContain(`'post'`);
  });

  it('requires and server-stamps the upload-rights confirmation on posts admins create', () => {
    expect(statements).toMatch(/ELSIF public\.is_admin\(\) THEN\s+RAISE EXCEPTION 'confirm that you created this material/);
    expect(statements).toMatch(/NEW\.rights_confirmed_at := now\(\);\s+NEW\.rights_confirmed_by := auth\.uid\(\);/);
  });

  it('backfills a slug for existing rows before making it required and unique', () => {
    const backfill = statements.indexOf('public.unique_study_slug(public.slugify_study_title(r.title), r.id)');
    const notNull = statements.indexOf('ALTER COLUMN slug SET NOT NULL');
    const unique = statements.indexOf('CREATE UNIQUE INDEX IF NOT EXISTS study_materials_slug_key');
    expect(backfill).toBeGreaterThan(-1);
    expect(notNull).toBeGreaterThan(backfill);
    expect(unique).toBeGreaterThan(backfill);
  });
});

describe('slugifyStudyTitle', () => {
  it.each([
    ['VFR Navigation: Chart Reading 101', 'vfr-navigation-chart-reading-101'],
    ['  PPL Written Test — Complete Study Guide!  ', 'ppl-written-test-complete-study-guide'],
    ['Aircraft Systems Study Notes - Cessna 172', 'aircraft-systems-study-notes-cessna-172'],
    ['Café crème', 'caf-cr-me'],
    ['항공 영어 표현', 'post'],
    ['---', 'post'],
    ['', 'post'],
  ])('%j → %j', (title, slug) => {
    expect(slugifyStudyTitle(title)).toBe(slug);
  });

  it('caps the length without leaving a trailing hyphen', () => {
    const slug = slugifyStudyTitle(`${'a'.repeat(79)} b`);
    expect(slug).toBe('a'.repeat(79));
    expect(slugifyStudyTitle('word '.repeat(40)).length).toBeLessThanOrEqual(STUDY_POST_LIMITS.slug);
    expect(slugifyStudyTitle('word '.repeat(40))).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});

describe('shareable URL', () => {
  it('serves each post at /study/:slug', () => {
    const route = linkingScreens.StudyPost as { path: string; parse: { slug: (v: string) => string } };
    expect(route.path).toBe('study/:slug');
    expect(`/${route.path.replace(':slug', 'reading-a-metar')}`).toBe(studyPostPath('reading-a-metar'));
    expect(route.parse.slug('reading-a-metar')).toBe('reading-a-metar');
  });
});

describe('validateStudyPostDraft', () => {
  it('derives the slug from the title when it is empty and normalizes whitespace', () => {
    const result = validateStudyPostDraft(draft({ title: '  Reading   a METAR ', summary: ' Short  intro ' }));
    expect(result).toEqual({
      ok: true,
      draft: expect.objectContaining({ title: 'Reading a METAR', slug: 'reading-a-metar', summary: 'Short intro' }),
    });
  });

  it('normalizes a hand-written slug', () => {
    const result = validateStudyPostDraft(draft({ slug: 'My Custom URL!' }));
    expect(result.ok && result.draft.slug).toBe('my-custom-url');
  });

  it.each([
    [{ title: ' ' }, 'Title, author and content are required.'],
    [{ author: '' }, 'Title, author and content are required.'],
    [{ content: '\n' }, 'Title, author and content are required.'],
    [{ category: 'Gossip' }, 'Choose a category.'],
    [{ summary: 'x'.repeat(STUDY_POST_LIMITS.summary + 1) }, 'Summary is too long (max 300 characters).'],
    [{ title: 'x'.repeat(STUDY_POST_LIMITS.title + 1) }, 'Title is too long (max 200 characters).'],
  ])('rejects %j', (overrides, error) => {
    expect(validateStudyPostDraft(draft(overrides))).toEqual({ ok: false, error });
  });

  it('accepts every category the list offers', () => {
    for (const category of STUDY_CATEGORIES) {
      expect(validateStudyPostDraft(draft({ category })).ok).toBe(true);
    }
  });
});

describe('helpers', () => {
  it('uses the summary as the excerpt, or the start of the body without Markdown', () => {
    expect(studyPostExcerpt({ summary: 'Hand-written summary', content: '# Body' })).toBe('Hand-written summary');
    expect(studyPostExcerpt({ summary: null, content: '## METAR\n\n**Wind** first.' })).toBe('METAR Wind first.');
    expect(studyPostExcerpt({ summary: null, content: 'word '.repeat(100) }, 20)).toHaveLength(20);
  });

  it('finds the storage path of our own cover images only', () => {
    expect(
      studyImagePathFromUrl('https://x.supabase.co/storage/v1/object/public/study-images/covers/1-abc.png'),
    ).toBe('covers/1-abc.png');
    expect(studyImagePathFromUrl('https://example.com/cover.png')).toBeNull();
    expect(studyImagePathFromUrl('https://x.supabase.co/storage/v1/object/public/school-images/a.png')).toBeNull();
  });

  it('finds the images a post body uses', () => {
    const body =
      'Intro\n\n![1.00](https://x.supabase.co/storage/v1/object/public/study-images/images/1-a.png "Wind")\n\n' +
      '[chart](https://x.supabase.co/storage/v1/object/public/study-images/images/2-b.webp) ' +
      '![](https://example.com/c.png) ![1.00](https://x.supabase.co/storage/v1/object/public/study-images/images/1-a.png)';
    expect(studyImageUrlsIn(body)).toEqual([
      'https://x.supabase.co/storage/v1/object/public/study-images/images/1-a.png',
      'https://x.supabase.co/storage/v1/object/public/study-images/images/2-b.webp',
    ]);
  });

  it('drops the size ratio the editor keeps in image alt text', () => {
    expect(studyMarkdownForReaders('![1.00](https://a/b.png "Caption") and ![0.5](u) but ![Wind rose](w)')).toBe(
      '![](https://a/b.png "Caption") and ![](u) but ![Wind rose](w)',
    );
    expect(studyPostExcerpt({ summary: null, content: '![1.00](https://a/b.png)\n\nWind first.' })).toBe('Wind first.');
  });

  it('explains slug clashes and permission errors', () => {
    expect(
      describeStudyPostError({ code: '23505', message: 'duplicate key value violates unique constraint "study_materials_slug_key"' }),
    ).toBe('Another post already uses this URL. Change the URL slug and try again.');
    expect(describeStudyPostError({ code: '42501', message: 'new row violates row-level security policy' })).toBe(
      'Only admins can publish study materials.',
    );
  });
});

describe('StudyMaterialService.savePost', () => {
  const fakeClient = (result: { data: unknown; error: unknown }) => {
    const calls: { method: string; payload?: unknown }[] = [];
    const builder: any = {
      insert: (payload: unknown) => (calls.push({ method: 'insert', payload }), builder),
      update: (payload: unknown) => (calls.push({ method: 'update', payload }), builder),
      eq: () => builder,
      select: () => Promise.resolve(result),
    };
    return { client: { from: () => builder } as unknown as SupabaseClient, calls };
  };

  it('sends the rights confirmation with every save', async () => {
    const { client, calls } = fakeClient({ data: [{ id: '1', slug: 'reading-a-metar' }], error: null });
    const ok = validateStudyPostDraft(draft());
    if (!ok.ok) throw new Error(ok.error);
    await new StudyMaterialService(client).savePost(null, ok.draft);
    expect(calls[0].method).toBe('insert');
    expect((calls[0].payload as any[])[0]).toEqual(
      expect.objectContaining({ slug: 'reading-a-metar', summary: null, rights_confirmed_at: expect.any(String) }),
    );
  });

  it('treats a 0-row update (RLS) as a permission error', async () => {
    const { client } = fakeClient({ data: [], error: null });
    const ok = validateStudyPostDraft(draft());
    if (!ok.ok) throw new Error(ok.error);
    await expect(new StudyMaterialService(client).savePost('1', ok.draft)).rejects.toThrow(
      'Only admins can publish study materials.',
    );
  });

  it('reports a slug clash in words', async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: '23505', message: 'duplicate key value violates unique constraint "study_materials_slug_key"' },
    });
    const ok = validateStudyPostDraft(draft());
    if (!ok.ok) throw new Error(ok.error);
    await expect(new StudyMaterialService(client).savePost(null, ok.draft)).rejects.toThrow(
      'Another post already uses this URL.',
    );
  });
});
