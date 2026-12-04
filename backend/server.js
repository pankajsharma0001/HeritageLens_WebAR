/**
 * HeritageLens — Express HTTPS Backend Server
 * --------------------------------------------
 * Replaces the original zero-dependency static server with a proper
 * Express API server.  Keeps the same behaviour the original provided
 * (HTTPS, self-signed cert, LAN network logging) and adds:
 *
 *   GET  /api/weather   → Open-Meteo proxy with 10-minute cache
 *   GET  /api/config    → Full app config as JSON
 *   GET  /assets/*      → Binary assets (.glb, .mind, .mp3) with MIME + 24h cache
 *   GET  /*             → SPA catch-all (serves frontend/dist/index.html in prod)
 *                          In development the frontend is served by Vite's own
 *                          dev server (port 5173) which proxies /api and /assets
 *                          here — so the catch-all is a no-op during dev.
 *
 * Usage
 * -----
 *   node server.js            → https://localhost:5174  (and https://<LAN-IP>:5174)
 *
 * The phone shows a one-time "not private" warning (self-signed cert) —
 * tap Advanced → Proceed.  For warning-free certs, use mkcert or ngrok.
 *
 * Environment variables
 * ---------------------
 *   PORT          Override the default port (default: 5174)
 *   NODE_ENV      Set to 'production' to enable the SPA catch-all
 */

import { createServer }    from 'node:https';
import { networkInterfaces } from 'node:os';
import { fileURLToPath }   from 'node:url';
import { dirname, resolve } from 'node:path';
import { existsSync }      from 'node:fs';

import express from 'express';
import cors    from 'cors';
import selfsigned from 'selfsigned';

import weatherRouter           from './routes/weather.js';
import configRouter            from './routes/config.js';
import tourRouter              from './routes/tour.js';
import guideRouter             from './routes/guide.js';
import { staticAssetsMiddleware } from './middleware/staticAssets.js';

/* ------------------------------------------------------------------ paths */
const __dirname   = dirname(fileURLToPath(import.meta.url));
const PORT        = process.env.PORT ? Number(process.env.PORT) : 5174;
const IS_PROD     = process.env.NODE_ENV === 'production';
const FRONTEND_DIST = resolve(__dirname, '../frontend/dist');

/* ------------------------------------------------------------------ cert  */
// Generate an in-memory self-signed cert — nothing written to disk,
// regenerated on every start (identical behaviour to the original server.js).
const pems = selfsigned.generate(
  [{ name: 'commonName', value: 'localhost' }],
  { days: 365, keySize: 2048, algorithm: 'sha256' },
);

/* ---------------------------------------------------------------- express  */
const app = express();

// ── CORS ────────────────────────────────────────────────────────────────────
// In development the Vite dev server (port 5173) proxies /api and /assets to
// this server, so CORS would normally not be needed. We add it anyway so the
// API works when hit directly from curl, Postman, or a different origin.
app.use(cors({
  origin: '*',                  // tighten to your prod domain when deploying
  methods: ['GET', 'POST', 'HEAD', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Accept'],
}));

// ── Body parsing (future POST routes) ───────────────────────────────────────
app.use(express.json());

// ── Static binary assets (/assets/*) ────────────────────────────────────────
// Registered BEFORE api routes so a malformed /assets/... URL never
// accidentally hits the API router.
app.use('/assets', staticAssetsMiddleware());

// ── API routes ───────────────────────────────────────────────────────────────
app.use('/api/weather', weatherRouter);
app.use('/api/config',  configRouter);
app.use('/api/tour',    tourRouter);
app.use('/api/guide',   guideRouter);

// ── API 404 guard ────────────────────────────────────────────────────────────
// Any /api/* path that didn't match a route returns JSON, not the SPA HTML.
app.use('/api', (req, res) => {
  res.status(404).json({ error: `Unknown API endpoint: ${req.path}` });
});

// ── SPA catch-all (production only) ─────────────────────────────────────────
// In production, after `npm run build` in the frontend, copy dist/ to
// ../frontend/dist/ and this serves index.html for every non-asset,
// non-api route — enabling client-side routing.
if (IS_PROD && existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST, { maxAge: 0 }));
  app.get('*', (req, res) => {
    res.sendFile(resolve(FRONTEND_DIST, 'index.html'));
  });
} else if (IS_PROD) {
  console.warn(
    '[server] NODE_ENV=production but frontend/dist not found. ' +
    'Run `npm run build` in the frontend folder first.',
  );
}

// ── Dev info ─────────────────────────────────────────────────────────────────
if (!IS_PROD) {
  app.get('/', (req, res) => {
    res.json({
      status: 'HeritageLens backend running',
      mode: 'development',
      endpoints: {
        weather: '/api/weather',
        config:  '/api/config',
        assets:  '/assets/<path>',
      },
      note: 'Start the Vite frontend dev server (port 5173) to serve the UI.',
    });
  });
}

/* ----------------------------------------------------------------- server  */
const httpsServer = createServer(
  { key: pems.private, cert: pems.cert },
  app,
);

httpsServer.listen(PORT, '0.0.0.0', () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => n.address);

  console.log('\n  HeritageLens backend (Express HTTPS, self-signed)\n');
  console.log(`  ➜  Local:    https://localhost:${PORT}`);
  for (const ip of lan) console.log(`  ➜  Network:  https://${ip}:${PORT}`);
  console.log('\n  API endpoints:');
  console.log(`       GET https://localhost:${PORT}/api/weather`);
  console.log(`       GET https://localhost:${PORT}/api/config`);
  console.log(`       GET https://localhost:${PORT}/assets/<path>`);
  if (!IS_PROD) {
    console.log('\n  Start the Vite frontend dev server separately:');
    console.log('       cd ../frontend && npm run dev\n');
  }
});

// Graceful shutdown on Ctrl+C / SIGTERM.
function shutdown(signal) {
  console.log(`\n  [server] ${signal} received — shutting down gracefully.`);
  httpsServer.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000);
}
process.on('SIGINT',  () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
