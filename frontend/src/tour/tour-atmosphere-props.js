/**
 * HeritageLens — Evening Brass Lamps & Interactive Bronze Ghanta Bell
 * ==================================================================
 * 1. Night-time brass lamps (replacing the old clay diyos), using real 3D models:
 *    • BIG   (lamp-big.glb)   — TWO tall three-tier Om-crested lamps on the plaza
 *      ground, one on each side of the temple's entrance steps.
 *    • SMALL (lamp-small.glb) — pedestal brass diyas seated by raycast on the
 *      temple steps, plinth and terrace ledges, spaced so none overlap.
 *    Flames, glow and warm light pools are added in code and flicker at night.
 *    If a model fails to load, simple procedural brass lamps are used instead.
 * 2. Interactive Courtyard Bronze Ghanta Bell: Tapping the bell swings the
 *    bronze bell + clapper in 3D, rings a multi-partial resonant Himalayan bronze
 *    chime through Web Audio, and flushes nearby pigeons into flight.
 */

import { getProceduralMaterialSet, createContactShadowPlane } from '@/utils/pbr-enhancer';
import { assetUrl } from '@/utils/assetUrl';
import { fetchBinary } from '@/utils/fetchGz';

/* ------------------------------------------------------------------ Lamp models */
const LAMP_MODELS = {
  big: '/assets/models/lamp-big.glb',     // tiered Om brass lamp
  small: '/assets/models/lamp-small.glb', // single pedestal brass diya
};
const LAMP_SIZE = {
  bigHeight: 1.7,    // metres tall (ground lamps in front of the temple)
  smallWidth: 0.32,  // metres, longest horizontal size incl. spout
};
const SMALL_MAX = { low: 6, normal: 18 }; // max small lamps (keeps triangle count phone-friendly)
const SMALL_MIN_GAP = 0.6;  // metres between small lamps (no overlap)
const BIG_X = 2.5;         // big lamps stand this far left/right of the temple's centre line
const BIG_CLEARANCE = 0.9;  // metres kept free around each big lamp
const BIG_FLAME_FALLBACK = { rimsH: [0.32, 0.49, 0.64], radiusFrac: 0.9 }; // used if tier detection fails

const JSM = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/';
const DRACO_DECODER = 'https://www.gstatic.com/draco/versioned/decoders/1.5.6/';
let _lampAssetsPromise = null;

/** Load both .glb files once (they are Draco + WebP compressed). */
function loadLampAssets() {
  if (!_lampAssetsPromise) {
    _lampAssetsPromise = (async () => {
      const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
        import(/* @vite-ignore */ `${JSM}loaders/GLTFLoader.js`),
        import(/* @vite-ignore */ `${JSM}loaders/DRACOLoader.js`),
      ]);
      const draco = new DRACOLoader();
      draco.setDecoderPath(DRACO_DECODER);
      const loader = new GLTFLoader();
      loader.setDRACOLoader(draco);
      const load = async (u) => loader.parseAsync(await fetchBinary(assetUrl(u)), '');
      const [big, small] = await Promise.all([load(LAMP_MODELS.big), load(LAMP_MODELS.small)]);
      draco.dispose();
      return { big, small };
    })().catch((e) => { _lampAssetsPromise = null; throw e; });
  }
  return _lampAssetsPromise;
}



/** Minimal non-indexed geometry merge (position + normal) — keeps one draw call per lamp part. */
function mergeGeos(THREE, geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const withUv = parts.every((p) => p.attributes.uv);
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const uv = withUv ? new Float32Array(n * 2) : null;
  let o = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array, o * 3);
    nor.set(p.attributes.normal.array, o * 3);
    if (withUv) uv.set(p.attributes.uv.array, o * 2);
    o += p.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (withUv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  parts.forEach((p, i) => { if (p !== geos[i]) p.dispose(); });
  return g;
}

/**
 * Convert every mesh of a loaded glTF into ONE float32, non-indexed geometry in the
 * scene's space (node transforms baked, quantised Draco attributes expanded).
 */
function bakeGltfGeometry(THREE, gltf) {
  gltf.scene.updateMatrixWorld(true);
  const geos = [];
  let material = null;
  gltf.scene.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    const pa = g.attributes.position;
    const na = g.attributes.normal;
    const ua = g.attributes.uv;
    const n = pa.count;
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const v = new THREE.Vector3();
    const nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < n; i++) {
      v.set(pa.getX(i), pa.getY(i), pa.getZ(i)).applyMatrix4(o.matrixWorld);
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
      if (na) {
        v.set(na.getX(i), na.getY(i), na.getZ(i)).applyMatrix3(nm).normalize();
        nor[i * 3] = v.x; nor[i * 3 + 1] = v.y; nor[i * 3 + 2] = v.z;
      }
      if (ua) { uv[i * 2] = ua.getX(i); uv[i * 2 + 1] = ua.getY(i); }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (!na) out.computeVertexNormals();
    g.dispose();
    geos.push(out);
    if (!material) material = Array.isArray(o.material) ? o.material[0] : o.material;
  });
  if (!geos.length) throw new Error('lamp model has no meshes');
  const merged = geos.length === 1 ? geos[0] : mergeGeos(THREE, geos);
  if (geos.length > 1) geos.forEach((g) => g.dispose());
  return { geometry: merged, material };
}

/** Axis-aligned stats of a position array. */
function posBounds(pos) {
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

/** Stand the model on y=0, centre its base axis on the origin and scale it. Returns the scale used. */
function fitGeometry(geometry, scaleOf) {
  const pos = geometry.attributes.position.array;
  const b = posBounds(pos);
  const H = b.maxY - b.minY;
  const s = scaleOf(b);
  // base axis = average x/z of the lowest 12 % of vertices (the foot)
  let sx = 0, sz = 0, c = 0;
  const lim = b.minY + H * 0.12;
  for (let i = 0; i < pos.length; i += 3) {
    if (pos[i + 1] <= lim) { sx += pos[i]; sz += pos[i + 2]; c++; }
  }
  const ax = c ? sx / c : (b.minX + b.maxX) / 2;
  const az = c ? sz / c : (b.minZ + b.maxZ) / 2;
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = (pos[i] - ax) * s;
    pos[i + 1] = (pos[i + 1] - b.minY) * s;
    pos[i + 2] = (pos[i + 2] - az) * s;
  }
  geometry.attributes.position.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return s;
}

