/**
 * Inline every remote <img> of the PDF export clone as a `data:` URL.
 *
 * html2canvas re-requests each image with `crossOrigin="anonymous"`. A CV photo
 * lives on Firebase Storage, and that request fails when the bucket has no CORS
 * rule for the site — or when the browser answers it from the cache entry the
 * editor's plain (non-CORS) <img> created. html2canvas then silently skips the
 * image, so the PDF showed an empty photo circle while the editor showed the
 * photo (QA BUG-01). A `data:` URL needs no network and no CORS at all.
 *
 * Order: a direct CORS fetch (works when the bucket allows the origin), then the
 * API, which fetches the photo server-side under its SSRF rules. Never throws:
 * an image that cannot be inlined is left as it was.
 */

export type ServerPhotoFetcher = (src: string) => Promise<string | null>;

export async function blobToDataUrl(blob: Blob, type = blob.type): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${type};base64,${btoa(binary)}`;
}

async function fetchAsDataUrl(src: string, fetchImpl: typeof fetch): Promise<string | null> {
  try {
    // no-store: never reuse the editor's opaque (non-CORS) cache entry.
    const res = await fetchImpl(src, {
      mode: 'cors',
      cache: 'no-store',
      credentials: 'omit',
      // A hung Storage request must not hang the whole export.
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(5_000) : undefined,
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    const type = (blob.type || res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('image/')) return null;
    return await blobToDataUrl(blob, type);
  } catch {
    return null;
  }
}

function isRemote(src: string): boolean {
  return /^https?:\/\//i.test(src);
}

/** Upper bound for one image to decode; a data: URL normally takes milliseconds. */
export const IMAGE_WAIT_MS = 3000;

function waitForImage(img: HTMLImageElement, ms = IMAGE_WAIT_MS): Promise<void> {
  // Never let one image hold up the export.
  return Promise.race([waitForImageLoad(img), new Promise<void>((r) => setTimeout(r, ms))]);
}

async function waitForImageLoad(img: HTMLImageElement): Promise<void> {
  try {
    if (typeof img.decode === 'function') {
      await img.decode();
      return;
    }
  } catch {
    // decode() rejects for a broken image; fall through to the load wait.
  }
  if (img.complete) return;
  await new Promise<void>((resolve) => {
    img.addEventListener('load', () => resolve(), { once: true });
    img.addEventListener('error', () => resolve(), { once: true });
  });
}

export async function inlineExportImages(
  root: HTMLElement,
  opts: { serverFetch?: ServerPhotoFetcher; fetchImpl?: typeof fetch; waitMs?: number } = {},
): Promise<{ inlined: number; failed: number }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const imgs = Array.from(root.querySelectorAll('img'));
  let inlined = 0;
  let failed = 0;
  const cache = new Map<string, Promise<string | null>>();

  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute('src') ?? '';
      if (!isRemote(src)) {
        if (src) await waitForImage(img, opts.waitMs);
        return;
      }
      if (!cache.has(src)) {
        cache.set(
          src,
          (async () =>
            (await fetchAsDataUrl(src, fetchImpl)) ??
            (opts.serverFetch ? await opts.serverFetch(src).catch(() => null) : null))(),
        );
      }
      const dataUrl = await cache.get(src)!;
      if (!dataUrl) {
        failed += 1;
        return;
      }
      img.removeAttribute('srcset');
      img.setAttribute('src', dataUrl);
      await waitForImage(img, opts.waitMs);
      inlined += 1;
    }),
  );
  return { inlined, failed };
}
