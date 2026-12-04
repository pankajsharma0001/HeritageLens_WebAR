/**
 * HeritageLens Backend — Virtual Tour Route
 * ------------------------------------------
 * GET /api/tour
 *
 * Returns the Virtual Tour configuration (`tourConfig`) alongside the shared
 * application config (`appConfig`) so the frontend Virtual Tour is driven
 * directly by the backend.
 */

import express from 'express'
import { TOUR_CONFIG } from '../config/tourConfig.js'
import { versionAssetUrl } from '../middleware/staticAssets.js'
import { getVersionedAppConfig } from './config.js'

const router = express.Router()

function getVersionedTourConfig() {
  return {
    ...TOUR_CONFIG,
    life: {
      ...TOUR_CONFIG.life,
      pigeons: {
        ...TOUR_CONFIG.life.pigeons,
        model: versionAssetUrl(TOUR_CONFIG.life.pigeons.model),
      },
    },
    surroundings: {
      ...TOUR_CONFIG.surroundings,
      model: versionAssetUrl(TOUR_CONFIG.surroundings.model),
    },
  }
}

router.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.json({
    tourConfig: getVersionedTourConfig(),
    appConfig: getVersionedAppConfig(),
  })
})

export default router
