/**
 * HeritageLens — Live Sky Model
 * ------------------------------------------------------------------
 * Pure functions (no THREE.js, no DOM) that turn
 *     real weather (from /api/weather)  +  the real time  +  Patan's lat/lon
 * into a *continuous* sky preset — the same shape as the hand-tuned
 * `day` / `dawn` / `night` presets in appConfig.js, so the existing sky
 * shader, lights and ground can render it unchanged.
 *
 * What it adds over the old three-preset switch:
 *   • Real sun position   → smooth dawn, sunrise, golden hour, sunset, twilight
 *   • Real moon position  → correct rise/set, phase and brightness
 *   • Layered cloud data  → overcast greying, storm darkening, wet ground
 *   • Visibility/humidity → haze and mist
 *   • Direct radiation    → how strong the sunlight really is
 *   • Wind                → cloud drift speed/direction, rain slant, gustiness
 *   • Precipitation type  → drizzle / rain / downpour / snow look, thunder rate
 *
 * Shared by the WebAR controller and the Virtual Tour environment.
 */

const RAD = Math.PI / 180
const DAY_MS = 864e5
const J1970 = 2440588
const J2000 = 2451545
const OBLIQUITY = RAD * 23.4397

export const PATAN = Object.freeze({ lat: 27.6744, lon: 85.3249 })

/** Cloud drift (noise units / second) used by the fixed presets — matches the old time-based drift. */
export const DEFAULT_CLOUD_DRIFT = Object.freeze([0.003, 0.001, 0.002])
export const DEFAULT_CIRRUS_DRIFT = Object.freeze([0.005, 0.0, 0.003])

/* ------------------------------------------------------------------ utils */

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const clamp01 = (v) => clamp(v, 0, 1)
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (t) => {
  const x = clamp01(t)
  return x * x * (3 - 2 * x)
}
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

const HEX = /^#[0-9a-f]{6}$/i
const isHex = (s) => typeof s === 'string' && HEX.test(s)

function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function rgbToHex(r, g, b) {
  const c = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}
/** Blend two '#rrggbb' colours. */
export function mixHex(a, b, t) {
  const A = hexToRgb(a)
  const B = hexToRgb(b)
  const f = clamp01(t)
  return rgbToHex(lerp(A[0], B[0], f), lerp(A[1], B[1], f), lerp(A[2], B[2], f))
}
/** Multiply a '#rrggbb' colour's brightness. */
function scaleHex(h, k) {
  const c = hexToRgb(h)
  return rgbToHex(c[0] * k, c[1] * k, c[2] * k)
}

/* ------------------------------------------------- sun & moon (low-precision
   astronomical formulas, accurate to well under a degree — plenty for a sky) */

const toDays = (date) => date.valueOf() / DAY_MS - 0.5 + J1970 - J2000

const rightAscension = (l, b) =>
  Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l))
const declination = (l, b) =>
  Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l))
const siderealTime = (d, lw) => RAD * (280.16 + 360.9856235 * d) - lw
const altitudeOf = (H, phi, dec) =>
  Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H))
const azimuthOf = (H, phi, dec) =>
  Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi))

function sunCoords(d) {
  const M = RAD * (357.5291 + 0.98560028 * d)
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M))
  const L = M + C + RAD * 102.9372 + Math.PI
  return { dec: declination(L, 0), ra: rightAscension(L, 0) }
}

function moonCoords(d) {
  const L = RAD * (218.316 + 13.176396 * d)
  const M = RAD * (134.963 + 13.064993 * d)
  const F = RAD * (93.272 + 13.22935 * d)
  const l = L + RAD * 6.289 * Math.sin(M)
  const b = RAD * 5.128 * Math.sin(F)
  return { ra: rightAscension(l, b), dec: declination(l, b), dist: 385001 - 20905 * Math.cos(M) }
}

/** Sun elevation above the horizon and azimuth (degrees, from north, clockwise). */
export function sunPosition(date = new Date(), lat = PATAN.lat, lon = PATAN.lon) {
  const d = toDays(date)
  const c = sunCoords(d)
  const H = siderealTime(d, RAD * -lon) - c.ra
  const phi = RAD * lat
  return {
    elevationDeg: altitudeOf(H, phi, c.dec) / RAD,
    // formulas give azimuth from south, westward → convert to from-north, clockwise
    azimuthDeg: (azimuthOf(H, phi, c.dec) / RAD + 180 + 360) % 360,
  }
}

