/**
 * HeritageLens Backend — Config Route
 * -------------------------------------
 * GET /api/config
 *
 * Serves the complete application configuration as JSON.
 * The frontend reads this once on startup so CONFIG is always in sync
 * with the backend — no need to change a hardcoded JS file on every tweak.
 *
 * The response is the APP_CONFIG object from config/appConfig.js, which
 * is an exact mirror of the original js/config.js. The only difference is
 * that asset paths are now root-relative (/assets/...) so the frontend
 * fetches them from Express's /assets/* static middleware.
 *
 * Cache-Control is intentionally 'no-store' so a deployed change to
 * appConfig.js is picked up on the next page load without a hard refresh.
 */

import express from 'express';
import { APP_CONFIG } from '../config/appConfig.js';
import { versionAssetUrl } from '../middleware/staticAssets.js';

const router = express.Router();

export function getVersionedAppConfig() {
  return {
    ...APP_CONFIG,
    assets: Object.fromEntries(
      Object.entries(APP_CONFIG.assets).map(([k, v]) => [k, versionAssetUrl(v)]),
    ),
  };
}

router.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(getVersionedAppConfig());
});

export default router;
