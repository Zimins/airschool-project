import { describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';
import { StudyMaterialService } from '../../src/services/StudyMaterialService';

jest.mock('../../src/lib/supabase', () => ({ supabase: {} }));

const base = 'https://example.test/storage/v1/object/public/study-images/';
const cover = base + 'covers/shared.png';
const body = base + 'images/shared.jpg';

describe('Study Materials image cleanup', () => {
  function setup(count: number | null) {
    const remove = jest.fn(async (_paths: string[]) => ({ error: null }));
    const select = jest.fn(async (_columns: string, _options: { count: string }) => ({
      data: [{ cover_image_url: body, content: `![Chart](${cover}#chart)` }],
      count,
      error: null,
    }));
    const client = {
      from: () => ({
        delete: () => ({ eq: () => ({ select: async () => ({ data: [{ id: '1' }], error: null }) }) }),
        select,
      }),
      storage: { from: () => ({ remove }) },
    } as unknown as SupabaseClient;
    return { service: new StudyMaterialService(client), remove, select };
  }

  it('keeps images referenced as either a cover or a body image when deleting another post', async () => {
    const { service, remove, select } = setup(1);
    await service.deletePost({
      id: '1',
      cover_image_url: cover,
      content: `![Photo](${body}) ![Old](${base}images/unused.jpg)`,
    });
    expect(select).toHaveBeenCalledWith('cover_image_url, content', { count: 'exact' });
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(['images/unused.jpg']);
  });

  it.each([2, null])('skips removal when the full set of references cannot be verified (count %s)', async count => {
    const { service, remove } = setup(count);
    await service.deleteUnusedImages([base + 'covers/maybe-in-use.png']);
    expect(remove).not.toHaveBeenCalled();
  });
});
