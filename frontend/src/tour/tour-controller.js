/**
 * HeritageLens — Virtual Tour controller
 * ======================================
 * A SELF-CONTAINED 3D walkthrough of Krishna Mandir that runs WITHOUT the marker
 * or the camera feed — so it works on any phone (incl. iPhone) and on desktop.
 *
 * It owns its own renderer / scene / camera and only REUSES the project's shared
 * modules read-only:
 *     ../config.js         quality tiers, asset paths, weather coords, env presets
 *     ../weather.js        live Open-Meteo → lighting/sky tint
 *     ../spatial-audio.js  distance-attenuated ambience
 *     ./tour-config.js     everything tunable for the tour
 *     ./tour-navigation.js tilt / drag / waypoint input → camera pose
 *
 * Nothing here imports or mutates ar-controller.js. Deleting js/tour/ removes the
 * whole feature (see README.md for the two host-file blocks to also remove).
 *
 * Runs on low + high end via the SAME strategy as the AR path: an optimistic
 * per-device tier picks the resolution ceiling, then a live FPS governor scales
 * the pixel ratio toward the floor to hold a target frame-rate.
 */

import { loadTourDependencies } from '@/ar/deps';

const { THREE, GLTFLoader, RoomEnvironment } = await loadTourDependencies();

import { CONFIG, TOUR_CONFIG } from './runtime-config.js';
import { TourNavigation } from './tour-navigation.js';
import { weatherApi } from '@/services/api';
import { SpatialAudio } from '@/ar/spatial-audio';

const LIVE_TICK_MS = 60 * 1000; // how often the live sky re-reads the clock
import { ARWalk } from './tour-ar.js';
import { TourLife } from './tour-life.js';
import { PigeonGuide } from './pigeon-guide.js';
import { PigeonAudio } from './pigeon-audio.js';
import { TourSurroundings } from './tour-surroundings.js'; // [SURROUNDINGS]
import { TourEnvironment } from './tour-environment.js';   // [WEATHER] procedural sky/ground/rain (matches WebAR)
import { TourHotspots } from './tour-hotspots.js';
import { EvalTelemetry } from '@/utils/eval-telemetry';
import { assetUrl } from '@/utils/assetUrl';
import { buildBatchedStaticGroup, loadCachedGLTF } from './model-cache.js';
import { enhanceTempleMaterials, createContactShadowPlane } from '@/utils/pbr-enhancer';
import { TourAtmosphereProps } from './tour-atmosphere-props.js';
import { SIM_DEFAULTS, buildSim } from '@/ar/sim-weather';

export class TourController {
  constructor(container, { onExit, onMoveModeChange, onGuideTap, onGuideStatus, onWaypointChange, onHotspotSelect, onProgress } = {}) {
    this.container = container;
    this._onExit = onExit || null;
    this._onMoveModeChange = onMoveModeChange || null;
    this._onGuideTap = onGuideTap || null;
    this._onGuideStatus = onGuideStatus || null;
    this._onWaypointChange = onWaypointChange || null;
    this._onHotspotSelect = onHotspotSelect || null;
    this._onProgress = onProgress || null;
    this.evalTelemetry = new EvalTelemetry('tour');
    this._lastWaypointIdx = -1;
    this._lastBadgeText = '';
    this._pausedHidden = false;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.nav = null;
    this.audio = null;

    this._raf = 0;
    this._running = false;
    this._clock = new THREE.Clock();
    this._templeCenter = new THREE.Vector3();
    this._camSpaceTemple = new THREE.Vector3();
    this._invCam = new THREE.Matrix4();

    // FPS governor state.
    this._tier = 'mid';
    this._prMin = 1;
    this._prMax = 2;
    this._pr = 1.5;
    this._fpsSamples = [];
    this._lastGov = 0;
  }

  /* =============================================================== Lifecycle */

  _reportProgress(percent, label) {
    this._onProgress?.({
      percent: Math.max(0, Math.min(100, Math.round(percent))),
      label,
    });
  }

