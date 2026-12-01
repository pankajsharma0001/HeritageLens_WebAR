/**
 * HeritageLens Backend — Static Assets Middleware
 * ------------------------------------------------
 * Serves everything under /assets/* (3D models, MindAR target files,
 * audio) with the correct MIME types and an aggressive 24-hour browser
 * cache — these large binaries don't change during a session and the
 * cache saves re-downloading an 82 MB GLB every reload.
 *
 * WHY A CUSTOM MIME MAP?
 *   Express's built-in serve-static knows common types, but .mind
 *   and .glb are not in its default list. We patch them in explicitly
 *   so the browser (and Three.js / MindAR) receive the right Content-Type
 *   and don't reject the files.
 *
 * The ASSETS_ROOT is resolved relative to this file so the middleware
 * works regardless of the working directory the server is started from.
 */

import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Assets live one directory up from middleware/ → backend/assets/
const ASSETS_ROOT = resolve(__dirname, '../assets');

/* ------------------------------------------------------------------
   Extended MIME type map for AR-specific formats that Express does
   not know out of the box.
------------------------------------------------------------------ */
const EXTRA_MIME = {
  '.glb':  'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.mind': 'application/octet-stream',
  '.bin':  'application/octet-stream',
  '.wasm': 'application/wasm',
  '.mp3':  'audio/mpeg',
  '.m4a':  'audio/mp4',
  '.wav':  'audio/wav',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
};

/**
 * Build the static middleware.
 * Called once in server.js:
 *   app.use('/assets', staticAssetsMiddleware());
 */
export function staticAssetsMiddleware() {
  const staticHandler = express.static(ASSETS_ROOT, {
    // 24-hour browser cache for heavy binary assets.
    maxAge: '24h',
    immutable: false,   // don't mark immutable — files can be replaced
    etag: true,
    lastModified: true,
    // Let Express set the MIME type; we patch it below for unknowns.
    setHeaders(res, filePath) {
      const ext = extname(filePath).toLowerCase();
      if (EXTRA_MIME[ext]) {
        res.setHeader('Content-Type', EXTRA_MIME[ext]);
      }
      // CORS: allow the frontend (different origin in dev) to fetch assets.
      res.setHeader('Access-Control-Allow-Origin', '*');
    },
  });

  return staticHandler;
}

export { ASSETS_ROOT };
