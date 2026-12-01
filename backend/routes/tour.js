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
import { APP_CONFIG } from '../config/appConfig.js'
import { TOUR_CONFIG } from '../config/tourConfig.js'

const router = express.Router()

router.get('/', (req, res) => {
  res.json({
    tourConfig: TOUR_CONFIG,
    appConfig: APP_CONFIG,
  })
})

export default router