/**
 * Moon elevation/azimuth plus phase.
 *   phase     0 = new, 0.25 = first quarter, 0.5 = full, 0.75 = last quarter
 *   fraction  illuminated fraction of the disc (0..1)
 *   phaseAngle  signed radians for the sky shader: 0 = full, ±π/2 = quarter,
 *               ±π = new; positive while waxing, negative while waning
 */
export function moonPosition(date = new Date(), lat = PATAN.lat, lon = PATAN.lon) {
  const d = toDays(date)
  const m = moonCoords(d)
  const H = siderealTime(d, RAD * -lon) - m.ra
  const phi = RAD * lat
  let h = altitudeOf(H, phi, m.dec)
  const hc = Math.max(h, 0)
  h += 0.0002967 / Math.tan(hc + 0.00312536 / (hc + 0.08901179)) // refraction

  const s = sunCoords(d)
  const SUN_DIST = 149598000
  const phiAng = Math.acos(
    Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra),
  )
  const inc = Math.atan2(SUN_DIST * Math.sin(phiAng), m.dist - SUN_DIST * Math.cos(phiAng))
  const angle = Math.atan2(
    Math.cos(s.dec) * Math.sin(s.ra - m.ra),
    Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra),
  )
  const waxing = angle < 0
  return {
    elevationDeg: h / RAD,
    azimuthDeg: (azimuthOf(H, phi, m.dec) / RAD + 180 + 360) % 360,
    fraction: (1 + Math.cos(inc)) / 2,
    phase: 0.5 + (0.5 * inc * (waxing ? -1 : 1)) / Math.PI,
    phaseAngle: waxing ? inc : -inc,
  }
}

/** Azimuth (from north, clockwise) + elevation → scene direction. North = −Z, East = +X, up = +Y. */
export function dirFromAzEl(azDeg, elDeg) {
  const az = azDeg * RAD
  const el = elDeg * RAD
  return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)]
}

/** True once the sun is far enough below the horizon that it is properly night. */
export function isNightAt(date = new Date(), lat = PATAN.lat, lon = PATAN.lon) {
  return sunPosition(date, lat, lon).elevationDeg < -3
}

/* -------------------------------------------------------- weather → facts */

const RAINY = new Set(['drizzle', 'rain', 'showers', 'thunderstorm'])

// Perceived intensity (0..1) for each WMO weather code, used as a floor so a
// "heavy rain" code never looks lighter than its label even if mm data is low.
const CODE_INTENSITY = {
  51: 0.12, 53: 0.2, 55: 0.3, 56: 0.15, 57: 0.3,
  61: 0.3, 63: 0.55, 65: 0.85, 66: 0.3, 67: 0.7,
  80: 0.35, 81: 0.65, 82: 0.95,
  95: 0.7, 96: 0.85, 99: 1.0,
}

const SNOW_INTENSITY = { 71: 0.25, 73: 0.5, 75: 0.85, 77: 0.3, 85: 0.4, 86: 0.8 }

function precipTypeOf(code, precipMm, snowCm) {
  if (code >= 95) return 'thunderstorm'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 80 && code <= 82) return 'showers'
  if (code >= 61 && code <= 67) return 'rain'
  if (code >= 51 && code <= 57) return 'drizzle'
  if (snowCm > 0) return 'snow'
  if (precipMm >= 0.2) return 'rain'
  return 'none'
}

/**
 * Turn the raw /api/weather JSON into the facts the sky needs. Tolerates the
 * old 4-field response (isDay / cloud / precip only) and null/missing values,
 * so a partly-failed upstream request still produces a sensible sky.
 */