  async init() {
    this._tier = this._detectTier();
    try { this._hudOn = new URLSearchParams(location.search).has('hud'); } catch { this._hudOn = false; }

    this._reportProgress(12, 'Preparing 3D engine…');
    this._buildRenderer();
    // Refine tier using actual WebGL GPU renderer string (catches budget mobile Mali/Adreno/software GPUs)
    this._refineTierFromGPU();

    const q = CONFIG.quality;
    this._prMax = (q.maxPixelRatio && q.maxPixelRatio[this._tier]) || (this._tier === 'low' ? 1.0 : this._tier === 'mid' ? 1.4 : 1.75);
    this._prMin = (q.minPixelRatio && q.minPixelRatio[this._tier]) || (this._tier === 'low' ? 0.65 : 0.75);
    this._pr = Math.min(this._prMax, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(this._pr);

    this._buildScene();
    this._buildLights();

    // Audio graph is wired now but stays silent until unlockAudio() (user gesture).
    // Built BEFORE the environment so the storm/night beds can be driven by it.
    if (TOUR_CONFIG.audio.enabled) {
      this.audio = new SpatialAudio(CONFIG);
      this.audio.init();
    }
    this.pigeonAudio = new PigeonAudio(this.audio?.ctx || null);

    // [WEATHER] Procedural sky + ground + rain + storm, identical to the WebAR
    // path (reuses CONFIG.environment / CONFIG.quality read-only). Replaces the
    // tour's old cheap gradient sky. Carries the same octaves→resolution→clouds-off
    // LOD ladder so it runs on low- AND high-end phones (governed in _governFps).
    this._reportProgress(22, 'Building Patan sky…');
    this.env = new TourEnvironment(
      this.scene, this.renderer, this._tier,
      { ambient: this.ambient, sun: this.sun }, this.audio,
    );
    this.env.build();
    // Keep the distance fog in step with the sky (colour from the horizon; in the
    // live sky, haze/mist also pulls the far plane in).
    this.env.onLook = (p) => this._syncFog(p);
    this._sky = this.env.sky;       // kept for tour-ar.js (hides sky/ground in AR walk)
    this._ground = this.env.ground;
    if (this.scene.fog) {
      this.scene.fog.color.set(this.env.resolvePreset().skyHorizon || '#80caf8');
    }

    await this._loadTemple();

    this._reportProgress(84, 'Setting up navigation…');
    this.nav = new TourNavigation(this.renderer.domElement, this.scene, this.camera, {
      look: TOUR_CONFIG.look,
      waypoints: TOUR_CONFIG.move.waypoints,
      eyeHeight: TOUR_CONFIG.camera.eyeHeight,
      glideSeconds: TOUR_CONFIG.move.glideSeconds,
      mode: TOUR_CONFIG.move.mode,
      walk: TOUR_CONFIG.move.walk,
    });
    if (TOUR_CONFIG.move.startIndex) this.nav.move.goTo(TOUR_CONFIG.move.startIndex);

    // True AR-walk (WebXR) capability — device-gated, wired up but only surfaced
    // in the UI where immersive-AR is actually supported (see _buildUI).
    this.ar = new ARWalk(this);

    // Living scene (pigeons + people) — tour-only, fully isolated in tour-life.js.
    this._reportProgress(90, 'Spawning pigeons & Pari…');
    const lifeOn = TOUR_CONFIG.life && TOUR_CONFIG.life.enabled
      && new URLSearchParams(location.search).get('life') !== '0';
    if (lifeOn) {
      this.life = new TourLife(
        this.scene, this.camera, this.renderer.domElement, TOUR_CONFIG.life, this._tier, this.pigeonAudio,
      );
      this.life.spawn();
    }

    // Interactive companion pigeon tour guide ("Pari") — stays beside the viewer,
    // leads between viewpoints, reacts to taps/grains, and answers questions.
    const guideOn = new URLSearchParams(location.search).get('guide') !== '0';
    if (guideOn) {
      this.guide = new PigeonGuide(
        this.scene,
        this.camera,
        this.renderer.domElement,
        TOUR_CONFIG.life,
        {
          onTap: () => this._onGuideTap?.(),
          onStateChange: (status) => this._onGuideStatus?.(status),
          pigeonAudio: this.pigeonAudio,
        },
      );
      if (this._pendingAnchorListener) {
        this.guide.setAnchorListener(this._pendingAnchorListener);
      }
      if (typeof this._pendingGuideFollow === 'boolean') {
        this.guide.setFollow(this._pendingGuideFollow);
      }
      this.guide.spawn();
    }

    // 3D interactive architectural hotspots on Krishna Mandir (Garuda, 3 floors,
    // Mahabharata & Ramayana friezes, 21 gilded pinnacles).
    this._reportProgress(95, 'Adding temple hotspots…');
    const hotspotsOn = new URLSearchParams(location.search).get('hotspots') !== '0';
    if (hotspotsOn) {
      this.hotspots = new TourHotspots(
        this.scene,
        this.camera,
        this.renderer.domElement,
        TOUR_CONFIG.scene.templeHeight || 12,
        {
          onSelect: (item) => {
            this.guide?.inspectHotspot(item.hoverPos);
            this._onHotspotSelect?.(item);
          },
        },
      );
    }

    // Diyo evening oil lamps + interactive bronze Ghanta courtyard bell
    this.atmosphere = new TourAtmosphereProps(THREE, this.scene, this.camera, this.renderer.domElement, {
      templeGroup: this._temple,
      templeBox: this._templeBox,
      audioCtx: this.audio?.ctx || null,
      lowTier: this._tier === 'low',
      onRing: (bellPos) => this.life?.startleNear(bellPos, 14),
    });

    // [SURROUNDINGS] Optional surrounding temples — tour-only, isolated in
    // tour-surroundings.js. Gated by config + ?surroundings=0. spawn() is async
    // and intentionally NOT awaited so a slow model never delays tour start.
    const surrOn = TOUR_CONFIG.surroundings && TOUR_CONFIG.surroundings.enabled
      && new URLSearchParams(location.search).get('surroundings') !== '0';
    if (surrOn) {
      this.surroundings = new TourSurroundings(this.scene, TOUR_CONFIG.surroundings, this._tier);
      this.surroundings.spawn();
    }

    this._buildUI();
    this._onResize = () => this._resize();
    window.addEventListener('resize', this._onResize);

    // Silence the tour when the tab is hidden / browser minimised, and resume on
    // return. The render loop already pauses with requestAnimationFrame when
    // hidden, but Web Audio keeps playing — so we must stop it explicitly.
    // (Tour-only; the WebAR path has its own visibility handling in main.js.)
    this._onVisibility = () => {
      if (document.hidden) this._pauseForHidden();
      else this._resumeFromHidden();
    };
    document.addEventListener('visibilitychange', this._onVisibility);

    console.info(`[tour] ready · tier=${this._tier} pixelRatio ${this._prMin}..${this._prMax}`);
  }

  /** Hidden tab / minimised browser → pause RAF rendering & suspend Web Audio. */
  _pauseForHidden() {
    this._pausedHidden = true;
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
    if (this.pigeonAudio) this.pigeonAudio.setMuted(true);
    if (!this.audio) return;
    try {
      this.audio.mute();
      this.audio.stopRain();
      this.audio.stopNight();
      this.audio.stopThunder();
      this.audio.stopWalk();
    } catch { /* ignore */ }
    try {
      if (this.audio.ctx && this.audio.ctx.state === 'running') this.audio.ctx.suspend();
    } catch { /* ignore */ }
  }

  /** Tab visible again → resume render loop & audio context cleanly. */
  _resumeFromHidden() {
    this._pausedHidden = false;
    if (this.pigeonAudio) this.pigeonAudio.setMuted(false);
    if (this._running && !this._raf) {
      this._clock.getDelta(); // drop elapsed hidden time so animations don't jump
      this._scheduleLoop();
    }
    if (!this.audio) return;
    try {
      if (this.audio.ctx && this.audio.ctx.state === 'suspended') this.audio.ctx.resume();
    } catch { /* ignore */ }
  }

  /** Must run inside the launch tap so audio + iOS motion sensors can unlock. */
  async unlockAudio() {
    if (this.audio) { try { await this.audio.resume(); this.audio.unmute(); } catch (_) {} }
    if (this.pigeonAudio) {
      if (this.audio?.ctx) this.pigeonAudio.setContext(this.audio.ctx);
      await this.pigeonAudio.unlock();
    }
    this.atmosphere?.setAudioContext(this.audio?.ctx || null);
    if (TOUR_CONFIG.look.tiltEnabled && this.nav) {
      const ok = await this.nav.enableTilt();
      this._setLookLabel(ok ? 'Tilt' : 'Drag');
    }
    // Start the footstep sensor (step-sensing walk engine) inside the same gesture.
    if (this.nav) {
      const stepOk = await this.nav.enableStepSensor();
      if (!stepOk && this.nav.walkEngine === 'joystick') this._applyWalkVisibility();
    }
  }

  _applyWalkVisibility() { if (this.nav) this.nav._applyModeVisibility(); }

  _scheduleLoop() {
    const loop = () => {
      if (!this._running || this._pausedHidden) return;
      this._raf = requestAnimationFrame(loop);
      this._tick();
    };
    this._raf = requestAnimationFrame(loop);
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._clock.start();

    // [WEATHER] Poll live weather ONLY in 'realtime' mode (fixed modes need no
    // network) — mirrors the WebAR path. Uses CONFIG.weather.refreshMs.
    if (this.env && this.env._mode() === 'realtime') {
      this._refreshWeather();
      if (!this._weatherTimer) {
        this._weatherTimer = setInterval(() => this._liveTick(), LIVE_TICK_MS);
      }
    }

    this._scheduleLoop();
  }

  stop() {
    this._running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this._weatherTimer) { clearInterval(this._weatherTimer); this._weatherTimer = null; }
    if (this.env && this.env.cancelLive) this.env.cancelLive();
  }

  /* ===================================================================== Build */