/**
 * Small diya: find which way the spout points (farthest upper vertex from the axis) and turn
 * the geometry so the spout faces +Z. Returns the wick-tip position in the final geometry space.
 */
function orientSmallLamp(THREE, geometry) {
  const pos = geometry.attributes.position.array;
  const b = posBounds(pos);
  const H = b.maxY;
  const radii = [];
  let far = -1, fx = 0, fy = 0, fz = 0;
  for (let i = 0; i < pos.length; i += 3) {
    if (pos[i + 1] < H * 0.45) continue;
    const r = Math.hypot(pos[i], pos[i + 2]);
    radii.push(r);
    if (r > far) { far = r; fx = pos[i]; fy = pos[i + 1]; fz = pos[i + 2]; }
  }
  radii.sort((a, c) => a - c);
  const r90 = radii[Math.floor(radii.length * 0.9)] || far;
  if (far > r90 * 1.15) {
    const theta = Math.atan2(fz, fx) - Math.PI / 2;
    geometry.rotateY(theta);
    const c = Math.cos(theta), sn = Math.sin(theta);
    return { x: fx * c + fz * sn, y: fy, z: -fx * sn + fz * c, hasSpout: true };
  }
  return { x: 0, y: H * 0.8, z: 0, hasSpout: false }; // round bowl: flame in the middle
}

/**
 * Big lamp: make the flat Om crest face +Z, and find the tier rims from the radial profile
 * (so the rim flames sit where the dishes really are). Returns [{ y, r }, ...].
 */
function analyseBigLamp(THREE, geometry) {
  let pos = geometry.attributes.position.array;
  let b = posBounds(pos);
  const H = b.maxY;

  // crest orientation: the flat (thin) horizontal axis of the top part should face the viewer
  let tMinX = Infinity, tMaxX = -Infinity, tMinZ = Infinity, tMaxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    if (pos[i + 1] < H * 0.8) continue;
    tMinX = Math.min(tMinX, pos[i]); tMaxX = Math.max(tMaxX, pos[i]);
    tMinZ = Math.min(tMinZ, pos[i + 2]); tMaxZ = Math.max(tMaxZ, pos[i + 2]);
  }
  const ex = tMaxX - tMinX;
  const ez = tMaxZ - tMinZ;
  if (isFinite(ex) && ex < ez * 0.8) geometry.rotateY(Math.PI / 2);

  pos = geometry.attributes.position.array;
  b = posBounds(pos);
  const BINS = 90;
  const maxR = new Float32Array(BINS);
  for (let i = 0; i < pos.length; i += 3) {
    const k = Math.min(BINS - 1, Math.floor((pos[i + 1] / H) * BINS));
    const r = Math.hypot(pos[i], pos[i + 2]);
    if (r > maxR[k]) maxR[k] = r;
  }
  const sm = new Float32Array(BINS);
  for (let k = 0; k < BINS; k++) {
    let a = 0, c = 0;
    for (let j = -1; j <= 1; j++) { const q = k + j; if (q >= 0 && q < BINS) { a += maxR[q]; c++; } }
    sm[k] = a / c;
  }
  let globalMax = 0;
  for (let k = Math.floor(BINS * 0.1); k < BINS; k++) globalMax = Math.max(globalMax, sm[k]);
  const peaks = [];
  const W = 3;
  for (let k = Math.floor(BINS * 0.15); k < Math.floor(BINS * 0.85); k++) {
    let isMax = sm[k] > globalMax * 0.55;
    for (let j = -W; j <= W && isMax; j++) {
      const q = k + j;
      if (q < 0 || q >= BINS || q === k) continue;
      if (sm[q] > sm[k] || (sm[q] === sm[k] && q < k)) isMax = false;
    }
    if (isMax) {
      const y = ((k + 0.5) / BINS) * H;
      const rim = Math.max(maxR[k], maxR[Math.max(0, k - 1)], maxR[Math.min(BINS - 1, k + 1)]);
      if (!peaks.length || y - peaks[peaks.length - 1].y > H * 0.08) peaks.push({ y, r: rim });
    }
  }
  if (peaks.length >= 2 && peaks.length <= 4) return peaks;
  const halfW = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2;
  return BIG_FLAME_FALLBACK.rimsH.map((f) => ({ y: f * H, r: halfW * BIG_FLAME_FALLBACK.radiusFrac }));
}

/** Greedy no-overlap filter: keeps a spot only if it is >= minGap from every kept one. */
function spreadSpots(spots, minGap) {
  const kept = [];
  for (const s of spots) {
    if (kept.every((k) => k.pos.distanceTo(s.pos) >= minGap)) kept.push(s);
  }
  return kept;
}

/** Pick `cap` spots spread evenly through the list. */
function evenSubset(list, cap) {
  if (list.length <= cap) return list;
  const out = [];
  for (let i = 0; i < cap; i++) out.push(list[Math.floor((i * list.length) / cap)]);
  return out;
}

/** Profile (r, y) of the small pedestal brass diya (foot → stem → carved bowl). Height ≈ 0.175. */
function smallDiyaProfile(THREE) {
  const v = (r, y) => new THREE.Vector2(r, y);
  return [
    v(0, 0), v(0.095, 0), v(0.100, 0.010), v(0.088, 0.026), v(0.062, 0.040),
    v(0.034, 0.054), v(0.030, 0.080), v(0.040, 0.094), v(0.062, 0.102),
    v(0.098, 0.112), v(0.118, 0.126),
    // carved band (ridged like the hammered leaf pattern of the reference diya)
    v(0.121, 0.132), v(0.127, 0.138), v(0.121, 0.144), v(0.128, 0.150), v(0.122, 0.156), v(0.129, 0.162),
    v(0.131, 0.170), v(0.122, 0.173), v(0.112, 0.162), v(0.092, 0.146), v(0.050, 0.138), v(0, 0.136),
  ];
}

