#!/usr/bin/env node
/**
 * HeritageLens — Static GitHub Pages Packager
 * -------------------------------------------
 * Runs right after `vite build` (with VITE_BASE & VITE_STATIC_MODE=true) to
 * populate `frontend/dist/` with:
 *   1. `static-api/config.json` & `static-api/tour.json` (from backend/config/)
 *   2. `assets/` (all 3D models, targets.mind, pigeon audio, Patan photos, textures)
 *   3. `guide.html` (standalone visual team guide)
 *   4. `404.html` SPA redirector + `.nojekyll` (so deep links & QR scans work)
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { APP_CONFIG } from '../backend/config/appConfig.js'
import { TOUR_CONFIG } from '../backend/config/tourConfig.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DIST = path.join(ROOT, 'frontend', 'dist')
const ASSETS_SRC = path.join(ROOT, 'backend', 'assets')
const ASSETS_DST = path.join(DIST, 'assets')
const STATIC_API = path.join(DIST, 'static-api')

if (!fs.existsSync(DIST)) {
  throw new Error(`Build output not found at ${DIST}. Run "cd frontend && npm run build" first.`)
}

// 1. Export static JSON configs directly from backend single source of truth
fs.mkdirSync(STATIC_API, { recursive: true })
fs.writeFileSync(
  path.join(STATIC_API, 'config.json'),
  JSON.stringify(APP_CONFIG, null, 2),
)
fs.writeFileSync(
  path.join(STATIC_API, 'tour.json'),
  JSON.stringify({ tourConfig: TOUR_CONFIG, appConfig: APP_CONFIG }, null, 2),
)

// 2. Copy backend/assets/ -> frontend/dist/assets/
fs.cpSync(ASSETS_SRC, ASSETS_DST, { recursive: true })

// 3. Copy interactive visual team guide if present
const guideSrc = path.join(ROOT, 'docs', 'HeritageLens_Team_Guide.html')
if (fs.existsSync(guideSrc)) {
  fs.copyFileSync(guideSrc, path.join(DIST, 'guide.html'))
}

// 4. Write .nojekyll so GitHub Pages never ignores underscore/asset folders
fs.writeFileSync(path.join(DIST, '.nojekyll'), '')

// 5. Write SPA 404.html redirector (preserves deep links & query strings like ?eval=1)
const base = (process.env.VITE_BASE || '/HeritageLens_WebAR/').replace(/\/?$/, '/')
const redirectHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>HeritageLens</title>
  <script>
    (function () {
      var base = ${JSON.stringify(base)};
      var path = window.location.pathname;
      var rel = path.indexOf(base) === 0 ? path.slice(base.length - 1) : path;
      var q = window.location.search ? window.location.search.slice(1) : '';
      var url = base + '?p=' + encodeURIComponent(rel) + (q ? '&q=' + encodeURIComponent(q) : '') + window.location.hash;
      window.location.replace(url);
    })();
  </script>
</head>
<body></body>
</html>
`
fs.writeFileSync(path.join(DIST, '404.html'), redirectHtml)

console.log(`[gh-pages] Packaged static site cleanly into ${DIST} (base=${base})`)