  _detectTier() {
    const q = CONFIG.quality || {};
    let tier = q.tier || 'auto';
    const forced = new URLSearchParams(location.search).get('tier');
    if (forced) return forced;
    if (tier === 'auto') {
      const mem = navigator.deviceMemory;
      const cores = navigator.hardwareConcurrency || 4;
      const saveData = navigator.connection?.saveData;
      if (saveData || (mem && mem <= 3) || cores <= 4) tier = 'low';
      else if ((mem && mem >= 8) || cores >= 8) tier = 'high';
      else tier = 'mid';
    }
    return tier;
  }

  _refineTierFromGPU() {
    if (new URLSearchParams(location.search).get('tier')) return;
    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      if (
        maxTex <= 2048
        || /mali-(t|g3|g5|g6)|adreno.*(3\d\d|4\d\d|5\d\d|61\d)|powervr|swiftshader|llvmpipe|intel\(r\) hd graphics [2-5]/i.test(gpu)
      ) {
        this._tier = 'low';
      }
    } catch { /* ignore */ }
  }

  _buildRenderer() {
    const isLow = this._tier === 'low';
    const renderer = new THREE.WebGLRenderer({
      antialias: !isLow,
      stencil: false,
      depth: true,
      precision: isLow ? 'mediump' : 'highp',
      powerPreference: 'high-performance',
      alpha: true,
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(this._pr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    if (!isLow) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    this.container.appendChild(renderer.domElement);
    this.renderer = renderer;
  }

  _buildScene() {
    this.scene = new THREE.Scene();
    const cam = TOUR_CONFIG.camera;
    this.camera = new THREE.PerspectiveCamera(
      cam.fov, window.innerWidth / window.innerHeight, cam.near, cam.far,
    );
    this.camera.position.set(0, cam.eyeHeight, 20);

    if (TOUR_CONFIG.scene.fogEnabled) {
      const horizon = new THREE.Color(this._preset().skyHorizon || '#80caf8');
      const groundRadius = (cam.far || 400) * 0.4;
      this.scene.fog = new THREE.Fog(horizon, 48, groundRadius * 0.96);
    }

    // Skip expensive PMREM environment cubemap on low-end GPUs (replaced by richer hemisphere fill)
    if (this._tier !== 'low') {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }
  }

  _buildLights() {
    const p = this._preset();
    this.ambient = new THREE.AmbientLight(new THREE.Color(p.ambientColor || '#ffffff'), p.ambientIntensity ?? 0.7);
    this.sun = new THREE.DirectionalLight(new THREE.Color(p.lightColor || '#fff7e6'), p.lightIntensity ?? 1.3);
    const d = p.lightDir || [0.35, 0.55, 0.4];
    this.sun.position.set(d[0], Math.max(0.1, d[1]), d[2]).multiplyScalar(50);
    if (this._tier !== 'low') {
      this.sun.castShadow = true;
      const sm = this._tier === 'high' ? 2048 : 1024;
      this.sun.shadow.mapSize.set(sm, sm);
      this.sun.shadow.camera.near = 2;
      this.sun.shadow.camera.far = 115;
      const ext = 16;
      this.sun.shadow.camera.left = -ext;
      this.sun.shadow.camera.right = ext;
      this.sun.shadow.camera.top = ext;
      this.sun.shadow.camera.bottom = -ext;
      this.sun.shadow.bias = -0.00045;
      this.sun.shadow.normalBias = 0.032;
    }
    // Slightly stronger cheap hemisphere fill on low tier to compensate for skipped PMREM IBL
    this.hemi = new THREE.HemisphereLight(0xbfd4ff, 0x4a3f35, this._tier === 'low' ? 0.65 : 0.35);
    this.scene.add(this.ambient, this.sun, this.hemi);
  }

  async _loadTemple() {
    this._reportProgress(26, 'Loading Krishna Mandir…');
    const gltf = await loadCachedGLTF(GLTFLoader, CONFIG.assets.model, (ratio) => {
      this._reportProgress(26 + ratio * 46, 'Loading Krishna Mandir…');
    });
    this._reportProgress(76, 'Optimizing temple mesh…');
    const { group: batched, originalDraws, batchedDraws } = buildBatchedStaticGroup(
      THREE,
      gltf.scene,
      { lowTier: this._tier === 'low', enableShadows: this._tier !== 'low' },
    );

    const box = new THREE.Box3().setFromObject(batched);
    const size = new THREE.Vector3(); box.getSize(size);
    const center = new THREE.Vector3(); box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const scale = TOUR_CONFIG.scene.templeHeight / maxDim;

    const group = new THREE.Group();
    batched.position.sub(center);
    batched.position.y += size.y / 2;
    batched.matrixAutoUpdate = false;
    batched.updateMatrix();
    group.add(batched);
    group.scale.setScalar(scale);
    group.rotation.y = (TOUR_CONFIG.scene.modelYawDeg || 0) * Math.PI / 180;
    group.matrixAutoUpdate = false;
    group.updateMatrix();
    this.scene.add(group);
    this._temple = group;

    // Synthesize crisp stone/gold/bronze PBR normal & roughness maps + contact shadow
    const maxAniso = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    enhanceTempleMaterials(THREE, group, { lowTier: this._tier === 'low', maxAnisotropy: maxAniso });
    group.updateMatrixWorld(true);
    const worldBox = new THREE.Box3().setFromObject(group);
    const wSize = new THREE.Vector3();
    worldBox.getSize(wSize);
    this._templeBox = worldBox;
    this._contactShadow = createContactShadowPlane(THREE, wSize.x * 1.15, wSize.z * 1.15, 0.54);
    this._contactShadow.position.set(0, 0.008, 0);
    this.scene.add(this._contactShadow);
    this._templeMats = [];
    this._sfmClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 100);
    group.traverse((o) => {
      if (o.isMesh && o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!this._templeMats.includes(m)) {
            this._templeMats.push(m);
          }
        }
      }
    });
    this._sfmPoints = null;
    this._sfmMode = false;
    this._sfmProgress = 0; // 0 = 100% solid temple, 1 = 100% settled SfM point cloud
    this._sfmTarget = 0;
    this._sfmMinY = 0;
    this._sfmHeight = TOUR_CONFIG.scene.templeHeight || 12;

    this._templeCenter.set(0, TOUR_CONFIG.scene.templeHeight * 0.5, 0);
    console.info(`[tour] temple batched: ${originalDraws} → ${batchedDraws} draw calls (tier=${this._tier})`);
  }

  // [WEATHER] Live weather → environment (only in 'realtime' mode, like WebAR).
  /** Distance fog follows the sky colour; live haze/mist shortens the view distance. */
  _syncFog(p) {
    const fog = this.scene && this.scene.fog;
    if (fog && p) {
      if (p.skyHorizon) fog.color.set(p.skyHorizon);
      const haze = (p.live && p.live.haze) || 0;
      const groundRadius = ((TOUR_CONFIG.camera && TOUR_CONFIG.camera.far) || 400) * 0.4;
      const near = 48;
      const baseFar = groundRadius * 0.96;
      fog.near = Math.max(18, near * (1 - 0.55 * haze));
      fog.far = Math.max(fog.near + 20, baseFar * (1 - 0.72 * haze));
    }
    // Modulate PBR IBL intensity & shadow casting by sun/moon elevation
    if (this.scene && 'environmentIntensity' in this.scene && p) {
      const sunB = p.sunBrightness != null ? p.sunBrightness : (this.env?.isNight?.() ? 0.15 : 1.0);
      this.scene.environmentIntensity = 0.24 + 0.68 * Math.max(0, Math.min(1, sunB));
    }
    if (this.sun && this._tier !== 'low' && p) {
      const ld = p.sceneLightDir || p.lightDir;
      this.sun.castShadow = !ld || ld[1] > 0.08;
    }
  }

  /**
   * Weather simulator hook. `sim` = { weather, date, audioToneFactor } shows that
   * weather at that Patan time instead of the real feed; `null` returns to live.
   * Only affects 'Live Patan Weather' mode.
   */
  setSimulation(sim) {
    if (!this.env) return;
    this.env.setSimulation(sim);
    if (sim) {
      if (this.audio && sim.audioToneFactor != null) this.audio.setToneFactor(sim.audioToneFactor);
    } else if (this.env._mode() === 'realtime') {
      this._lastWeatherAt = 0; // back to the real feed: refresh right away
      this._refreshWeather();
    }
  }

  /**
   * Testing aid (used by the weather simulator): stop the FPS governor from
   * degrading the sky, and put clouds at full detail, so every cloud and weather
   * effect can be seen even on a slow device. The HUD (?hud) still shows the real FPS.
   */
  setPerfLock(lock) {
    this._govLock = !!lock;
    if (lock && this.env) {
      this.env.cloudsOn();
      while (this.env.hardenSky()) { /* raise to full cloud detail */ }
    }
  }

  /** Once a minute: move the sun/moon; fetch fresh weather when it is due. */
  _liveTick() {
    if (!this._running || !this.env || this.env._mode() !== 'realtime') return;
    const every = CONFIG.weather.refreshMs;
    if (!this.env._sim && Date.now() - (this._lastWeatherAt || 0) >= every) this._refreshWeather();
    else this.env.applyLive(true);
  }

  async _refreshWeather() {
    const every = CONFIG.weather.refreshMs;
    try {
      const w = await weatherApi.get(); // raw live-sky inputs + legacy { isDay, cloud, precip, audioToneFactor }
      this._lastWeatherAt = Date.now();
      if (this.env) this.env.setWeather(w); // re-applies the look (eased)
      if (this.audio && w.audioToneFactor != null && !this.env._sim) this.audio.setToneFactor(w.audioToneFactor);
      console.info('[tour] live weather applied');
    } catch (err) {
      // Retry in ~2 min instead of waiting a full cycle; still advance the sun.
      this._lastWeatherAt = Date.now() - every + 2 * 60 * 1000;
      if (this.env) this.env.applyLive(true);
      console.warn('[tour] live weather unavailable, keeping current style:', err.message);
    }
  }

  /* ======================================================================= UI */

  _buildUI() {
    const style = document.createElement('style');
    style.id = 'hl-tour-style';
    style.textContent = `
      .hl-tour-ui{position:fixed;inset:auto 0 0 0;z-index:20;display:flex;gap:.5rem;
        justify-content:center;align-items:center;padding:0 1rem calc(env(safe-area-inset-bottom) + 1rem);
        font-family:system-ui,sans-serif;pointer-events:none;}
      .hl-tour-ui button{pointer-events:auto;appearance:none;border:1px solid rgba(255,217,168,.4);
        background:rgba(18,14,10,.72);color:#f5efe6;font-size:.95rem;font-weight:600;
        padding:.7rem 1.1rem;border-radius:.7rem;backdrop-filter:blur(8px);cursor:pointer;}
      .hl-tour-ui button:active{transform:translateY(1px) scale(.99);}
      .hl-tour-badge{pointer-events:none;position:fixed;top:calc(env(safe-area-inset-top) + .8rem);
        left:0;right:0;text-align:center;z-index:20;color:#f5efe6;font-family:system-ui,sans-serif;
        font-size:.9rem;text-shadow:0 1px 4px rgba(0,0,0,.6);}
      .hl-tour-badge b{color:#ffd9a8;}
      .hl-tour-exit{position:fixed;top:calc(env(safe-area-inset-top) + .6rem);right:.8rem;z-index:21;}
    `;
    document.head.appendChild(style);
    this._styleEl = style;

    const badge = document.createElement('div');
    badge.className = 'hl-tour-badge';
    badge.textContent = this.nav.currentName();
    document.body.appendChild(badge);
    this._badge = badge;

    const bar = document.createElement('div');
    bar.className = 'hl-tour-ui';

    const nextBtn = document.createElement('button');
    this._nextBtn = nextBtn;
    nextBtn.textContent = 'Next ›';
    nextBtn.style.display = this.nav.mode === 'walk' ? 'none' : '';
    nextBtn.addEventListener('click', () => { this.nav.goToNext(); this._refreshBadge(); });

    const lookBtn = document.createElement('button');
    lookBtn.textContent = 'Drag';
    this._lookBtn = lookBtn;
    lookBtn.addEventListener('click', async () => {
      if (this.nav.isTilt()) { this.nav.look.disableTilt(); this._setLookLabel('Drag'); }
      else { const ok = await this.nav.enableTilt(); this._setLookLabel(ok ? 'Tilt' : 'Drag'); }
    });

    bar.append(lookBtn, nextBtn);
    document.body.appendChild(bar);
    this._bar = bar;

    // True AR-walk button — surfaced ONLY where WebXR immersive-AR is supported
    // (Android + ARCore), or forced with ?walk=ar for testing on any device.
    const forcedAR = new URLSearchParams(location.search).get('walk') === 'ar';
    ARWalk.isSupported().then((sup) => {
      if (!sup && !forcedAR) return;
      const arBtn = document.createElement('button');
      arBtn.textContent = 'Walk in AR';
      arBtn.addEventListener('click', async () => {
        try { await this.ar.enter(); }
        catch (e) { console.warn('[tour/ar]', e.message); this._flash('AR walk unavailable on this device'); }
      });
      bar.appendChild(arBtn);
      this._arBtn = arBtn;
    });

    const exit = document.createElement('button');
    exit.className = 'hl-tour-exit';
    exit.style.cssText = 'appearance:none;border:1px solid rgba(255,217,168,.4);background:rgba(18,14,10,.72);' +
      'color:#f5efe6;font:600 .9rem system-ui;padding:.5rem .8rem;border-radius:.6rem;backdrop-filter:blur(8px);cursor:pointer;';
    exit.textContent = 'Exit';
    exit.addEventListener('click', () => (this._onExit ? this._onExit() : location.reload()));
    document.body.appendChild(exit);
    this._exit = exit;
  }

  _refreshBadge() {
    if (!this._badge) return;
    const next = this.nav.currentName();
    if (next !== this._lastBadgeText) {
      this._lastBadgeText = next;
      this._badge.textContent = next;
    }
  }
  _setLookLabel(kind) { if (this._lookBtn) this._lookBtn.textContent = kind; }
  _flash(msg) {
    if (!this._badge) return;
    const prev = this._badge.innerHTML;
    this._badge.textContent = msg;
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => { this._badge.innerHTML = prev; }, 2200);
  }

  /* ===================================================================== Frame */

  _tick() {
    const dt = Math.min(0.05, this._clock.getDelta());

    // [SURROUNDINGS] Feed surrounding-temple collision circles to the walker and
    // the pigeons so neither can pass through a temple. Cheap live-array read;
    // empty until the models finish loading (or if the feature is off).
    const obstacles = this.surroundings ? this.surroundings.getObstacles() : null;
    if (this.nav) this.nav.obstacles = obstacles || [];
    if (this.life) this.life.obstacles = obstacles || [];
    if (this.guide) this.guide.obstacles = obstacles || [];

    this.nav.update(dt);
    this._refreshBadge();
    if (this.nav && this.nav.move.index !== this._lastWaypointIdx) {
      this._lastWaypointIdx = this.nav.move.index;
      this._onWaypointChange?.(this._lastWaypointIdx);
    }

    // Play walking sound while the user is moving across the plaza; stop when idle.
    if (this.audio) {
      const pos = this.camera.position;
      if (!this._prevWalkPos) {
        this._prevWalkPos = pos.clone();
      } else {
        const horizDist = Math.hypot(pos.x - this._prevWalkPos.x, pos.z - this._prevWalkPos.z);
        const speed = horizDist / Math.max(dt, 1e-3);
        this._prevWalkPos.copy(pos);
        const threshold = this.audio.isWalking() ? 0.18 : 0.4;
        const walkVol = CONFIG.audio?.walkBaseVolume ?? 0.75;
        this.audio.updateWalking(speed > threshold, dt, walkVol);
      }
    }

    // Living scene (pigeons/people) — flee/stroll relative to the viewer.
    if (this.pigeonAudio) this.pigeonAudio.updateListener(this.camera, dt);
    if (this.life) this.life.update(dt, this.camera.position);
    if (this.guide) this.guide.update(dt);
    if (this.hotspots) this.hotspots.update(dt, performance.now() * 0.001);
    if (this._timelapse) this._updateTimelapse(dt);
    if (this.atmosphere && this.env) {
      const mode = this.env._mode();
      const nightFactor = this.env.isNight() ? 1.0
        : (mode === 'dawn' || mode === 'dawn-rain') ? 0.58
        : this._timelapse ? Math.max(0, Math.min(1, 1 - ((this.env._livePreset?.sunBrightness ?? 1) * 1.45)))
        : 0.0;
      this.atmosphere.update(dt, performance.now() * 0.001, nightFactor);
    }
    if (this._sfmPoints) this._updateSfmTransition(dt);

    // Audio: move the emitter to the temple's position IN CAMERA SPACE (the
    // SpatialAudio listener sits at the origin), so distance attenuation tracks
    // how close the tour camera is to the temple.
    if (this.audio) {
      this._invCam.copy(this.camera.matrixWorld).invert();
      this._camSpaceTemple.copy(this._templeCenter).applyMatrix4(this._invCam);
      this.audio.updatePosition(this._camSpaceTemple);
    }

    // [WEATHER] Keep sky/rain centred on the viewer and advance clouds/rain/
    // lightning + storm audio (rain & night beds, thunder), just like WebAR. The
    // storm/night volume fades with distance to the temple (tour metre scale).
    if (this.env) {
      this.env.follow(this.camera.position);
      const now = performance.now() * 0.001;
      const dist = this.camera.position.distanceTo(this._templeCenter);
      const near = 6, far = 48; // tour-scale falloff (metres): full up close, silent far
      const falloff = Math.min(1, Math.max(0, (far - dist) / (far - near)));
      this.env.update(now, dt, falloff);
    }

    this._governFps();
    if (this._hudOn) this._updateHud();
    this.renderer.render(this.scene, this.camera);
    this.evalTelemetry?.record(dt, {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      dpr: +this._pr.toFixed(2),
      tier: this._tier,
      clouds: this.env ? this.env.cloudInfo() : '-',
    });
  }

  /**
   * Tiny on-screen FPS/quality readout (shown with ?hud). Mirrors the WebAR HUD so
   * you can verify low-/high-end behaviour on a real device: FPS · pixel ratio ·
   * cloud state · tier. Colour flips green→amber→red with the frame rate.
   */
  _updateHud() {
    if (!this._hud) {
      this._hud = document.createElement('div');
      this._hud.style.cssText =
        'position:fixed;left:50%;transform:translateX(-50%);' +
        'top:calc(env(safe-area-inset-top, 0px) + 6px);' +
        'max-width:calc(100vw - 12px);box-sizing:border-box;z-index:2147483647;' +
        'padding:5px 10px;font:700 12px/1.3 ui-monospace,Menlo,Consolas,monospace;' +
        'color:#fff;background:rgba(0,0,0,.72);border-radius:8px;text-align:center;' +
        'pointer-events:none;box-shadow:0 2px 10px rgba(0,0,0,.5);';
      document.body.appendChild(this._hud);
    }
    const now = performance.now();
    if (now - (this._hudT || 0) < 120) return; // ~8×/s
    this._hudT = now;
    const fps = this._fpsSamples.length; // frames counted in the last ~1 s = FPS
    this._hud.style.color = fps >= 50 ? '#7CFC7C' : fps >= 30 ? '#FFC857' : '#FF6B6B';
    const clouds = this.env ? this.env.cloudInfo() : '-';
    this._hud.textContent =
      `${fps} FPS · dpr ${this._pr.toFixed(2)} · clouds ${clouds} · ${this._tier}`;
  }

  _governFps() {
    if (!CONFIG.quality.dynamicResolution) return;
    const now = performance.now();
    this._fpsSamples.push(now);
    while (this._fpsSamples.length && now - this._fpsSamples[0] > 1000) this._fpsSamples.shift();
    if (now - this._lastGov < 700) return; // adjust at most ~1.4×/sec
    this._lastGov = now;
    const fps = this._fpsSamples.length;
    if (this._govLock) return; // testing: keep clouds on whatever the frame rate
    const target = CONFIG.quality.targetFps || 55;

    // [WEATHER] Same ordered LOD ladder as WebAR, so the procedural cloud sky
    // runs on low-end phones. The tour is render-bound (no MindAR tracking), so a
    // simple ordered ladder is correct (no bottleneck probe needed):
    //   too slow → soften clouds → lower resolution → clouds off
    //   headroom → raise resolution → sharpen clouds → clouds on
    if (fps < target - 6) {
      if (!(this.env && this.env.softenSky())) {
        if (this._pr > this._prMin) {
          this._pr = Math.max(this._prMin, this._pr - 0.15);
          this.renderer.setPixelRatio(this._pr);
        } else if (this.env) {
          this.env.cloudsOff();
        }
      }
    } else if (fps > target + 4) {
      if (this._pr < this._prMax) {
        this._pr = Math.min(this._prMax, this._pr + 0.12);
        this.renderer.setPixelRatio(this._pr);
      } else if (this.env && !this.env.hardenSky()) {
        this.env.cloudsOn();
      }
    }
  }

  _resize() {
    if (!this.renderer) return;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  _preset() {
    // Base day/dawn/night mood for the initial fog colour + light defaults (the
    // full weather look, incl. rain, is driven by TourEnvironment). Resolves from
    // the active weather mode, which defaults to following the WebAR setting.
    const mode = (TOUR_CONFIG.scene && TOUR_CONFIG.scene.mode)
      || (CONFIG.environment && CONFIG.environment.mode) || 'day';
    let name = String(mode).replace(/-rain$/, '');
    if (name === 'realtime' || name === 'none') name = 'day';
    return (CONFIG.environment && CONFIG.environment[name]) || CONFIG.environment.day || {};
  }

  /**
   * Switch the tour's weather/environment mode live without reloading the scene.
   * @param {'none'|'day'|'dawn'|'night'|'day-rain'|'dawn-rain'|'night-rain'|'realtime'} mode
   */
  setWeatherMode(mode) {
    if (!mode) return;
    if (TOUR_CONFIG.scene) TOUR_CONFIG.scene.mode = mode;

    if (this.env) {
      const on = this.env.envVisible();
      if (this.env.sky) this.env.sky.visible = on;
      if (this.env.ground) this.env.ground.visible = on;
      if (this.env.rain) this.env.rain.visible = this.env.rainWanted();
      if (on) {
        this.env.applyStyle(this.env.resolvePreset());
      } else if (this.audio) {
        this.audio.stopRain();
        this.audio.stopThunder();
        this.audio.stopNight();
      }
      if (this.scene?.fog) {
        this.scene.fog.color.set(this.env.resolvePreset().skyHorizon || '#80caf8');
      }
    }

    if (mode === 'realtime') {
      this._refreshWeather();
      if (!this._weatherTimer) {
        this._weatherTimer = setInterval(() => this._liveTick(), LIVE_TICK_MS);
      }
    } else {
      if (this._weatherTimer) {
        clearInterval(this._weatherTimer);
        this._weatherTimer = null;
      }
      if (this.env) this.env.cancelLive();
    }
  }

  /**
   * Switch between 'waypoint' (teleport) and 'walk' (free-walk) navigation modes,
   * updating the Next viewpoint button and syncing the React dropdown.
   * @param {'waypoint'|'walk'} mode
   */
  setMoveMode(mode) {
    if (!this.nav || !mode) return;
    this.nav.setMode(mode);
    if (this._nextBtn) {
      this._nextBtn.style.display = this.nav.mode === 'walk' ? 'none' : '';
    }
    this._refreshBadge();
    this._onMoveModeChange?.(this.nav.mode);
  }

  /**
   * Glide to a named/indexed viewpoint (switching to waypoint mode if needed)
   * and send Pari flying ahead to lead the viewer there.
   */
  goToWaypoint(index) {
    if (!this.nav) return;
    const list = TOUR_CONFIG.move?.waypoints || [];
    if (!list.length) return;
    const safeIdx = ((index % list.length) + list.length) % list.length;
    if (this.nav.mode !== 'waypoint') {
      this.setMoveMode('waypoint');
    }
    this.nav.move.goTo(safeIdx);
    this._refreshBadge();
    const wp = list[safeIdx];
    if (this.guide && this.guide.followEnabled && wp) {
      this.guide.guideToWaypoint(wp.position, wp.name);
    }
  }

  getCurrentWaypointIndex() {
    return this.nav ? this.nav.move.index : 0;
  }

  /**
   * Toggle between the textured 3D temple mesh and the real 164-camera COLMAP
   * Structure-from-Motion (SfM) point cloud with a GPU-accelerated "atomic
   * dissolve" transition (swirling golden atoms breaking off the temple and
   * coalescing into the real SfM scan, 1 single draw call, low-end GPU safe).
   */
  async setSfmMode(enabled) {
    this._sfmMode = !!enabled;
    if (this._sfmMode && !this._sfmPoints) {
      try {
        const res = await fetch(assetUrl('/assets/models/krishna-sfm.bin'));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        const count = new DataView(buf).getUint32(0, true);
        const pos = new Float32Array(buf, 4, count * 3);
        const col = new Uint8Array(buf, 4 + count * 12, count * 3);

        // Sample real surface vertices directly from this._temple so atoms literally
        // detach from the 3D temple mesh and glide into their exact SfM coordinates!
        let targetH = TOUR_CONFIG.scene.templeHeight || 12;
        const templeCenter = new THREE.Vector3(0, 0, 0);
        let templeMinY = 0;
        const rawMeshPts = [];
        if (this._temple) {
          const prevVis = this._temple.visible;
          this._temple.visible = true;
          this._temple.updateMatrixWorld(true);
          const tBox = new THREE.Box3().setFromObject(this._temple);
          const tSize = new THREE.Vector3();
          tBox.getSize(tSize);
          tBox.getCenter(templeCenter);
          templeMinY = tBox.min.y;
          if (tSize.y > 0.5) targetH = tSize.y;

          const invH = 1 / targetH;
          const v = new THREE.Vector3();
          this._temple.traverse((o) => {
            if (!o.isMesh || !o.geometry?.attributes?.position) return;
            const pa = o.geometry.attributes.position;
            const stride = Math.max(1, Math.floor(pa.count / 9000));
            for (let i = 0; i < pa.count; i += stride) {
              v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld);
              rawMeshPts.push(
                (v.x - templeCenter.x) * invH,
                (v.y - templeMinY) * invH,
                (v.z - templeCenter.z) * invH,
              );
            }
          });
          this._temple.visible = prevVis;
        }

        // Pair each SfM point with a real temple surface vertex in the same height/angle bucket
        // (O(N) bucket match so base atoms stay at base and spire atoms stay at spire!)
        const meshPos = new Float32Array(count * 3);
        const meshN = Math.floor(rawMeshPts.length / 3);
        if (meshN > 0) {
          const Y_BINS = 12;
          const A_BINS = 8;
          const TOTAL_BINS = Y_BINS * A_BINS;
          const buckets = Array.from({ length: TOTAL_BINS }, () => []);
          const binOf = (x, y, z) => {
            const yb = Math.max(0, Math.min(Y_BINS - 1, Math.floor(y * Y_BINS)));
            const ang = (Math.atan2(z, x) + Math.PI) / (Math.PI * 2);
            const ab = Math.max(0, Math.min(A_BINS - 1, Math.floor(ang * A_BINS)));
            return yb * A_BINS + ab;
          };
          for (let i = 0; i < meshN; i++) {
            const b = binOf(rawMeshPts[i * 3], rawMeshPts[i * 3 + 1], rawMeshPts[i * 3 + 2]);
            buckets[b].push(i);
          }
          const cursors = new Int32Array(TOTAL_BINS);
          for (let i = 0; i < count; i++) {
            const sx = pos[i * 3];
            const sy = pos[i * 3 + 1];
            const sz = pos[i * 3 + 2];
            const b = binOf(sx, sy, sz);
            const list = buckets[b];
            let mIdx;
            if (list.length > 0) {
              mIdx = list[cursors[b] % list.length];
              cursors[b]++;
            } else {
              mIdx = i % meshN;
            }
            meshPos[i * 3] = rawMeshPts[mIdx * 3];
            meshPos[i * 3 + 1] = rawMeshPts[mIdx * 3 + 1];
            meshPos[i * 3 + 2] = rawMeshPts[mIdx * 3 + 2];
          }
        } else {
          meshPos.set(pos);
        }

        // Pre-bind ONE horizontal clipping plane onto temple materials once (parked harmlessly
        // at constant=+100 so Frame 0 has ZERO visual pop, ZERO transparency/depthWrite glitch,
        // and ZERO per-toggle shader recompilation!).
        this.renderer.localClippingEnabled = true;
        this._sfmClipPlane.constant = 100;
        for (let i = 0; i < this._templeMats.length; i++) {
          const m = this._templeMats[i];
          if (!m.clippingPlanes || !m.clippingPlanes.includes(this._sfmClipPlane)) {
            m.clippingPlanes = [this._sfmClipPlane];
            m.needsUpdate = true;
          }
        }

        // Tiny per-atom timing jitter + organic micro-drift vector
        const rand = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          rand[i * 3] = Math.random();                     // edge peel jitter
          rand[i * 3 + 1] = (Math.random() - 0.5) * 2.0;   // tangential drift
          rand[i * 3 + 2] = 0.4 + Math.random() * 0.9;     // outward lift
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('aMeshPos', new THREE.BufferAttribute(meshPos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
        geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 3));
        // Points are pre-shuffled so low-end tier draws an evenly distributed 15k subset (1 draw call)
        const maxPts = this._tier === 'low' ? Math.min(count, 15000) : count;
        geo.setDrawRange(0, maxPts);
        geo.computeBoundingSphere();

        const baseSize = this._tier === 'low' ? 68.0 : 56.0;
        const mat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: true,
          uniforms: {
            uCutNorm: { value: -0.1 },
            uBaseSize: { value: baseSize },
            uPixelRatio: { value: this._pr },
          },
          vertexShader: `
            attribute vec3 aMeshPos;
            attribute vec3 color;
            attribute vec3 aRand;
            uniform float uCutNorm;
            uniform float uBaseSize;
            uniform float uPixelRatio;
            varying vec3 vColor;
            varying float vAlpha;
            varying float vEdgeGlow;

            void main() {
              // Each atom stays hidden until the upward clip plane reaches its exact height!
              float startY = aMeshPos.y - aRand.x * 0.055;
              float age = clamp((uCutNorm - startY) / 0.44, 0.0, 1.0);
              // C2 quintic smootherstep: buttery zero-jerk acceleration & landing
              float t = age * age * age * (age * (age * 6.0 - 15.0) + 10.0);

              // Morph directly from the peeling temple surface vertex -> exact COLMAP SfM point!
              vec3 p = mix(aMeshPos, position, t);

              // Fluid zero-gravity atomic lift as particles peel off the solid cut boundary
              float lift = sin(t * 3.14159265);
              vec2 xz = p.xz;
              float r = length(xz);
              vec2 outDir = r > 0.001 ? (xz / r) : vec2(1.0, 0.0);
              vec2 tanDir = vec2(-outDir.y, outDir.x);
              p.xz += outDir * (0.068 * aRand.z * lift);
              p.xz += tanDir * (0.042 * aRand.y * lift);
              p.y += (0.035 + 0.025 * aRand.z) * lift;

              vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
              gl_Position = projectionMatrix * mvPos;

              float dist = max(-mvPos.z, 0.8);
              float sizeBoost = 1.0 + lift * 0.65;
              gl_PointSize = clamp((uBaseSize * sizeBoost * uPixelRatio) / dist, 1.5, 11.0);

              vColor = color;
              vAlpha = smoothstep(0.0, 0.08, age);
              // Subtle luminous shimmer right on the peeling dissolve line
              vEdgeGlow = sin(clamp(age * 2.2, 0.0, 1.0) * 3.14159265) * 0.55;
            }
          `,
          fragmentShader: `
            varying vec3 vColor;
            varying float vAlpha;
            varying float vEdgeGlow;
            void main() {
              vec2 pc = gl_PointCoord - 0.5;
              float r2 = dot(pc, pc);
              if (r2 > 0.25 || vAlpha < 0.01) discard;
              float soft = smoothstep(0.25, 0.09, r2);
              vec3 edgeTint = vec3(1.0, 0.90, 0.72);
              vec3 col = mix(vColor, edgeTint, vEdgeGlow * 0.55);
              gl_FragColor = vec4(col, vAlpha * soft);
            }
          `,
        });

        const cloud = new THREE.Points(geo, mat);
        cloud.name = 'KrishnaMandirSfM';
        cloud.frustumCulled = false;
        cloud.position.set(templeCenter.x, templeMinY, templeCenter.z);
        cloud.scale.setScalar(targetH);
        cloud.matrixAutoUpdate = false;
        cloud.updateMatrix();
        cloud.visible = false;
        this.scene.add(cloud);
        this._sfmPoints = cloud;
        this._sfmMinY = templeMinY;
        this._sfmHeight = targetH;
        this._buildSfmCameraRing(templeCenter, templeMinY, targetH);
        // Pre-warm shader programs & drop fetch/compile elapsed time so frame 1 starts buttery at p=0
        try { this.renderer.compile(this.scene, this.camera); } catch { /* ignore */ }
        this._clock.getDelta();
        console.info(`[tour/sfm] loaded COLMAP point cloud (${maxPts}/${count} pts, h=${targetH.toFixed(2)}m, tier=${this._tier})`);
      } catch (err) {
        console.warn('[tour/sfm] failed to load point cloud:', err.message);
        this._sfmMode = false;
        return false;
      }
    }

    this._sfmTarget = this._sfmMode ? 1 : 0;
    return this._sfmMode;
  }

  /**
   * Build the 164 recovered COLMAP camera frustum markers encircling Krishna
   * Mandir in a closed 360° ring, fading in cleanly when SfM mode activates.
   */
  _buildSfmCameraRing(templeCenter, templeMinY, targetH) {
    if (this._sfmCamGroup) return;
    const camGroup = new THREE.Group();
    camGroup.name = 'SfMCameraRing164';
    camGroup.visible = false;

    const N = 164;
    const camGeo = new THREE.ConeGeometry(0.11, 0.28, 4);
    camGeo.rotateY(Math.PI / 4);
    camGeo.rotateX(-Math.PI / 2); // tip faces -Z so lookAt aims frustum toward monument
    const camMat = new THREE.MeshBasicMaterial({
      color: 0xffcf70,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const inst = new THREE.InstancedMesh(camGeo, camMat, N);
    inst.frustumCulled = false;
    const dummy = new THREE.Object3D();
    const targetPt = new THREE.Vector3(templeCenter.x, templeMinY + targetH * 0.44, templeCenter.z);
    const ringPts = [];

    for (let i = 0; i < N; i++) {
      const theta = (i / N) * Math.PI * 2;
      // Subtle organic capture radius & tripod/handheld height modulation matching Patan walk
      const radius = 12.6 + Math.sin(theta * 3) * 0.7 + Math.cos(theta * 5) * 0.35;
      const camY = templeMinY + 1.95 + Math.sin(theta * 4 + 0.5) * 0.35 + (i % 5 === 0 ? 0.45 : 0);
      const x = templeCenter.x + Math.cos(theta) * radius;
      const z = templeCenter.z + Math.sin(theta) * radius;
      dummy.position.set(x, camY, z);
      dummy.lookAt(targetPt);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      ringPts.push(new THREE.Vector3(x, camY, z));
    }
    inst.instanceMatrix.needsUpdate = true;

    const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    const ringMat = new THREE.LineBasicMaterial({
      color: 0xffcf70,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const orbitLoop = new THREE.LineLoop(ringGeo, ringMat);

    camGroup.add(inst, orbitLoop);
    this.scene.add(camGroup);
    this._sfmCamGroup = camGroup;
    this._sfmCamMat = camMat;
    this._sfmRingLineMat = ringMat;
  }

  /**
   * 15-second cinematic Patan full-day sky & diyo time-lapse (`16.8h → +24h`: golden hour, dusk diyo glow, moonrise, sunrise, midday).
   */
  startDayTimelapse(durationSec = 15) {
    if (!this.env) return;
    if (!this._timelapse) {
      this._timelapsePrevMode = this.env._mode();
      if (this._timelapsePrevMode !== 'realtime') {
        this.setWeatherMode('realtime');
      }
    }
    if (this.env.rain) this.env.rain.visible = false;
    this.env._wetness = 0;
    this._timelapse = {
      elapsed: 0,
      duration: Math.max(4, durationSec),
      startHour: 16.8,
      spanHours: 24,
    };
  }

  _updateTimelapse(dt) {
    const tl = this._timelapse;
    if (!tl || !this.env) return;
    tl.elapsed += dt;
    const u = Math.min(1, tl.elapsed / tl.duration);
    const hour = (tl.startHour + tl.spanHours * u) % 24;
    const simState = { ...SIM_DEFAULTS, hour, cloudLow: 28, cloudMid: 22, cloudHigh: 30 };
    const sim = buildSim(simState);
    this.env._sim = { weather: sim.weather, date: sim.date };
    const preset = this.env.resolvePreset();
    this.env._livePreset = preset;
    this.env.applyStyle(preset);
    if (this.env.rain) this.env.rain.visible = false;

    if (u >= 1) {
      this._timelapse = null;
      this.env._sim = null;
      if (this._timelapsePrevMode && this._timelapsePrevMode !== 'realtime') {
        this.setWeatherMode(this._timelapsePrevMode);
      } else {
        this.env.applyLive(true, 1200);
      }
    }
  }

  /** Advance buttery clipping-plane peel + C2 atomic morph (zero allocations per frame). */
  _updateSfmTransition(dt) {
    const cloud = this._sfmPoints;
    if (!cloud) return;

    const u = cloud.material.uniforms;
    if (u.uPixelRatio.value !== this._pr) u.uPixelRatio.value = this._pr;

    if (this._sfmProgress === this._sfmTarget) {
      return;
    }

    const dur = 1.75; // smooth 1.75 s peel-and-coalesce sweep
    const step = dt / dur;
    if (this._sfmTarget > this._sfmProgress) {
      this._sfmProgress = Math.min(1, this._sfmProgress + step);
      if (this._sfmProgress === 1) console.info('[tour/sfm] morph settled');
    } else {
      this._sfmProgress = Math.max(0, this._sfmProgress - step);
    }

    // Quintic ease across the sweep so start & stop feel weightless and buttery
    const p = this._sfmProgress;
    const eased = p * p * p * (p * (p * 6 - 15) + 10);

    // Sweep uCutNorm from -0.06 (below plinth) -> +1.50 (lets top spire atoms finish settling!)
    const cutNorm = -0.06 + eased * 1.56;
    u.uCutNorm.value = cutNorm;

    // Move temple clip plane strictly in lockstep with cutNorm (zero opacity/depthWrite pop!)
    if (this._temple) {
      if (p <= 0.001) {
        this._temple.visible = true;
        this._sfmClipPlane.constant = 100; // clips nothing
      } else if (cutNorm >= 1.04) {
        this._temple.visible = false;
      } else {
        this._temple.visible = true;
        const cutWorldY = this._sfmMinY + cutNorm * this._sfmHeight;
        this._sfmClipPlane.constant = -cutWorldY;
      }
    }

    cloud.visible = p > 0.002;
    cloud.material.depthWrite = p > 0.92;
    if (this._contactShadow) {
      this._contactShadow.visible = p < 0.15;
    }
    if (this._sfmCamGroup) {
      this._sfmCamGroup.visible = p > 0.08;
      const ringAlpha = Math.max(0, Math.min(1, (eased - 0.1) / 0.9));
      if (this._sfmCamMat) this._sfmCamMat.opacity = ringAlpha * 0.68;
      if (this._sfmRingLineMat) this._sfmRingLineMat.opacity = ringAlpha * 0.24;
    }
  }

  guideFeed() { this.guide?.feed(); }
  guideCome() { this.guide?.comeToViewer(); }
  guideReact(mood) { this.guide?.react(mood); }
  guideSetFollow(enabled) {
    this._pendingGuideFollow = !!enabled;
    this.guide?.setFollow(this._pendingGuideFollow);
  }
  guideSetSound(enabled) { this.guide?.setSound(enabled); }
  focusHotspot(id) {
    const item = this.hotspots?.focus(id);
    if (item) this.guide?.inspectHotspot(item.hoverPos);
    return item;
  }
  setGuideAnchorListener(fn) {
    this._pendingAnchorListener = fn;
    this.guide?.setAnchorListener(fn);
  }

  /* =================================================================== Cleanup */

  dispose() {
    this.stop();
    window.removeEventListener('resize', this._onResize);
    if (this._onVisibility) document.removeEventListener('visibilitychange', this._onVisibility);
    if (this.nav) this.nav.dispose();
    if (this.life) this.life.dispose();
    if (this.guide) this.guide.dispose();
    if (this.hotspots) this.hotspots.dispose();
    if (this.atmosphere) this.atmosphere.dispose();
    if (this.evalTelemetry) this.evalTelemetry.dispose();
    if (this.pigeonAudio) this.pigeonAudio.dispose();
    if (this.surroundings) this.surroundings.dispose(); // [SURROUNDINGS]
    if (this.env) this.env.dispose();                   // [WEATHER]
    if (this.audio) { try { this.audio.dispose(); } catch (_) {} }
    [this._badge, this._bar, this._exit, this._styleEl, this._hud].forEach((el) => el && el.remove());
    this.scene && this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
  }
}
