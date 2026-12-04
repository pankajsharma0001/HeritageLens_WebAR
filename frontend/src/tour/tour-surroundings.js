/**
 * HeritageLens — Virtual Tour: Instanced Surrounding Temples
 * ==========================================================
 * Populates surrounding Patan buildings around Krishna Mandir using GPU
 * `THREE.InstancedMesh` batching: all N copies of a model share a single set
 * of instanced draw calls (e.g. 8 surrounding temples × 20 meshes = 160 draw
 * calls → collapsed to just 20 instanced draw calls with frozen matrices!).
 *
 * On `low` and `mid` tiers, distant surrounding temple materials are also
 * downshifted from PBR MeshStandardMaterial to fast MeshLambertMaterial.
 */

import { loadTourDependencies } from '@/ar/deps';
import { downshiftMaterialForLowTier, loadCachedGLTF } from './model-cache.js';

const { THREE, GLTFLoader } = await loadTourDependencies();

const DEG = Math.PI / 180;

export class TourSurroundings {
  constructor(scene, cfg, tier) {
    this.scene = scene;
    this.cfg = cfg || {};
    this.tier = tier || 'mid';
    this.instances = [];         // collision circles { x, z, radius }
    this._instancedMeshes = [];  // GPU InstancedMesh objects added to scene
    this._disposableGeos = [];
    this._disposableMats = [];
    this._protos = new Map();
  }

  _count(c) {
    if (c == null) return 0;
    if (typeof c === 'object') {
      const v = c[this.tier] != null ? c[this.tier] : c.mid;
      return Math.max(0, (v || 0) | 0);
    }
    return Math.max(0, c | 0);
  }

  async spawn() {
    const manual = Array.isArray(this.cfg.instances) ? this.cfg.instances : [];
    const list = [...this._expandRings(), ...manual];
    if (!list.length) return;

    // Group placements by model URL so each unique model becomes ONE instanced batch
    const byModel = new Map();
    for (const inst of list) {
      if (!inst || !Array.isArray(inst.position) || inst.position.length < 2) continue;
      const path = inst.model || this.cfg.model;
      if (!path) continue;
      if (!byModel.has(path)) byModel.set(path, []);
      byModel.get(path).push(inst);
    }

    const dummy = new THREE.Object3D();
    const downshiftMat = this.tier !== 'high'; // distant background temples don't need full PBR on low/mid

    for (const [path, placements] of byModel.entries()) {
      try {
        const proto = await this._proto(path);
        const count = placements.length;
        const matrices = [];

        for (const inst of placements) {
          const size = inst.size != null
            ? inst.size
            : (this.cfg.defaultSize != null ? this.cfg.defaultSize : 8);
          const scale = proto.unitScale * size;
          const [x, z] = inst.position;
          const yaw = inst.rotationDeg != null
            ? inst.rotationDeg
            : (this.cfg.defaultRotationDeg || 0);

          dummy.position.set(x, proto.footYRaw * scale, z);
          dummy.rotation.set(0, yaw * DEG, 0);
          dummy.scale.setScalar(scale);
          dummy.updateMatrix();
          matrices.push(dummy.matrix.clone());

          const radius = 0.5 * proto.footprint * scale * (this.cfg.collisionScale || 1.0);
          this.instances.push({ x, z, radius });
        }

        // Build ONE GPU InstancedMesh per sub-mesh in the prototype
        const worldMat = new THREE.Matrix4();
        for (const part of proto.parts) {
          const mat = downshiftMat ? downshiftMaterialForLowTier(THREE, part.material) : part.material;
          if (mat !== part.material) this._disposableMats.push(mat);

          const instMesh = new THREE.InstancedMesh(part.geometry, mat, count);
          instMesh.castShadow = false;
          instMesh.receiveShadow = false;
          instMesh.frustumCulled = false; // ring surrounds the entire plaza
          instMesh.matrixAutoUpdate = false;

          for (let i = 0; i < count; i++) {
            worldMat.multiplyMatrices(matrices[i], part.localMatrix);
            instMesh.setMatrixAt(i, worldMat);
          }
          instMesh.instanceMatrix.needsUpdate = true;
          instMesh.updateMatrix();
          this.scene.add(instMesh);
          this._instancedMeshes.push(instMesh);
        }
      } catch (e) {
        console.info(`[tour/surroundings] skipped "${path}":`, e.message);
      }
    }

    console.info(
      `[tour/surroundings] placed ${this.instances.length} temple(s) in ${this._instancedMeshes.length} instanced draw calls.`,
    );
  }

  _expandRings() {
    const rings = Array.isArray(this.cfg.rings) ? this.cfg.rings : [];
    const out = [];
    rings.forEach((ring, ri) => {
      if (!ring || ring.enabled === false) return;
      const count = this._count(ring.count);
      if (!count) return;
      const radius = ring.radius != null ? ring.radius : 20;
      const spread = ring.spreadDeg != null ? ring.spreadDeg : 360;
      const start = ring.startAngleDeg != null ? ring.startAngleDeg : 0;
      const full = spread >= 359.999;
      const denom = full ? count : Math.max(1, count - 1);
      for (let i = 0; i < count; i++) {
        const aDeg = start + spread * (i / denom);
        const a = aDeg * DEG;
        const x = radius * Math.sin(a);
        const z = radius * Math.cos(a);
        const yaw = ring.faceCenter === false
          ? (ring.rotationDeg != null ? ring.rotationDeg : (this.cfg.defaultRotationDeg || 0))
          : aDeg + 180 + (ring.facingOffsetDeg || 0);
        out.push({
          name: `${ring.name || 'ring' + (ri + 1)}#${i + 1}`,
          position: [x, z],
          size: ring.size != null ? ring.size : undefined,
          rotationDeg: yaw,
          model: ring.model || undefined,
        });
      }
    });
    return out;
  }

  async _proto(path) {
    if (this._protos.has(path)) return this._protos.get(path);
    const gltf = await loadCachedGLTF(GLTFLoader, path);
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(scene);
    const s = new THREE.Vector3();
    box.getSize(s);
    const longest = Math.max(s.x, s.y, s.z) || 1;
    const footprint = Math.max(s.x, s.z) || longest;

    const parts = [];
    scene.traverse((o) => {
      if (!o.isMesh || !o.geometry || Array.isArray(o.material)) return;
      parts.push({
        geometry: o.geometry,
        material: o.material,
        localMatrix: o.matrixWorld.clone(),
      });
    });

    const proto = { parts, unitScale: 1 / longest, footYRaw: -box.min.y, footprint };
    this._protos.set(path, proto);
    return proto;
  }

  getObstacles() { return this.instances; }

  setVisible(v) {
    this._instancedMeshes.forEach((m) => { m.visible = v; });
  }

  dispose() {
    this._instancedMeshes.forEach((m) => {
      this.scene.remove(m);
      m.dispose?.();
    });
    this._disposableGeos.forEach((g) => g.dispose());
    this._disposableMats.forEach((m) => m.dispose());
    this._instancedMeshes = [];
    this._disposableGeos = [];
    this._disposableMats = [];
    this.instances = [];
    this._protos.clear();
  }
}
