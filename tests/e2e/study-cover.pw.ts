import { expect, test, type FileChooser, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { stubSupabase, SUPABASE_URL } from '../a11y/stubs';
import type { StudyPost } from '../../src/services/StudyMaterialService';

const bucket = '/storage/v1/object/study-images';
const publicBucket = '/storage/v1/object/public/study-images/';
const image = join(__dirname, '../../assets/favicon.png');
const replacement = join(__dirname, '../../assets/icon.png');

// Exercise the real picker, editor and Supabase client. No network writes, even on a failed test.
async function stubStudy(page: Page) {
  const files = new Map<string, Buffer>();
  const messages: string[] = [];
  let post: StudyPost | undefined;
  page.on('dialog', async dialog => {
    messages.push(dialog.message());
    await dialog.accept();
  });
  await stubSupabase(page, { signedIn: true, admin: true });
  await page.route('**/*', async route => {
    const req = route.request();
    const { origin, pathname, searchParams } = new URL(req.url());
    const method = req.method();
    if (origin !== SUPABASE_URL) {
      return method === 'GET' && origin.startsWith('http://localhost:') ? route.continue() : route.abort();
    }
    if (pathname === '/auth/v1/user' || pathname === '/rest/v1/rpc/is_admin') return route.fallback();
    if (pathname.startsWith(publicBucket)) {
      const body = files.get(pathname.slice(publicBucket.length));
      return body ? route.fulfill({ body, contentType: 'image/png' }) : route.fulfill({ status: 404 });
    }
    if (method === 'POST' && pathname.startsWith(bucket + '/')) {
      const path = pathname.slice(bucket.length + 1);
      files.set(path, req.postDataBuffer()!);
      return route.fulfill({ json: { Key: path } });
    }
    if (method === 'DELETE' && pathname === bucket) {
      for (const path of req.postDataJSON().prefixes) files.delete(path);
      return route.fulfill({ json: [] });
    }
    if (pathname === '/rest/v1/study_materials') {
      if (method === 'POST' || method === 'PATCH') {
        const row = method === 'POST' ? req.postDataJSON()[0] : req.postDataJSON();
        post = { ...row, id: '1', created_at: '2026-01-01T00:00:00Z' };
      }
      if (method === 'DELETE') {
        post = undefined;
        return route.fulfill({ json: [{ id: '1' }] });
      }
      const rows = post && (!searchParams.has('slug') || searchParams.get('slug') === 'eq.' + post.slug) ? [post] : [];
      return route.fulfill({
        json: rows,
        headers: { 'content-range': rows.length ? '0-0/1' : '*/0', 'access-control-expose-headers': 'content-range' },
      });
    }
    return route.fulfill({ json: [] });
  });

  return { files, messages, post: () => post };
}

async function visitEditor(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open admin dashboard' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Study Materials' }).click();
}

async function newPost(page: Page) {
  await page.getByTestId('study-admin-new-post').click();
  await page.getByTestId('study-form-title').fill('Ground school');
  await page.getByTestId('study-form-author').fill('Instructor');
  await page.getByRole('textbox', { name: 'Post body' }).fill('Crosswinds');
}

async function pick(page: Page, path: Parameters<FileChooser['setFiles']>[0]) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('study-form-upload-cover').click();
  await (await chooser).setFiles(path);
}

async function expectCover(page: Page, url: string) {
  // React Native Web renders covers as a background with a hidden <img>.
  const img = page.locator(`img[src="${url}"]`).first();
  await expect.poll(() => img.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator(`[style*="background-image"][style*="${url}"]`).first()).toBeVisible();
}

test('add and change a cover, then reload the board and article', async ({ page }) => {
  const store = await stubStudy(page);
  await visitEditor(page);
  for (const file of [image, replacement]) {
    const previous = store.post()?.cover_image_url;
    if (previous) {
      await page.getByRole('button', { name: 'Edit Ground school' }).click();
    } else {
      await newPost(page);
    }
    const upload = page.getByTestId('study-form-upload-cover');
    const submit = page.getByTestId('study-form-submit');
    await expect(upload).toBeDisabled();
    await expect(submit).toBeDisabled();
    await page.getByTestId('upload-rights-checkbox').click();
    await pick(page, file);
    await expect.poll(() => store.files.size).toBe(previous ? 2 : 1);
    const url = SUPABASE_URL + publicBucket + [...store.files.keys()].pop();
    expect(url).toContain('/covers/');
    expect(store.files.get(url.split(publicBucket)[1])).toEqual(readFileSync(file));
    await expectCover(page, url);
    await submit.click();
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(store.post()?.cover_image_url).toBe(url);
    await expect.poll(() => store.files.size).toBe(1);
    await expectCover(page, url);
    for (const path of ['/StudyBoard', '/study/ground-school']) {
      await page.goto(path);
      await expectCover(page, url);
      await page.reload();
      await expectCover(page, url);
    }
    if (!previous) await visitEditor(page);
  }
});

