/**
 * HeritageAR — WebAR Controller (React-integrated)
 * ------------------------------------------------
 * Drives MindAR + Three.js + GLTF temple + procedural sky/rain + SpatialAudio,
 * configured entirely from the Express backend (`/api/config` & `/api/weather`).
 */

import { loadARDependencies } from '@/ar/deps'
import { PoseStitcher } from '@/ar/pose-stitching'
import { IMUBridge, OneEuroPoseFilter } from '@/ar/imu-bridge'
import { CameraLightEstimator } from '@/ar/light-estimator'
import { SpatialAudio } from '@/ar/spatial-audio'
import { weatherApi } from '@/services/api'
import { EvalTelemetry } from '@/utils/eval-telemetry'

export class ARController {
  constructor(container, config, initialWeather = null, onProgress = null) {
    this.container = container
    // Clone shallowly so URL test overrides (?tier=, ?env=) don't mutate caller state.
    this.config = structuredClone(config)
    this._onProgress = onProgress
    this.audio = new SpatialAudio(this.config)

    this._visible = new Set()
    this._activeIndex = null
    this._weatherTimer = null
    this._thunderTimers = new Set()
    this._stopped = false
    this._templeReady = false
    this._hasPose = false
    this._refDistance = 0
    this._smZoom = 1

    if (initialWeather) {
      this._weatherIsDay = initialWeather.isDay
      this._weatherCloud = initialWeather.cloud
      this._weatherPrecip = !!initialWeather.precip
    }
  }

  _reportProgress(percent, label) {
    this._onProgress?.({
      percent: Math.max(0, Math.min(100, Math.round(percent))),
      label,
    })
  }

