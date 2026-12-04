/**
 * Persistent UI Preferences (localStorage)
 * ========================================
 * Safely reads/writes user settings so choices like Free Walk, Weather Mode,
 * Pari voice narration, and saved favorites persist automatically across reloads.
 */

const PREFIX = 'heritagelens.pref.'

function hasStorage() {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
  } catch {
    return false
  }
}

export function getPreference(key, fallback, allowedValues = null) {
  if (!hasStorage()) return fallback
  try {
    const raw = window.localStorage.getItem(PREFIX + key)
    if (raw === null) return fallback
    const parsed = JSON.parse(raw)
    if (allowedValues && !allowedValues.includes(parsed)) return fallback
    return parsed
  } catch {
    return fallback
  }
}

export function setPreference(key, value) {
  if (!hasStorage()) return
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // Ignore quota / private-mode storage errors
  }
}
