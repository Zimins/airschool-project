/**
 * Study Material Service
 * Study Materials are blog posts written by admins (table public.study_materials,
 * migrations 013 / 026 / 050; cover images in the "study-images" bucket).
 * Everyone can read; only admins can write — enforced by RLS, not by the app.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { stripMarkdown } from '../utils/markdown';

/** Shown verbatim at the top of the list and under every post. */
export const STUDY_MATERIALS_DISCLAIMER =
  'For educational purposes only; this does not replace official FAA materials.';

export const STUDY_CATEGORIES = ['Written Test', 'Language', 'Navigation', 'Weather', 'Aircraft', 'Other'] as const;

/** Same limits as the normalize_study_material() trigger in migration 050. */
export const STUDY_POST_LIMITS = {
  title: 200,
  author: 100,
  summary: 300,
  slug: 80,
  content: 100000,
} as const;

/** Same rules as the "study-images" bucket in migration 050. */
export const STUDY_IMAGE_BUCKET = 'study-images';
export const STUDY_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const STUDY_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;

export interface StudyPost {
  id: string;
  slug: string;
  title: string;
  author: string;
  category: string;
  summary: string | null;
  /** Markdown source. */
  content: string;
  cover_image_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudyPostDraft {
  title: string;
  slug: string;
  author: string;
  category: string;
  summary: string;
  content: string;
  cover_image_url: string | null;
}

export type StudyPostValidation =
  | { ok: true; draft: StudyPostDraft }
  | { ok: false; error: string };

const COLUMNS = 'id, slug, title, author, category, summary, content, cover_image_url, created_at, updated_at';

/**
 * URL slug for a title. Mirrors public.slugify_study_title() in migration 050:
 * lowercase, every run of characters other than a-z/0-9 becomes "-", at most
 * 80 characters, and "post" when nothing is left (e.g. a title with no Latin
 * letters or digits).
 */
export const slugifyStudyTitle = (input: string): string => {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, STUDY_POST_LIMITS.slug)
    .replace(/^-+|-+$/g, '');
  return slug || 'post';
};

/** Path of a post's public page (see linking.ts). */
export const studyPostPath = (slug: string): string => `/study/${slug}`;

/**
 * Markdown as readers get it. The editor keeps an image's display size in its
 * alt text ("![1.00](…)"); a bare number is not a useful description, so it is
 * dropped.
 */
