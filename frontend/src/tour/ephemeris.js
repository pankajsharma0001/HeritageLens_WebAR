/**
 * HeritageLens — Astronomical Solar & Lunar Ephemeris (Patan Durbar Square)
 * =========================================================================
 * Computes real-time Sun and Moon altitude/azimuth for Patan Durbar Square
 * (27.6727° N, 85.3253° E) from the current UTC timestamp using compact
 * USNO / Meeus equations, and converts them to Three.js world-space direction
 * vectors (where +X = East, +Y = Up, -Z = North).
 */

const DEG = Math.PI / 180
const PATAN_LAT = 27.6727
const PATAN_LON = 85.3253

function toJulianDaysSinceJ2000(date) {
  return date.getTime() / 86400000 - 10957.5
}

function altAzToWorldDir(altRad, azRad) {
  // Azimuth measured clockwise from North (0 = North/-Z, 90° = East/+X, 180° = South/+Z)
  const cosAlt = Math.cos(altRad)
  const x = cosAlt * Math.sin(azRad)
  const y = Math.sin(altRad)
  const z = -cosAlt * Math.cos(azRad)
  return [x, y, z]
}

/**
 * Compute live Sun & Moon world directions + sky phase for Patan Durbar Square.
 * @param {Date} [date]
 */
export function computePatanSkyEphemeris(date = new Date()) {
  const d = toJulianDaysSinceJ2000(date)
  const lat = PATAN_LAT * DEG
  const obliquity = (23.4393 - 0.0000004 * d) * DEG

  // ── Solar position (USNO low-precision, accurate to ~0.01°) ──
  const g = ((357.529 + 0.98560028 * d) % 360) * DEG // mean anomaly
  const q = (280.459 + 0.98564736 * d) % 360         // mean longitude
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * DEG

  const sinL = Math.sin(L)
  const cosL = Math.cos(L)
  const sunRa = Math.atan2(Math.cos(obliquity) * sinL, cosL)
  const sunDec = Math.asin(Math.sin(obliquity) * sinL)

  // Local Sidereal Time
  const gmstDeg = (280.46061837 + 360.98564736629 * d) % 360
  const lst = ((gmstDeg + PATAN_LON) % 360) * DEG

  const sunHa = lst - sunRa
  const sunAlt = Math.asin(
    Math.sin(lat) * Math.sin(sunDec) + Math.cos(lat) * Math.cos(sunDec) * Math.cos(sunHa),
  )
  const sunAz = Math.atan2(
    -Math.sin(sunHa),
    Math.tan(sunDec) * Math.cos(lat) - Math.sin(lat) * Math.cos(sunHa),
  )

  // ── Approximate Lunar position (accurate to ~1° for sky disc placement) ──
  const moonL = ((218.316 + 13.176396 * d) % 360) * DEG
  const moonM = ((134.963 + 13.064993 * d) % 360) * DEG
  const moonF = ((93.272 + 13.229350 * d) % 360) * DEG
  const mLon = moonL + 6.289 * DEG * Math.sin(moonM)
  const mLat = 5.128 * DEG * Math.sin(moonF)

  const moonRa = Math.atan2(
    Math.sin(mLon) * Math.cos(obliquity) - Math.tan(mLat) * Math.sin(obliquity),
    Math.cos(mLon),
  )
  const moonDec = Math.asin(
    Math.sin(mLat) * Math.cos(obliquity) + Math.cos(mLat) * Math.sin(obliquity) * Math.sin(mLon),
  )
  const moonHa = lst - moonRa
  const moonAlt = Math.asin(
    Math.sin(lat) * Math.sin(moonDec) + Math.cos(lat) * Math.cos(moonDec) * Math.cos(moonHa),
  )
  const moonAz = Math.atan2(
    -Math.sin(moonHa),
    Math.tan(moonDec) * Math.cos(lat) - Math.sin(lat) * Math.cos(moonHa),
  )

  const sunAltDeg = sunAlt / DEG
  const phase = sunAltDeg > 7 ? 'day' : sunAltDeg >= -6 ? 'dawn' : 'night'

  const sunDir = altAzToWorldDir(Math.max(0.08, sunAlt), sunAz)
  // If moon is currently below Patan's horizon at night, keep a gentle moonrise fallback
  const moonDir = moonAlt > 0.05
    ? altAzToWorldDir(moonAlt, moonAz)
    : [0, 0.3, -1]

  return {
    phase,
    sunAltDeg: +sunAltDeg.toFixed(1),
    sunDir,
    moonAltDeg: +(moonAlt / DEG).toFixed(1),
    moonDir,
  }
}
