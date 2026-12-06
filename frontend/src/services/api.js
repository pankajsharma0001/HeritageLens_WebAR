/**
 * API Service Layer
 * -----------------
 * Talks to the Express backend in dev/server mode, and seamlessly switches to
 * bundled static JSON + direct Open-Meteo browser fetch when hosted on static
 * platforms like GitHub Pages (`VITE_STATIC_MODE=true`).
 */

import { API_BASE } from '@/utils/constants'
import { assetUrl, rewriteAssetUrls } from '@/utils/assetUrl'

const STATIC_MODE = import.meta.env.VITE_STATIC_MODE === 'true'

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

/* ------------------------------------------------------------------
   Direct Open-Meteo mapper for static hosting (mirrors backend/routes/weather.js)
------------------------------------------------------------------ */
const clamp01 = (v) => Math.min(1, Math.max(0, v))
const lerp = (a, b, t) => a + (b - a) * clamp01(t)
const hexToRgb = (hex) => ({
  r: ((hex >> 16) & 255) / 255,
  g: ((hex >> 8) & 255) / 255,
  b: (hex & 255) / 255,
})
const mixHex = (hexA, hexB, t) => {
  const a = hexToRgb(hexA)
  const b = hexToRgb(hexB)
  const f = clamp01(t)
  return { r: a.r + (b.r - a.r) * f, g: a.g + (b.g - a.g) * f, b: a.b + (b.b - a.b) * f }
}

let _staticWeatherCache = null

// Same variable lists as backend/routes/weather.js. The extended request feeds the
// live sky (cloud layers, wind, precipitation, visibility…); if Open-Meteo rejects
// any variable we retry with the basic four so the weather mode never breaks.
const OM_BASIC_VARS = ['temperature_2m', 'is_day', 'cloud_cover', 'weather_code']
const OM_EXTENDED_VARS = [
  ...OM_BASIC_VARS,
  'relative_humidity_2m', 'dew_point_2m', 'pressure_msl',
  'precipitation', 'rain', 'showers', 'snowfall',
  'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high',
  'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m',
  'visibility', 'cape',
  'direct_radiation', 'diffuse_radiation',
]
const omNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const omPct = (v) => (omNum(v) == null ? null : clamp01(v / 100))

async function fetchOpenMeteoCurrent(vars) {
  const url =
    'https://api.open-meteo.com/v1/forecast?latitude=27.6727&longitude=85.3253'
    + `&current=${vars.join(',')}&timezone=Asia%2FKathmandu`
  const res = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(7000) : undefined })
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`)
  return res.json()
}

/** Raw live-sky inputs in explicit units (identical to backend/routes/weather.js buildRaw). */
function buildRawWeather(cur, extended) {
  return {
    extended,
    observedAt: cur.time ?? null,
    weatherCode: omNum(cur.weather_code),
    temperatureC: omNum(cur.temperature_2m),
    humidityPct: omNum(cur.relative_humidity_2m),
    dewPointC: omNum(cur.dew_point_2m),
    pressureHpa: omNum(cur.pressure_msl),
    cloudLow: omPct(cur.cloud_cover_low),
    cloudMid: omPct(cur.cloud_cover_mid),
    cloudHigh: omPct(cur.cloud_cover_high),
    precipMm: omNum(cur.precipitation),
    rainMm: omNum(cur.rain),
    showersMm: omNum(cur.showers),
    snowfallCm: omNum(cur.snowfall),
    windKmh: omNum(cur.wind_speed_10m),
    windDirDeg: omNum(cur.wind_direction_10m),
    gustKmh: omNum(cur.wind_gusts_10m),
    visibilityM: omNum(cur.visibility),
    capeJkg: omNum(cur.cape),
    directRadiationWm2: omNum(cur.direct_radiation),
    diffuseRadiationWm2: omNum(cur.diffuse_radiation),
  }
}

async function fetchDirectOpenMeteo() {
  if (_staticWeatherCache && Date.now() - _staticWeatherCache.ts < 600000) {
    return { ..._staticWeatherCache.data, cached: true }
  }
  let json
  let extended = true
  try {
    json = await fetchOpenMeteoCurrent(OM_EXTENDED_VARS)
  } catch {
    extended = false
    json = await fetchOpenMeteoCurrent(OM_BASIC_VARS)
  }
  const cur = json.current ?? {}
  const isDay = cur.is_day === 1
  const cloud = clamp01((cur.cloud_cover ?? 0) / 100)
  const code = cur.weather_code ?? 0
  const precip = code >= 51 && code <= 99

  const data = !isDay
    ? {
        isDay,
        cloud,
        precip,
        ambientIntensity: lerp(0.35, 0.2, cloud),
        ambientColor: hexToRgb(0x2a3550),
        sunIntensity: lerp(0.4, 0.15, cloud),
        sunColor: hexToRgb(0x9fb4ff),
        skyColor: mixHex(0x0b1026, 0x1b2138, cloud),
        audioToneFactor: precip ? 0.6 : 0.85,
      }
    : {
        isDay,
        cloud,
        precip,
        ambientIntensity: lerp(0.75, 0.45, cloud),
        ambientColor: mixHex(0xffffff, 0xbfc6cf, cloud),
        sunIntensity: lerp(1.6, 0.5, cloud),
        sunColor: mixHex(0xfff2d6, 0xc9ccd2, cloud),
        skyColor: mixHex(0x87b7e8, 0x9aa4ad, cloud),
        audioToneFactor: precip ? 0.7 : 1.0,
      }

  const merged = { ...data, ...buildRawWeather(cur, extended) }
  _staticWeatherCache = { data: merged, ts: Date.now() }
  return merged
}

async function fetchStaticJson(relPath) {
  const res = await fetch(assetUrl(relPath), { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`Static JSON ${res.status}: ${relPath}`)
  return rewriteAssetUrls(await res.json())
}

/** GET /api/weather — SceneEnv object (live Patan conditions). */
export const weatherApi = {
  get: () => (STATIC_MODE ? fetchDirectOpenMeteo() : request('/api/weather')),
}

/** GET /api/config — Full APP_CONFIG as plain JSON. */
export const configApi = {
  get: async () => {
    if (STATIC_MODE) return fetchStaticJson('/static-api/config.json')
    return rewriteAssetUrls(await request('/api/config'))
  },
}

/** GET /api/tour — Virtual Tour config + shared app config. */
export const tourApi = {
  async getSessionData() {
    const { tourConfig, appConfig } = STATIC_MODE
      ? await fetchStaticJson('/static-api/tour.json')
      : rewriteAssetUrls(await request('/api/tour'))
    let weather = null
    try {
      weather = await weatherApi.get()
    } catch {
      // Weather is optional for tour startup; keep going with config.
    }
    return { tourConfig, appConfig, weather }
  },
}

/** AR Session API — fetches AR config + live Patan weather (non-blocking fallback). */
export const arApi = {
  async getSessionData() {
    const config = await configApi.get()
    let weather = null
    try {
      weather = await weatherApi.get()
    } catch {
      // Weather is optional for AR startup; keep going with config.
    }
    return { config, weather }
  },
}

/** POST /api/guide/ask — Grounded bilingual RAG query (instant local fallback on static hosting). */
export const guideApi = {
  ask: (payload) => {
    if (STATIC_MODE) return Promise.resolve({ matched: false })
    return request('/api/guide/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
        ? AbortSignal.timeout(2500)
        : undefined,
    })
  },
}