test('publishing waits for a slow file read', async ({ page }) => {
  // Simulate a file still being read from disk after the chooser closes.
  await page.addInitScript(() => {
    const bytes = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      await new Promise(resolve => window.addEventListener('resume-read', resolve, { once: true }));
      return bytes.call(this);
    };
    const read = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function (file) {
      window.addEventListener('resume-read', () => read.call(this, file), { once: true });
    };
  });
  const store = await stubStudy(page);
  await visitEditor(page);
  await newPost(page);
  await page.getByTestId('upload-rights-checkbox').click();
  await pick(page, image);
  const submit = page.getByTestId('study-form-submit');
  await expect(submit).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event('resume-read')));
  await expect(page.getByTestId('study-form-upload-cover')).toHaveText(/Change cover/);
  await submit.click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(store.post()?.cover_image_url).toContain('/covers/');
});

test('cancel a slow cover upload and open another draft', async ({ page }) => {
  const store = await stubStudy(page);
  await visitEditor(page);
  let release: () => void;
  const paused = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/object/study-images/covers/**', async route => {
    await paused;
    await route.fallback();
  });
  const create = page.getByTestId('study-admin-new-post');
  await create.click();
  await page.getByTestId('upload-rights-checkbox').click();
  const started = page.waitForRequest('**/object/study-images/covers/**');
  await pick(page, image);
  await started;
  await page.getByRole('button', { name: 'Cancel' }).click();
  await create.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const cleanup = page.waitForRequest(req => req.method() === 'DELETE' && req.url().endsWith(bucket));
  release!();
  await cleanup;
  await expect(page.getByTestId('study-form-upload-cover')).toHaveText(/Add cover/);
  await expect.poll(() => store.files.size).toBe(0);
});

test('cover upload with a network-only connect-src', async ({ page }) => {
  await page.addInitScript(() => {
    const meta = document.createElement('meta');
    meta.httpEquiv = 'Content-Security-Policy';
    meta.content = "connect-src 'self' https: http:";
    document.addEventListener('DOMContentLoaded', () => document.head.appendChild(meta));
  });
  const store = await stubStudy(page);
  await visitEditor(page);
  await page.getByTestId('study-admin-new-post').click();
  await page.getByTestId('upload-rights-checkbox').click();
  await pick(page, image);
  await expect.poll(() => store.files.size + store.messages.length).toBeGreaterThan(0);
  expect(store.messages).toEqual([]);
  expect(store.files.size).toBe(1);
});

test('failed replacements, removing and then cancelling keep the saved cover', async ({ page }) => {
  const store = await stubStudy(page);
  await visitEditor(page);
  await newPost(page);
  await page.getByTestId('upload-rights-checkbox').click();
  await pick(page, image);
  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('button', { name: 'Edit Ground school' }).click();
  const original = store.post()!.cover_image_url!;
  await page.getByTestId('upload-rights-checkbox').click();
  await pick(page, []);
  await expect(page.getByTestId('study-form-submit')).toBeEnabled();
  await pick(page, { name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
  await expect.poll(() => store.messages.at(-1)).toContain('JPEG, PNG, WebP or GIF');
  await pick(page, { name: 'large.png', mimeType: 'image/png', buffer: Buffer.alloc(5242881) });
  await expect.poll(() => store.messages.at(-1)).toContain('5 MB');
  await page.route('**/object/study-images/covers/**', route =>
    route.fulfill({ status: 403, json: { message: 'Forbidden' } }), { times: 1 });
  await pick(page, replacement);
  await expect.poll(() => store.messages.at(-1)).toContain('Only admins');
  expect(store.files.size).toBe(1);
  await pick(page, { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('invalid image') });
  await expect.poll(() => store.messages.at(-1)).toContain('could not be previewed');
  await expect(page.getByRole('dialog').locator(`img[src="${original}"]`)).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove cover' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(() => store.files.size).toBe(1);
  expect(store.post()?.cover_image_url).toBe(original);
  await expectCover(page, original);
});

test('a body image survives cover removal', async ({ page }) => {
  const store = await stubStudy(page);
  await visitEditor(page);
  await newPost(page);
  await page.getByTestId('upload-rights-checkbox').click();
  await pick(page, image);
  await expect(page.getByTestId('study-form-upload-cover')).toHaveText(/Change cover/);
  const body = page.getByRole('textbox', { name: 'Post body' });
  await body.press('End');
  await body.press('Enter');
  await page.keyboard.type('/image');
  await page.getByText('Image', { exact: true }).last().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByText('Upload file', { exact: true }).click();
  await (await chooser).setFiles(replacement);
  await expect(page.locator('.study-rich-editor img[src*="/study-images/images/"]').first()).toBeVisible();
  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('button', { name: 'Edit Ground school' }).click();
  expect(store.post()?.content).toContain('/study-images/images/');
  await page.getByTestId('upload-rights-checkbox').click();
  await page.getByRole('button', { name: 'Remove cover' }).click();
  await page.getByRole('button', { name: 'Update' }).click();
  await expect.poll(() => store.files.size).toBe(1);
  expect(store.post()?.cover_image_url).toBeNull();
  expect([...store.files.keys()][0]).toMatch(/^images\//);
  await page.goto('/study/ground-school');
  await expect(page.locator('img[src*="/study-images/images/"]')).toHaveCount(1);
  await expect(page.locator('img[src*="/study-images/covers/"]')).toHaveCount(0);
});
