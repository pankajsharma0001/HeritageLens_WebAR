/**
 * HeritageLens Backend — Weather Route
 * -------------------------------------
 * GET /api/weather
 *
 * Proxies the Open-Meteo API for Patan Durbar Square and returns a
 * clean JSON object. It carries:
 *   • the original SceneEnv fields (isDay, cloud, precip, colours…) so older
 *     clients keep working, and
 *   • the raw live-sky inputs (cloud layers, precipitation, wind, visibility,
 *     humidity, pressure, CAPE, solar radiation…) which the frontend's
 *     sky-model.js turns into a continuous, real-time sky.
 *
 * The extended request is tried first; if Open-Meteo rejects any variable
 * the route falls back to the original 4-variable request, so the weather
 * mode never breaks — it just gets less detailed.
 *
 * WHY PROXY ON THE BACKEND?
 *   • Caching: we cache for 10 minutes (matching CONFIG.weather.refreshMs)
 *     so the frontend's setInterval calls never hammer the external API.
 *   • CORS: some mobile browsers or networks may block cross-origin fetches
 *     to api.open-meteo.com. A same-origin backend call eliminates that risk.
 *   • Control: if Open-Meteo changes its API we fix it in one place here,
 *     not in deployed client JS.
 */

import express from 'express';
import { APP_CONFIG } from '../config/appConfig.js';

const router = express.Router();

/* ------------------------------------------------------------------
   In-memory cache — a single cell that holds the last successful
   response. Reset on server restart (intentional — fresh data on boot).
------------------------------------------------------------------ */
let _cache = null;      // { data: SceneEnv, ts: number }
const CACHE_MS = APP_CONFIG.weather.refreshMs; // 10 minutes

/* ------------------------------------------------------------------
   Pure mapping helpers (ported from the original weather.js so the
   backend does the computation and returns ready-to-use numbers).
   The frontend no longer needs THREE.js here — it receives plain JSON.
------------------------------------------------------------------ */
function isPrecipitation(code) {
  // WMO weather codes: 51-67 drizzle/rain, 71-77 snow, 80-99 showers/thunder.
  return code >= 51 && code <= 99;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp    = (a, b, t) => a + (b - a) * clamp01(t);

/** Convert a hex integer to a [r,g,b] triple in 0..1 range. */
function hexToRgb(hex) {
  return {
    r: ((hex >> 16) & 255) / 255,
    g: ((hex >>  8) & 255) / 255,
    b: ( hex        & 255) / 255,
  };
}

/** Lerp between two hex integers and return a plain {r,g,b} object. */
function mixHex(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const f = clamp01(t);
  return {
    r: a.r + (b.r - a.r) * f,
    g: a.g + (b.g - a.g) * f,
    b: a.b + (b.b - a.b) * f,
  };
}

/**
 * Map raw Open-Meteo facts → SceneEnv plain object (no THREE.js).
 * The shape matches exactly what the frontend weather.js mapToScene()
 * used to return, but colours are now {r,g,b} objects instead of
 * THREE.Color instances (JSON-serialisable).
 */
function mapToScene({ isDay, cloud, code }) {
  const precip = isPrecipitation(code);

  if (!isDay) {
    return {
      isDay,
      cloud,
      precip,
      ambientIntensity: lerp(0.35, 0.2, cloud),
      ambientColor:     hexToRgb(0x2a3550),
      sunIntensity:     lerp(0.4, 0.15, cloud),
      sunColor:         hexToRgb(0x9fb4ff),
      skyColor:         mixHex(0x0b1026, 0x1b2138, cloud),
      audioToneFactor:  precip ? 0.6 : 0.85,
    };
  }

  return {
    isDay,
    cloud,
    precip,
    ambientIntensity: lerp(0.75, 0.45, cloud),
    ambientColor:     mixHex(0xffffff, 0xbfc6cf, cloud),
    sunIntensity:     lerp(1.6, 0.5, cloud),
    sunColor:         mixHex(0xfff2d6, 0xc9ccd2, cloud),
    skyColor:         mixHex(0x87b7e8, 0x9aa4ad, cloud),
    audioToneFactor:  precip ? 0.7 : 1.0,
  };
}

/* ------------------------------------------------------------------
   Open-Meteo variables
------------------------------------------------------------------ */
const BASIC_VARS = ['temperature_2m', 'is_day', 'cloud_cover', 'weather_code'];

const EXTENDED_VARS = [
  ...BASIC_VARS,
  'relative_humidity_2m', 'dew_point_2m', 'pressure_msl',
  'precipitation', 'rain', 'showers', 'snowfall',
  'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high',
  'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m',
  'visibility', 'cape',
  'direct_radiation', 'diffuse_radiation',
];

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pct = (v) => (num(v) == null ? null : clamp01(v / 100));

async function fetchCurrent(vars) {
  const { latitude, longitude, endpoint } = APP_CONFIG.weather;
  const url =
    `${endpoint}?latitude=${latitude}&longitude=${longitude}` +
    `&current=${vars.join(',')}&timezone=Asia%2FKathmandu`;
  const upstream = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!upstream.ok) {
    let detail = '';
    try { detail = (await upstream.text()).slice(0, 200); } catch { /* ignore */ }
    throw new Error(`Open-Meteo responded with HTTP ${upstream.status} ${detail}`.trim());
  }
  return upstream.json();
}

