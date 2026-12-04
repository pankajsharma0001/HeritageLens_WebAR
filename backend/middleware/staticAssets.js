/**
 * HeritageLens Backend — Static Assets Middleware
 * ------------------------------------------------
 * Serves everything under /assets/* (3D models, MindAR target files, audio)
 * with proper MIME types, automatic gzip compression for large compressible
 * binaries (.glb, .gltf, .mind, .wasm), ETag revalidation, and environment-
 * aware caching.
 */

import { resolve, dirname, extname } from 'node:path';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ASSETS_ROOT = resolve(__dirname, '../assets');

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

const COMPRESSIBLE_EXTS = new Set(['.glb', '.gltf', '.mind', '.bin', '.wasm']);
// In-memory cache of gzipped binaries keyed by filePath → { mtimeMs, etag, buf }
const gzipCache = new Map();

/**
 * Build the static middleware with transparent gzip compression for 3D assets.
 */
export function staticAssetsMiddleware() {
  const isProd = process.env.NODE_ENV === 'production';

  const staticHandler = express.static(ASSETS_ROOT, {
    maxAge: isProd ? '24h' : 0,
    immutable: false,
    etag: true,
    lastModified: true,
    setHeaders(res, filePath) {
      const ext = extname(filePath).toLowerCase();
      if (EXTRA_MIME[ext]) {
        res.setHeader('Content-Type', EXTRA_MIME[ext]);
      }
      res.setHeader('Access-Control-Allow-Origin', '*');
    },
  });

  return function compressedAssetsMiddleware(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return staticHandler(req, res, next);
    }

    const cleanRel = decodeURIComponent((req.path || '').replace(/^\/+/, ''));
    const ext = extname(cleanRel).toLowerCase();
    const acceptsGzip = /\bgzip\b/i.test(req.headers['accept-encoding'] || '');

    if (!acceptsGzip || !COMPRESSIBLE_EXTS.has(ext)) {
      return staticHandler(req, res, next);
    }

    const fullPath = resolve(ASSETS_ROOT, cleanRel);
    // Prevent directory traversal outside ASSETS_ROOT
    if (!fullPath.startsWith(ASSETS_ROOT)) {
      return res.status(403).end();
    }

    try {
      const stat = statSync(fullPath);
      if (!stat.isFile()) return staticHandler(req, res, next);

      let entry = gzipCache.get(fullPath);
      if (!entry || entry.mtimeMs !== stat.mtimeMs) {
        const raw = readFileSync(fullPath);
        const gz = gzipSync(raw, { level: 6 });
        const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}-gz"`;
        entry = { mtimeMs: stat.mtimeMs, etag, buf: gz };
        gzipCache.set(fullPath, entry);
      }

      res.setHeader('Content-Type', EXTRA_MIME[ext] || 'application/octet-stream');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('ETag', entry.etag);
      res.setHeader('Cache-Control', isProd ? 'public, max-age=86400' : 'public, max-age=0');
      res.setHeader('Access-Control-Allow-Origin', '*');

      if (req.headers['if-none-match'] === entry.etag) {
        return res.status(304).end();
      }

      res.setHeader('Content-Length', entry.buf.length);
      if (req.method === 'HEAD') return res.status(200).end();
      return res.status(200).end(entry.buf);
    } catch {
      return staticHandler(req, res, next);
    }
  };
}

/**
 * Append `?v=<mtimeMs>` to any `/assets/...` path that exists on disk so
 * browsers automatically fetch updated assets without needing a hard refresh.
 */
export function versionAssetUrl(urlPath) {
  if (typeof urlPath !== 'string' || !urlPath.startsWith('/assets/')) return urlPath;
  const rel = urlPath.slice('/assets/'.length).split('?')[0];
  try {
    const { mtimeMs } = statSync(resolve(ASSETS_ROOT, rel));
    return `${urlPath.split('?')[0]}?v=${Math.trunc(mtimeMs)}`;
  } catch {
    return urlPath;
  }
}

export { ASSETS_ROOT };