  async init() {
    this._reportProgress(12, 'Loading AR tracker…')
    const { THREE, GLTFLoader, RoomEnvironment, MindARThree } = await loadARDependencies()
    this.THREE = THREE

    this.stitcher = new PoseStitcher(
      THREE,
      this.config.markers,
      this.config.rig?.useMarkerOffsets,
    )
    this.poseFilter = new OneEuroPoseFilter(THREE, { minCutoff: 1.3, beta: 0.045 })
    this.imuBridge = new IMUBridge(THREE, { maxBridgeSeconds: 2.4 })
    this.lightEstimator = new CameraLightEstimator({ sampleIntervalSec: 0.25 })
    this.evalTelemetry = new EvalTelemetry('ar')
    this._fusedOut = {
      pos: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      scale: new THREE.Vector3(1, 1, 1),
    }
    this._visCandidates = []

    this._smPos = new THREE.Vector3()
    this._smQuat = new THREE.Quaternion()
    this._smScale = new THREE.Vector3(1, 1, 1)
    this._rawPos = new THREE.Vector3()
    this._rawQuat = new THREE.Quaternion()
    this._rawScale = new THREE.Vector3()
    this._zoomScale = new THREE.Vector3(1, 1, 1)

    this._applyUrlOverrides()
    this.q = this._detectQuality()

    this._reportProgress(28, 'Preparing MindAR…')
    const { tracking, rig, markers, assets } = this.config
    this.mindar = new MindARThree({
      container: this.container,
      imageTargetSrc: assets.targets,
      maxTrack: rig?.useMarkerOffsets ? markers.length : this.q.maxTrack,
      filterMinCF: tracking.filterMinCF,
      filterBeta: tracking.filterBeta,
      missTolerance: tracking.missTolerance,
      warmupTolerance: tracking.warmupTolerance,
      uiScanning: true,
      uiLoading: true,
    })

    const { renderer, scene, camera } = this.mindar
    this.renderer = renderer
    this.scene = scene
    this.camera = camera

    this._prCap = Math.min(window.devicePixelRatio || 1, this.q.maxPixelRatio)
    this._prFloor = Math.min(this._prCap, Math.max(1.0, this.q.minPixelRatio))
    this._curPR = this._prCap
    renderer.setPixelRatio(this._prCap)

    this._skyOctaves = this.q.cloudOctaves
    this._maxOct = this.q.cloudOctaves
    this._minOct = Math.min(this.q.cloudOctaves, this.q.minCloudOctaves)
    this._cloudsOn = true
    this._renderBound = null
    this._probePending = false
    this._fpsBefore = 0
    this._probeTimer = 0

    let urlHud = false
    try { urlHud = new URLSearchParams(location.search).has('hud') } catch {}
    this._hudOn = this.q.debugHud || urlHud

    this._onResize = () => {
      if (this.renderer && Math.abs(this.renderer.getPixelRatio() - this._curPR) > 0.02) {
        this.renderer.setPixelRatio(this._curPR)
      }
    }
    window.addEventListener('resize', this._onResize)
    window.addEventListener('orientationchange', this._onResize)

    if (camera.far < 1000) {
      camera.far = 1000
      camera.updateProjectionMatrix()
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.setClearColor(0x000000, 0)

    const pmrem = new THREE.PMREMGenerator(renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()

    this._setupLights()
    this._setupAnchors()
    await this._loadTemple(GLTFLoader)
    this._reportProgress(84, 'Setting up spatial audio…')
    this.audio.init()

    return this
  }

  _detectQuality() {
    const q = this.config.quality || {}
    let tier = q.tier || 'auto'
    if (tier === 'auto') {
      const cores = navigator.hardwareConcurrency || 4
      const mem = navigator.deviceMemory || 0
      if ((mem && mem <= 2) || cores <= 3) tier = 'low'
      else if ((mem && mem >= 8) || cores >= 8) tier = 'high'
      else tier = 'mid'
    }
    const pick = (obj, dLow, dMid, dHigh) => {
      if (obj && obj[tier] != null) return obj[tier]
      return tier === 'high' ? dHigh : tier === 'mid' ? dMid : dLow
    }
    const preset = String(q.preset || 'balanced').toLowerCase()
    const base = q.targetFps || 55
    const pp =
      preset === 'smooth' ? { targetFps: Math.max(base, 58), maxFps: 0 } :
      preset === 'quality' ? { targetFps: 40, maxFps: 0 } :
      preset === 'battery' ? { targetFps: 30, maxFps: 30 } :
      { targetFps: base, maxFps: 0 }

    return {
      tier,
      preset,
      maxPixelRatio: pick(q.maxPixelRatio, 1.5, 1.75, 2.0),
      minPixelRatio: pick(q.minPixelRatio, 1.0, 1.0, 1.0),
      dynamicResolution: q.dynamicResolution !== false,
      targetFps: pp.targetFps,
      maxFps: pp.maxFps,
      cloudOctaves: pick(q.cloudOctaves, 3, 4, 5),
      minCloudOctaves: pick(q.minCloudOctaves, 1, 1, 1),
      rainCount: pick(q.rainCount, 1200, 2200, 3200),
      skySegments: pick(q.skySegments, [40, 26], [48, 32], [48, 32]),
      groundSegments: pick(q.groundSegments, 72, 96, 96),
      maxTrack: pick(q.maxTrack, 1, 1, 1),
      cameraResolution: pick(q.cameraResolution, 0, 0, 0),
      debugHud: !!q.debugHud,
    }
  }

  _applyUrlOverrides() {
    let p
    try { p = new URLSearchParams(location.search) } catch { return }
    if (p.has('tier')) this.config.quality.tier = p.get('tier')
    if (p.has('preset')) this.config.quality.preset = p.get('preset')
    if (p.has('env')) this.config.environment.mode = p.get('env')
    if (p.has('cam')) {
      const n = parseInt(p.get('cam'), 10)
      if (!Number.isNaN(n)) this._camOverride = n
    }
  }

  _capCameraResolution() {
    const w = this._camOverride != null ? this._camOverride : this.q.cameraResolution
    if (!w || w <= 0) return
    const md = navigator.mediaDevices
    if (!md?.getUserMedia) return
    const wantFps = 60
    try {
      this._origGUM = md.getUserMedia.bind(md)
      const orig = this._origGUM
      md.getUserMedia = (constraints) => {
        try {
          if (constraints?.video) {
            const v = constraints.video === true ? {} : { ...constraints.video }
            if (v.frameRate == null) v.frameRate = { ideal: wantFps }
            if (v.width == null) v.width = { ideal: w }
            if (v.height == null) v.height = { ideal: Math.round((w * 9) / 16) }
            constraints = { ...constraints, video: v }
          }
        } catch {}
        return orig(constraints)
      }
      this._camPatched = true
    } catch {
      this._camPatched = false
    }
  }

  _restoreGUM() {
    if (this._camPatched && this._origGUM) {
      try { navigator.mediaDevices.getUserMedia = this._origGUM } catch {}
      this._camPatched = false
    }
  }

  _setupLights() {
    const { THREE } = this
    this.ambient = new THREE.AmbientLight(0xffffff, 0.6)
    this.sun = new THREE.DirectionalLight(0xffffff, 1.2)
    this.sun.position.set(2, 4, 3)
    this.hemi = new THREE.HemisphereLight(0xbfd4ff, 0x4a3f35, 0.4)
    this.scene.add(this.ambient, this.sun, this.hemi)
  }

  _setupAnchors() {
    this.anchors = new Map()
    for (const m of this.config.markers) {
      const anchor = this.mindar.addAnchor(m.index)
      anchor.onTargetFound = () => this._onFound(m.index)
      anchor.onTargetLost = () => this._onLost(m.index)
      this.anchors.set(m.index, anchor)
    }
  }

  async _loadTemple(GLTFLoader) {
    const { THREE } = this
    const loader = new GLTFLoader()

    this.templeGroup = new THREE.Group()
    this.templeGroup.matrixAutoUpdate = false
    this.templeGroup.visible = false
    this.scene.add(this.templeGroup)

    this._reportProgress(35, 'Loading Krishna Mandir…')
    const gltf = await loader.loadAsync(this.config.assets.model, (evt) => {
      if (!evt) return
      const ratio = evt.lengthComputable && evt.total > 0
        ? evt.loaded / evt.total
        : Math.min(0.95, (evt.loaded || 0) / (7.7 * 1024 * 1024))
      this._reportProgress(35 + Math.max(0, Math.min(1, ratio)) * 43, 'Loading Krishna Mandir…')
    })
    this._reportProgress(80, 'Preparing temple geometry…')
    const model = gltf.scene

    const rawBox = new THREE.Box3().setFromObject(model)
    const size = rawBox.getSize(new THREE.Vector3())
    const maxDim = Math.max(size.x, size.y, size.z) || 1
    const fitScale = this.config.model.targetSize / maxDim

    const mount = new THREE.Group()
    mount.scale.setScalar(fitScale)
    const r = this.config.model.uprightRotation
    mount.rotation.set(
      THREE.MathUtils.degToRad(r.x),
      THREE.MathUtils.degToRad(r.y),
      THREE.MathUtils.degToRad(r.z),
    )
    mount.add(model)
    this.templeGroup.add(mount)

    this.templeGroup.updateMatrixWorld(true)
    const seated = new THREE.Box3().setFromObject(mount)
    mount.position.x -= (seated.min.x + seated.max.x) / 2
    mount.position.y -= (seated.min.y + seated.max.y) / 2
    mount.position.z -= seated.min.z
    mount.position.z += this.config.model.liftOffMarker

    this._setupEnvironment(mount, maxDim)
    this._templeReady = true
  }

  _setupEnvironment(mount, maxDim) {
    const { THREE } = this
    const env = this.config.environment

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      defines: { FBM_MAX_OCTAVES: this.q.cloudOctaves },
      uniforms: {
        uOctaves: { value: this._skyOctaves },
        uClouds: { value: 1.0 },
        zenith: { value: new THREE.Color() },
        horizon: { value: new THREE.Color() },
        lightCol: { value: new THREE.Color() },
        sunBrightness: { value: 1.0 },
        cloudCol: { value: new THREE.Color() },
        cloudShadowCol: { value: new THREE.Color() },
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
        uniform float horizonFadeStart, horizonFadeEnd;
        uniform float stars, starDensity, flash, time;
        uniform float moon, moonRadius, moonGlow;
        uniform vec3 moonDir, moonColor;
        uniform int uOctaves;
        uniform float uClouds;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float hash21(vec2 p){ p = fract(p * vec2(123.34, 345.45));
          p += dot(p, p + 34.345); return fract(p.x * p.y); }
        float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
                     mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float v=0.0, a=0.5;
          for(int i=0;i<FBM_MAX_OCTAVES;i++){ if(i>=uOctaves) break; v += a*noise(p); p*=2.02; a*=0.5; } return v; }
        float hash3D(vec3 p) {
          p = fract(p * vec3(443.897, 441.423, 437.195));
          p += dot(p, p.yxz + 19.19);
          return fract((p.x + p.y) * p.z);
        }
        float noise3D(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash3D(i), hash3D(i+vec3(1,0,0)), f.x),
                mix(hash3D(i+vec3(0,1,0)), hash3D(i+vec3(1,1,0)), f.x), f.y),
            mix(mix(hash3D(i+vec3(0,0,1)), hash3D(i+vec3(1,0,1)), f.x),
                mix(hash3D(i+vec3(0,1,1)), hash3D(i+vec3(1,1,1)), f.x), f.y), f.z);
        }
        float fbm3D(vec3 p) { float v=0.0, a=0.5;
          for(int i=0;i<FBM_MAX_OCTAVES;i++){ if(i>=uOctaves) break; v += a*noise3D(p); p*=2.02; a*=0.5; } return v; }
        void main(){
          vec3 dir = normalize(vP);
          float skyT = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(horizon, zenith, pow(skyT, 0.65));

          if (stars > 0.001) {
            float az = atan(dir.z, dir.x);
            float el = asin(clamp(dir.y, -1.0, 1.0));
            vec2 su = vec2(az, el) * 26.0;
            vec2 id = floor(su);
            vec2 gv = fract(su) - 0.5;
            float n = hash21(id);
            float bright = step(1.0 - starDensity, n);
            float ext = smoothstep(-0.02, 0.5, dir.y);
            float size = (0.055 + 0.05 * fract(n * 41.3)) * (0.45 + 0.55 * ext);
            float pt = smoothstep(size, 0.0, length(gv));
            float tw = 0.6 + 0.4 * sin(time * 2.5 + n * 60.0);
            float faint = mix(0.25, 1.0, ext);
            col += vec3(0.9, 0.95, 1.0) * (bright * pt * tw * faint * stars * 3.0);
          }

          float s = max(dot(dir, lightDir), 0.0);
          float sunCore = smoothstep(0.9982, 0.9998, s) * 4.0;
          float sunHalo = (pow(s, 1000.0) * 1.8 + pow(s, 16.0) * 0.45 + pow(s, 4.0) * 0.20) * (1.0 - moon);
          col += lightCol * (sunHalo * sunBrightness);

          if (moon > 0.001) {
            vec3 f = normalize(moonDir);
            float cd = dot(dir, f);
            float ang = acos(clamp(cd, -1.0, 1.0));
            float glow = moonGlow * exp(-max(ang - moonRadius, 0.0) / (moonRadius * 1.6));
            col += moonColor * glow * moon;
            vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f));
            vec3 u = cross(f, r);
            vec2 muv = vec2(dot(dir, r), dot(dir, u)) / moonRadius;
            float rr = length(muv);
            float disc = smoothstep(1.0, 0.95, rr);
            if (disc > 0.0) {
              float maria = fbm(muv * 1.7 + 7.3);
              float craters = fbm(muv * 6.5 + 21.0);
              float shade = mix(0.7, 1.08, maria) * mix(0.9, 1.02, craters);
              float limb = sqrt(max(1.0 - rr * rr, 0.0));
              vec3 surf = moonColor * shade * mix(0.5, 1.0, limb);
              col = mix(col, surf, disc * moon);
            }
          }

          float finalAlpha = 0.0;
          vec3 cloudShade = vec3(0.0);
          if (uClouds > 0.5) {
            float dirYClamped = clamp(dir.y, -0.05, 1.0);
            vec3 pCloud = vec3(dir.x, dirYClamped * 0.45, dir.z) * cloudScale * 2.5;
            vec3 drift3D = vec3(time * 0.003, time * 0.001, time * 0.002);
            float warp = fbm3D(pCloud * 0.45 + drift3D);
            float baseMass = fbm3D(pCloud * 0.95 + warp * 0.65 + drift3D);
            float detailPuff = fbm3D(pCloud * 2.4 + warp * 0.85 + drift3D * 1.3);
            float density = baseMass * 0.65 + detailPuff * 0.35;
            float threshold = 1.0 - coverage;
            float cloudMask = smoothstep(threshold, threshold + cloudSharp, density);
            vec3 sunNorm = normalize(lightDir);
            float sunLightDot = max(0.0, dot(dir, sunNorm));
            float lit = smoothstep(threshold, threshold + 0.35, density);
            float rimGlow = pow(sunLightDot, 6.0) * 0.35;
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
    })

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(maxDim * env.skyRadiusFactor, this.q.skySegments[0], this.q.skySegments[1]),
      skyMat,
    )
    sky.renderOrder = 10
    mount.add(sky)

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(maxDim * env.groundRadiusFactor, this.q.groundSegments),
      new THREE.ShaderMaterial({
        uniforms: {
          stone: { value: new THREE.Color() },
          grout: { value: new THREE.Color() },
          horizon: { value: new THREE.Color() },
          tileSize: { value: maxDim * 0.12 },
          radius: { value: maxDim * env.groundRadiusFactor },
          hazeStart: { value: 0.90 },
          hazeEnd: { value: 0.99 },
        },
        vertexShader: `varying vec2 vXY;
          void main(){ vXY = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          varying vec2 vXY;
          uniform vec3 stone, grout, horizon;
          uniform float tileSize, radius, hazeStart, hazeEnd;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
          void main(){
            vec2 p = vXY / tileSize;
            vec2 f = fract(p);
            float lx = smoothstep(0.0, 0.04, f.x) * smoothstep(0.0, 0.04, 1.0 - f.x);
            float ly = smoothstep(0.0, 0.04, f.y) * smoothstep(0.0, 0.04, 1.0 - f.y);
            vec3 col = mix(grout, stone, min(lx, ly));
            col *= 0.88 + 0.24 * hash(floor(p));
            float d = length(vXY);
            col *= mix(0.65, 1.0, smoothstep(0.0, radius * 0.08, d));
            float groundHaze = smoothstep(hazeStart, hazeEnd, d / max(radius, 1e-3));
            col = mix(col, horizon, groundHaze);
            gl_FragColor = vec4(col, 1.0);
          }`,
      }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -maxDim * 0.002
    mount.add(ground)

    const rc = env.rain
    const N = this.q.rainCount || rc.count
    const spread = maxDim * env.groundRadiusFactor * 0.55
    const fallH = maxDim * 2.4
    const dropLen = maxDim * 0.06

    const pos = new Float32Array(N * 2 * 3)
    const vtop = new Float32Array(N * 2)
    const speed = new Float32Array(N * 2)
    const seed = new Float32Array(N * 2)
    for (let i = 0; i < N; i++) {
      const x = (Math.random() * 2 - 1) * spread
      const z = (Math.random() * 2 - 1) * spread
      const sp = 0.7 + Math.random() * 0.6
      const sd = Math.random()
      for (let v = 0; v < 2; v++) {
        const k = i * 2 + v
        pos[k * 3] = x; pos[k * 3 + 1] = 0; pos[k * 3 + 2] = z
        vtop[k] = v; speed[k] = sp; seed[k] = sd
      }
    }
    const rainGeo = new THREE.BufferGeometry()
    rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    rainGeo.setAttribute('vtop', new THREE.BufferAttribute(vtop, 1))
    rainGeo.setAttribute('speed', new THREE.BufferAttribute(speed, 1))
    rainGeo.setAttribute('seed', new THREE.BufferAttribute(seed, 1))

    const rainMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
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
          float y = fallH - mod(phase, fallH) + vtop * dropLen;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, y, position.z, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 color; uniform float opacity;
        void main(){ gl_FragColor = vec4(color, opacity); }`,
    })
    const rain = new THREE.LineSegments(rainGeo, rainMat)
    rain.frustumCulled = false
    this._rain = rain
    rain.visible = this._rainWanted()
    mount.add(rain)

    this._sky = sky
    this._ground = ground
    this._rainMat = rainMat

    const envOn = this._envVisible()
    sky.visible = envOn
    ground.visible = envOn
    if (!envOn) rain.visible = false
    if (envOn) this._applyEnvStyle(this._resolveEnvPreset())
  }

  _envVisible() {
    return this.config.environment.mode !== 'none'
  }

  /**
   * Switch the AR weather/environment preset live without restarting the camera.
   * @param {'none'|'day'|'dawn'|'night'|'day-rain'|'dawn-rain'|'night-rain'|'realtime'} mode
   */
  setEnvironmentMode(mode) {
    if (!mode) return
    this.config.environment.mode = mode

    const envOn = this._envVisible()
    if (this._sky) this._sky.visible = envOn
    if (this._ground) this._ground.visible = envOn
    if (this._rain) this._rain.visible = this._rainWanted()

    if (!envOn) {
      this._flash = 0
      this._nextStrike = null
      this.audio?.stopRain()
      this.audio?.stopThunder()
      this.audio?.stopNight()
      if (this.renderer) {
        this._baseExposure = 1.0
        this.renderer.toneMappingExposure = 1.0
      }
      return
    }

    this._applyEnvStyle(this._resolveEnvPreset())

    if (mode === 'realtime') {
      this._refreshWeather()
      if (!this._weatherTimer) {
        this._weatherTimer = setInterval(
          () => this._refreshWeather(),
          this.config.weather?.refreshMs || 10 * 60 * 1000,
        )
      }
    } else if (this._weatherTimer) {
      clearInterval(this._weatherTimer)
      this._weatherTimer = null
    }
  }

  _rainWanted() {
    if (!this._envVisible()) return false
    const m = this.config.environment.mode
    if (m === 'day-rain' || m === 'night-rain' || m === 'dawn-rain') return true
    if (m === 'realtime') return !!this._weatherPrecip
    return false
  }

  _isNightNow() {
    const m = this.config.environment.mode
    if (m === 'night' || m === 'night-rain') return true
    if (m === 'none' || m === 'day' || m === 'day-rain' || m === 'dawn' || m === 'dawn-rain') return false
    if (this._weatherIsDay != null) return !this._weatherIsDay
    const h = new Date().getHours()
    return !(h >= 6 && h < 18)
  }

  _resolveEnvPreset() {
    const e = this.config.environment
    if (e.mode === 'none') return e.day
    if (e.mode === 'night' || e.mode === 'night-rain') return e.night
    if (e.mode === 'dawn' || e.mode === 'dawn-rain') return e.dawn
    if (e.mode === 'day' || e.mode === 'day-rain') return e.day

    let isDay = this._weatherIsDay
    if (isDay == null) {
      const h = new Date().getHours()
      isDay = h >= 6 && h < 18
    }
    const base = isDay ? e.day : e.night
    const cloud = this._weatherCloud != null ? this._weatherCloud : base.cloudCoverage
    return { ...base, cloudCoverage: cloud }
  }

  _applyEnvStyle(p) {
    if (this._sky) {
      const u = this._sky.material.uniforms
      u.zenith.value.set(p.skyZenith)
      u.horizon.value.set(p.skyHorizon)
      u.lightCol.value.set(p.lightColor)
      u.sunBrightness.value = p.sunBrightness ?? 1.0
      u.cloudCol.value.set(p.cloudColor)
      u.cloudShadowCol.value.set(p.cloudShadowColor || '#829db9')
      u.coverage.value = p.cloudCoverage
      u.cloudScale.value = p.cloudScale ?? 0.85
      u.cloudBase.value = p.cloudBase ?? 0.01
      u.cloudTop.value = p.cloudTop ?? 0.85
      u.cloudSharp.value = p.cloudSharp ?? 0.05
      u.cloudShadow.value = p.cloudShadow ?? 0.45
      u.horizonFadeStart.value = p.horizonFadeStart ?? 0.005
      u.horizonFadeEnd.value = p.horizonFadeEnd ?? 0.30
      u.stars.value = p.starIntensity
      u.starDensity.value = p.starDensity ?? 0.2
      u.moon.value = p.moonIntensity ?? 0.0
      if (p.moonDir) u.moonDir.value.set(p.moonDir[0], p.moonDir[1], p.moonDir[2]).normalize()
      if (p.moonColor) u.moonColor.value.set(p.moonColor)
      if (p.moonRadius != null) u.moonRadius.value = p.moonRadius
      if (p.moonGlow != null) u.moonGlow.value = p.moonGlow
      u.lightDir.value.set(p.lightDir[0], p.lightDir[1], p.lightDir[2]).normalize()
    }
    if (this._ground) {
      const g = this._ground.material.uniforms
      g.stone.value.set(p.groundColor)
      g.grout.value.set(p.groundGrout)
      g.horizon.value.set(p.skyHorizon)
    }
    if (this.ambient) {
      this.ambient.intensity = p.ambientIntensity
      this.ambient.color.set(p.ambientColor)
    }
    if (this.sun) {
      this.sun.intensity = p.lightIntensity
      this.sun.color.set(p.lightColor)
      this.sun.position.set(p.lightDir[0], p.lightDir[1], p.lightDir[2])
    }
    if (this.renderer && p.exposure != null) {
      this._baseExposure = p.exposure
      this.renderer.toneMappingExposure = p.exposure
    }
  }

  _onFound(index) {
    this._visible.add(index)
    this._activeIndex = index
  }

  _onLost(index) {
    this._visible.delete(index)
    if (this._activeIndex === index) {
      this._activeIndex = this._visible.size ? this._visible.values().next().value : null
    }
  }

  async unlockAudio() {
    await this.audio.resume()
    await this.imuBridge?.start()
  }

  async start() {
    this._capCameraResolution()
    try {
      await this.mindar.start()
    } finally {
      this._restoreGUM()
    }

    if (this.config.environment.mode === 'realtime') {
      this._refreshWeather()
      this._weatherTimer = setInterval(
        () => this._refreshWeather(),
        this.config.weather?.refreshMs || 10 * 60 * 1000,
      )
    }

    this.renderer.setAnimationLoop(() => this._tick())
  }

  async stop() {
    if (this._stopped) return
    this._stopped = true

    if (this.renderer) this.renderer.setAnimationLoop(null)
    if (this._weatherTimer) {
      clearInterval(this._weatherTimer)
      this._weatherTimer = null
    }
    if (this._thunderTimers) {
      for (const t of this._thunderTimers) clearTimeout(t)
      this._thunderTimers.clear()
    }
    if (this.templeGroup) this.templeGroup.visible = false
    if (this._onResize) {
      window.removeEventListener('resize', this._onResize)
      window.removeEventListener('orientationchange', this._onResize)
    }
    this._restoreGUM()
    this.imuBridge?.dispose()
    this.lightEstimator?.dispose()
    this.evalTelemetry?.dispose()
    this.audio.dispose()
    this._nextStrike = null
    try { await this.mindar?.stop() } catch {}
    // MindAR appends scanning/loading overlays inside the container; clear them on exit.
    if (this.container) this.container.innerHTML = ''
  }

  _proximityZoom(d) {
    const m = this.config.model
    if (!m.proximityZoom || this._refDistance <= 0) return 1
    const z = Math.pow(this._refDistance / Math.max(d, 1e-3), m.proximityZoom)
    return this.THREE.MathUtils.clamp(z, m.proximityZoomRange[0], m.proximityZoomRange[1])
  }

  _tick() {
    if (this._stopped) return
    const { THREE } = this
    const now = performance.now() * 0.001
    if (this.q?.maxFps > 0 && this._lastEnvT && (now - this._lastEnvT) < (1 / this.q.maxFps) * 0.95) {
      return
    }
    const dt = this._lastEnvT ? Math.min(0.1, now - this._lastEnvT) : 0.016
    this._lastEnvT = now
    const fr = Math.min(dt * 60, 2.0)
    const dtA = (a) => 1 - Math.pow(1 - a, fr)

    // ── IPCV Multi-Face Weighted SE(3) Pose Fusion + Visual-Inertial IMU Bridge ──
    let poseValid = false
    let imuBridging = false

    if (this._templeReady) {
      this._visCandidates.length = 0
      for (const idx of this._visible) {
        const anchor = this.anchors.get(idx)
        if (anchor?.group?.visible) {
          this._visCandidates.push({ index: idx, matrix: anchor.group.matrix })
        }
      }

      if (this._visCandidates.length > 0 && this.stitcher.fuseVisiblePoses(this._visCandidates, this._fusedOut)) {
        this._rawPos.copy(this._fusedOut.pos)
        this._rawQuat.copy(this._fusedOut.quat)
        this._rawScale.copy(this._fusedOut.scale)

        if (!this._hasPose) {
          this.poseFilter.reset()
          this._smPos.copy(this._rawPos)
          this._smQuat.copy(this._rawQuat)
          this._smScale.copy(this._rawScale)
          this._refDistance = this._rawPos.length()
          this._smZoom = 1
          this._hasPose = true
        } else {
          this.poseFilter.filter(
            this._rawPos,
            this._rawQuat,
            this._rawScale,
            dt,
            this._smPos,
            this._smQuat,
            this._smScale,
          )
        }
        this.imuBridge.syncVisualPose(this._smPos, this._smQuat, this._smScale, now)
        poseValid = true
      } else if (this._hasPose) {
        // Temporary occlusion / fast corner orbit → bridge seamlessly via phone IMU
        const pred = this.imuBridge.predictPose(now, this._rawPos, this._rawQuat, this._rawScale)
        if (pred.active) {
          this._smPos.lerp(this._rawPos, 0.35)
          this._smQuat.slerp(this._rawQuat, 0.35)
          poseValid = true
          imuBridging = true
        } else {
          this._hasPose = false
          this.poseFilter.reset()
          this.stitcher.resetHistory()
        }
      }

      if (poseValid) {
        const rawDist = this._smPos.length()
        const zoomTarget = this._proximityZoom(rawDist)
        this._smZoom += (zoomTarget - this._smZoom) * dtA(this.config.model.zoomResponse)
        this._zoomScale.copy(this._smScale).multiplyScalar(this._smZoom)
        this.templeGroup.matrix.compose(this._smPos, this._smQuat, this._zoomScale)
        this.templeGroup.visible = true
        this.audio.updatePosition(this._smPos)
      } else if (this.templeGroup.visible) {
        this.templeGroup.visible = false
        this.audio.mute()
        this.audio.stopNight()
        this.audio.stopRain()
        this.audio.stopThunder()
        this._nextStrike = null
      }
    }

    // Real-time camera ambient illumination estimation (~4 Hz) when in 'none' (real-room AR) mode
    if (this.lightEstimator && this.mindar?.video) {
      if (this.lightEstimator.update(this.mindar.video, now) && !this._envVisible() && this.ambient) {
        const lum = this.lightEstimator.luminance
        this.ambient.intensity = 0.35 + lum * 0.95
        this.ambient.color.setRGB(
          this.lightEstimator.tint.r,
          this.lightEstimator.tint.g,
          this.lightEstimator.tint.b,
        )
      }
    }

    if (this._sky) this._sky.material.uniforms.time.value = now
    if (this._rainMat) this._rainMat.uniforms.time.value = now

    const aCfg = this.config.audio
    const near = aCfg.fullVolDistance ?? 1000
    const far = aCfg.silenceDistance ?? 3000
    const distNow = this._hasPose ? this._smPos.length() : far + 1
    const falloff = Math.min(1, Math.max(0, (far - distNow) / Math.max(far - near, 1e-3)))
    const stormGain = falloff * (aCfg.rainBaseVolume ?? 0.9)

    const rainCfg = this.config.environment.rain
    const stormActive = this._rain?.visible && this.templeGroup.visible

    if (stormActive && rainCfg?.lightning) {
      const iv = rainCfg.strikeInterval
      const nextGap = () => iv[0] + Math.random() * (iv[1] - iv[0])
      if (this._nextStrike == null) this._nextStrike = now + nextGap()
      if (now >= this._nextStrike) {
        this._flash = 1.0
        this._reStrike = now + 0.05 + Math.random() * 0.12
        this._nextStrike = now + nextGap()
        if (rainCfg.thunder) {
          const vol = Math.min(1, 0.3 + 0.8 * stormGain)
          const timerId = setTimeout(() => {
            this._thunderTimers.delete(timerId)
            if (!this._stopped && this.templeGroup.visible) this.audio.playThunder(vol)
          }, 200 + Math.random() * 700)
          this._thunderTimers.add(timerId)
        }
      }
      if (this._reStrike && now >= this._reStrike) {
        this._flash = Math.max(this._flash || 0, 0.6)
        this._reStrike = 0
      }
    } else {
      this._nextStrike = null
    }
    this._flash = (this._flash || 0) * Math.pow(0.02, dt)
    if (this._sky) this._sky.material.uniforms.flash.value = this._flash
    if (this.renderer && this._baseExposure != null) {
      this.renderer.toneMappingExposure = this._baseExposure * (1.0 + this._flash * 2.2)
    }

    if (stormActive) {
      this.audio.startRain()
      this.audio.setRainVolume(stormGain)
    } else {
      this.audio.stopRain()
      this.audio.stopThunder()
    }

    const markerVisible = this.templeGroup.visible
    const isNight = this._isNightNow()
    if (markerVisible && !isNight) this.audio.unmute()
    else this.audio.mute()

    if (markerVisible && isNight) {
      this.audio.startNight()
      this.audio.setNightVolume(falloff * (aCfg.nightBaseVolume ?? 0.8))
    } else {
      this.audio.stopNight()
    }

    this.renderer.render(this.scene, this.camera)

    if (this.evalTelemetry?.enabled) {
      const st = this.stitcher.stats
      this.evalTelemetry.record(dt, {
        tracked: poseValid,
        imuBridging,
        activeFaces: st.activeFaces.join('|') || 'none',
        fusedCount: st.fusedCount,
        pos_x: +this._smPos.x.toFixed(3),
        pos_y: +this._smPos.y.toFixed(3),
        pos_z: +this._smPos.z.toFixed(3),
        handoff_jump_pos: +st.lastHandoffJumpPos.toFixed(4),
        handoff_jump_deg: +st.lastHandoffJumpDeg.toFixed(2),
        reacquire_ms: this.imuBridge.stats.lastReacquireMs,
        room_lum: +this.lightEstimator.luminance.toFixed(3),
        room_kelvin: this.lightEstimator.kelvinApprox,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
      })
    }
  }

  async _refreshWeather() {
    try {
      const env = await weatherApi.get()
      this._weatherIsDay = env.isDay
      this._weatherCloud = env.cloud
      this._weatherPrecip = !!env.precip
      this.audio.setToneFactor(env.audioToneFactor)
      if (this.config.environment.mode === 'realtime') {
        this._applyEnvStyle(this._resolveEnvPreset())
        if (this._rain) this._rain.visible = this._rainWanted()
      }
    } catch {}
  }
}