/** Raw live-sky inputs, in explicit units. Missing values are null. */
function buildRaw(cur, extended) {
  return {
    extended,
    observedAt: cur.time ?? null,
    weatherCode: num(cur.weather_code),
    temperatureC: num(cur.temperature_2m),
    humidityPct: num(cur.relative_humidity_2m),
    dewPointC: num(cur.dew_point_2m),
    pressureHpa: num(cur.pressure_msl),
    cloudLow: pct(cur.cloud_cover_low),
    cloudMid: pct(cur.cloud_cover_mid),
    cloudHigh: pct(cur.cloud_cover_high),
    precipMm: num(cur.precipitation),
    rainMm: num(cur.rain),
    showersMm: num(cur.showers),
    snowfallCm: num(cur.snowfall),
    windKmh: num(cur.wind_speed_10m),
    windDirDeg: num(cur.wind_direction_10m),
    gustKmh: num(cur.wind_gusts_10m),
    visibilityM: num(cur.visibility),
    capeJkg: num(cur.cape),
    directRadiationWm2: num(cur.direct_radiation),
    diffuseRadiationWm2: num(cur.diffuse_radiation),
  };
}

/* ------------------------------------------------------------------
   Route handler
------------------------------------------------------------------ */
router.get('/', async (req, res) => {
  // Serve from cache if it's still fresh.
  if (_cache && Date.now() - _cache.ts < CACHE_MS) {
    return res.json({ ..._cache.data, cached: true });
  }

  try {
    let json;
    let extended = true;
    try {
      json = await fetchCurrent(EXTENDED_VARS);
    } catch (err) {
      // A rejected/failed extended request must not take the weather mode down.
      console.warn('[/api/weather] Extended request failed, retrying basic:', err.message);
      extended = false;
      json = await fetchCurrent(BASIC_VARS);
    }
    const cur  = json.current ?? {};

    const isDay = cur.is_day === 1;
    const cloud = clamp01((cur.cloud_cover ?? 0) / 100);
    const code  = cur.weather_code ?? 0;

    const sceneEnv = { ...mapToScene({ isDay, cloud, code }), ...buildRaw(cur, extended) };

    // Store in cache.
    _cache = { data: sceneEnv, ts: Date.now() };

    return res.json(sceneEnv);

  } catch (err) {
    console.error('[/api/weather] Upstream fetch failed:', err.message);

    // Serve stale cache if available rather than a hard error.
    if (_cache) {
      return res.json({ ..._cache.data, cached: true, stale: true });
    }

    return res.status(503).json({
      error: 'Weather service temporarily unavailable.',
      detail: err.message,
    });
  }
});

export default router;