/** Profile of the three-tier lamp body (design height ≈ 0.72 before the crest). */
const BIG_TIER_BASE_Y = [0.20, 0.37, 0.54];
const BIG_TIER_RADIUS = [0.205, 0.188, 0.200];
function bigLampProfile(THREE) {
  const v = (r, y) => new THREE.Vector2(r, y);
  const pts = [
    v(0, 0), v(0.190, 0), v(0.200, 0.012), v(0.190, 0.030), v(0.150, 0.055),
    v(0.100, 0.075), v(0.070, 0.095), v(0.055, 0.140), v(0.045, 0.185),
  ];
  BIG_TIER_BASE_Y.forEach((yb, i) => {
    const r = BIG_TIER_RADIUS[i];
    // dish: underside → flared rim → inner surface back toward the stem
    pts.push(
      v(r * 0.30, yb), v(r * 0.75, yb + 0.015), v(r, yb + 0.045), v(r * 1.02, yb + 0.062),
      v(r * 0.97, yb + 0.068), v(r * 0.72, yb + 0.045), v(r * 0.30, yb + 0.030), v(0.034, yb + 0.030),
    );
    if (i < BIG_TIER_BASE_Y.length - 1) {
      // fluted column to the next tier
      pts.push(v(0.030, yb + 0.060), v(0.046, yb + 0.090), v(0.052, yb + 0.110), v(0.040, yb + 0.135), v(0.036, yb + 0.150));
    } else {
      // neck up to the Om crest
      pts.push(v(0.030, yb + 0.060), v(0.050, yb + 0.090), v(0.055, yb + 0.110), v(0.035, yb + 0.130), v(0.030, yb + 0.185));
    }
  });
  return pts;
}

/** Leaf/teardrop outline (pointed top, round bottom) used for the Om crest frame. Centre at origin. */
function teardropPath(path, k) {
  path.moveTo(0, 0.13 * k);
  path.bezierCurveTo(0.03 * k, 0.07 * k, 0.09 * k, 0.03 * k, 0.09 * k, -0.04 * k);
  path.bezierCurveTo(0.09 * k, -0.10 * k, 0.05 * k, -0.13 * k, 0, -0.13 * k);
  path.bezierCurveTo(-0.05 * k, -0.13 * k, -0.09 * k, -0.10 * k, -0.09 * k, -0.04 * k);
  path.bezierCurveTo(-0.09 * k, 0.03 * k, -0.03 * k, 0.07 * k, 0, 0.13 * k);
  return path;
}

