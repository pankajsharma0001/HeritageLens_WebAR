/**
 * HeritageLens — Virtual Tour: weather environment (matches the WebAR path)
 * ========================================================================
 * Gives the Virtual Tour the SAME sky / ground / rain / lightning / storm-audio
 * as the marker-AR path, so the tour's weather looks and sounds identical to
 * WebAR — day / dawn / night and the *-rain storms, procedural clouds, sun,
 * moon, twinkling stars, and thunder.
 *
 * WHY A TOUR-LOCAL COPY (not shared with ar-controller.js):
 *   The AR sky/ground/rain are built inline inside ar-controller.js `_loadTemple`
 *   and are tightly coupled to that file's quality governor and marker state.
 *   The user's hard requirement is that the tour must NOT touch or affect the
 *   WebAR path. So this module re-implements the SAME shaders/behaviour against
 *   the tour's own scene. It reads CONFIG.environment / CONFIG.quality / CONFIG.audio
 *   READ-ONLY (the single source of truth for the look), so both paths render the
 *   same weather while staying completely independent. If the shaders in
 *   ar-controller.js are ever tuned, mirror the change here.
 *
 * ISOLATION / REMOVABILITY: imports nothing from the AR path; only adds its own
 * meshes to the tour scene. Deleting this file + the `this.env` lines in
 * tour-controller.js reverts the tour to its old cheap gradient sky.
 *
 * PERFORMANCE (low- AND high-end): the procedural cloud sky is the heavy cost, so
 * this carries the SAME LOD ladder as WebAR — the tour's FPS governor calls
 * softenSky() → (lower render resolution) → cloudsOff() to hold the target frame
 * rate, and reverses it when there's headroom. On a weak GPU it settles to a
 * plain-gradient sky + crisp model (what the tour had before); on a strong one it
 * shows the full cumulus sky. Cloud detail is a live uniform (no shader recompile).
 */

import { loadTourDependencies } from '@/ar/deps';
import { CONFIG, TOUR_CONFIG } from './runtime-config.js';
import { computePatanSkyEphemeris } from './ephemeris.js';
import { assetUrl } from '@/utils/assetUrl';

const { THREE } = await loadTourDependencies();

// Tour world is in metres (temple ~12 m). The sky dome must be BIGGER than the
// ground disc (like the AR path) yet inside the camera far plane, so both are
// derived from TOUR_CONFIG.camera.far at build time (see _buildSky/_buildGround).
const GROUND_TILE = 1.6;    // paving tile size in metres
const RAIN_SPREAD = 45;     // half-width of the rain box around the viewer (m)
const RAIN_FALL_H = 35;     // vertical span drops fall through (m)
const RAIN_DROP_LEN = 0.5;  // streak length (m)

