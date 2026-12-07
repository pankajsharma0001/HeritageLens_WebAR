/**
 * Pre-gzipped asset loader
 * ------------------------
 * GitHub Pages does not compress `.glb` / `.mind` files, so the browser would
 * download them at full size (e.g. 10.7 MB for the temple instead of ~4.6 MB).
 * `scripts/prepare-gh-pages.mjs` therefore writes a `<file>.gz` sidecar next to
 * every large binary. This helper downloads the sidecar and unzips it in the
 * browser with the native `DecompressionStream` (Chrome 80+, Safari 16.4+,
 * Firefox 113+).
 *
 * It ALWAYS falls back to the original, uncompressed URL when: the browser has
 * no DecompressionStream, the sidecar does not exist (local dev / Express
 * server), or the response is not really gzip data (e.g. an SPA fallback page).
 * Nothing about the model or its looks changes - only how many bytes travel.
 */

function withGzSuffix(url) {
  const [path, query] = String(url).split('?')
  return `${path}.gz${query ? `?${query}` : ''}`
}

async function gunzip(buffer) {
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}

async function readWithProgress(res, onProgress, fallbackBytes) {
  if (!onProgress || !res.body?.getReader) {
    const buf = await res.arrayBuffer()
    onProgress?.(1)
    return buf
  }
  const lenHeader = Number(res.headers.get('Content-Length'))
  const total = Number.isFinite(lenHeader) && lenHeader > 0 ? lenHeader : fallbackBytes
  const reader = res.body.getReader()
  const chunks = []
  let loaded = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.byteLength
    const ratio = total > 0 ? Math.min(0.98, loaded / total) : 0.5
    onProgress(Math.max(0, ratio))
  }
  const out = new Uint8Array(loaded)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  onProgress(1)
  return out.buffer
}

/**
 * Fetch binary asset, preferring `.gz` sidecar on static hosts, with optional
 * streaming download progress `onProgress(ratio)` in `[0, 1]`.
 * @returns {Promise<ArrayBuffer>} the raw (decompressed) bytes of `url`.
 */
export async function fetchBinary(url, onProgress) {
  if (typeof DecompressionStream === 'function') {
    try {
      const res = await fetch(withGzSuffix(url))
      const ct = (res.headers.get('Content-Type') || '').toLowerCase()
      // Skip obvious HTML SPA fallbacks before buffering the body
      if (res.ok && !ct.includes('text/html')) {
        const buf = await readWithProgress(
          res,
          onProgress ? (r) => onProgress(r * 0.92) : null,
          4.5 * 1024 * 1024,
        )
        const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength))
        if (b[0] === 0x1f && b[1] === 0x8b) {
          const unzipped = await gunzip(buf) // genuine gzip
          onProgress?.(1)
          return unzipped
        }
      }
    } catch {
      /* fall through to the plain download */
    }
  }
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to load ${url}: HTTP ${res.status}`)
  return readWithProgress(res, onProgress, 7.7 * 1024 * 1024)
}
