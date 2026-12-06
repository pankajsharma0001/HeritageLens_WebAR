/**
 * HeritageLens — Shared GLTF Model Cache & Static Mesh Batching Optimizer
 * =======================================================================
 * 1. Deduplicates GLTF downloads/parsing across modules (e.g. `pigeon.glb` is
 *    fetched and uploaded to the GPU ONCE and shared by both the wild flock
 *    and Pari the guide).
 * 2. Merges static meshes by material into a single flat BufferGeometry per
 *    material — slashing Krishna Mandir from 95 draw calls (351 nodes) down
 *    to ~26 draw calls with frozen world matrices.
 * 3. Downshifts heavy PBR materials (MeshStandardMaterial) to fast Gouraud
 *    MeshLambertMaterial on `low`-tier devices for huge mobile GPU savings.
 */

import { fetchBinary } from '@/utils/fetchGz';

const _gltfPromiseCache = new Map();

/**
 * Load a `.glb` once and share its resolved GLTF object across callers.
 * Optional `onProgress(ratio)` reports download progress in `[0, 1]`.
 * Callers MUST clone (`gltf.scene.clone(true)` or `skeletonClone(gltf.scene)`)
 * instead of mutating the cached prototype directly.
 */
export function loadCachedGLTF(GLTFLoader, url, onProgress) {
  if (!url) return Promise.reject(new Error('Missing model URL'));
  if (_gltfPromiseCache.has(url)) {
    const cached = _gltfPromiseCache.get(url);
    if (onProgress) {
      cached.then(
        () => onProgress(1),
        () => {},
      );
    }
    return cached;
  }
  const loader = new GLTFLoader();
  const p = loader
    .loadAsync(url, (evt) => {
      if (!onProgress || !evt) return;
      const ratio = evt.lengthComputable && evt.total > 0
        ? evt.loaded / evt.total
        : Math.min(0.95, (evt.loaded || 0) / (7.7 * 1024 * 1024));
      onProgress(Math.max(0, Math.min(1, ratio)));
    })
    .then((gltf) => {
      onProgress?.(1);
      return gltf;
    })
    .catch((err) => {
      _gltfPromiseCache.delete(url);
      throw err;
    });
  _gltfPromiseCache.set(url, p);
  return p;
}

/**
 * Convert a PBR MeshStandardMaterial into a fast mobile-friendly
 * MeshLambertMaterial while preserving colors, textures, emissive, and opacity.
 */
export function downshiftMaterialForLowTier(THREE, mat) {
  if (!mat || !mat.isMeshStandardMaterial) return mat;
  const lambert = new THREE.MeshLambertMaterial({
    name: mat.name,
    color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
    map: mat.map || null,
    emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: mat.emissiveMap || null,
    emissiveIntensity: mat.emissiveIntensity ?? 1,
    transparent: mat.transparent,
    opacity: mat.opacity,
    alphaTest: mat.alphaTest,
    side: mat.side,
    vertexColors: mat.vertexColors,
  });
  return lambert;
}

/**
 * Copy a BufferAttribute (including InterleavedBufferAttribute or normalized
 * Int8/Int16/Uint16 quantized attributes from `KHR_mesh_quantization`) into a
 * fresh tightly-packed Float32Array BufferAttribute so `applyMatrix4` and mesh
 * merging never overflow integer arrays or misread interleaved strides.
 */
function toFloat32Attribute(THREE, attr) {
  const { count, itemSize } = attr;
  const out = new Float32Array(count * itemSize);
  if (attr.array instanceof Float32Array && !attr.isInterleavedBufferAttribute && !attr.normalized) {
    out.set(attr.array);
  } else {
    for (let i = 0; i < count; i++) {
      const base = i * itemSize;
      out[base] = attr.getX(i);
      if (itemSize > 1) out[base + 1] = attr.getY(i);
      if (itemSize > 2) out[base + 2] = attr.getZ(i);
      if (itemSize > 3) out[base + 3] = attr.getW(i);
    }
  }
  return new THREE.BufferAttribute(out, itemSize, false);
}

/**
 * Clone a geometry into unpacked Float32 attributes (safe for quantized and
 * interleaved GLBs) and bake `matrixWorld` into world space.
 */
function cloneAndBakeWorld(THREE, geometry, matrixWorld, stripTangent = false) {
  const baked = new THREE.BufferGeometry();
  for (const name of Object.keys(geometry.attributes)) {
    if (stripTangent && name === 'tangent') continue;
    baked.setAttribute(name, toFloat32Attribute(THREE, geometry.attributes[name]));
  }
  if (geometry.index) {
    baked.setIndex(geometry.index.clone());
  }
  baked.applyMatrix4(matrixWorld);

  // If a Blender node had negative mirrored scale, flip triangle winding so faces stay outward.
  if (matrixWorld.determinant() < 0) {
    if (baked.index) {
      const idx = baked.index.array;
      for (let i = 0; i + 2 < idx.length; i += 3) {
        const tmp = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = tmp;
      }
      baked.index.needsUpdate = true;
    } else {
      const pos = baked.attributes.position;
      const nrm = baked.attributes.normal;
      const uv = baked.attributes.uv;
      for (let i = 0; i + 2 < pos.count; i += 3) {
        for (const a of [pos, nrm, uv]) {
          if (!a) continue;
          for (let c = 0; c < a.itemSize; c++) {
            const p1 = (i + 1) * a.itemSize + c;
            const p2 = (i + 2) * a.itemSize + c;
            const tmp = a.array[p1];
            a.array[p1] = a.array[p2];
            a.array[p2] = tmp;
          }
          a.needsUpdate = true;
        }
      }
    }
  }

  return baked;
}