export const studyMarkdownForReaders = (markdown: string): string => markdown.replace(/!\[\d+(?:\.\d+)?\]\(/g, '![](');

/** List excerpt: the summary, or the start of the body when there is none. */
export const studyPostExcerpt = (post: Pick<StudyPost, 'summary' | 'content'>, maxLength = 200): string => {
  const text = post.summary?.trim() || stripMarkdown(studyMarkdownForReaders(post.content));
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text;
};

export const formatStudyDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

/**
 * Normalize a draft the same way the database trigger does and check it before
 * saving, so the admin gets a clear message instead of a database error.
 */
export const validateStudyPostDraft = (input: StudyPostDraft): StudyPostValidation => {
  const collapse = (value: string) => value.replace(/\s+/g, ' ').trim();
  const draft: StudyPostDraft = {
    title: collapse(input.title),
    slug: input.slug.trim() ? slugifyStudyTitle(input.slug) : slugifyStudyTitle(input.title),
    author: collapse(input.author),
    category: input.category,
    summary: collapse(input.summary),
    content: input.content.trim(),
    cover_image_url: input.cover_image_url?.trim() || null,
  };

  if (!draft.title || !draft.author || !draft.content) {
    return { ok: false, error: 'Title, author and content are required.' };
  }
  if (!(STUDY_CATEGORIES as readonly string[]).includes(draft.category)) {
    return { ok: false, error: 'Choose a category.' };
  }
  const tooLong = (
    [
      ['Title', draft.title, STUDY_POST_LIMITS.title],
      ['Author', draft.author, STUDY_POST_LIMITS.author],
      ['Summary', draft.summary, STUDY_POST_LIMITS.summary],
      ['Content', draft.content, STUDY_POST_LIMITS.content],
    ] as const
  ).find(([, value, max]) => value.length > max);
  if (tooLong) {
    const [label, , max] = tooLong;
    return { ok: false, error: `${label} is too long (max ${max.toLocaleString('en-US')} characters).` };
  }
  return { ok: true, draft };
};

/** Turn a Supabase/Postgres error into a message an admin can act on. */
export const describeStudyPostError = (error: any): string => {
  const text = `${error?.message ?? ''} ${error?.details ?? ''}`;
  if (error?.code === '23505' && /slug/.test(text)) {
    return 'Another post already uses this URL. Change the URL slug and try again.';
  }
  if (error?.code === '42501' || /row-level security/i.test(text)) {
    return 'Only admins can publish study materials.';
  }
  return error?.message || 'Something went wrong. Please try again.';
};

/** Picked image, as returned by expo-image-picker (only the fields we use). */
export interface PickedImage {
  uri: string;
  mimeType?: string | null;
  fileSize?: number | null;
  fileName?: string | null;
}

const EXTENSIONS: Record<(typeof STUDY_IMAGE_TYPES)[number], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/** Every study-images URL used in a post body (Markdown images and links). */
export const studyImageUrlsIn = (markdown: string): string[] =>
  Array.from(
    new Set(markdown.match(new RegExp(`https?://[^\\s)"'<>]*/storage/v1/object/public/${STUDY_IMAGE_BUCKET}/[^\\s)"'<>]+`, 'g')) ?? []),
  );

/** Storage path of an object in the study-images bucket, from its public URL. */
export const studyImagePathFromUrl = (url: string): string | null => {
  const marker = `/storage/v1/object/public/${STUDY_IMAGE_BUCKET}/`;
  const index = url.indexOf(marker);
  if (index === -1) return null;
  return decodeURIComponent(url.slice(index + marker.length).split(/[?#]/)[0]);
};

export class StudyMaterialService {
  private supabase: SupabaseClient;

  constructor(client: SupabaseClient = supabase) {
    this.supabase = client;
  }

  /** All posts, newest first. */
  async listPosts(): Promise<StudyPost[]> {
    const { data, error } = await this.supabase
      .from('study_materials')
      .select(COLUMNS)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data ?? []) as StudyPost[];
  }

  /** The post at /study/<slug>, or null when there is none. */
  async getPostBySlug(slug: string): Promise<StudyPost | null> {
    const { data, error } = await this.supabase
      .from('study_materials')
      .select(COLUMNS)
      .eq('slug', slug)
      .maybeSingle();

    if (error) throw error;
    return (data as StudyPost | null) ?? null;
  }

  /**
   * Create (id = null) or update a post and return it as stored. The caller
   * must have shown the upload-rights confirmation: the database rejects a new
   * post without it and records who confirmed it and when.
   */
  async savePost(id: string | null, draft: StudyPostDraft): Promise<StudyPost> {
    const row = {
      title: draft.title,
      slug: draft.slug,
      author: draft.author,
      category: draft.category,
      summary: draft.summary || null,
      content: draft.content,
      cover_image_url: draft.cover_image_url,
      // The server replaces this with its own time (migration 050).
      rights_confirmed_at: new Date().toISOString(),
    };

    const query = id
      ? this.supabase.from('study_materials').update(row).eq('id', id)
      : this.supabase.from('study_materials').insert([row]);
    const { data, error } = await query.select(COLUMNS);

    if (error) throw new Error(describeStudyPostError(error));
    // RLS turns a non-admin UPDATE into "0 rows updated" rather than an error.
    if (!data || data.length === 0) {
      throw new Error('Only admins can publish study materials.');
    }
    return data[0] as StudyPost;
  }

  /** Delete a post and, best effort, the images it used (cover and body). */
  async deletePost(post: Pick<StudyPost, 'id' | 'cover_image_url' | 'content'>): Promise<void> {
    const { data, error } = await this.supabase.from('study_materials').delete().eq('id', post.id).select('id');

    if (error) throw new Error(describeStudyPostError(error));
    if (!data || data.length === 0) {
      throw new Error('Only admins can delete study materials.');
    }
    await this.deleteUnusedImages([post.cover_image_url, ...studyImageUrlsIn(post.content)]);
  }

  /** Web supplies the original File. Only native picker assets need a URI read. */
  async uploadCoverImage(image: File | PickedImage): Promise<string> {
    if (!('uri' in image)) return this.uploadImage(image, image.type, image.size, 'covers');
    const blob = await (await fetch(image.uri)).blob();
    return this.uploadImage(blob, image.mimeType || blob.type, Math.max(image.fileSize ?? 0, blob.size), 'covers');
  }

  /** Upload an image added inside the post body (web File) and return its public URL. */
  async uploadBodyImage(file: File): Promise<string> {
    return this.uploadImage(file, file.type, file.size, 'images');
  }

  private async uploadImage(blob: Blob, type: string, size: number, folder: 'covers' | 'images'): Promise<string> {
    const contentType = (type || '').toLowerCase();
    if (!(STUDY_IMAGE_TYPES as readonly string[]).includes(contentType)) {
      throw new Error('Use a JPEG, PNG, WebP or GIF image.');
    }
    if (size > STUDY_IMAGE_MAX_BYTES) {
      throw new Error('The image is larger than 5 MB.');
    }

    const extension = EXTENSIONS[contentType as (typeof STUDY_IMAGE_TYPES)[number]];
    const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;
    const { error } = await this.supabase.storage
      .from(STUDY_IMAGE_BUCKET)
      .upload(path, await blob.arrayBuffer(), { contentType, cacheControl: '31536000', upsert: false });

    if (error) {
      throw new Error(
        ('status' in error && error.status === 403) || /row-level security|unauthorized|403/i.test(error.message)
          ? 'Only admins can upload images.'
          : error.message || 'Failed to upload the image.',
      );
    }
    return this.supabase.storage.from(STUDY_IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  /**
   * Remove images from the study-images bucket that no post uses any more
   * (as cover or in its body). Best effort: errors are logged, not thrown.
   * Images hosted elsewhere are left alone.
   */
  async deleteUnusedImages(candidates: (string | null | undefined)[]): Promise<void> {
    try {
      const paths = new Set(
        candidates.map((url) => (url ? studyImagePathFromUrl(url) : null)).filter((p): p is string => Boolean(p)),
      );
      if (paths.size === 0) return;
      const { data, error, count } = await this.supabase
        .from('study_materials')
        .select('cover_image_url, content', { count: 'exact' });
      if (error) throw error;
      // A capped response can omit a post that still references a candidate.
      if (!data || data.length !== count) throw new Error('Incomplete study image reference check. Skipping deletion.');
      for (const row of data) {
        for (const url of [row.cover_image_url, ...studyImageUrlsIn(row.content)]) {
          const used = url ? studyImagePathFromUrl(url) : null;
          if (used) paths.delete(used);
        }
      }
      if (paths.size === 0) return;
      const { error: removeError } = await this.supabase.storage.from(STUDY_IMAGE_BUCKET).remove([...paths]);
      if (removeError) throw removeError;
    } catch (error) {
      console.error('Error deleting unused study images:', error);
    }
  }
}