export function describeWeather(raw) {
  const r = raw || {}
  const known = !!raw

  const cloudTotal = num(r.cloud) != null ? clamp01(r.cloud) : null
  const c = cloudTotal ?? 0
  const code = num(r.weatherCode) ?? 0
  const precipMm = num(r.precipMm) ?? 0
  const snowCm = num(r.snowfallCm) ?? 0

  let precipType = precipTypeOf(code, precipMm, snowCm)
  if (precipType === 'none' && num(r.weatherCode) == null && r.precip) precipType = 'rain' // old API shape
  const rainy = RAINY.has(precipType)

  let rainIntensity = 0
  if (rainy) {
    const byMm = clamp01(Math.log1p(precipMm) / Math.log1p(12))
    rainIntensity = Math.max(CODE_INTENSITY[code] ?? 0, byMm, num(r.weatherCode) == null ? 0.5 : 0.1)
  }

  const snowy = precipType === 'snow'
  let snowIntensity = 0
  if (snowy) {
    const byCm = clamp01(Math.log1p(snowCm) / Math.log1p(3))
    snowIntensity = Math.max(SNOW_INTENSITY[code] ?? 0, byCm, 0.15)
  }

  const vis = num(r.visibilityM)
  const rh = num(r.humidityPct)
  const fogCode = code === 45 || code === 48
  const haze = clamp01(
    Math.max(
      vis != null ? (20000 - vis) / 19000 : 0,
      rh != null ? ((rh - 85) / 15) * 0.35 : 0,
      fogCode ? 0.9 : 0,
    ),
  )

  return {
    known,
    isDay: r.isDay ?? null,
    code,
    cloudTotal,
    // true when the API gave real low/mid/high layers (false for the old 4-field response)
    layered: num(r.cloudLow) != null || num(r.cloudMid) != null || num(r.cloudHigh) != null,
    cloudLow: num(r.cloudLow) != null ? clamp01(r.cloudLow) : c,
    cloudMid: num(r.cloudMid) != null ? clamp01(r.cloudMid) : c,
    cloudHigh: num(r.cloudHigh) != null ? clamp01(r.cloudHigh) : c,
    precipType,
    rainy,
    rainIntensity,
    snowy,
    snowIntensity,
    precipVisible: rainy || snowy, // anything the precipitation layer should draw
    thunder: precipType === 'thunderstorm',
    haze,
    windKnown: num(r.windKmh) != null,
    windKmh: num(r.windKmh) ?? 0,
    windDirDeg: num(r.windDirDeg) ?? 0,
    gustKmh: num(r.gustKmh) ?? 0,
    tempC: num(r.temperatureC),
    pressureHpa: num(r.pressureHpa),
    directRadiation: num(r.directRadiationWm2),
  }
}

/* ------------------------------------------------------- preset arithmetic */

/**
 * Blend two presets. Numbers and '#hex' colours and numeric arrays are
 * interpolated; keys that exist in only one preset are carried over; anything
 * else (booleans, strings) switches at the half-way point.
 */
export function lerpPreset(a, b, t) {
  const out = {}
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})])
  for (const k of keys) {
    const av = a?.[k]
    const bv = b?.[k]
    if (av === undefined) out[k] = bv
    else if (bv === undefined) out[k] = av
    else if (typeof av === 'number' && typeof bv === 'number') out[k] = lerp(av, bv, t)
    else if (isHex(av) && isHex(bv)) out[k] = mixHex(av, bv, t)
    else if (
      Array.isArray(av) && Array.isArray(bv) && av.length === bv.length &&
      av.every((x) => typeof x === 'number') && bv.every((x) => typeof x === 'number')
    ) out[k] = av.map((x, i) => lerp(x, bv[i], t))
    else if (av && bv && typeof av === 'object' && typeof bv === 'object' && !Array.isArray(av)) {
      out[k] = lerpPreset(av, bv, t)
    } else out[k] = t < 0.5 ? av : bv
  }
  return out
}

/**
 * Ease from one preset to another over `ms`, calling onFrame(preset) each
 * animation frame. Returns a cancel function. Falls back to an instant jump
 * where requestAnimationFrame is unavailable.
 */
export function tweenPreset(from, to, ms, onFrame, onDone) {
  const hasRaf = typeof requestAnimationFrame === 'function'
  if (!hasRaf || !from || !(ms > 0)) {
    onFrame(to)
    if (onDone) onDone()
    return () => {}
  }
  let raf = 0
  let cancelled = false
  const t0 = performance.now()
  const step = (now) => {
    if (cancelled) return
    const t = Math.min(1, (now - t0) / ms)
    onFrame(t >= 1 ? to : lerpPreset(from, to, smooth(t)))
    if (t < 1) raf = requestAnimationFrame(step)
    else if (onDone) onDone()
  }
  raf = requestAnimationFrame(step)
  return () => {
    cancelled = true
    cancelAnimationFrame(raf)
  }
}

/* ------------------------------------------------------------ live preset */

/**
 * Build the sky for a given moment and weather.
 *
 * @param {object}  o
 * @param {object}  [o.weather]  raw /api/weather JSON (or null → clear-ish sky)
 * @param {Date}    [o.date]
 * @param {{day:object,dawn:object,night:object}} o.presets  hand-tuned anchors from config
 * @param {number}  [o.lat]
 * @param {number}  [o.lon]
 * @returns {object} a preset compatible with the existing sky/ground/light code,
 *   plus `live` metadata (sun/moon elevation, rain & storm flags, haze).
 */
