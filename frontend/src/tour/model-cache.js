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

const _gltfPromiseCache = new Map();

/**
 * Load a `.glb` once and share its resolved GLTF object across callers.
 * Callers MUST clone (`gltf.scene.clone(true)` or `skeletonClone(gltf.scene)`)
 * instead of mutating the cached prototype directly.
 */
export function loadCachedGLTF(GLTFLoader, url) {
  if (!url) return Promise.reject(new Error('Missing model URL'));
  if (!_gltfPromiseCache.has(url)) {
    const loader = new GLTFLoader();
    const p = loader.loadAsync(url).catch((err) => {
      _gltfPromiseCache.delete(url);
      throw err;
    });
    _gltfPromiseCache.set(url, p);
  }
  return _gltfPromiseCache.get(url);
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
      if (attr.array instanceof Float32Array && !attr.isInterleavedBufferAttribute) {
        out.set(attr.array, offset);
      } else {
        for (let i = 0; i < attr.count; i++) {
          for (let c = 0; c < itemSize; c++) {
            out[offset + i * itemSize + c] = attr.array[i * itemSize + c];
          }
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

    // Bake node's world transform into a non-indexed or indexed copy
    const cloned = obj.geometry.clone();
    cloned.applyMatrix4(obj.matrixWorld);

    // Strip tangent / unused UV channels on low tier where normalMap isn't used
    if (lowTier) {
      if (cloned.attributes.tangent) cloned.deleteAttribute('tangent');
    }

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