export class TourEnvironment {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.WebGLRenderer} renderer
   * @param {'low'|'mid'|'high'} tier
   * @param {{ambient:THREE.Light, sun:THREE.DirectionalLight}} lights
   * @param {import('../spatial-audio.js').SpatialAudio|null} audio
   */
  constructor(scene, renderer, tier, lights, audio) {
    this.scene = scene;
    this.renderer = renderer;
    this.tier = tier;
    this.lights = lights || {};
    this.audio = audio || null;

    this._q = this._resolveQ(tier);
    this._skyOctaves = this._q.cloudOctaves;
    this._maxOct = this._q.cloudOctaves;
    this._minOct = Math.min(this._q.cloudOctaves, this._q.minCloudOctaves);
    this._cloudsOn = true;

    this._baseExposure = 0.5;
    this._flash = 0;
    this._nextStrike = null;
    this._reStrike = 0;

    // Live weather facts, set by the controller in 'realtime' mode.
    this._weatherIsDay = null;
    this._weatherCloud = null;
    this._weatherPrecip = false;
    // Audio state guards so update() doesn't re-invoke Web Audio 60×/sec
    this._audioRainOn = false;
    this._audioNightOn = false;
    this._audioMuted = null;
    this._lastRainVol = -1;
    this._lastNightVol = -1;
  }

  /** Per-tier quality knobs, tuned for smooth performance even on budget phones. */
  _resolveQ(tier) {
    const q = CONFIG.quality || {};
    const pick = (o, l, m, h) => (o && o[tier] != null ? o[tier] : (tier === 'high' ? h : tier === 'mid' ? m : l));
    return {
      cloudOctaves: pick(q.cloudOctaves, 2, 3, 4),
      minCloudOctaves: pick(q.minCloudOctaves, 1, 1, 1),
      rainCount: pick(q.rainCount, 450, 1100, 1800),
      skySegments: tier === 'low' ? [16, 10] : [24, 16],
      groundSegments: tier === 'low' ? 32 : 48,
      singleStarLayer: tier === 'low',
    };
  }

  /* ------------------------------------------------------------- mode helpers */

  /**
   * The active weather mode. Defaults to FOLLOWING the WebAR setting
   * (CONFIG.environment.mode) so the tour matches WebAR out of the box; set
   * TOUR_CONFIG.scene.mode to decouple the tour without affecting WebAR.
   */
  _mode() {
    // Testing override: ?env=night|day|dawn|day-rain|... forces the tour weather
    // (handy on a phone with no file edit), e.g. ?mode=tour&env=night.
    try { const p = new URLSearchParams(location.search).get('env'); if (p) return p; } catch { /* ignore */ }
    const m = TOUR_CONFIG.scene && TOUR_CONFIG.scene.mode;
    return m || (CONFIG.environment && CONFIG.environment.mode) || 'day';
  }

  envVisible() { return this._mode() !== 'none'; }

  /** Which preset (day/dawn/night) drives the look — copy of AR _resolveEnvPreset. */
  resolvePreset() {
    const e = CONFIG.environment;
    const m = this._mode();
    if (m === 'none') return e.day;
    if (m === 'night' || m === 'night-rain') return e.night;
    if (m === 'dawn' || m === 'dawn-rain') return e.dawn;
    if (m === 'day' || m === 'day-rain') return e.day;
    // realtime: drive sky phase & sun/moon directions from true astronomical ephemeris at Patan!
    const ephem = computePatanSkyEphemeris(new Date());
    const phase = this._weatherIsDay === false ? 'night' : ephem.phase;
    const base = e[phase] || e.day;
    const cloud = this._weatherCloud != null ? this._weatherCloud : base.cloudCoverage;
    return Object.assign({}, base, {
      cloudCoverage: cloud,
      lightDir: ephem.sunDir,
      moonDir: ephem.moonDir,
    });
  }

  rainWanted() {
    if (!this.envVisible()) return false;
    const m = this._mode();
    if (m === 'day-rain' || m === 'night-rain' || m === 'dawn-rain') return true;
    if (m === 'realtime') return !!this._weatherPrecip;
    return false;
  }

  isNight() {
    const m = this._mode();
    if (m === 'night' || m === 'night-rain') return true;
    if (m === 'none' || m === 'day' || m === 'day-rain' || m === 'dawn' || m === 'dawn-rain') return false;
    if (this._weatherIsDay != null) return !this._weatherIsDay;
    const h = new Date().getHours();
    return !(h >= 6 && h < 18);
  }

  /* -------------------------------------------------------------------- build */

  build() {
    this._buildSky();
    this._buildGround();
    this._buildRain();

    const on = this.envVisible();
    this.sky.visible = on;
    this.ground.visible = on;
    if (!on) this.rain.visible = false;
    if (on) this.applyStyle(this.resolvePreset());
  }

  _buildSky() {
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
      defines: {
        FBM_MAX_OCTAVES: this._q.cloudOctaves,
        STAR_LAYERS: this._q.singleStarLayer ? 1 : 2,
      },
      uniforms: {
        uOctaves: { value: this._skyOctaves },
        uClouds: { value: 1.0 },
        zenith: { value: new THREE.Color() },
        horizon: { value: new THREE.Color() },
        lightCol: { value: new THREE.Color() },
        sunBrightness: { value: 1.0 },
        cloudCol: { value: new THREE.Color() },
        cloudShadowCol: { value: new THREE.Color() },
        uSunSize: { value: 1.0 }, // tour-only sun-disc size multiplier
        lightDir: { value: new THREE.Vector3(0.35, 0.55, 0.4) },
        coverage: { value: 0.52 },
        cloudScale: { value: 0.85 },
        cloudBase: { value: 0.01 },
        cloudTop: { value: 0.85 },
        cloudSharp: { value: 0.05 },
        cloudShadow: { value: 0.45 },
        horizonFadeStart: { value: 0.005 },
        horizonFadeEnd: { value: 0.30 },
        stars: { value: 0.0 },
        starDensity: { value: 0.2 },
        flash: { value: 0.0 },
        time: { value: 0.0 },
        moon: { value: 0.0 },
        moonDir: { value: new THREE.Vector3(0.85, 0.13, 0.5) },
        moonColor: { value: new THREE.Color('#f6e4bd') },
        moonRadius: { value: 0.11 },
        moonGlow: { value: 0.35 },
      },
      vertexShader: `varying vec3 vP;
        void main(){ vP = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vP;
        uniform vec3 zenith, horizon, lightCol, cloudCol, cloudShadowCol, lightDir;
        uniform float coverage, cloudScale, cloudBase, cloudTop, cloudSharp, cloudShadow, sunBrightness;
        uniform float uSunSize;
        uniform float horizonFadeStart, horizonFadeEnd;
        uniform float stars, starDensity, flash, time;
        uniform float moon, moonRadius, moonGlow;
        uniform vec3 moonDir, moonColor;
        uniform int uOctaves;
        uniform float uClouds;
        float hash(vec2 p){
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float noise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i),        hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p){
          float v = 0.0, a = 0.5;
          for (int i = 0; i < FBM_MAX_OCTAVES; i++) {
            if (i >= uOctaves) break;
            v += a * noise(p);
            p = p * 2.03 + vec2(17.1, 31.7);
            a *= 0.5;
          }
          return v;
        }
        float hash3D(vec3 p) {
          p = fract(p * vec3(443.897, 441.423, 437.195));
          p += dot(p, p.yxz + 19.19);
          return fract((p.x + p.y) * p.z);
        }
        void main(){
          vec3 dir = normalize(vP);
          float skyT = clamp(dir.y, 0.0, 1.0);
          float atmosBlend = pow(skyT, 0.65);
          vec3 col = mix(horizon, zenith, atmosBlend);

          // Early-out below the horizon: skip stars, moon, and clouds for ~40% of sky pixels
          if (dir.y > -0.04) {
            if (stars > 0.001) {
              float starSum = 0.0;
              for (int L = 0; L < STAR_LAYERS; L++) {
                float scale = (L == 0) ? 18.0 : 31.0;
                vec3 sp = dir * scale;
                vec3 cell = floor(sp);
                vec3 f = fract(sp) - 0.5;
                float n = hash3D(cell + float(L) * 11.0);
                float present = step(1.0 - starDensity * (L == 0 ? 1.0 : 0.55), n);
                if (present > 0.5) {
                  vec3 jit = vec3(hash3D(cell + 1.7), hash3D(cell + 4.3), hash3D(cell + 8.9)) - 0.5;
                  float d = length(f - jit * 0.55);
                  float sz = 0.045 + 0.06 * fract(n * 41.3);
                  float pt = smoothstep(sz, 0.0, d);
                  float tw = 0.55 + 0.45 * sin(time * 2.5 + n * 60.0);
                  starSum += pt * tw * (0.45 + 0.8 * fract(n * 13.7));
                }
              }
              float ext = smoothstep(-0.02, 0.35, dir.y);
              col += vec3(0.9, 0.95, 1.0) * (starSum * ext * stars * 2.6);
            }
          }

          float s = max(dot(dir, lightDir), 0.0);
          float sAng = acos(clamp(s, -1.0, 1.0));
          float sunR = 0.028 * max(uSunSize, 0.05);
          float sunCore = smoothstep(sunR, sunR * 0.55, sAng) * 4.0;
          float sunHalo = (pow(s, 512.0) * 1.8 + pow(s, 16.0) * 0.45 + pow(s, 4.0) * 0.20) * (1.0 - moon);
          col += lightCol * (sunHalo * sunBrightness);

          if (moon > 0.001 && dir.y > -0.08) {
            vec3 f = normalize(moonDir);
            float cd = dot(dir, f);
            float ang = acos(clamp(cd, -1.0, 1.0));
            float glow = moonGlow * exp(-max(ang - moonRadius, 0.0) / (moonRadius * 1.6));
            col += moonColor * glow * moon;
            if (ang < moonRadius * 1.05) {
              vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f));
              vec3 u = cross(f, r);
              vec2 muv = vec2(dot(dir, r), dot(dir, u)) / moonRadius;
              float rr = length(muv);
              float disc = smoothstep(1.0, 0.95, rr);
              if (disc > 0.0) {
                float maria = fbm(muv * 1.7 + 7.3);
                float craters = noise(muv * 6.5 + 21.0);
                float shade = mix(0.7, 1.08, maria) * mix(0.9, 1.02, craters);
                float limb = sqrt(max(1.0 - rr * rr, 0.0));
                vec3 surf = moonColor * shade * mix(0.5, 1.0, limb);
                col = mix(col, surf, disc * moon);
              }
            }
          }

          float finalAlpha = 0.0;
          vec3 cloudShade = vec3(0.0);
          // Fast dome-projected 2D fbm clouds (~6x fewer hash ops than triple 3D fbm)
          if (uClouds > 0.5 && dir.y > 0.005) {
            vec2 domeUV = (dir.xz / (dir.y + 0.32)) * cloudScale * 1.15;
            vec2 drift = vec2(time * 0.006, time * 0.004);
            float warp = noise(domeUV * 0.65 + drift) * 0.65 + noise(domeUV * 1.35 - drift * 0.7) * 0.35;
            float density = fbm(domeUV + vec2(warp * 0.75, -warp * 0.55) + drift);
            float threshold = 1.0 - coverage;
            float cloudMask = smoothstep(threshold, threshold + cloudSharp, density);
            float lit = smoothstep(threshold, threshold + 0.35, density);
            float rimGlow = pow(s, 6.0) * 0.35;
            vec3 baseShadow = mix(cloudShadowCol, cloudCol * 0.85, 1.0 - cloudShadow);
            vec3 litHighlight = cloudCol * (1.0 + rimGlow);
            cloudShade = mix(baseShadow, litHighlight, lit);
            float horizonHaze = smoothstep(horizonFadeStart, horizonFadeEnd, dir.y);
            finalAlpha = clamp(cloudMask * horizonHaze, 0.0, 1.0);
          }
          col = mix(col, cloudShade, finalAlpha);
          float sunOcclusion = mix(1.0, 0.20, finalAlpha);
          col += lightCol * (sunCore * sunBrightness * sunOcclusion) * (1.0 - moon);
          col += vec3(0.85, 0.9, 1.0) * flash;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const far = (TOUR_CONFIG.camera && TOUR_CONFIG.camera.far) || 400;
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(far * 0.95, this._q.skySegments[0], this._q.skySegments[1]),
      skyMat);
    sky.renderOrder = 10;      // draw last → depth-test skips sky behind temple (overdraw save)
    sky.frustumCulled = false;
    this.scene.add(sky);
    this.sky = sky;
  }

  _buildGround() {
    const far = (TOUR_CONFIG.camera && TOUR_CONFIG.camera.far) || 400;
    const groundRadius = far * 0.4; // < sky dome (far*0.95); haze fades its far rim
    const groundMat = new THREE.ShaderMaterial({
      fog: false,
      uniforms: {
        stone: { value: new THREE.Color() },
        grout: { value: new THREE.Color() },
        horizon: { value: new THREE.Color() },
        tileSize: { value: GROUND_TILE },
        radius: { value: groundRadius },
        hazeStart: { value: 0.90 },
        hazeEnd: { value: 0.99 },
        uStoneMap: { value: null },
        uHasMap: { value: 0.0 },
      },
      vertexShader: `varying vec2 vXY;
        void main(){ vXY = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec2 vXY;
        uniform vec3 stone, grout, horizon;
        uniform float tileSize, radius, hazeStart, hazeEnd, uHasMap;
        uniform sampler2D uStoneMap;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        void main(){
          vec2 p = vXY / tileSize;
          vec2 f = fract(p);
          float lx = smoothstep(0.0, 0.035, f.x) * smoothstep(0.0, 0.035, 1.0 - f.x);
          float ly = smoothstep(0.0, 0.035, f.y) * smoothstep(0.0, 0.035, 1.0 - f.y);
          vec3 col = mix(grout, stone, min(lx, ly));
          float tileHash = hash(floor(p));
          col *= 0.90 + 0.20 * tileHash;
          if (uHasMap > 0.5) {
            vec3 tex = texture2D(uStoneMap, p * 0.45).rgb;
            col *= mix(vec3(1.0), 0.42 + 1.12 * tex, 0.78);
          }
          float d = length(vXY);
          col *= mix(0.65, 1.0, smoothstep(0.0, radius * 0.08, d));
          float normD = d / max(radius, 1e-3);
          float groundHaze = smoothstep(hazeStart, hazeEnd, normD);
          col = mix(col, horizon, groundHaze);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });

    // Load real 512x512 Patan flagstone texture asynchronously (43 KB, single tap, low-end safe)
    try {
      const loader = new THREE.TextureLoader();
      loader.load(assetUrl('/assets/textures/patan-flagstone.jpg'), (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = this.tier === 'low' ? 1 : Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
        this._stoneTex = tex;
        groundMat.uniforms.uStoneMap.value = tex;
        groundMat.uniforms.uHasMap.value = 1.0;
      });
    } catch { /* fallback to procedural stone */ }

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(groundRadius, this._q.groundSegments),
      groundMat,
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.matrixAutoUpdate = false;
    ground.updateMatrix();
    this.scene.add(ground);
    this.ground = ground;
  }

  _buildRain() {
    const rc = CONFIG.environment.rain;
    const N = this._q.rainCount || rc.count;
    const spread = RAIN_SPREAD, fallH = RAIN_FALL_H, dropLen = RAIN_DROP_LEN;

    const pos = new Float32Array(N * 2 * 3);
    const vtop = new Float32Array(N * 2);
    const speed = new Float32Array(N * 2);
    const seed = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() * 2 - 1) * spread;
      const z = (Math.random() * 2 - 1) * spread;
      const sp = 0.7 + Math.random() * 0.6;
      const sd = Math.random();
      for (let v = 0; v < 2; v++) {
        const k = i * 2 + v;
        pos[k * 3] = x; pos[k * 3 + 1] = 0; pos[k * 3 + 2] = z;
        vtop[k] = v; speed[k] = sp; seed[k] = sd;
      }
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rainGeo.setAttribute('vtop', new THREE.BufferAttribute(vtop, 1));
    rainGeo.setAttribute('speed', new THREE.BufferAttribute(speed, 1));
    rainGeo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));

    const rainMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        color: { value: new THREE.Color(rc.color) },
        opacity: { value: rc.opacity },
        time: { value: 0 },
        fallH: { value: fallH },
        dropLen: { value: dropLen },
        fallSpeed: { value: fallH * 2.0 * rc.speed },
      },
      vertexShader: `
        attribute float vtop; attribute float speed; attribute float seed;
        uniform float time, fallH, dropLen, fallSpeed;
        void main(){
          float phase = seed * fallH + time * fallSpeed * speed;
          float y = fallH - mod(phase, fallH);
          y += vtop * dropLen;
          vec3 p = vec3(position.x, y, position.z);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 color; uniform float opacity;
        void main(){ gl_FragColor = vec4(color, opacity); }`,
    });
    const rain = new THREE.LineSegments(rainGeo, rainMat);
    rain.frustumCulled = false;
    rain.visible = this.rainWanted();
    this.scene.add(rain);
    this.rain = rain;
    this._rainMat = rainMat;
  }

  /* ------------------------------------------------------------- apply a look */

  /** Paint a preset onto the sky/ground/lights/exposure — copy of AR _applyEnvStyle. */
  applyStyle(p) {
    const sc = TOUR_CONFIG.scene || {};
    const mode = this._mode();
    // Tour-only DAWN sun-position override (world space), leaving WebAR's dawn
    // preset untouched. Drives BOTH the visual sun and the scene sunlight so the
    // lighting matches where the sun appears.
    const isDawn = (mode === 'dawn' || mode === 'dawn-rain');
    const sunDir = (isDawn && sc.dawnSunDir) ? sc.dawnSunDir : p.lightDir;
    if (this.sky) {
      const u = this.sky.material.uniforms;
      u.zenith.value.set(p.skyZenith);
      u.horizon.value.set(p.skyHorizon);
      u.lightCol.value.set(p.lightColor);
      if (u.sunBrightness) u.sunBrightness.value = p.sunBrightness != null ? p.sunBrightness : 1.0;
      u.cloudCol.value.set(p.cloudColor);
      if (u.cloudShadowCol) u.cloudShadowCol.value.set(p.cloudShadowColor || '#829db9');
      u.coverage.value = p.cloudCoverage;
      u.cloudScale.value = p.cloudScale != null ? p.cloudScale : 0.85;
      u.cloudBase.value = p.cloudBase != null ? p.cloudBase : 0.01;
      u.cloudTop.value = p.cloudTop != null ? p.cloudTop : 0.85;
      u.cloudSharp.value = p.cloudSharp != null ? p.cloudSharp : 0.05;
      if (u.cloudShadow) u.cloudShadow.value = p.cloudShadow != null ? p.cloudShadow : 0.45;
      if (u.horizonFadeStart) u.horizonFadeStart.value = p.horizonFadeStart != null ? p.horizonFadeStart : 0.005;
      if (u.horizonFadeEnd) u.horizonFadeEnd.value = p.horizonFadeEnd != null ? p.horizonFadeEnd : 0.30;
      u.stars.value = p.starIntensity;
      u.starDensity.value = p.starDensity != null ? p.starDensity : 0.2;
      u.moon.value = p.moonIntensity != null ? p.moonIntensity : 0.0;
      if (p.moonDir) u.moonDir.value.set(p.moonDir[0], p.moonDir[1], p.moonDir[2]).normalize();
      if (p.moonColor) u.moonColor.value.set(p.moonColor);
      if (p.moonRadius != null) u.moonRadius.value = p.moonRadius;
      if (p.moonGlow != null) u.moonGlow.value = p.moonGlow;
      if (u.uSunSize) u.uSunSize.value = sc.sunSize != null ? sc.sunSize : 1.0; // tour sun-disc size
      u.lightDir.value.set(sunDir[0], sunDir[1], sunDir[2]).normalize();

      // Tour-only NIGHT overrides — reposition the moon high + behind the temple
      // and thin/scatter the stars, WITHOUT touching the shared WebAR preset.
      // Only when a moon is present (i.e. night / night-rain).
      if (u.moon.value > 0.001) {
        if (sc.nightMoonDir) u.moonDir.value.set(sc.nightMoonDir[0], sc.nightMoonDir[1], sc.nightMoonDir[2]).normalize();
        if (sc.nightMoonRadius != null) u.moonRadius.value = sc.nightMoonRadius;
        if (sc.nightMoonGlow != null) u.moonGlow.value = sc.nightMoonGlow;
        if (sc.nightStarDensity != null) u.starDensity.value = sc.nightStarDensity;
        if (sc.nightStarIntensity != null) u.stars.value = sc.nightStarIntensity;
      }
    }
    if (this.ground) {
      const g = this.ground.material.uniforms;
      g.stone.value.set(p.groundColor);
      g.grout.value.set(p.groundGrout);
      g.horizon.value.set(p.skyHorizon);
    }
    if (this.lights.ambient) {
      this.lights.ambient.intensity = p.ambientIntensity;
      this.lights.ambient.color.set(p.ambientColor);
    }
    if (this.lights.sun) {
      this.lights.sun.intensity = p.lightIntensity;
      this.lights.sun.color.set(p.lightColor);
      this.lights.sun.position.set(sunDir[0], sunDir[1], sunDir[2]).multiplyScalar(50);
    }
    if (this.renderer && p.exposure != null) {
      this._baseExposure = p.exposure;
      this.renderer.toneMappingExposure = p.exposure;
    }
  }

  /* --------------------------------------------------------------- per frame */

  /** Keep the sky dome + rain box centred on the viewer so they never run out. */
  follow(pos) {
    if (this.sky) this.sky.position.copy(pos);
    if (this.rain) { this.rain.position.x = pos.x; this.rain.position.z = pos.z; }
  }

  /**
   * Advance clouds/rain/lightning and drive the storm audio, exactly like the AR
   * path's _tick storm block. `falloff` is 0..1 (1 = viewer close to the temple).
   */
  update(now, dt, falloff) {
    if (this.sky) this.sky.material.uniforms.time.value = now;
    if (this._rainMat) this._rainMat.uniforms.time.value = now;

    const rainCfg = CONFIG.environment.rain;
    const stormActive = this.rain && this.rain.visible;

    if (stormActive && rainCfg && rainCfg.lightning) {
      const iv = rainCfg.strikeInterval;
      const nextGap = () => iv[0] + Math.random() * (iv[1] - iv[0]);
      if (this._nextStrike == null) this._nextStrike = now + nextGap();
      if (now >= this._nextStrike) {
        this._flash = 1.0;
        this._reStrike = now + 0.05 + Math.random() * 0.12;
        this._nextStrike = now + nextGap();
        if (rainCfg.thunder && this.audio) {
          const vol = Math.min(1, 0.3 + 0.8 * falloff * (CONFIG.audio.rainBaseVolume != null ? CONFIG.audio.rainBaseVolume : 0.9));
          setTimeout(() => { if (this.audio) this.audio.playThunder(vol); }, 200 + Math.random() * 700);
        }
      }
      if (this._reStrike && now >= this._reStrike) { this._flash = Math.max(this._flash || 0, 0.6); this._reStrike = 0; }
    } else {
      this._nextStrike = null;
    }
    this._flash = (this._flash || 0) * Math.pow(0.02, dt);
    if (this.sky) this.sky.material.uniforms.flash.value = this._flash;
    if (this.renderer && this._baseExposure != null) {
      this.renderer.toneMappingExposure = this._baseExposure * (1.0 + this._flash * 2.2);
    }

    if (this.audio) {
      const aCfg = CONFIG.audio;
      const stormGain = falloff * (aCfg.rainBaseVolume != null ? aCfg.rainBaseVolume : 0.9);
      if (stormActive) {
        if (!this._audioRainOn) { this.audio.startRain(); this._audioRainOn = true; }
        if (Math.abs(stormGain - this._lastRainVol) > 0.015) {
          this.audio.setRainVolume(stormGain);
          this._lastRainVol = stormGain;
        }
      } else if (this._audioRainOn) {
        this.audio.stopRain();
        this.audio.stopThunder();
        this._audioRainOn = false;
        this._lastRainVol = -1;
      }

      const isNight = this.isNight();
      if (this._audioMuted !== isNight) {
        if (!isNight) this.audio.unmute();
        else this.audio.mute();
        this._audioMuted = isNight;
      }
      if (isNight) {
        if (!this._audioNightOn) { this.audio.startNight(); this._audioNightOn = true; }
        const nightVol = falloff * (aCfg.nightBaseVolume != null ? aCfg.nightBaseVolume : 0.8);
        if (Math.abs(nightVol - this._lastNightVol) > 0.015) {
          this.audio.setNightVolume(nightVol);
          this._lastNightVol = nightVol;
        }
      } else if (this._audioNightOn) {
        this.audio.stopNight();
        this._audioNightOn = false;
        this._lastNightVol = -1;
      }
    }
  }

  /** Update live-weather facts (realtime mode) and re-apply the look. */
  setWeather({ isDay, cloud, precip }) {
    this._weatherIsDay = isDay;
    this._weatherCloud = cloud;
    this._weatherPrecip = !!precip;
    if (this._mode() === 'realtime') {
      this.applyStyle(this.resolvePreset());
      if (this.rain) this.rain.visible = this.rainWanted();
    }
  }

  /* ------------------------------------------------------ quality LOD (governor) */

  /** Lower cloud detail one step (cheapest, least visible). @returns did it change */
  softenSky() {
    if (this._skyOctaves > this._minOct) {
      this._skyOctaves -= 1;
      if (this.sky) this.sky.material.uniforms.uOctaves.value = this._skyOctaves;
      return true;
    }
    return false;
  }
  /** Raise cloud detail one step. @returns did it change */
  hardenSky() {
    if (this._skyOctaves < this._maxOct) {
      this._skyOctaves += 1;
      if (this.sky) this.sky.material.uniforms.uOctaves.value = this._skyOctaves;
      return true;
    }
    return false;
  }
  /** Short cloud-state label for the FPS HUD, e.g. "4" or "off". */
  cloudInfo() { return this._cloudsOn ? String(this._skyOctaves) : 'off'; }

  /** Turn clouds fully off (last-resort rescue on a weak GPU). @returns did it change */
  cloudsOff() {
    if (this._cloudsOn) { this._cloudsOn = false; if (this.sky) this.sky.material.uniforms.uClouds.value = 0.0; return true; }
    return false;
  }
  cloudsOn() {
    if (!this._cloudsOn) { this._cloudsOn = true; if (this.sky) this.sky.material.uniforms.uClouds.value = 1.0; return true; }
    return false;
  }

  /* --------------------------------------------------------------- lifecycle */

  setVisible(v) {
    if (this.sky) this.sky.visible = v && this.envVisible();
    if (this.ground) this.ground.visible = v && this.envVisible();
    if (this.rain) this.rain.visible = v && this.rainWanted();
  }

  dispose() {
    if (this._stoneTex) {
      this._stoneTex.dispose();
      this._stoneTex = null;
    }
    [this.sky, this.ground, this.rain].forEach((m) => {
      if (!m) return;
      this.scene.remove(m);
      if (m.geometry) m.geometry.dispose();
      if (m.material) m.material.dispose();
    });
  }
}
