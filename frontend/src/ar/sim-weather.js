/**
 * HeritageLens — Weather Simulator model
 * ------------------------------------------------------------------
 * Pure helpers behind the on-screen weather simulator. A simple slider state
 * (clouds, precipitation type + strength, wind, visibility, time of day…) is
 * turned into the same raw weather JSON that /api/weather returns, plus a
 * fake "now" in Patan local time, so the live sky can be tested for any
 * weather at any time without waiting for the real thing.
 *
 * No React, no THREE — unit-testable in plain Node.
 */

import { isNightAt, PATAN } from './sky-model.js'

const PATAN_UTC_OFFSET_H = 5.75 // Nepal Standard Time, UTC+5:45

/** True in dev builds, or when the page URL contains ?sim (e.g. /ar?sim=1). */
export function isSimulatorEnabled() {
  try {
    return !!import.meta.env.DEV || new URLSearchParams(window.location.search).has('sim')
  } catch {
    return false // not in a browser / no import.meta.env (e.g. unit tests)
  }
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export const PRECIP_TYPES = [
  { value: 'none', label: 'None' },
  { value: 'drizzle', label: 'Drizzle' },
  { value: 'rain', label: 'Rain' },
  { value: 'showers', label: 'Showers' },
  { value: 'thunderstorm', label: 'Thunderstorm' },
  { value: 'snow', label: 'Snow' },
]

export const SIM_DEFAULTS = Object.freeze({
  hour: 12,          // local Patan time, 0–24
  dayOffset: 0,      // days from today (changes the moon phase)
  cloudLow: 10,      // %
  cloudMid: 5,       // %
  cloudHigh: 10,     // %
  precip: 'none',
  intensity: 0.5,    // 0–1 strength of the chosen precipitation
  windKmh: 8,
  gustKmh: 12,
  windDir: 270,      // degrees the wind blows FROM (270 = from the west)
  visibilityKm: 24,
  humidity: 45,      // %
})

/** One-tap scenarios. Each is a partial state merged over the defaults. */
export const SIM_PRESETS = [
  { id: 'clear', label: 'Clear', state: { cloudLow: 5, cloudMid: 0, cloudHigh: 10, precip: 'none', windKmh: 6, gustKmh: 9, visibilityKm: 24, humidity: 40 } },
  { id: 'cirrus', label: 'Cirrus', state: { cloudLow: 0, cloudMid: 5, cloudHigh: 85, precip: 'none', windKmh: 10, gustKmh: 14, visibilityKm: 24, humidity: 40 } },
  { id: 'partly', label: 'Partly cloudy', state: { cloudLow: 35, cloudMid: 50, cloudHigh: 40, precip: 'none', windKmh: 12, gustKmh: 18, visibilityKm: 20, humidity: 55 } },
  { id: 'overcast', label: 'Overcast', state: { cloudLow: 90, cloudMid: 80, cloudHigh: 70, precip: 'none', windKmh: 10, gustKmh: 15, visibilityKm: 12, humidity: 80 } },
  { id: 'drizzle', label: 'Drizzle', state: { cloudLow: 100, cloudMid: 80, cloudHigh: 60, precip: 'drizzle', intensity: 0.3, windKmh: 6, gustKmh: 9, visibilityKm: 8, humidity: 90 } },
  { id: 'rain', label: 'Rain', state: { cloudLow: 100, cloudMid: 85, cloudHigh: 70, precip: 'rain', intensity: 0.5, windKmh: 12, gustKmh: 20, visibilityKm: 6, humidity: 92 } },
  { id: 'downpour', label: 'Downpour', state: { cloudLow: 100, cloudMid: 100, cloudHigh: 90, precip: 'rain', intensity: 0.95, windKmh: 35, gustKmh: 55, visibilityKm: 3, humidity: 96 } },
  { id: 'storm', label: 'Storm', state: { cloudLow: 100, cloudMid: 100, cloudHigh: 90, precip: 'thunderstorm', intensity: 0.7, windKmh: 28, gustKmh: 50, visibilityKm: 4, humidity: 95 } },
  { id: 'snow', label: 'Snow', state: { cloudLow: 100, cloudMid: 90, cloudHigh: 70, precip: 'snow', intensity: 0.5, windKmh: 6, gustKmh: 10, visibilityKm: 3, humidity: 92 } },
  { id: 'haze', label: 'Haze', state: { cloudLow: 0, cloudMid: 0, cloudHigh: 10, precip: 'none', windKmh: 3, gustKmh: 5, visibilityKm: 2.5, humidity: 70 } },
]

/** Times of day shortcuts (Patan local hours; approximate for early December). */
export const SIM_TIMES = [
  { label: 'Dawn', hour: 6.7 },
  { label: 'Noon', hour: 12 },
  { label: 'Golden', hour: 16.4 },
  { label: 'Sunset', hour: 17.2 },
  { label: 'Night', hour: 21 },
]

/**
 * WMO weather code for a precipitation type and strength, matching the codes
 * Open-Meteo reports so the sky model reads the simulation exactly like real data.
 */
export function weatherCodeFor(precip, intensity) {
  const i = clamp(intensity, 0, 1)
  const pick = (a, b, c, t1 = 0.34, t2 = 0.67) => (i < t1 ? a : i < t2 ? b : c)
  switch (precip) {
    case 'drizzle': return pick(51, 53, 55)
    case 'rain': return pick(61, 63, 65)
    case 'showers': return pick(80, 81, 82)
    case 'thunderstorm': return pick(95, 96, 99, 0.5, 0.85)
    case 'snow': return pick(71, 73, 75)
    default: return 0
  }
}

/** Fake "now" in Patan local time: today (in Patan) + dayOffset days, at `hour`. */
export function simDate(state, realNow = Date.now()) {
  const patanNow = new Date(realNow + PATAN_UTC_OFFSET_H * 3600e3)
  const midnightUtc = Date.UTC(
    patanNow.getUTCFullYear(),
    patanNow.getUTCMonth(),
    patanNow.getUTCDate() + (state.dayOffset || 0),
  )
  return new Date(midnightUtc + (state.hour || 0) * 3600e3 - PATAN_UTC_OFFSET_H * 3600e3)
}

/** "6:45 pm"-style label for an hour in 0–24. */
export function formatHour(hour) {
  const h = ((Math.round(hour * 60) % 1440) + 1440) % 1440
  const hh = Math.floor(h / 60)
  const mm = String(h % 60).padStart(2, '0')
  const h12 = hh % 12 === 0 ? 12 : hh % 12
  return `${h12}:${mm} ${hh < 12 ? 'am' : 'pm'}`
}

/** Name for a moon phase in 0..1 (0 = new, 0.5 = full). */
export function moonPhaseName(phase) {
  if (phase < 0.03 || phase >= 0.97) return 'New moon'
  if (phase < 0.22) return 'Waxing crescent'
  if (phase < 0.28) return 'First quarter'
  if (phase < 0.47) return 'Waxing gibbous'
  if (phase < 0.53) return 'Full moon'
  if (phase < 0.72) return 'Waning gibbous'
  if (phase < 0.78) return 'Last quarter'
  return 'Waning crescent'
}

/** Current hour (0–24, fractional) in Patan local time. */
export function patanHourNow(realNow = Date.now()) {
  return (((realNow / 3600e3 + PATAN_UTC_OFFSET_H) % 24) + 24) % 24
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
/** Compass label for a bearing in degrees ("270° W"). */
export function compassLabel(deg) {
  const d = ((deg % 360) + 360) % 360
  return `${Math.round(d)}° ${COMPASS[Math.round(d / 22.5) % 16]}`
}

/**
 * Slider state → { weather, date, audioToneFactor }.
 * `weather` has the same field names/units as the /api/weather response.
 */
export function buildSim(state, realNow = Date.now()) {
  const s = { ...SIM_DEFAULTS, ...state }
  const low = clamp(s.cloudLow, 0, 100) / 100
  const mid = clamp(s.cloudMid, 0, 100) / 100
  const high = clamp(s.cloudHigh, 0, 100) / 100
  const total = 1 - (1 - low) * (1 - mid) * (1 - high)

  const i = clamp(s.intensity, 0, 1)
  const type = s.precip
  const raining = type === 'drizzle' || type === 'rain' || type === 'showers' || type === 'thunderstorm'
  const snowing = type === 'snow'
  let precipMm = 0
  if (type === 'drizzle') precipMm = 0.05 + i * 0.8
  else if (raining) precipMm = 0.1 + i * i * 14
  const snowfallCm = snowing ? 0.1 + i * 3 : 0

  const wind = clamp(s.windKmh, 0, 120)
  const date = simDate(s, realNow)
  const weather = {
    extended: true,
    simulated: true,
    observedAt: date.toISOString(),
    weatherCode: weatherCodeFor(type, i),
    temperatureC: snowing ? -1 : 16,
    humidityPct: clamp(s.humidity, 0, 100),
    pressureHpa: 1013,
    cloud: total,
    cloudLow: low,
    cloudMid: mid,
    cloudHigh: high,
    precipMm: precipMm + (snowing ? snowfallCm * 0.1 : 0),
    rainMm: raining ? precipMm : 0,
    showersMm: type === 'showers' ? precipMm : 0,
    snowfallCm,
    windKmh: wind,
    windDirDeg: ((s.windDir % 360) + 360) % 360,
    gustKmh: Math.max(wind, clamp(s.gustKmh, 0, 160)),
    visibilityM: clamp(s.visibilityKm, 0.1, 40) * 1000,
    capeJkg: type === 'thunderstorm' ? 1500 : 0,
  }

  // Same rule the server uses for the ambience filter: rain 0.6, night 0.7, else 1.
  const night = isNightAt(date, PATAN.lat, PATAN.lon)
  const audioToneFactor = raining || snowing ? 0.6 : night ? 0.7 : 1.0

  return { weather, date, audioToneFactor }
}