export function buildLivePreset({ weather, date = new Date(), presets, lat = PATAN.lat, lon = PATAN.lon }) {
  const { day, dawn, night } = presets
  const w = describeWeather(weather)
  const sun = sunPosition(date, lat, lon)
  const moon = moonPosition(date, lat, lon)
  const el = sun.elevationDeg

  /* 1 — base palette from the sun's height: night → twilight/golden → day */
  // A blend of the orange `dawn` and blue `day` presets goes grey in the middle,
  // so a pale-gold "golden hour" anchor sits between them.
  const golden = {
    ...lerpPreset(dawn, day, 0.55),
    skyHorizon: '#ecc79c',
    cloudColor: '#fbe6cf',
  }
  let base
  if (el <= -12) base = night
  else if (el < 0) base = lerpPreset(night, dawn, smooth((el + 12) / 12))
  else if (el < 9) base = lerpPreset(dawn, golden, smooth(el / 9))
  else if (el < 22) base = lerpPreset(golden, day, smooth((el - 9) / 13))
  else base = day

  const daylight = smooth((el + 4) / 14)       // 0 at night … 1 by ~10° elevation
  const sunRamp = smooth((el + 14) / 12)       // sun glow fades out below the horizon

  /* 2 — how overcast / hazy / wet is it? */
  const cover = w.cloudTotal != null ? w.cloudTotal : (day.cloudCoverage ?? 0.5)
  // Thick low cloud darkens the sky far more than thin high cirrus.
  const overcast = clamp01(0.6 * w.cloudLow + 0.3 * w.cloudMid + 0.1 * w.cloudHigh)
  // Light, broken cloud should not desaturate the sky — greying starts past ~20% thick cloud.
  const grey = smooth((overcast - 0.2) / 0.8)
  const rainI = w.rainy ? w.rainIntensity : 0
  const wet = smooth(rainI * 1.6)
  const haze = w.haze

  const greyTone = mixHex('#1f2536', '#a5adb7', daylight)
  const hazeTone = mixHex('#3b4259', '#d4ccbd', daylight)

  /* 3 — how strong is the sunlight? Prefer measured radiation when we have it. */
  let sunStrength = 1 - 0.9 * grey
  if (w.directRadiation != null && el > 8) {
    const clearSky = 900 * Math.sin(el * RAD)
    sunStrength = lerp(sunStrength, clamp01(w.directRadiation / clearSky), 0.6)
  }
  sunStrength = clamp01(sunStrength * (1 - 0.5 * haze))

  /* 4 — apply the weather to the palette */
  const storm = 1 - 0.35 * rainI * daylight // storms darken the daytime sky/clouds
  let skyZenith = mixHex(base.skyZenith, scaleHex(greyTone, 0.9), 0.7 * grey)
  let skyHorizon = mixHex(base.skyHorizon, scaleHex(greyTone, 1.08), 0.65 * grey)
  skyZenith = mixHex(skyZenith, hazeTone, 0.25 * haze)
  skyHorizon = mixHex(skyHorizon, hazeTone, 0.6 * haze)
  skyZenith = scaleHex(skyZenith, storm)
  skyHorizon = scaleHex(skyHorizon, storm)

  const cloudColor = scaleHex(mixHex(base.cloudColor, greyTone, 0.85 * grey), storm)
  const cloudShadowColor = scaleHex(
    mixHex(base.cloudShadowColor ?? day.cloudShadowColor, scaleHex(greyTone, 0.6), grey),
    storm,
  )
  const lightColor = mixHex(base.lightColor, '#dfe4ea', 0.6 * grey)

  /* 5 — moon: visible only once the sun is down, and only while above the horizon */
  const nightFactor = 1 - smooth((el + 8) / 8)
  const moonUp = smooth((moon.elevationDeg + 1) / 7)
  const moonIntensity = nightFactor * moonUp * (1 - 0.85 * overcast)
  const moonLight = moonUp * moon.fraction // how much real moonlight there is

  /* 6 — stars: dark sky, no cloud, no haze */
  const starIntensity =
    smooth((-el - 3) / 12) * (1 - Math.pow(cover, 1.2) * 0.95) * (1 - 0.8 * haze)

  /* 7 — directions */
  const sunDir = dirFromAzEl(sun.azimuthDeg, el)
  const moonDir = dirFromAzEl(moon.azimuthDeg, moon.elevationDeg)
  // The temple's directional light follows the sun by day, the moon (or a dim
  // overhead fill) by night — never from below the ground.
  const fallbackDir = night.lightDir || [0.35, 0.75, -0.25]
  const nightDir = moon.elevationDeg > 5 ? moonDir : fallbackDir
  const blend = smooth((2 - el) / 6)
  const sd = [0, 1, 2].map((i) => lerp(sunDir[i], nightDir[i], blend))
  sd[1] = Math.max(sd[1], 0.08)
  const sceneLightDir = sd

  /* 8 — scene lights */
  const dayLight = lerp(dawn.lightIntensity ?? 1.4, day.lightIntensity ?? 1.4, smooth(el / 20))
  const nightLight = (night.lightIntensity ?? 0.45) * (0.45 + 0.55 * moonLight)
  const sunLightRamp = smooth((el + 3) / 6)    // direct light is on by the time the sun clears the horizon
  const lightIntensity = lerp(nightLight, dayLight * (0.2 + 0.8 * sunStrength), sunLightRamp)
  const ambientIntensity = (base.ambientIntensity ?? 0.5) * (1 + 0.25 * grey)
  const exposure = (base.exposure ?? 0.6) * (1 - 0.1 * grey)

  /* 9 — clouds: coverage from real cover, thicker/softer when overcast */
  // Layers: the main (low + mid) deck covers whatever either layer covers; thin high
  // cloud is drawn separately as drifting cirrus streaks. Without layer data, fall
  // back to total cover on the main deck only.
  const mainCover = w.layered ? 1 - (1 - w.cloudLow) * (1 - w.cloudMid) : cover
  // A 100% cover would make the deck a flat, featureless veil (every pixel past the
  // cloud threshold). Compress the top of the range so a full overcast still shows
  // the mottled, darker-and-lighter structure of a real cloud deck.
  const rawCover = clamp01(0.02 + mainCover)
  const cloudCoverage = rawCover > 0.84 ? 0.84 + (rawCover - 0.84) * 0.25 : rawCover
  const cirrusCoverage = w.layered ? clamp01(Math.pow(w.cloudHigh, 0.9)) : 0
  const cloudSharp = lerp(base.cloudSharp ?? 0.23, 0.6, grey)
  const cloudScale = lerp(base.cloudScale ?? 1.6, 1.2, grey)
  const cloudShadow = lerp(base.cloudShadow ?? 0.45, 0.8, grey)

  /* 10 — ground: darker when wet */
  const wetK = 1 - 0.4 * wet
  const groundColor = scaleHex(base.groundColor, wetK)
  const groundGrout = scaleHex(base.groundGrout, wetK)

  /* 11 — wind: clouds drift downwind (faster aloft, on a slightly different heading) */
  const effWind = w.windKmh * 0.7 + Math.max(w.gustKmh, w.windKmh) * 0.3
  const toAz = w.windDirDeg + 180 // wind direction is where it blows FROM
  const mv = dirFromAzEl(toAz, 0)
  const mvHigh = dirFromAzEl(toAz + 25, 0)
  const spLow = clamp(0.0025 + 0.0003 * effWind, 0.0025, 0.02)
  const spHigh = clamp(spLow * 1.8, 0.004, 0.035)
  // The noise field is sampled at (p + drift), so the pattern moves opposite to the drift.
  const cloudDriftVel = w.windKnown
    ? [-mv[0] * spLow, 0.001 + 0.00005 * effWind, -mv[2] * spLow]
    : [...DEFAULT_CLOUD_DRIFT]
  const cirrusDriftVel = w.windKnown
    ? [-mvHigh[0] * spHigh, 0, -mvHigh[2] * spHigh]
    : [...DEFAULT_CIRRUS_DRIFT]

  /* 12 — precipitation: drizzle → rain → downpour, or snow */
  const pI = w.precipVisible ? (w.snowy ? w.snowIntensity : w.rainIntensity) : 0
  const snow = w.snowy ? 1 : 0
  const slope = Math.min(0.6, effWind / 50) * (snow ? 0.6 : 1) // how far drops lean downwind
  const rainDensity = snow ? clamp(0.15 + 0.85 * pI, 0, 1) : clamp(0.1 + 0.9 * Math.pow(pI, 0.75), 0, 1)

  /* 13 — ground haze: mist swallows the paving closer in */
  const groundHazeStart = lerp(base.groundHazeStart ?? 0.9, 0.3, haze)
  const groundHazeEnd = lerp(base.groundHazeEnd ?? 0.99, 0.8, haze)

  const sunBrightness =
    // sunStrength^1.6: the disc stays clear in broken cloud, but vanishes behind thick overcast.
    lerp(dawn.sunBrightness ?? 0.85, day.sunBrightness ?? 1.2, smooth(el / 20)) * sunRamp * Math.pow(sunStrength, 1.6)

  return {
    ...base,
    skyZenith,
    skyHorizon,
    lightColor,
    sunBrightness,
    cloudColor,
    cloudShadowColor,
    cloudCoverage,
    cirrusCoverage,
    cloudDriftVel,
    cirrusDriftVel,
    cloudScale,
    cloudSharp,
    cloudShadow,
    groundColor,
    groundGrout,
    groundHazeStart,
    groundHazeEnd,
    rainDensity,
    rainOpacityScale: snow ? 1.6 : lerp(0.7, 1.35, pI),
    rainSpeedScale: snow ? 0.14 : lerp(0.6, 1.3, pI),
    rainLenScale: snow ? 0.16 : lerp(0.55, 1.25, pI),
    rainSlant: [mv[0] * slope, mv[2] * slope],
    snow,
    starIntensity: clamp01(starIntensity),
    starDensity: (night.starDensity ?? 1) * (1 - 0.7 * haze),
    moonIntensity: clamp01(moonIntensity),
    moonDir,
    moonColor: night.moonColor,
    moonRadius: night.moonRadius,
    moonGlow: (night.moonGlow ?? 0.4) * (0.15 + 0.85 * moon.fraction),
    moonPhase: moon.phaseAngle,
    lightDir: sunDir,
    sceneLightDir,
    lightIntensity,
    ambientIntensity,
    exposure,
    live: {
      sunElevationDeg: el,
      sunAzimuthDeg: sun.azimuthDeg,
      moonElevationDeg: moon.elevationDeg,
      moonPhase: moon.phase,
      moonFraction: moon.fraction,
      isNight: el < -3,
      overcast,
      haze,
      rainy: w.rainy,
      rainIntensity: rainI,
      precipType: w.precipType,
      thunder: w.thunder,
      snowy: w.snowy,
      precipVisible: w.precipVisible,
      precipIntensity: pI,
      // heavier storms flash more often (interval multiplier) …
      strikeScale: w.thunder ? lerp(1.4, 0.55, pI) : 1,
      // … and rain audio follows intensity (snow is nearly silent)
      rainAudioScale: snow ? 0.12 : lerp(0.35, 1, pI),
      windKmh: w.windKmh,
      windDirDeg: w.windDirDeg,
      weatherKnown: w.known,
    },
  }
}