/** Glowing "ॐ" on a transparent canvas (falls back to a plain golden glow if no glyph is available). */
function makeOmTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 200px "Noto Sans Devanagari","Nirmala UI","Mangal","Kohinoor Devanagari","Arial Unicode MS",sans-serif';
  g.shadowColor = 'rgba(255,170,40,0.95)';
  g.shadowBlur = 26;
  g.fillStyle = '#ffd66b';
  g.fillText('\u0950', 128, 132);
  g.shadowBlur = 0;
  g.fillStyle = '#fff1b8';
  g.fillText('\u0950', 128, 132);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class TourAtmosphereProps {
  constructor(THREE, scene, camera, domEl, { templeGroup, templeBox, audioCtx, lowTier = false, onRing } = {}) {
    this.THREE = THREE;
    this.scene = scene;
    this.camera = camera;
    this.el = domEl;
    this.templeGroup = templeGroup;
    this.templeBox = templeBox;
    this.audioCtx = audioCtx || null;
    this.lowTier = lowTier;
    this.onRing = onRing || null;

    this.group = new THREE.Group();
    this.group.name = 'AtmosphereProps';
    this.scene.add(this.group);

    this._diyoSpots = [];   // small brass diyas seated on the temple
    this._glowMats = [];    // materials whose emissive follows the night glow
    this._disposed = false;
    this._flameSpots = [];  // every flame (small diyas + big-lamp tier flames)
    this._bigLamps = [];
    this._diyoGlow = 0;
    this._diyoLights = [];
    this._bellSwingAmp = 0;
    this._bellSwingPhase = 0;
    this._clapperPhase = 0;
    this._disposables = [];
    this._dummy = new THREE.Object3D();
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._hitMeshes = [];

    this._buildDiyos();
    this._buildGhantaBell();
    this._bindBellTap();
  }

  _track(obj) {
    this._disposables.push(obj);
    return obj;
  }

  /** Work out lamp positions (raycast + no-overlap), add light pools, then load the lamp models. */
  _buildDiyos() {
    const { THREE, templeGroup, templeBox } = this;
    if (!templeGroup || !templeBox) return;

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    templeBox.getSize(size);
    templeBox.getCenter(center);

    const halfW = size.x * 0.5;
    const minY = templeBox.min.y;
    const maxY = templeBox.max.y;
    this._lampObjects = [];

    // Candidate (x, z, startY) positions along front stairs, plinth perimeter & terraces
    const candidates = [
      // Front entrance balustrade steps & parapet ledges (left & right ascending pairs)
      [-1.32, center.z + halfW * 0.68, minY + size.y * 0.42],
      [1.32, center.z + halfW * 0.68, minY + size.y * 0.42],
      [-1.32, center.z + halfW * 0.56, minY + size.y * 0.42],
      [1.32, center.z + halfW * 0.56, minY + size.y * 0.42],
      [-1.32, center.z + halfW * 0.44, minY + size.y * 0.42],
      [1.32, center.z + halfW * 0.44, minY + size.y * 0.42],

      // Flanking Garuda pillar & outer front plinth edge
      [-0.65, center.z + halfW * 0.88, minY + size.y * 0.30],
      [0.65, center.z + halfW * 0.88, minY + size.y * 0.30],
      [-2.15, center.z + halfW * 0.78, minY + size.y * 0.32],
      [2.15, center.z + halfW * 0.78, minY + size.y * 0.32],
      [-3.55, center.z + halfW * 0.78, minY + size.y * 0.32],
      [3.55, center.z + halfW * 0.78, minY + size.y * 0.32],
      [-4.65, center.z + halfW * 0.78, minY + size.y * 0.32],
      [4.65, center.z + halfW * 0.78, minY + size.y * 0.32],

      // Side & rear plinth perimeter
      [center.x + halfW * 0.76, center.z + 2.2, minY + size.y * 0.32],
      [center.x + halfW * 0.76, center.z - 2.2, minY + size.y * 0.32],
      [center.x - halfW * 0.76, center.z + 2.2, minY + size.y * 0.32],
      [center.x - halfW * 0.76, center.z - 2.2, minY + size.y * 0.32],
      [-2.4, center.z - halfW * 0.76, minY + size.y * 0.32],
      [0.0, center.z - halfW * 0.76, minY + size.y * 0.32],
      [2.4, center.z - halfW * 0.76, minY + size.y * 0.32],

      // First & second terrace balcony rims
      [-3.1, center.z + halfW * 0.50, minY + size.y * 0.52],
      [-1.7, center.z + halfW * 0.50, minY + size.y * 0.52],
      [1.7, center.z + halfW * 0.50, minY + size.y * 0.52],
      [3.1, center.z + halfW * 0.50, minY + size.y * 0.52],
      [-2.1, center.z + halfW * 0.35, minY + size.y * 0.68],
      [0.0, center.z + halfW * 0.35, minY + size.y * 0.68],
      [2.1, center.z + halfW * 0.35, minY + size.y * 0.68],
    ];

    templeGroup.updateMatrixWorld(true);
    const prevVis = templeGroup.visible;
    templeGroup.visible = true;
    const rc = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);

    // TWO big lamps on the ground, tucked as close to the temple as its steps/plinth allow:
    // start inside the footprint and walk outward until the whole lamp base is on bare ground.
    const groundClear = (x, z) => [[0, 0], [0.42, 0], [-0.42, 0], [0, 0.42], [0, -0.42]].every(([dx, dz]) => {
      rc.set(new THREE.Vector3(x + dx, 2.0, z + dz), down);
      const h = rc.intersectObject(templeGroup, true)[0];
      return !h || h.point.y < 0.1;
    });
    this._bigSpots = [];
    for (const sx of [-1, 1]) {
      const x = sx * BIG_X;
      let z = templeBox.max.z - 0.5;
      const zLimit = templeBox.max.z + 4;
      while (z < zLimit && !groundClear(x, z)) z += 0.15;
      this._bigSpots.push({ x, z: z + 0.1 });
    }
    // keep clear of the Ghanta bell at (-5.6, 8.2)
    this._bigSpots = this._bigSpots.filter((b) => Math.hypot(b.x + 5.6, b.z - 8.2) > 1.8);
    const frontZ = this._bigSpots.length
      ? this._bigSpots.reduce((a, b) => a + b.z, 0) / this._bigSpots.length
      : templeBox.max.z + 1.0;
    this._frontZ = frontZ;

    let raw = [];
    for (const [cx, cz, startY] of candidates) {
      rc.set(new THREE.Vector3(cx, Math.min(maxY - 0.5, startY), cz), down);
      const hit = rc.intersectObject(templeGroup, true)[0];
      if (hit && hit.point.y >= minY + 0.08 && hit.point.y <= minY + size.y * 0.72) {
        raw.push({ pos: new THREE.Vector3(hit.point.x, hit.point.y + 0.004, hit.point.z) });
      }
    }
    templeGroup.visible = prevVis;

    // never stand a small lamp inside a big lamp's footprint
    raw = raw.filter((sp) => this._bigSpots.every((b) => (
      Math.hypot(sp.pos.x - b.x, sp.pos.z - b.z) >= BIG_CLEARANCE || sp.pos.y > LAMP_SIZE.bigHeight + 0.2
    )));
    // no two small lamps overlap, then thin out evenly on weak devices
    let spots = spreadSpots(raw, SMALL_MIN_GAP);
    spots = evenSubset(spots, this.lowTier ? SMALL_MAX.low : SMALL_MAX.normal);
    this._diyoSpots = spots;

    this._buildLightPools({ minY, center, halfW, frontZ });

    loadLampAssets()
      .then((assets) => {
        if (this._disposed) return;
        this._placeModelLamps(assets);
      })
      .catch((err) => {
        console.warn('[tour/props] lamp models unavailable — using procedural lamps', err);
        if (!this._disposed) this._placeProceduralLamps();
      });
  }

  /** Warm golden point light pools (mid/high only). */
  _buildLightPools({ minY, center, halfW, frontZ }) {
    const { THREE } = this;
    if (this.lowTier) return;
    const stepLight = new THREE.PointLight(0xff9c34, 0, 18, 1.45);
    stepLight.position.set(0, minY + 1.6, center.z + halfW * 0.62);
    const porchLight = new THREE.PointLight(0xff8e24, 0, 20, 1.45);
    porchLight.position.set(0, minY + 3.8, center.z + halfW * 0.36);
    this.group.add(stepLight, porchLight);
    this._diyoLights.push(
      { light: stepLight, baseIntensity: 7.5, phase: 0.4 },
      { light: porchLight, baseIntensity: 5.5, phase: 2.1 },
    );
    if (this._bigSpots.length) {
      const groundLight = new THREE.PointLight(0xffa13a, 0, 15, 1.5);
      groundLight.position.set(0, 1.3, frontZ + 0.2);
      this.group.add(groundLight);
      this._diyoLights.push({ light: groundLight, baseIntensity: 6.0, phase: 3.3 });
    }
  }

  /** Clone the model's material and give it a warm emissive that follows the night glow. */
  _prepLampMaterial(src) {
    const { THREE } = this;
    const m = src ? src.clone() : new THREE.MeshStandardMaterial({ color: 0xd9a83a, metalness: 0.9, roughness: 0.3 });
    if (m.emissive) {
      m.emissive = new THREE.Color(0x7a4510);
      m.emissiveIntensity = 0;
    }
    if ('envMapIntensity' in m) m.envMapIntensity = 1.4;
    this._track(m);
    this._glowMats.push(m);
    return m;
  }

  /** Real 3D lamps: TWO big ones on the ground, small ones on the temple. */
  _placeModelLamps(assets) {
    const { THREE } = this;
    const dummy = this._dummy;
    const up = new THREE.Vector3(0, 1, 0);

    // ---- small diya geometry: stand on y=0, spout toward +Z, wick-tip position
    const smallBake = bakeGltfGeometry(THREE, assets.small);
    fitGeometry(smallBake.geometry, (b) => LAMP_SIZE.smallWidth / Math.max(b.maxX - b.minX, b.maxZ - b.minZ));
    const tip = orientSmallLamp(THREE, smallBake.geometry);
    smallBake.geometry.computeBoundingSphere();
    this._track(smallBake.geometry);
    const smallMat = this._prepLampMaterial(smallBake.material);

    if (this._diyoSpots.length) {
      const diyas = new THREE.InstancedMesh(smallBake.geometry, smallMat, this._diyoSpots.length);
      diyas.frustumCulled = false;
      diyas.name = 'SmallBrassDiyas';
      this._lampObjects.push(diyas);
      this._diyoSpots.forEach((d, idx) => {
        const yaw = (Math.random() - 0.5) * 0.9; // spout faces the visitor, small natural variation
        dummy.position.copy(d.pos);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        diyas.setMatrixAt(idx, dummy.matrix);
        const t = new THREE.Vector3(tip.x, 0, tip.z).applyAxisAngle(up, yaw);
        this._flameSpots.push({
          pos: new THREE.Vector3(d.pos.x + t.x, d.pos.y + tip.y, d.pos.z + t.z),
          phase: Math.random() * Math.PI * 2,
          speed: 5.5 + Math.random() * 4.2,
          s: 0.62,
        });
      });
      diyas.instanceMatrix.needsUpdate = true;
      this.group.add(diyas);
    }

    // ---- big lamp geometry: 1.7 m tall, Om crest facing +Z, tier rims detected
    const bigBake = bakeGltfGeometry(THREE, assets.big);
    fitGeometry(bigBake.geometry, (b) => LAMP_SIZE.bigHeight / (b.maxY - b.minY));
    const tiers = analyseBigLamp(THREE, bigBake.geometry);
    bigBake.geometry.computeBoundingBox();
    bigBake.geometry.computeBoundingSphere();
    this._track(bigBake.geometry);
    const bigMat = this._prepLampMaterial(bigBake.material);
    console.info('[tour/props] big lamp tiers (y, radius):', tiers.map((t) => `${t.y.toFixed(2)}, ${t.r.toFixed(2)}`));

    for (const b of this._bigSpots) {
      const lamp = new THREE.Mesh(bigBake.geometry, bigMat);
      lamp.name = 'BigBrassLamp';
      lamp.position.set(b.x, 0, b.z);
      lamp.castShadow = !this.lowTier;
      lamp.receiveShadow = !this.lowTier;
      this.group.add(lamp);
      this._bigLamps.push(lamp);
      this._lampObjects.push(lamp);

      const contact = createContactShadowPlane(THREE, 1.1, 1.1, 0.45);
      contact.position.set(b.x, 0.006, b.z);
      this.group.add(contact);
      this._lampObjects.push(contact);

      // ring of 8 small flames on every tier rim
      tiers.forEach((tr, ti) => {
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2 + ti * 0.2;
          this._flameSpots.push({
            pos: new THREE.Vector3(b.x + Math.cos(ang) * tr.r * 0.92, tr.y + 0.01, b.z + Math.sin(ang) * tr.r * 0.92),
            phase: Math.random() * Math.PI * 2,
            speed: 6.0 + Math.random() * 4.5,
            s: 0.42,
          });
        }
      });
    }

    this._finishFlames();
    console.info(`[tour/props] placed ${this._diyoSpots.length} small + ${this._bigLamps.length} big brass lamps (3D models)`);
  }

  /** Fallback: simple procedural brass lamps (used only if the .glb files cannot load). */
  _placeProceduralLamps() {
    const { THREE } = this;
    const dummy = this._dummy;
    const brassMat = this._track(new THREE.MeshStandardMaterial({
      color: 0xd9a83a, metalness: 0.92, roughness: 0.27, envMapIntensity: 1.5,
      emissive: new THREE.Color(0x8a4a0c), emissiveIntensity: 0.0,
    }));
    this._glowMats.push(brassMat);
    const FLAME_OFF = { x: 0.20, y: 0.158 };

    if (this._diyoSpots.length) {
      const bodyGeo = new THREE.LatheGeometry(smallDiyaProfile(THREE), this.lowTier ? 10 : 18);
      const spout = new THREE.ConeGeometry(0.036, 0.11, 10);
      spout.rotateZ(-Math.PI / 2);
      spout.scale(1, 0.7, 1);
      spout.translate(0.15, FLAME_OFF.y, 0);
      const diyaGeo = this._track(mergeGeos(THREE, [bodyGeo, spout]));
      bodyGeo.dispose();
      spout.dispose();
      const diyas = new THREE.InstancedMesh(diyaGeo, brassMat, this._diyoSpots.length);
      diyas.frustumCulled = false;
      this._lampObjects.push(diyas);
      this._diyoSpots.forEach((d, idx) => {
        const yaw = -Math.PI / 2 + (Math.random() - 0.5) * 0.9;
        dummy.position.copy(d.pos);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        diyas.setMatrixAt(idx, dummy.matrix);
        this._flameSpots.push({
          pos: new THREE.Vector3(
            d.pos.x + Math.cos(yaw) * FLAME_OFF.x,
            d.pos.y + FLAME_OFF.y,
            d.pos.z - Math.sin(yaw) * FLAME_OFF.x,
          ),
          phase: Math.random() * Math.PI * 2,
          speed: 5.5 + Math.random() * 4.2,
          s: 0.62,
        });
      });
      diyas.instanceMatrix.needsUpdate = true;
      this.group.add(diyas);
    }

    const BIG_SCALE = LAMP_SIZE.bigHeight;
    const bodyGeo = new THREE.LatheGeometry(bigLampProfile(THREE), this.lowTier ? 20 : 36);
    const outer = teardropPath(new THREE.Shape(), 1);
    outer.holes.push(teardropPath(new THREE.Path(), 0.76));
    const frameGeo = new THREE.ExtrudeGeometry(outer, { depth: 0.022, bevelEnabled: false, curveSegments: 12 });
    frameGeo.translate(0, 0.865, -0.011);
    const neck = new THREE.CylinderGeometry(0.018, 0.026, 0.07, 10);
    neck.translate(0, 0.735, 0);
    const bigGeo = this._track(mergeGeos(THREE, [bodyGeo, frameGeo, neck]));
    bodyGeo.dispose(); frameGeo.dispose(); neck.dispose();

    const omMat = this._track(new THREE.MeshBasicMaterial({
      map: this._track(makeOmTexture(THREE)), transparent: true, opacity: 0,
      depthWrite: false, side: THREE.DoubleSide, fog: false,
    }));
    this._omMat = omMat;
    const omGeo = this._track(new THREE.PlaneGeometry(0.135, 0.135));

    for (const b of this._bigSpots) {
      const lamp = new THREE.Group();
      lamp.position.set(b.x, 0, b.z);
      lamp.scale.setScalar(BIG_SCALE);
      const body = new THREE.Mesh(bigGeo, brassMat);
      body.castShadow = !this.lowTier;
      lamp.add(body);
      const omF = new THREE.Mesh(omGeo, omMat);
      omF.position.set(0, 0.865, 0.004);
      omF.renderOrder = 7;
      const omB = omF.clone();
      omB.position.z = -0.004;
      omB.rotation.y = Math.PI;
      lamp.add(omF, omB);
      this.group.add(lamp);
      this._bigLamps.push(lamp);
      this._lampObjects.push(lamp);
      lamp.updateMatrixWorld(true);
      BIG_TIER_BASE_Y.forEach((yb, ti) => {
        const rr = BIG_TIER_RADIUS[ti] * 0.93;
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2 + ti * 0.2;
          const local = new THREE.Vector3(Math.cos(ang) * rr, yb + 0.068, Math.sin(ang) * rr);
          lamp.localToWorld(local);
          this._flameSpots.push({ pos: local, phase: Math.random() * Math.PI * 2, speed: 6.0 + Math.random() * 4.5, s: 0.42 });
        }
      });
    }
    this._finishFlames();
    console.info(`[tour/props] placed ${this._diyoSpots.length} small + ${this._bigLamps.length} big brass lamps (procedural fallback)`);
  }

  /**
   * Realistic flames: one InstancedMesh of camera-facing quads with a procedural flame shader —
   * teardrop silhouette, blue base, white-yellow core, orange edge, noise-driven licking motion,
   * flicker/sway and a soft additive halo. Everything animates on the GPU (no per-frame matrices).
   */
  _finishFlames() {
    const { THREE } = this;
    if (!this._flameSpots.length) return;
    const dummy = this._dummy;
    const n = this._flameSpots.length;

    const geo = this._track(new THREE.PlaneGeometry(1, 1));
    geo.translate(0, 0.5, 0); // base of the flame at the instance origin
    const seeds = new Float32Array(n * 2);
    this._flameSpots.forEach((d, i) => {
      seeds[i * 2] = d.phase;
      seeds[i * 2 + 1] = d.speed;
    });
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 2));

    const mat = this._track(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uGlow: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec2 aSeed;
        uniform float uTime;
        varying vec2 vUv;
        varying float vPhase;
        const float HQ = 0.34;           // quad height (m) at scale 1
        void main() {
          vUv = uv;
          vPhase = aSeed.x;
          float s = length(instanceMatrix[0].xyz);
          vec3 wp = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 toCam = cameraPosition - wp;
          toCam.y = 0.0;
          float l = length(toCam);
          toCam = l > 1e-4 ? toCam / l : vec3(0.0, 0.0, 1.0);
          vec3 right = vec3(toCam.z, 0.0, -toCam.x);   // upright billboard facing the camera
          float f1 = sin(uTime * aSeed.y + aSeed.x);
          float f2 = sin(uTime * aSeed.y * 1.73 + aSeed.x * 2.1);
          float hs = 0.90 + 0.12 * f1 + 0.06 * f2;     // height flicker
          float ws = 0.94 + 0.06 * f1;
          float y = position.y;
          float sway = sin(uTime * 4.2 + aSeed.x) * 0.05 * y * y + sin(uTime * 7.1 + aSeed.x * 1.7) * 0.02 * y;
          vec3 p = wp
                 + right * ((position.x * 0.5 * HQ * ws + sway * HQ * 0.5) * s)
                 + vec3(0.0, 1.0, 0.0) * (y * HQ * hs * s);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        uniform float uGlow;
        varying vec2 vUv;
        varying float vPhase;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          float ux = (vUv.x - 0.5) * 2.0;
          float fy = clamp((vUv.y - 0.05) / 0.80, 0.0, 1.0);
          float fx = ux / 0.6;

          // licking motion: noise scrolls upward, stronger toward the tip
          float n1 = vnoise(vec2(fx * 1.6 + vPhase * 3.0, fy * 2.4 - uTime * 2.8));
          float n2 = vnoise(vec2(fx * 3.8 - vPhase, fy * 5.0 - uTime * 5.5));
          float xx = fx + ((n1 - 0.5) * 0.55 + (n2 - 0.5) * 0.22) * fy;

          // teardrop: round bottom, widest ~20 % up, pointed tip
          float w = sin(pow(fy, 0.45) * 3.14159265);
          float d = abs(xx) / max(w, 0.001);
          float body = 1.0 - smoothstep(0.55, 1.0, d);
          body *= 1.0 - smoothstep(0.80, 1.0, fy + (n1 - 0.5) * 0.15);

          float core = (1.0 - smoothstep(0.0, 0.75, d)) * (1.0 - smoothstep(0.0, 0.8, fy));
          vec3 cOuter = vec3(1.00, 0.36, 0.04);
          vec3 cMid   = vec3(1.00, 0.68, 0.16);
          vec3 cCore  = vec3(1.00, 0.96, 0.78);
          vec3 col = mix(cOuter, cMid, smoothstep(0.1, 0.9, 1.0 - d));
          col = mix(col, cCore, core * 0.95);
          col = mix(vec3(0.30, 0.45, 1.0), col, smoothstep(0.0, 0.10, fy));  // blue base of the wick
          col *= mix(1.0, 0.7, fy);
          float flame = body * (0.35 + 0.65 * (1.0 - fy * 0.5));

          // soft warm halo around the flame
          vec2 hp = vec2(ux * 0.95, (vUv.y - 0.32) * 1.5);
          float halo = exp(-dot(hp, hp) * 6.5) * 0.30;

          vec3 outc = col * flame * 1.5 + vec3(1.0, 0.55, 0.15) * halo;
          gl_FragColor = vec4(outc * uGlow, 1.0);
        }`,
    }));
    this._flameMat = mat;

    this._flames = new THREE.InstancedMesh(geo, mat, n);
    this._flames.frustumCulled = false;
    this._flames.renderOrder = 8;
    this._flameSpots.forEach((d, idx) => {
      dummy.position.copy(d.pos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(d.s);
      dummy.updateMatrix();
      this._flames.setMatrixAt(idx, dummy.matrix);
    });
    this._flames.instanceMatrix.needsUpdate = true;
    this._flames.visible = false;
    this.group.add(this._flames);
    // lamps stay hidden until update() decides it is evening (no one-frame flash by day)
    for (const o of this._lampObjects || []) o.visible = false;
  }

  /** Build Newari Courtyard Bronze Ghanta Temple Bell near the front-right approach. */
  _buildGhantaBell() {
    const { THREE } = this;
    const stoneTex = getProceduralMaterialSet(THREE, 'stone');
    const woodTex = getProceduralMaterialSet(THREE, 'timber');
    const bronzeTex = getProceduralMaterialSet(THREE, 'bronze');

    const stoneMat = this._track(new THREE.MeshStandardMaterial({
      color: 0x9b9288,
      map: this.lowTier ? null : stoneTex.map,
      normalMap: this.lowTier ? null : stoneTex.normalMap,
      roughnessMap: this.lowTier ? null : stoneTex.roughnessMap,
      roughness: 0.90,
      metalness: 0.04,
    }));
    const woodMat = this._track(new THREE.MeshStandardMaterial({
      color: 0x623b26,
      map: this.lowTier ? null : woodTex.map,
      normalMap: this.lowTier ? null : woodTex.normalMap,
      roughnessMap: this.lowTier ? null : woodTex.roughnessMap,
      roughness: 0.82,
      metalness: 0.03,
    }));
    const bronzeMat = this._track(new THREE.MeshStandardMaterial({
      color: 0xc89a4b,
      map: this.lowTier ? null : bronzeTex.map,
      normalMap: this.lowTier ? null : bronzeTex.normalMap,
      roughnessMap: this.lowTier ? null : bronzeTex.roughnessMap,
      metalness: 0.85,
      roughness: 0.32,
      envMapIntensity: 1.5,
    }));

    const bellGroup = new THREE.Group();
    // Front-left courtyard approach: unobstructed by Pari's right-side bubble and balances hero framing
    bellGroup.position.set(-5.6, 0, 8.2);
    bellGroup.scale.setScalar(0.86);
    bellGroup.rotation.y = 0.40;
    this.group.add(bellGroup);
    this._bellGroup = bellGroup;

    // Soft contact AO pad under plinth
    const contact = createContactShadowPlane(THREE, 2.4, 2.0, 0.48);
    contact.position.y = 0.005;
    bellGroup.add(contact);

    // 2-step chamfered carved stone plinth + bronze corner lotus caps
    const base1 = new THREE.Mesh(this._track(new THREE.BoxGeometry(1.62, 0.22, 1.22)), stoneMat);
    base1.position.y = 0.11;
    const base2 = new THREE.Mesh(this._track(new THREE.BoxGeometry(1.30, 0.22, 0.90)), stoneMat);
    base2.position.y = 0.33;
    const molding = new THREE.Mesh(this._track(new THREE.BoxGeometry(1.38, 0.06, 0.98)), stoneMat);
    molding.position.y = 0.44;
    base1.castShadow = base1.receiveShadow = !this.lowTier;
    base2.castShadow = base2.receiveShadow = !this.lowTier;
    molding.castShadow = molding.receiveShadow = !this.lowTier;
    bellGroup.add(base1, base2, molding);

    // Twin octagonal sal-wood pillars + stone column collars + carved crossbeam + angled brackets + bronze gajur finial
    const postGeo = this._track(new THREE.CylinderGeometry(0.082, 0.098, 2.25, 8));
    const collarGeo = this._track(new THREE.BoxGeometry(0.26, 0.12, 0.26));
    const postL = new THREE.Mesh(postGeo, woodMat);
    postL.position.set(-0.46, 1.58, 0);
    const postR = new THREE.Mesh(postGeo, woodMat);
    postR.position.set(0.46, 1.58, 0);
    const colL = new THREE.Mesh(collarGeo, stoneMat);
    colL.position.set(-0.46, 0.50, 0);
    const colR = new THREE.Mesh(collarGeo, stoneMat);
    colR.position.set(0.46, 0.50, 0);

    // Angled Newari wooden strut brackets (tunal) under crossbeam
    const strutGeo = this._track(new THREE.BoxGeometry(0.08, 0.46, 0.10));
    const strutL = new THREE.Mesh(strutGeo, woodMat);
    strutL.position.set(-0.34, 2.52, 0);
    strutL.rotation.z = -0.68;
    const strutR = new THREE.Mesh(strutGeo, woodMat);
    strutR.position.set(0.34, 2.52, 0);
    strutR.rotation.z = 0.68;

    const beam = new THREE.Mesh(this._track(new THREE.BoxGeometry(1.52, 0.16, 0.26)), woodMat);
    beam.position.set(0, 2.74, 0);
    const eave = new THREE.Mesh(this._track(new THREE.BoxGeometry(1.72, 0.08, 0.38)), stoneMat);
    eave.position.set(0, 2.86, 0);
    const ridgeCap = new THREE.Mesh(this._track(new THREE.BoxGeometry(1.44, 0.06, 0.24)), bronzeMat);
    ridgeCap.position.set(0, 2.93, 0);
    const gajur = new THREE.Mesh(this._track(new THREE.ConeGeometry(0.085, 0.28, 12)), bronzeMat);
    gajur.position.set(0, 3.10, 0);

    [postL, postR, colL, colR, strutL, strutR, beam, eave, ridgeCap, gajur].forEach((m) => {
      m.castShadow = !this.lowTier;
      m.receiveShadow = !this.lowTier;
    });
    bellGroup.add(postL, postR, colL, colR, strutL, strutR, beam, eave, ridgeCap, gajur);

    // Swinging bronze bell assembly pivoted cleanly under crossbeam
    const pivot = new THREE.Group();
    pivot.position.set(0, 2.66, 0);
    bellGroup.add(pivot);
    this._bellPivot = pivot;

    const rod = new THREE.Mesh(this._track(new THREE.CylinderGeometry(0.022, 0.022, 0.30, 8)), bronzeMat);
    rod.position.y = -0.15;
    pivot.add(rod);

    // Authentic Himalayan flared bronze bell profile
    const bellProfile = [
      new THREE.Vector2(0.02, 0.0),
      new THREE.Vector2(0.11, -0.04),
      new THREE.Vector2(0.18, -0.16),
      new THREE.Vector2(0.22, -0.38),
      new THREE.Vector2(0.32, -0.58),
      new THREE.Vector2(0.36, -0.64),
      new THREE.Vector2(0.33, -0.66),
      new THREE.Vector2(0.28, -0.56),
      new THREE.Vector2(0.15, -0.18),
      new THREE.Vector2(0.02, -0.06),
    ];
    const bellGeo = this._track(new THREE.LatheGeometry(bellProfile, 22));
    const bellBody = new THREE.Mesh(bellGeo, bronzeMat);
    bellBody.position.y = -0.28;
    bellBody.castShadow = !this.lowTier;
    pivot.add(bellBody);

    // Internal pendulum clapper + hanging striker cord
    const clapperPivot = new THREE.Group();
    clapperPivot.position.y = -0.34;
    pivot.add(clapperPivot);
    this._clapperPivot = clapperPivot;
    const clapperBall = new THREE.Mesh(this._track(new THREE.SphereGeometry(0.055, 10, 8)), bronzeMat);
    clapperBall.position.y = -0.56;
    const clapperCord = new THREE.Mesh(this._track(new THREE.CylinderGeometry(0.01, 0.01, 0.65, 6)), bronzeMat);
    clapperCord.position.y = -0.35;
    clapperPivot.add(clapperCord, clapperBall);

    // Invisible click target sphere centered on the bell
    const hitGeo = this._track(new THREE.SphereGeometry(0.75, 10, 8));
    const hitMat = this._track(new THREE.MeshBasicMaterial({ visible: false }));
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.position.set(0, -0.55, 0);
    hit.userData.isGhantaBell = true;
    pivot.add(hit);
    this._hitMeshes.push(hit);
  }

  _bindBellTap() {
    let downX = 0;
    let downY = 0;
    let downT = 0;
    const down = (e) => {
      downX = e.clientX;
      downY = e.clientY;
      downT = performance.now();
    };
    const up = (e) => {
      if (!this.group.visible || !this._hitMeshes.length) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10 || performance.now() - downT >= 400) return;
      const rect = this.el.getBoundingClientRect();
      this._ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this._ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._raycaster.setFromCamera(this._ndc, this.camera);
      const hit = this._raycaster.intersectObjects(this._hitMeshes, false)[0];
      if (hit?.object?.userData?.isGhantaBell) {
        this.ringBell();
      }
    };
    this.el.addEventListener('pointerdown', down);
    this.el.addEventListener('pointerup', up);
    this._teardownTap = () => {
      this.el.removeEventListener('pointerdown', down);
      this.el.removeEventListener('pointerup', up);
    };
  }

  /** Trigger bell swing, synthesized Himalayan bronze resonance, and pigeon flush. */
  ringBell() {
    this._bellSwingAmp = 0.34;
    this._bellSwingPhase = 0;
    this._clapperPhase = -0.35;
    this._playBronzeChime();
    if (this.onRing && this._bellGroup) {
      this.onRing(this._bellGroup.position);
    }
  }

  _playBronzeChime() {
    const ctx = this.audioCtx;
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') ctx.resume().catch(() => { });
      const now = ctx.currentTime;
      const dist = this._bellGroup
        ? this.camera.position.distanceTo(this._bellGroup.position)
        : 6;
      const gainScale = Math.max(0.08, Math.min(0.65, 5.2 / Math.max(2.5, dist)));

      // Authentic bronze bell inharmonic partials (hum, prime, tierce, quint, nominal)
      const partials = [
        [242, 0.36, 4.2],
        [484, 0.44, 3.4],
        [581, 0.28, 2.8],
        [726, 0.22, 2.2],
        [972, 0.16, 1.5],
        [1465, 0.10, 0.75],
      ];

      for (const [freq, amp, decay] of partials) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(amp * gainScale, now + 0.009);
        g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + decay + 0.05);
      }
    } catch {
      // AudioContext optional if muted
    }
  }

  setAudioContext(ctx) {
    this.audioCtx = ctx;
  }

  setVisible(v) {
    this.group.visible = !!v;
  }

  update(dt, t, nightFactor = 0) {
    if (!this.group.visible) return;

    // 1. Evening diyo lamp glow + organic individual flame flicker
    const targetGlow = Math.max(0, Math.min(1, nightFactor));
    this._diyoGlow += (targetGlow - this._diyoGlow) * (1 - Math.exp(-6.0 * Math.min(dt, 0.2)));

    // Lamps only exist in the evening/night: fade in at dusk, gone by day
    const fade = Math.min(1, Math.max(0, (this._diyoGlow - 0.02) / 0.28));
    const showLamps = fade > 0.001;
    for (const o of this._lampObjects || []) o.visible = showLamps;
    for (const m of this._glowMats) {
      m.transparent = fade < 0.999;
      m.opacity = fade;
      m.emissiveIntensity = this._diyoGlow * 0.5;
    }
    if (this._omMat) this._omMat.opacity = Math.min(1, this._diyoGlow * 1.1) * fade;

    if (this._flames && this._flameSpots.length) {
      this._flames.visible = this._diyoGlow > 0.015;
      this._flameMat.uniforms.uTime.value = t;
      this._flameMat.uniforms.uGlow.value = this._diyoGlow;

      for (const dl of this._diyoLights) {
        const pulse = 0.90 + 0.10 * Math.sin(t * 9.5 + dl.phase) + 0.05 * Math.sin(t * 15.2);
        dl.light.intensity = dl.baseIntensity * this._diyoGlow * pulse;
      }
    }

    // 2. Damped harmonic pendulum swing on interactive bronze Ghanta bell
    if (this._bellPivot && this._bellSwingAmp > 0.001) {
      this._bellSwingPhase += dt * 7.2;
      this._clapperPhase += dt * 8.1;
      this._bellSwingAmp *= Math.exp(-0.95 * dt);
      this._bellPivot.rotation.x = Math.sin(this._bellSwingPhase) * this._bellSwingAmp;
      if (this._clapperPivot) {
        this._clapperPivot.rotation.x = Math.sin(this._clapperPhase) * this._bellSwingAmp * 0.55;
      }
    } else if (this._bellPivot && Math.abs(this._bellPivot.rotation.x) > 0.0005) {
      this._bellPivot.rotation.x = 0;
      if (this._clapperPivot) this._clapperPivot.rotation.x = 0;
    }
  }

  dispose() {
    this._disposed = true;
    this._teardownTap?.();
    this.scene.remove(this.group);
    for (const d of this._disposables) {
      d?.dispose?.();
    }
    this._disposables = [];
    this._hitMeshes = [];
  }
}