/**
 * Merge an array of compatible BufferGeometries (all already baked into world
 * space) into one draw-call-efficient BufferGeometry.
 */
function mergeBakedGeometries(THREE, geoms) {
  if (geoms.length === 1) return geoms[0];

  // Use only attributes shared by EVERY geometry in the bucket
  const firstAttrs = Object.keys(geoms[0].attributes);
  const commonAttrs = firstAttrs.filter((name) =>
    geoms.every((g) => g.attributes[name] && g.attributes[name].itemSize === geoms[0].attributes[name].itemSize),
  );
  if (!commonAttrs.includes('position')) return null;

  const useIndex = geoms.every((g) => g.index !== null);
  let totalVerts = 0;
  let totalIndices = 0;
  for (const g of geoms) {
    totalVerts += g.attributes.position.count;
    if (useIndex) totalIndices += g.index.count;
  }

  const merged = new THREE.BufferGeometry();
  for (const name of commonAttrs) {
    const itemSize = geoms[0].attributes[name].itemSize;
    const out = new Float32Array(totalVerts * itemSize);
    let offset = 0;
    for (const g of geoms) {
      const attr = g.attributes[name];
      if (attr.array instanceof Float32Array && !attr.isInterleavedBufferAttribute && !attr.normalized) {
        out.set(attr.array, offset);
      } else {
        for (let i = 0; i < attr.count; i++) {
          const base = offset + i * itemSize;
          out[base] = attr.getX(i);
          if (itemSize > 1) out[base + 1] = attr.getY(i);
          if (itemSize > 2) out[base + 2] = attr.getZ(i);
          if (itemSize > 3) out[base + 3] = attr.getW(i);
        }
      }
      offset += attr.count * itemSize;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(out, itemSize));
  }

  if (useIndex) {
    const IndexArray = totalVerts > 65535 ? Uint32Array : Uint16Array;
    const indices = new IndexArray(totalIndices);
    let idxOff = 0;
    let vertOff = 0;
    for (const g of geoms) {
      const src = g.index.array;
      for (let i = 0; i < src.length; i++) {
        indices[idxOff + i] = src[i] + vertOff;
      }
      idxOff += src.length;
      vertOff += g.attributes.position.count;
    }
    merged.setIndex(new THREE.BufferAttribute(indices, 1));
  }

  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/**
 * Flatten & batch a static GLTF scene by material into one Mesh per unique
 * material, freeze static transforms, and downshift shaders on `low` tier.
 *
 * Returns a brand-new lightweight THREE.Group ready to place in the scene.
 */
export function buildBatchedStaticGroup(THREE, sourceScene, { lowTier = false } = {}) {
  sourceScene.updateMatrixWorld(true);

  const buckets = new Map(); // material → BufferGeometry[]
  const matCache = new Map();
  let originalDraws = 0;

  sourceScene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || obj.isSkinnedMesh) return;
    if (Array.isArray(obj.material)) return; // skip multi-material primitives safely
    originalDraws++;

    let mat = obj.material;
    if (lowTier && mat) {
      if (!matCache.has(mat)) {
        matCache.set(mat, downshiftMaterialForLowTier(THREE, mat));
      }
      mat = matCache.get(mat);
    }

    // Clamp texture anisotropy on low-end GPUs to reduce memory bandwidth
    if (lowTier && mat) {
      if (mat.map) mat.map.anisotropy = 1;
      if (mat.emissiveMap) mat.emissiveMap.anisotropy = 1;
    }

    // Unpack quantized/interleaved attributes to Float32 and bake world transform safely
    const cloned = cloneAndBakeWorld(THREE, obj.geometry, obj.matrixWorld, lowTier);

    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat).push(cloned);
  });

  const outGroup = new THREE.Group();
  let batchedDraws = 0;

  for (const [mat, geoms] of buckets.entries()) {
    // Sub-group by indexed vs non-indexed so merge always succeeds cleanly
    const indexed = geoms.filter((g) => g.index !== null);
    const nonIndexed = geoms.filter((g) => g.index === null);

    for (const groupList of [indexed, nonIndexed]) {
      if (!groupList.length) continue;
      const merged = mergeBakedGeometries(THREE, groupList);
      if (merged) {
        // Dispose intermediate clones (except when length === 1 and merged === groupList[0])
        if (groupList.length > 1) groupList.forEach((g) => g.dispose());
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = true;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        outGroup.add(mesh);
        batchedDraws++;
      } else {
        for (const g of groupList) {
          const mesh = new THREE.Mesh(g, mat);
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.frustumCulled = true;
          mesh.matrixAutoUpdate = false;
          mesh.updateMatrix();
          outGroup.add(mesh);
          batchedDraws++;
        }
      }
    }
  }

  return { group: outGroup, originalDraws, batchedDraws };
}
