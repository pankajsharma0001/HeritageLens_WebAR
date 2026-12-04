/**
 * API Service Layer
 * -----------------
 * Thin wrapper around `fetch` that talks to the Express backend.
 * All paths are relative so the Vite proxy transparently forwards them in dev,
 * and they resolve to the same origin in production.
 *
 * Usage:
 *   import { weatherApi, configApi } from '@/services/api'
 *   const env = await weatherApi.get()
 */

import { API_BASE } from '@/utils/constants'

/** Generic fetch helper — throws on non-2xx responses. */
async function request(path, options = {}) {
  const url = `${API_BASE}${path}`
  const res = await fetch(url, {
    headers: { Accept: 'application/json', ...options.headers },
    ...options,
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`API ${res.status} ${res.statusText}: ${body}`)
  }

  return res.json()
}

/** GET /api/weather — SceneEnv object (live Patan conditions). */
export const weatherApi = {
  get: () => request('/api/weather'),
}

/** GET /api/config — Full APP_CONFIG as plain JSON. */
export const configApi = {
  get: () => request('/api/config'),
}

/** GET /api/tour — Virtual Tour config + shared app config. */
export const tourApi = {
  async getSessionData() {
    const { tourConfig, appConfig } = await request('/api/tour')
    let weather = null
    try {
      weather = await weatherApi.get()
    } catch {
      // Weather is optional for tour startup; keep going with backend config.
    }
    return { tourConfig, appConfig, weather }
  },
}

/**
 * AR Session API — fetches the backend AR configuration (`/api/config`)
 * and live Patan weather (`/api/weather`, non-blocking fallback) so the
 * frontend Start AR flow is driven directly by the backend.
 */
export const arApi = {
  async getSessionData() {
    const config = await configApi.get()
    let weather = null
    try {
      weather = await weatherApi.get()
    } catch {
      // Weather is optional for AR startup; keep going with backend config.
    }
    return { config, weather }
  },
}

/** POST /api/guide/ask — Grounded bilingual RAG query for Pari the pigeon guide. */
export const guideApi = {
  ask: (payload) =>
    request('/api/guide/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
        ? AbortSignal.timeout(2500)
        : undefined,
    }),
}