/* ------------------------------------------------- precipitation → rain mesh */

/** Snapshot the rain material's configured look so live presets can scale it and fixed presets can restore it. */
export function snapshotRain(rainMesh, colorHex) {
  const u = rainMesh.material.uniforms
  return {
    opacity: u.opacity.value,
    fallSpeed: u.fallSpeed.value,
    dropLen: u.dropLen.value,
    colorHex,
    drops: rainMesh.geometry.getAttribute('position').count / 2,
  }
}

/**
 * Paint a preset's precipitation onto the rain LineSegments. Presets without the
 * live fields (the fixed day/dawn/night modes) restore the configured look.
 * Duck-typed against THREE objects so this module stays THREE-free.
 */
export function applyPrecipUniforms(rainMesh, base, p) {
  if (!rainMesh || !base) return
  const u = rainMesh.material.uniforms
  const dens = clamp01(p.rainDensity ?? 1)
  rainMesh.geometry.setDrawRange(0, Math.max(1, Math.floor(base.drops * dens)) * 2)
  u.opacity.value = Math.min(1, base.opacity * (p.rainOpacityScale ?? 1))
  u.fallSpeed.value = base.fallSpeed * (p.rainSpeedScale ?? 1)
  u.dropLen.value = base.dropLen * (p.rainLenScale ?? 1)
  const snow = clamp01(p.snow ?? 0)
  u.uSnow.value = snow
  const sl = p.rainSlant || [0, 0]
  u.wind.value.set(sl[0], sl[1])
  u.color.value.set(snow > 0 ? mixHex(base.colorHex, '#f4f7ff', snow) : base.colorHex)
}
