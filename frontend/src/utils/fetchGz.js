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

/** @returns {Promise<ArrayBuffer>} the raw (decompressed) bytes of `url`. */
export async function fetchBinary(url) {
  if (typeof DecompressionStream === 'function') {
    try {
      const res = await fetch(withGzSuffix(url))
      if (res.ok) {
        const buf = await res.arrayBuffer()
        const b = new Uint8Array(buf, 0, 2)
        if (b[0] === 0x1f && b[1] === 0x8b) return await gunzip(buf) // genuine gzip
      }
    } catch {
      /* fall through to the plain download */
    }
  }
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to load ${url}: HTTP ${res.status}`)
  return res.arrayBuffer()
}
