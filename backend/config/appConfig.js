/**
 * HeritageLens Backend — Application Configuration
 * -------------------------------------------------
 * This is the single source of truth for all app settings served via GET /api/config.
 * It mirrors the original js/config.js exactly — asset paths are now root-relative
 * so the frontend fetches them from the backend's /assets/* route.
 *
 * The weather endpoint is kept here for the backend weather proxy (routes/weather.js)
 * to read. The frontend never calls Open-Meteo directly — it calls /api/weather.
 */

export const APP_CONFIG = Object.freeze({
  /* ----------------------------------------------------------------- Assets */
  assets: {
    model: '/assets/models/krishna-mandir.glb',
    targets: '/assets/targets/targets.mind',
    ambientAudio: '/assets/audio/temple-ambience.mp3',
    thunderAudio: '/assets/audio/thunder.mp3',
    rainAudio: '/assets/audio/rain.mp3',
    nightAudio: '/assets/audio/night.mp3',
    walkAudio: '/assets/audio/walk.mp3',
  },

  /* --------------------------------------------------------------- Quality */
  quality: {
    tier: 'auto',
    preset: 'balanced',
    maxPixelRatio: { low: 1.0, mid: 1.4, high: 1.75 },
    minPixelRatio: { low: 0.65, mid: 0.75, high: 0.9 },
    dynamicResolution: true,
    targetFps: 50,
    cloudOctaves:    { low: 2, mid: 3, high: 4 },
    minCloudOctaves: { low: 1, mid: 1, high: 1 },
    rainCount: { low: 450, mid: 1100, high: 1800 },
    skySegments:    { low: [16, 10], mid: [24, 16], high: [24, 16] },
    groundSegments: { low: 32, mid: 48, high: 48 },
    maxTrack: { low: 1, mid: 1, high: 1 },
    cameraResolution: { low: 0, mid: 0, high: 0 },
    debugHud: false,
  },

  /* ------------------------------------------------------------ Temple model */
  model: {
    targetSize: 0.5,
    uprightRotation: { x: 90, y: -90, z: 0 },
    liftOffMarker: 0,
    proximityZoom: 0.6,
    proximityZoomRange: [0.7, 2.2],
    zoomResponse: 0.14,
  },

  /* ------------------------------------------------------------- Tracking */
  tracking: {
    holdStillDeadband: 0.022,
    holdStillAngleDeg: 1.6,
    followGain: 20.0,
    maxSmoothing: 0.55,
    filterMinCF: 0.0009,
    filterBeta: 0.004,
    warmupTolerance: 5,
    missTolerance: 5,
  },

  /* --------------------------------------------------------------- The rig */
  rig: {
    useMarkerOffsets: false,
  },

  /* --------------------------------------------------------- The marker rig */
  markers: [
    { index: 0, name: 'front', offset: { position: { x: 0.0, y: 0.0, z: 0.55 }, rotation: { x: 0, y: 0, z: 0 } } },
    { index: 1, name: 'right', offset: { position: { x: 0.55, y: 0.0, z: 0.0 }, rotation: { x: 0, y: 90, z: 0 } } },
    { index: 2, name: 'back',  offset: { position: { x: 0.0, y: 0.0, z: -0.55 }, rotation: { x: 0, y: 180, z: 0 } } },
    { index: 3, name: 'left',  offset: { position: { x: -0.55, y: 0.0, z: 0.0 }, rotation: { x: 0, y: -90, z: 0 } } },
  ],

  /* ---------------------------------------------------------- Environment */
  environment: {
    mode: 'day-rain',
    day: {
      skyZenith: '#1372c6',
      skyHorizon: '#80caf8',
      lightColor: '#fff7e6',
      sunBrightness: 1.2,
      cloudColor: '#ffffff',
      cloudShadowColor: '#829db9',
      cloudCoverage: 0.66,
      cloudScale: 1.8,
      cloudSharp: 0.23,
      cloudShadow: 0.45,
      horizonFadeStart: 0.8,
      horizonFadeEnd: 0.02,
      groundColor: '#a8946e',
      groundGrout: '#7c6b4f',
      groundHazeStart: 0.90,
      groundHazeEnd: 0.99,
      starIntensity: 0.0,
      lightDir: [0.1, 0.45, -0.6],
      ambientIntensity: 0.7,
      ambientColor: '#ffffff',
      lightIntensity: 1.4,
      exposure: 0.5,
    },
    dawn: {
      skyZenith: '#142a4f',
      skyHorizon: '#d66b2d',
      lightColor: '#ffda9e',
      sunBrightness: 0.85,
      cloudColor: '#e6a35c',
      cloudShadowColor: '#1d273c',
      cloudCoverage: 0.58,
      cloudScale: 1.6,
      cloudSharp: 0.20,
      cloudShadow: 0.65,
      horizonFadeStart: 0.85,
      horizonFadeEnd: 0.02,
      groundColor: '#6e4c35',
      groundGrout: '#3c2417',
      groundHazeStart: 0.90,
      groundHazeEnd: 0.99,
      starIntensity: 0.0,
      lightDir: [-1.0, -0.01, 0.0],
      ambientIntensity: 0.55,
      ambientColor: '#d66b2d',
      lightIntensity: 1.4,
      exposure: 0.92,
    },
    night: {
      skyZenith: '#111843',
      skyHorizon: '#283e6c',
      lightColor: '#d8e2ff',
      cloudColor: '#3b445d',
      cloudCoverage: 0.2,
      groundColor: '#67656e',
      groundGrout: '#4b4560',
      starIntensity: 1,
      starDensity: 1,
      moonIntensity: 1.0,
      moonDir: [-1.0, -0.1, 0.0],
      moonColor: '#f6e4bd',
      moonRadius: 0.1,
      moonGlow: 0.4,
      lightDir: [0.35, 0.75, -0.25],
      ambientIntensity: 0.35,
      ambientColor: '#4a5677',
      lightIntensity: 0.45,
      exposure: 0.65,
    },
    skyRadiusFactor: 30,
    groundRadiusFactor: 10,
    rain: {
      count: 3200,
      color: '#b4c4d4',
      opacity: 0.42,
      speed: 1.3,
      lightning: true,
      strikeInterval: [2, 7],
      thunder: true,
    },
  },

  /* --------------------------------------------------------- Spatial audio */
  audio: {
    refDistance: 1000,
    maxDistance: 3000,
    rolloffFactor: 1.0,
    masterGain: 0.9,
    fullVolDistance: 1000,
    silenceDistance: 3000,
    rainBaseVolume: 0.9,
    nightBaseVolume: 0.8,
    walkBaseVolume: 0.75,
    debugDistance: false,
  },

  /* ------------------------------------------------------------ Weather API */
  weather: {
    latitude: 27.6744,
    longitude: 85.3249,
    endpoint: 'https://api.open-meteo.com/v1/forecast',
    refreshMs: 10 * 60 * 1000,
  },
});
