/**
 * Runtime Configuration Bridge for Virtual Tour
 * ---------------------------------------------
 * Populated from the Express backend (`GET /api/tour`) before `TourController`
 * initializes, so all tour modules read live backend-managed settings.
 */

export const CONFIG = {}
export const TOUR_CONFIG = {}

export function setTourRuntimeConfig({ appConfig, tourConfig }) {
  if (appConfig) {
    Object.keys(CONFIG).forEach((k) => delete CONFIG[k])
    Object.assign(CONFIG, structuredClone(appConfig))
  }
  if (tourConfig) {
    Object.keys(TOUR_CONFIG).forEach((k) => delete TOUR_CONFIG[k])
    Object.assign(TOUR_CONFIG, structuredClone(tourConfig))
  }
}
