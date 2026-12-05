/**
 * Subpath-Safe Asset URL Helper
 * -----------------------------
 * Resolves `/assets/...` (and other root-relative static paths) cleanly against
 * Vite's `import.meta.env.BASE_URL` so the exact same code runs both at `/`
 * (local dev / Cloudflare Pages) AND at `/HeritageLens_WebAR/` (GitHub Pages).
 */

export const BASE_URL = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')

export function assetUrl(path) {
  if (!path || typeof path !== 'string') return path
  const p = path.trim()
  if (/^(https?:|data:|blob:)/i.test(p)) return p
  if (BASE_URL !== '/' && p.startsWith(BASE_URL)) return p
  const clean = p.replace(/^\.?\//, '')
  return `${BASE_URL}${clean}`
}

/** Recursively prefix any `/assets/...` or `./assets/...` string inside a config JSON. */
export function rewriteAssetUrls(value) {
  if (typeof value === 'string') {
    if (value.startsWith('/assets/') || value.startsWith('./assets/')) {
      return assetUrl(value)
    }
    return value
  }
  if (Array.isArray(value)) {
    return value.map(rewriteAssetUrls)
  }
  if (value && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = rewriteAssetUrls(v)
    }
    return out
  }
  return value
}
