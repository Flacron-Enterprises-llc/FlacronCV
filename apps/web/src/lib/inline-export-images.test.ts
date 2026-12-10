import { describe, expect, it, vi } from 'vitest';
import { inlineExportImages } from './inline-export-images';

const PHOTO = 'https://firebasestorage.googleapis.com/v0/b/x/o/avatars%2Fu1%2Fcv.jpg?alt=media&token=t';

function rootWith(...srcs: string[]): HTMLElement {
  const root = document.createElement('div');
  for (const src of srcs) {
    const img = document.createElement('img');
    img.setAttribute('src', src);
    root.appendChild(img);
  }
  return root;
}
const srcs = (root: HTMLElement) => Array.from(root.querySelectorAll('img')).map((i) => i.getAttribute('src'));

const okFetch = vi.fn(async () => new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'content-type': 'image/jpeg' } }));

describe('inlineExportImages (QA BUG-01: photo missing from PDF)', () => {
  it('replaces a remote photo with a data: URL fetched without the cache', async () => {
    const root = rootWith(PHOTO);
    const res = await inlineExportImages(root, { fetchImpl: okFetch as unknown as typeof fetch, waitMs: 5 });
    expect(srcs(root)[0]).toMatch(/^data:image\/jpeg;base64,/);
    expect(res).toEqual({ inlined: 1, failed: 0 });
    expect(okFetch).toHaveBeenCalledWith(PHOTO, expect.objectContaining({ mode: 'cors', cache: 'no-store' }));
  });

  it('falls back to the server when the browser fetch is blocked (no bucket CORS)', async () => {
    const root = rootWith(PHOTO);
    const blocked = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    const serverFetch = vi.fn(async () => 'data:image/png;base64,iVBORw0KGgo=');
    await inlineExportImages(root, { fetchImpl: blocked as unknown as typeof fetch, serverFetch, waitMs: 5 });
    expect(serverFetch).toHaveBeenCalledWith(PHOTO);
    expect(srcs(root)[0]).toBe('data:image/png;base64,iVBORw0KGgo=');
  });

  it('leaves the image alone when nothing works, and never throws', async () => {
    const root = rootWith(PHOTO);
    const res = await inlineExportImages(root, {
      fetchImpl: (async () => new Response('denied', { status: 403 })) as unknown as typeof fetch,
      serverFetch: async () => { throw new Error('offline'); },
    });
    expect(srcs(root)[0]).toBe(PHOTO);
    expect(res).toEqual({ inlined: 0, failed: 1 });
  });

  it('does not touch data: images and fetches a repeated URL once', async () => {
    const fetchImpl = vi.fn(async () => new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/png' } }));
    const root = rootWith('data:image/png;base64,AAAA', PHOTO, PHOTO);
    await inlineExportImages(root, { fetchImpl: fetchImpl as unknown as typeof fetch, waitMs: 5 });
    expect(srcs(root)[0]).toBe('data:image/png;base64,AAAA');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(srcs(root)[1]).toMatch(/^data:image\/png;base64,/);
    expect(srcs(root)[2]).toBe(srcs(root)[1]);
  });
});
