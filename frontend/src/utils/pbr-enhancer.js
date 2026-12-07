/**
 * HeritageLens — Real-Time PBR Texture & Contact Shadow Enhancer
 * ================================================================
 * Turns flat / un-mapped glTF materials into rich, tactile heritage stone,
 * hammered gilt copper, patinated Himalayan bronze, and weathered Newari wood:
 *   1. Synthesizes crisp Sobel tangent-space normal maps & luminance-contrast
 *      roughness maps from existing stone/carving diffuse textures so raking
 *      sunlight reveals every chiseled Mahabharata/Ramayana contour.
 *   2. Generates cached procedural 512x512 PBR map sets (albedo + normal +
 *      roughness) for untextured solid-color materials (KM_Gilt, KM_Bronze,
 *      KM_Dark_Stone, KM_Jali_Stone, KM_Crown_Gargoyle_Stone, KM_Eave_Timber).
 *   3. Provides a soft grounded contact-AO plane under the temple plinth.
 */

const _texDerivedCache = new Map();
const _procCache = new Map();

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Smoothly wrap coordinates for seamless tileable 2D procedural maps. */
function hash2(ix, iy, period, seed) {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileValueNoise(u, v, freq, seed) {
  const x = u * freq;
  const y = v * freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(x0, y0, freq, seed);
  const b = hash2(x0 + 1, y0, freq, seed);
  const c = hash2(x0, y0 + 1, freq, seed);
  const d = hash2(x0 + 1, y0 + 1, freq, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function tileFbm(u, v, baseFreq, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += tileValueNoise(u, v, freq, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Convert a float heightfield `h[w * h]` into a seamless tangent-space
 * `CanvasTexture` normal map and optional clamped `roughnessMap`.
 */
function buildNormalAndRoughnessFromHeight(THREE, height, w, h, {
  strength = 2.6,
  roughMin = 0.56,
  roughMax = 0.94,
  repeat = 1,
  invertRough = true,
} = {}) {
  const normCanvas = makeCanvas(w, h);
  const nCtx = normCanvas.getContext('2d');
  const nImg = nCtx.createImageData(w, h);

  const roughCanvas = makeCanvas(w, h);
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;

      // Sobel gradient for crisp, noise-tolerant micro-normals
      const tl = height[ym * w + xm];
      const tc = height[ym * w + x];
      const tr = height[ym * w + xp];
      const ml = height[y * w + xm];
      const mr = height[y * w + xp];
      const bl = height[yp * w + xm];
      const bc = height[yp * w + x];
      const br = height[yp * w + xp];

      const dX = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dY = (bl + 2 * bc + br) - (tl + 2 * tc + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      nImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;

      const hVal = height[y * w + x];
      const rNorm = invertRough ? 1 - hVal : hVal;
      const rByte = Math.round((roughMin + rNorm * (roughMax - roughMin)) * 255);
      rImg.data[idx] = rByte;
      rImg.data[idx + 1] = rByte;
      rImg.data[idx + 2] = rByte;
      rImg.data[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  for (const t of [normalMap, roughnessMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (repeat !== 1) t.repeat.set(repeat, repeat);
  }
  return { normalMap, roughnessMap };
}

/** Extract Sobel normalMap + roughnessMap directly from an image texture. */
function deriveMapsFromDiffuseTexture(THREE, tex, opts) {
  if (!tex || !tex.image) return null;
  const cacheKey = `${tex.uuid}:${opts.strength}:${opts.roughMin}:${opts.roughMax}`;
  if (_texDerivedCache.has(cacheKey)) return _texDerivedCache.get(cacheKey);

  const img = tex.image;
  const rawW = img.naturalWidth || img.videoWidth || img.width || 0;
  const rawH = img.naturalHeight || img.videoHeight || img.height || 0;
  if (!rawW || !rawH) return null;

  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
  const w = Math.max(32, Math.round(rawW * scale));
  const h = Math.max(32, Math.round(rawH * scale));

  const srcCanvas = makeCanvas(w, h);
  const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  let pixels;
  try {
    pixels = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return null;
  }

  const height = new Float32Array(w * h);
  let minL = 1;
  let maxL = 0;
  for (let i = 0; i < w * h; i++) {
    const lum = (0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2]) / 255;
    height[i] = lum;
    if (lum < minL) minL = lum;
    if (lum > maxL) maxL = lum;
  }
  const span = Math.max(0.12, maxL - minL);
  for (let i = 0; i < height.length; i++) {
    height[i] = Math.max(0, Math.min(1, (height[i] - minL) / span));
  }

  const maps = buildNormalAndRoughnessFromHeight(THREE, height, w, h, opts);
  for (const m of [maps.normalMap, maps.roughnessMap]) {
    m.wrapS = tex.wrapS;
    m.wrapT = tex.wrapT;
    m.repeat.copy(tex.repeat);
    m.offset.copy(tex.offset);
    m.flipY = tex.flipY;
    m.rotation = tex.rotation;
  }
  _texDerivedCache.set(cacheKey, maps);
  return maps;
}

/** Generate cached procedural PBR maps for untextured architectural materials. */
function getProceduralMaterialSet(THREE, archetype) {
  if (_procCache.has(archetype)) return _procCache.get(archetype);

  const size = 256;
  const height = new Float32Array(size * size);
  const albCanvas = makeCanvas(size, size);
  const aCtx = albCanvas.getContext('2d');
  const aImg = aCtx.createImageData(size, size);

  if (archetype === 'gilt') {
    // Hammered repoussé gold leaf + warm crevice tarnish
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const dimple = tileFbm(u, v, 14, 3, 17);
        const fine = tileFbm(u, v, 42, 2, 53);
        const hVal = Math.max(0, Math.min(1, dimple * 0.72 + fine * 0.28));
        height[y * size + x] = hVal;

        const i = (y * size + x) * 4;
        const patina = 0.78 + hVal * 0.22;
        aImg.data[i] = Math.round(244 * patina);
        aImg.data[i + 1] = Math.round(192 * patina);
        aImg.data[i + 2] = Math.round(74 * patina);
        aImg.data[i + 3] = 255;
      }
    }
    aCtx.putImageData(aImg, 0, 0);
    const map = new THREE.CanvasTexture(albCanvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3, 3);
    map.colorSpace = THREE.SRGBColorSpace;
    const { normalMap, roughnessMap } = buildNormalAndRoughnessFromHeight(THREE, height, size, size, {
      strength: 1.8,
      roughMin: 0.18,
      roughMax: 0.50,
      repeat: 3,
      invertRough: true,
    });
    const set = { map, normalMap, roughnessMap };
    _procCache.set(archetype, set);
    return set;
  }

  if (archetype === 'bronze') {
    // Patinated Himalayan bell/garuda bronze with subtle oxidation in recesses
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const grain = tileFbm(u, v, 10, 4, 89);
        const streak = tileFbm(u * 0.35, v * 2.5, 16, 2, 103);
        const hVal = Math.max(0, Math.min(1, grain * 0.65 + streak * 0.35));
        height[y * size + x] = hVal;

        const i = (y * size + x) * 4;
        const shine = 0.68 + hVal * 0.32;
        const verdigris = hVal < 0.32 ? (0.32 - hVal) * 0.9 : 0;
        aImg.data[i] = Math.round(166 * shine * (1 - verdigris * 0.3));
        aImg.data[i + 1] = Math.round((122 * shine) + verdigris * 45);
        aImg.data[i + 2] = Math.round((68 * shine) + verdigris * 28);
        aImg.data[i + 3] = 255;
      }
    }
    aCtx.putImageData(aImg, 0, 0);
    const map = new THREE.CanvasTexture(albCanvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(2, 2);
    map.colorSpace = THREE.SRGBColorSpace;
    const { normalMap, roughnessMap } = buildNormalAndRoughnessFromHeight(THREE, height, size, size, {
      strength: 2.1,
      roughMin: 0.24,
      roughMax: 0.66,
      repeat: 2,
      invertRough: true,
    });
    const set = { map, normalMap, roughnessMap };
    _procCache.set(archetype, set);
    return set;
  }

  if (archetype === 'timber') {
    // Weathered Newari carved sal wood grain
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const ring = Math.sin((u * 18 + tileFbm(u, v, 6, 3, 211) * 3.5) * Math.PI * 2) * 0.5 + 0.5;
        const pore = tileFbm(u * 2, v * 0.5, 24, 2, 223);
        const hVal = Math.max(0, Math.min(1, ring * 0.62 + pore * 0.38));
        height[y * size + x] = hVal;

        const i = (y * size + x) * 4;
        const tone = 0.62 + hVal * 0.38;
        aImg.data[i] = Math.round(88 * tone);
        aImg.data[i + 1] = Math.round(56 * tone);
        aImg.data[i + 2] = Math.round(36 * tone);
        aImg.data[i + 3] = 255;
      }
    }
    aCtx.putImageData(aImg, 0, 0);
    const map = new THREE.CanvasTexture(albCanvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3, 3);
    map.colorSpace = THREE.SRGBColorSpace;
    const { normalMap, roughnessMap } = buildNormalAndRoughnessFromHeight(THREE, height, size, size, {
      strength: 2.4,
      roughMin: 0.62,
      roughMax: 0.92,
      repeat: 3,
      invertRough: true,
    });
    const set = { map, normalMap, roughnessMap };
    _procCache.set(archetype, set);
    return set;
  }

  // Default: Chiseled Himalayan dark schist / sandstone grain (for untextured stone polygons)
  const rng = mulberry32(417);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileFbm(u, v, 6, 4, 307);
      const chisel = tileFbm(u, v, 24, 2, 331);
      const speck = (rng() - 0.5) * 0.08;
      const hVal = Math.max(0, Math.min(1, macro * 0.64 + chisel * 0.36 + speck));
      height[y * size + x] = hVal;

      const i = (y * size + x) * 4;
      const base = 158 + hVal * 82;
      aImg.data[i] = Math.round(base);
      aImg.data[i + 1] = Math.round(base * 0.97);
      aImg.data[i + 2] = Math.round(base * 0.92);
      aImg.data[i + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  const map = new THREE.CanvasTexture(albCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);
  map.colorSpace = THREE.SRGBColorSpace;
  const { normalMap, roughnessMap } = buildNormalAndRoughnessFromHeight(THREE, height, size, size, {
    strength: 3.1,
    roughMin: 0.66,
    roughMax: 0.96,
    repeat: 3,
    invertRough: true,
  });
  const set = { map, normalMap, roughnessMap };
  _procCache.set(archetype, set);
  return set;
}

/**
 * Upgrade every mesh material on Krishna Mandir for crisp physical realism.
 */
export function enhanceTempleMaterials(THREE, root, { lowTier = false, maxAnisotropy = 8 } = {}) {
  if (!root) return;
  const seen = new Set();

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];

    for (const mat of mats) {
      if (seen.has(mat)) continue;
      seen.add(mat);

      const name = String(mat.name || '');
      const isGilt = /gilt|gold/i.test(name);
      const isBronze = /bronze|garuda/i.test(name);
      const isTimber = /timber|wood|eave/i.test(name);
      const isRelief = /frieze|relief|jali|rosette|plinth|bead|door|lion|crown/i.test(name);

      // Boost anisotropy cleanly on every active map
      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap]) {
        if (tex) tex.anisotropy = lowTier ? 1 : maxAnisotropy;
      }

      if (lowTier) {
        if (isGilt && mat.color) mat.emissive?.setHex(0x2a1803);
        continue;
      }

      // 1. Untextured materials -> inject rich procedural heritage grain + normal/roughness
      if (!mat.map) {
        const archetype = isGilt ? 'gilt' : isBronze ? 'bronze' : isTimber ? 'timber' : 'stone';
        const proc = getProceduralMaterialSet(THREE, archetype);
        if (isGilt || isBronze || !mat.color || (mat.color.r + mat.color.g + mat.color.b) < 0.25) {
          mat.map = proc.map;
        } else {
          // Tint stone/timber while keeping original material hue
          mat.map = proc.map;
        }
        if (!mat.normalMap) mat.normalMap = proc.normalMap;
        if (!mat.roughnessMap) mat.roughnessMap = proc.roughnessMap;
      }

      // 2. Textured stone / carved reliefs / photo beams -> Sobel normal + micro roughness
      if (mat.map && (!mat.normalMap || !mat.roughnessMap)) {
        const derived = deriveMapsFromDiffuseTexture(THREE, mat.map, {
          strength: isRelief ? 3.2 : 2.35,
          roughMin: isGilt ? 0.22 : isBronze ? 0.30 : isRelief ? 0.62 : 0.68,
          roughMax: isGilt ? 0.48 : isBronze ? 0.62 : 0.96,
        });
        if (derived) {
          if (!mat.normalMap) mat.normalMap = derived.normalMap;
          if (!mat.roughnessMap) mat.roughnessMap = derived.roughnessMap;
        }
      }

      // 3. Calibrate physical metal/roughness/normal response so stone & gold never look plastic
      if (isGilt) {
        mat.metalness = 0.92;
        mat.roughness = 0.34;
        mat.envMapIntensity = 1.65;
        if (mat.normalScale) mat.normalScale.set(0.85, 0.85);
      } else if (isBronze) {
        mat.metalness = 0.80;
        mat.roughness = 0.42;
        mat.envMapIntensity = 1.40;
        if (mat.normalScale) mat.normalScale.set(1.05, 1.05);
      } else {
        if (mat.normalScale) {
          mat.normalScale.set(isRelief ? 1.42 : 1.18, isRelief ? 1.42 : 1.18);
        }
        // Lower chalky flat 1.0 roughness when modulated by roughnessMap so grazing sunlight catches stone bevels
        if (mat.roughnessMap) {
          mat.roughness = isTimber ? 0.88 : 0.92;
        }
        if (mat.envMapIntensity != null) {
          mat.envMapIntensity = isTimber ? 0.72 : 0.88;
        }
      }

      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap]) {
        if (tex) tex.anisotropy = maxAnisotropy;
      }
      mat.needsUpdate = true;
    }
  });
}

/**
 * Create a soft contact ambient-occlusion plane sitting flush under Krishna Mandir's plinth
 * so the monument feels physically grounded into the courtyard brick pavers.
 */
export function createContactShadowPlane(THREE, width = 13, depth = 13, opacity = 0.56) {
  const size = 256;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      // Soft rounded-square plinth footprint falloff
      const boxDist = Math.hypot(Math.max(0, Math.abs(nx) - 0.36), Math.max(0, Math.abs(ny) - 0.36));
      const radialDist = Math.hypot(nx, ny);
      const t = Math.max(0, Math.min(1, boxDist * 1.65 + radialDist * 0.25));
      const alpha = Math.pow(1 - t, 2.2) * opacity;
      const idx = (y * size + x) * 4;
      img.data[idx] = 12;
      img.data[idx + 1] = 8;
      img.data[idx + 2] = 6;
      img.data[idx + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.008;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

export { getProceduralMaterialSet };
