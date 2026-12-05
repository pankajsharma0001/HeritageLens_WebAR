/**
 * HeritageLens — Pari: 3D Companion Pigeon Tour Guide Bot
 * ========================================================
 * A friendly, interactive messenger pigeon living in the 3D Virtual Tour scene.
 * Unlike the wild Patan flock (which scatters when you approach), Pari stays
 * beside you, turns to face you, walks or flies ahead as you explore Krishna
 * Mandir, reacts to taps with a happy wing-flutter & soft pigeon coo, and trots
 * over to peck 3D golden grains whenever you feed it.
 *
 * Visual markers so Pari is always easy to spot (even in night-rain mode):
 *   • Antique-gold temple collar + dangling glowing brass bell on its neck
 *   • Sacred marigold/vermilion tikka on its forehead
 *   • Soft warm pulsing golden ground ring & subtle overhead guide halo
 */

import { loadTourDependencies } from '@/ar/deps';
import { PigeonAnimator } from './pigeon-animator.js';
import { PigeonAudio } from './pigeon-audio.js';
import { loadCachedGLTF } from './model-cache.js';
import { assetUrl } from '@/utils/assetUrl';

const { THREE, GLTFLoader, skeletonClone } = await loadTourDependencies();

function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class PigeonGuide {
  constructor(scene, camera, el, cfg, { onTap, onStateChange, pigeonAudio } = {}) {
    this.scene = scene;
    this.camera = camera;
    this.el = el;
    this.cfg = cfg || {};
    this._onTap = onTap || null;
    this._onStateChange = onStateChange || null;
    this._pigeonAudio = pigeonAudio || new PigeonAudio();
    this._ownsAudio = !pigeonAudio;

    this.group = null;
    this.animator = null;
    this.ready = false;
    this.followEnabled = true;
    this.soundEnabled = true;
    this.obstacles = [];

    // Companion state machine: 'perch' | 'walk' | 'eat' | 'escort' | 'inspect' | 'crouch' | 'fly' | 'land'
    this.state = 'perch';
    this._inspectTarget = new THREE.Vector3();
    this._inspectTimer = 0;
    this._lastReportedStatus = '';
    this.baseY = 0;
    this.yaw = Math.PI;
    this.pitch = 0;
    this.bank = 0;
    this.currentSpeed = 0;
    this.vel = new THREE.Vector3();
    this.targetPos = new THREE.Vector3(1.1, 0, 17.5);
    this.flightTarget = new THREE.Vector3();
    this.flightPeakY = 3.2;
    this.stateTimer = 0;
    this.happyTimer = 0;
    this.talkTimer = 0;
    this._stillTimer = 0;
    this._prevCamPos = new THREE.Vector3();
    this._camVel = new THREE.Vector3();
    this._camInit = false;

    // 3D golden grains scattered when feeding Pari (grain-by-grain foraging)
    this.grains = [];
    this._grainAnchor = new THREE.Vector3();
    this._targetGrain = null;
    this._eatSub = 'seek';     // 'seek' | 'strike' | 'swallow'
    this._eatSubT = 0;
    this._grainGrabbed = false;
    this._grainsEaten = 0;
    this._modelScale = 1;

    // Accessories & subtle guide indicators
    this._halo = null;
    this._groundRing = null;
    this._bell = null;
    this._wasAirborne = false;
    this._idleCooTimer = 10 + Math.random() * 10;

    // Scratch math objects
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._desiredSpot = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._proj = new THREE.Vector3();
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._anchorListener = null;
    this._headOffsetY = 0.85;
    this._viewW = window.innerWidth || 1;
    this._viewH = window.innerHeight || 1;
    this._onResize = () => {
      this._viewW = window.innerWidth || 1;
      this._viewH = window.innerHeight || 1;
    };
    window.addEventListener('resize', this._onResize, { passive: true });
  }

  setAnchorListener(fn) {
    this._anchorListener = typeof fn === 'function' ? fn : null;
  }

  async spawn() {
    const modelPath = assetUrl(this.cfg.pigeons?.model || '/assets/models/pigeon.glb');
    try {
      const gltf = await loadCachedGLTF(GLTFLoader, modelPath);
      const root = skeletonClone(gltf.scene);
      root.traverse((o) => {
        if (o.isMesh) {
          o.frustumCulled = false; // Pari is always on screen
          o.castShadow = false;
          o.receiveShadow = false;
        }
      });

      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      box.getSize(size);
      const longest = Math.max(size.x, size.y, size.z) || 1;
      // Slightly larger (~1.16×) than the wild flock for clear companion presence
      const scale = ((this.cfg.pigeons?.modelTargetSize || 0.35) / longest)
        * (this.cfg.pigeons?.modelScale || 1)
        * (this.cfg.pigeons?.sizeScale || 2.35)
        * 1.16;

      root.scale.setScalar(scale);
      root.rotation.order = 'YXZ';
      this._modelScale = scale;
      this.baseY = -box.min.y * scale;
      this._headOffsetY = (box.max.y - box.min.y + 0.14) * scale;

      // Spawn politely in front-right of the opening camera so Pari greets you immediately!
      const startSpot = this._computeCompanionSpot();
      root.position.set(startSpot.x, this.baseY, startSpot.z);
      const toCamYaw = Math.atan2(
        this.camera.position.x - startSpot.x,
        this.camera.position.z - startSpot.z,
      );
      this.yaw = toCamYaw;
      root.rotation.y = this.yaw;

      this.scene.add(root);
      this.group = root;

      this.animator = new PigeonAnimator(THREE, root);
      this._attachGuideAccessories();
      this._buildIndicators();
      this._bindTap();

      this.ready = true;
      this._reportStatus('Perched beside you');
    } catch (err) {
      console.warn('[tour/guide] could not spawn Pari companion:', err.message);
    }
  }

  /* ------------------------------------------------------ Guide accessories */

  /**
   * Attach Pari's signature heritage accessories directly to the pigeon's
   * skeleton using exact rest-pose worldToLocal transforms so they ride
   * seamlessly with head-bobs, pecking, and flight.
   */
  _attachGuideAccessories() {
    if (!this.animator?.valid || !this.group) return;

    this.group.updateMatrixWorld(true);
    const groupWorldQuat = new THREE.Quaternion();
    this.group.getWorldQuaternion(groupWorldQuat);

    const attachToBone = (boneRec, modelPos, childObj) => {
      if (!boneRec?.bone) return;
      const bone = boneRec.bone;
      const worldP = modelPos.clone();
      this.group.localToWorld(worldP);
      bone.worldToLocal(worldP);
      childObj.position.copy(worldP);

      const boneWorldQuat = new THREE.Quaternion();
      bone.getWorldQuaternion(boneWorldQuat);
      childObj.quaternion.copy(boneWorldQuat).invert().multiply(groupWorldQuat);

      // Compensate parent scale if any so dimensions stay in clean model units
      bone.add(childObj);
    };

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffc857,
      emissive: 0xd98a1c,
      emissiveIntensity: 0.65,
      metalness: 0.72,
      roughness: 0.28,
    });
    const crimsonMat = new THREE.MeshStandardMaterial({
      color: 0xe63946,
      emissive: 0xc1121f,
      emissiveIntensity: 0.55,
      roughness: 0.5,
    });

    // 1. Golden Temple Collar + Dangling Brass Bell around the base of the neck
    const collarWrap = new THREE.Group();
    collarWrap.name = 'PariGoldenCollar';
    const collarRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.068, 0.011, 10, 24),
      goldMat,
    );
    collarRing.rotation.x = Math.PI / 2;
    collarRing.rotation.y = 0.14;

    // Crimson silk thread accent along the collar
    const silkBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.069, 0.0055, 8, 24),
      crimsonMat,
    );
    silkBand.rotation.x = Math.PI / 2;
    silkBand.position.y = 0.006;

    // Dangling golden temple bell right at the front of Pari's chest (+Z)
    const bell = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 12, 10),
      goldMat,
    );
    bell.position.set(0, -0.024, 0.072);
    this._bell = bell;

    collarWrap.add(collarRing, silkBand, bell);
    attachToBone(this.animator.bones.neck1, new THREE.Vector3(0, 0.432, 0.118), collarWrap);

    // 2. Sacred Vermilion & Gold Tikka on Pari's forehead
    const tikkaGroup = new THREE.Group();
    tikkaGroup.name = 'PariTikka';
    const tikka = new THREE.Mesh(
      new THREE.SphereGeometry(0.0095, 10, 8),
      crimsonMat,
    );
    tikka.scale.set(0.85, 1.35, 0.45);
    tikkaGroup.add(tikka);
    attachToBone(this.animator.bones.neck3, new THREE.Vector3(0, 0.594, 0.214), tikkaGroup);

    this._accessoryMaterials = [goldMat, crimsonMat];
  }

  /** Build subtle golden halo & ground aura so Pari is easy to spot at night. */
  _buildIndicators() {
    // Subtle floating golden crown/halo ring above Pari
    const haloGeo = new THREE.TorusGeometry(0.085, 0.009, 8, 28);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffd98a,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, 0.74, 0.08);
    this.group.add(halo);
    this._halo = halo;

    // Warm translucent ground ring beneath Pari when perched on the courtyard
    const ringGeo = new THREE.RingGeometry(0.28, 0.36, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffcf7d,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(this.group.position.x, 0.04, this.group.position.z);
    ring.renderOrder = 3;
    this.scene.add(ring);
    this._groundRing = ring;
  }

  /* ------------------------------------------------------------ Audio coo */

  /** Synthesize a gentle, pleasant pigeon coo using Web Audio API. */
  playCoo(excited = false) {
    if (!this.soundEnabled || !this._pigeonAudio) return;
    this._pigeonAudio.playCoo({
      excited,
      worldPos: this.group?.position || null,
      camera: this.camera,
      isPari: true,
    });
  }

  /* ------------------------------------------------------ Public actions */

  /** Scatter 3D golden millet grains in front of Pari so it walks over and pecks them! */
  feed() {
    if (!this.ready || !this.group) return;

    this._clearGrains();
    const grainGeo = new THREE.SphereGeometry(0.022, 6, 5);
    const grainMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xd99b26,
      emissiveIntensity: 0.6,
      roughness: 0.45,
    });

    // Place 8 visible golden grains in a natural foraging patch right in front of Pari
    const dirX = Math.sin(this.yaw);
    const dirZ = Math.cos(this.yaw);
    if (this.state === 'escort' || this.state === 'fly' || this.state === 'land') {
      const groundSpot = this._computeCompanionSpot(false);
      this._grainAnchor.set(groundSpot.x, this.baseY, groundSpot.z);
    } else {
      const cx = this.group.position.x + dirX * 0.62;
      const cz = this.group.position.z + dirZ * 0.62;
      this._grainAnchor.set(cx, this.baseY, cz);
      this._avoid(this._grainAnchor);
    }

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const r = 0.08 + Math.random() * 0.24;
      const m = new THREE.Mesh(grainGeo, grainMat);
      m.scale.set(1.35, 0.72, 0.95);
      m.position.set(
        this._grainAnchor.x + Math.cos(a) * r,
        0.016,
        this._grainAnchor.z + Math.sin(a) * r,
      );
      this.scene.add(m);
      this.grains.push(m);
    }
    this._grainGeo = grainGeo;
    this._grainMat = grainMat;
    this._targetGrain = null;
    this._eatSub = 'seek';
    this._eatSubT = 0;
    this._grainGrabbed = false;
    this._grainsEaten = 0;

    if (this.state === 'escort' || this.state === 'fly' || this.state === 'land') {
      this.flightTarget.copy(this._grainAnchor);
      this.state = 'land';
    } else {
      this.state = 'eat';
    }

    this.playCoo(true);
    this._reportStatus('Foraging grains');
  }

  /** Trigger a joyful wing-flutter & attentive nod when speaking or petted. */
  react(mood = 'talk') {
    if (!this.ready) return;
    if (mood === 'eat') {
      this.feed();
      return;
    }
    if (mood === 'happy') {
      this.happyTimer = 1.2;
      this.talkTimer = 3.5;
      this.playCoo(true);
    } else {
      this.talkTimer = 4.2;
    }
  }

  /** Call Pari straight over to perch beside the viewer right now. */
  comeToViewer() {
    if (!this.ready || !this.group) return;
    const spot = this._computeCompanionSpot();
    const dist = Math.hypot(spot.x - this.group.position.x, spot.z - this.group.position.z);
    if (dist > 2.2) {
      this._flyTo(spot, 2.8);
    } else {
      this.targetPos.copy(spot);
      this.state = 'walk';
      this.stateTimer = 3.5;
    }
    this.playCoo(true);
    this._reportStatus('Flying over to you!');
  }

  /** Fly ahead to guide the viewer to a specific waypoint `[x, y, z]`. */
  guideToWaypoint(worldPos, stopName) {
    if (!this.ready || !this.group) return;
    // Land ~2.3m in front of the waypoint (slightly toward the temple center) so
    // Pari is right in front of you when the camera finishes gliding there!
    const toTempleX = -worldPos[0];
    const toTempleZ = -worldPos[2];
    const len = Math.hypot(toTempleX, toTempleZ) || 1;
    const fx = toTempleX / len;
    const fz = toTempleZ / len;
    const rx = -fz;
    const rz = fx;

    const spot = new THREE.Vector3(
      worldPos[0] + fx * 2.4 + rx * 0.9,
      this.baseY,
      worldPos[2] + fz * 2.4 + rz * 0.9,
    );
    this._avoid(spot);
    this._flyTo(spot, 4.2);
    this.playCoo(true);
    this._reportStatus(`Leading to ${stopName || 'next stop'}…`);
  }

  /** Fly directly beside an architectural hotspot on Krishna Mandir to point it out! */
  inspectHotspot(hoverPos) {
    if (!this.ready || !this.group || !hoverPos) return;
    this._clearGrains();
    this._inspectTarget.copy(hoverPos);
    this._inspectTimer = 6.5;
    this.state = 'inspect';
    this.playCoo(true);
    this._reportStatus('Pointing out landmark');
  }

  setFollow(enabled) {
    this.followEnabled = !!enabled;
    if (this.followEnabled) {
      if (this.ready && this.group) this.comeToViewer();
    } else {
      if (this.ready && this.group) {
        if (this.state === 'escort' || this.state === 'fly' || this.state === 'inspect') {
          this.flightTarget.set(this.group.position.x, this.baseY, this.group.position.z);
          this._avoid(this.flightTarget);
          this.state = 'land';
        } else if (this.state === 'walk' && this.grains.length === 0) {
          this.currentSpeed = 0;
          this.state = 'perch';
        }
      }
      this._reportStatus('Staying put here');
    }
  }

  setSound(enabled) {
    this.soundEnabled = !!enabled;
  }

  setVisible(v) {
    if (this.group) this.group.visible = v;
    if (this._groundRing) this._groundRing.visible = v && this.state !== 'fly';
    this.grains.forEach((g) => { g.visible = v; });
  }

  /* ---------------------------------------------------- Internal helpers */

  _flyTo(dest, peakHeight = 3.6) {
    this.flightTarget.set(dest.x, this.baseY, dest.z);
    this.flightPeakY = peakHeight;
    if (this.state === 'fly' || this.state === 'land') {
      this.state = 'fly';
      return;
    }
    this.state = 'crouch';
    this.stateTimer = 0.11;
    this.currentSpeed = 0;
  }

  _computeCompanionSpot(inAir = false) {
    // Keep Pari comfortably in the front-right third of the viewer's screen
    this._fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this._fwd.y = 0;
    if (this._fwd.lengthSq() < 1e-4) this._fwd.set(0, 0, -1);
    else this._fwd.normalize();

    this._right.set(-this._fwd.z, 0, this._fwd.x);
    const fwdDist = inAir ? 2.7 : 2.35;
    const rightDist = inAir ? 0.92 : 0.88;
    this._desiredSpot
      .copy(this.camera.position)
      .addScaledVector(this._fwd, fwdDist)
      .addScaledVector(this._right, rightDist);
    this._desiredSpot.y = this.baseY;
    this._avoid(this._desiredSpot);

    // If temple avoidance pushed the spot behind or out of the camera's forward cone,
    // pull it gently closer in front of the camera so Pari stays on screen.
    const relX = this._desiredSpot.x - this.camera.position.x;
    const relZ = this._desiredSpot.z - this.camera.position.z;
    const forwardProj = relX * this._fwd.x + relZ * this._fwd.z;
    if (forwardProj < 0.9) {
      this._desiredSpot
        .copy(this.camera.position)
        .addScaledVector(this._fwd, 1.85)
        .addScaledVector(this._right, 0.72);
      this._desiredSpot.y = this.baseY;
    }
    return this._desiredSpot;
  }

  _avoid(pos) {
    const innerR = this.cfg.innerRadius || 9;
    const cd = Math.hypot(pos.x, pos.z);
    if (cd < innerR) {
      if (cd < 1e-4) pos.x = innerR;
      else { const s = innerR / cd; pos.x *= s; pos.z *= s; }
    }
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      const R = o.radius + 0.55;
      let dx = pos.x - o.x;
      let dz = pos.z - o.z;
      let d = Math.hypot(dx, dz);
      if (d < R) {
        if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
        const s = R / d;
        pos.x = o.x + dx * s;
        pos.z = o.z + dz * s;
      }
    }
  }

  _turnToward(dirX, dirZ, rate, dt) {
    const targetYaw = Math.atan2(dirX, dirZ) + (this.cfg.pigeons?.modelYawDeg || 0) * Math.PI / 180;
    const diff = angleDelta(this.yaw, targetYaw);
    this.yaw += diff * (1 - Math.exp(-rate * dt));
    return diff;
  }

  _reportStatus(status) {
    if (status === this._lastReportedStatus) return;
    this._lastReportedStatus = status;
    this._onStateChange?.(status);
  }

  _bindTap() {
    let downX = 0, downY = 0, downT = 0;
    const down = (e) => { downX = e.clientX; downY = e.clientY; downT = performance.now(); };
    const up = (e) => {
      if (!this.group || !this.group.visible) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10 || performance.now() - downT >= 400) return;
      const rect = this.el.getBoundingClientRect();
      this._ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this._ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._raycaster.setFromCamera(this._ndc, this.camera);
      const hit = this._raycaster.intersectObject(this.group, true)[0];
      if (hit) {
        this.react('happy');
        this._onTap?.();
      }
    };
    this.el.addEventListener('pointerdown', down);
    this.el.addEventListener('pointerup', up);
    this._teardownTap = () => {
      this.el.removeEventListener('pointerdown', down);
      this.el.removeEventListener('pointerup', up);
    };
  }

  _clearGrains() {
    this.grains.forEach((g) => this.scene.remove(g));
    this.grains = [];
    this._targetGrain = null;
    if (this._grainGeo) { this._grainGeo.dispose(); this._grainGeo = null; }
    if (this._grainMat) { this._grainMat.dispose(); this._grainMat = null; }
  }

  _pickNearestGrain() {
    if (!this.grains.length || !this.group) return null;
    let best = null;
    let bestD2 = Infinity;
    const px = this.group.position.x;
    const pz = this.group.position.z;
    for (let i = 0; i < this.grains.length; i++) {
      const g = this.grains[i];
      const dx = g.position.x - px;
      const dz = g.position.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = g;
      }
    }
    return best;
  }

  /* ------------------------------------------------------------ Per-frame */

  update(dt) {
    if (!this.ready || !this.group || !this.animator) return;

    const t = performance.now() * 0.001;
    const damp = (cur, target, rate) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
    const safeDt = Math.max(0.001, dt);

    // Measure live camera velocity so Pari flies in realtime right alongside you!
    if (!this._camInit) {
      this._prevCamPos.copy(this.camera.position);
      this._camInit = true;
    }
    const instVx = (this.camera.position.x - this._prevCamPos.x) / safeDt;
    const instVz = (this.camera.position.z - this._prevCamPos.z) / safeDt;
    this._prevCamPos.copy(this.camera.position);
    this._camVel.x = damp(this._camVel.x, instVx, 10);
    this._camVel.z = damp(this._camVel.z, instVz, 10);
    const camSpeed = Math.hypot(this._camVel.x, this._camVel.z);

    if (this.happyTimer > 0) this.happyTimer = Math.max(0, this.happyTimer - dt);
    if (this.talkTimer > 0) this.talkTimer = Math.max(0, this.talkTimer - dt);

    // Compute camera bearing & live on-screen sweet spot
    const toCamX = this.camera.position.x - this.group.position.x;
    const toCamZ = this.camera.position.z - this.group.position.z;
    const camDist = Math.hypot(toCamX, toCamZ);
    const toCamYaw = Math.atan2(toCamX, toCamZ);
    const lookYaw = angleDelta(this.yaw, toCamYaw);

    const liveSpot = this._computeCompanionSpot(this.state === 'escort');
    const spotDist = Math.hypot(liveSpot.x - this.group.position.x, liveSpot.z - this.group.position.z);
    // Check whether Pari is currently inside the camera's forward cone
    const fromCamX = -toCamX;
    const fromCamZ = -toCamZ;
    const inViewDot = camDist > 0.01
      ? (fromCamX * this._fwd.x + fromCamZ * this._fwd.z) / camDist
      : 1;

    const viewerMoving = camSpeed > 0.35;
    const fastMove = camSpeed > 2.25;
    const needsEscort = this.followEnabled
      && (this.grains.length === 0 || camDist > 4.2)
      && (viewerMoving || spotDist > 1.25 || inViewDot < 0.62);
    const canWalkFollow = !fastMove && spotDist <= 3.1 && inViewDot > 0.25;

    let animState = 'idle';
    let landProgress = 0;
    let flapBoost = 1;
    let gliding = false;
    let peckStrikeOverride = null;
    let swallowAmt = 0;

    if (this.state === 'perch') {
      this.currentSpeed = damp(this.currentSpeed, 0, 10);
      this.pitch = damp(this.pitch, 0, 10);
      this.bank = damp(this.bank, 0, 10);

      if (camDist < 8) {
        this._turnToward(toCamX, toCamZ, this.talkTimer > 0 ? 4.5 : 2.6, dt);
      }

      const hopY = this.happyTimer > 0 ? Math.abs(Math.sin(this.happyTimer * Math.PI * 3.5)) * 0.14 : 0;
      this.group.position.y = damp(this.group.position.y, this.baseY + hopY, 18);

      if (needsEscort) {
        if (this.grains.length > 0 && camDist > 4.2) this._clearGrains();
        if (canWalkFollow) {
          // Slow stroll or short distance → briskly walk/trot right alongside you!
          this.targetPos.copy(liveSpot);
          this.state = 'walk';
          this.stateTimer = 4.0;
          this._reportStatus('Walking beside you');
        } else {
          // Fast walk, long distance, or sharp turn → take off into realtime flight!
          this.vel.set(this._camVel.x, 2.8, this._camVel.z);
          this._stillTimer = 0;
          this.state = 'escort';
          this._reportStatus('Flying with you');
        }
      }

      animState = this.happyTimer > 0.35 ? 'takeoff' : 'idle';
      if (this.happyTimer > 0.35) flapBoost = 1.15;
    } else if (this.state === 'escort') {
      /* -------------------------------- Realtime accompaniment flight */
      const hoverY = this.baseY + 1.05 + Math.sin(t * 2.8) * 0.14 + Math.min(0.45, camSpeed * 0.06);
      const dx = liveSpot.x - this.group.position.x;
      const dz = liveSpot.z - this.group.position.z;
      const dy = hoverY - this.group.position.y;

      // Feed-forward camera velocity + snappy spring pull so Pari never falls behind
      let targetVx = this._camVel.x + dx * 3.8;
      let targetVz = this._camVel.z + dz * 3.8;
      const targetSpd = Math.hypot(targetVx, targetVz);
      const maxSpd = Math.max(11, camSpeed * 1.45 + 6);
      if (targetSpd > maxSpd) {
        const s = maxSpd / targetSpd;
        targetVx *= s;
        targetVz *= s;
      }
      const targetVy = Math.max(-3.5, Math.min(4.8, dy * 4.2));

      this.vel.x = damp(this.vel.x, targetVx, 6.5);
      this.vel.z = damp(this.vel.z, targetVz, 6.5);
      this.vel.y = damp(this.vel.y, targetVy, 5.5);
      this.group.position.addScaledVector(this.vel, dt);

      // Safety leash: if the user teleported far away, warp smoothly into their peripheral entry arc
      if (spotDist > 18) {
        this.group.position.set(
          liveSpot.x + this._right.x * 2.5,
          hoverY + 1.2,
          liveSpot.z + this._right.z * 2.5,
        );
      }

      const hSpd = Math.hypot(this.vel.x, this.vel.z);
      if (hSpd > 1.1) {
        const turnErr = this._turnToward(this.vel.x, this.vel.z, 8.5, dt);
        const climbAng = Math.atan2(this.vel.y, Math.max(1.5, hSpd));
        this.pitch = damp(this.pitch, Math.max(-0.38, Math.min(0.32, -climbAng * 0.7)), 7);
        this.bank = damp(this.bank, Math.max(-0.48, Math.min(0.48, -turnErr * 0.95)), 6);
      } else {
        // Hovering near you as you slow down → turn warmly toward viewer
        this._turnToward(toCamX, toCamZ, 5.5, dt);
        this.pitch = damp(this.pitch, -0.14, 6);
        this.bank = damp(this.bank, 0, 6);
      }

      gliding = camSpeed > 2.5 && spotDist < 1.4 && Math.abs(dy) < 0.25 && Math.sin(t * 2.4) > 0.45;
      animState = this.vel.y > 1.1 || hSpd < 1.2 ? 'takeoff' : 'fly';
      flapBoost = hSpd > 5 ? 1.18 : 1.02;

      // Once viewer stops and Pari is right at the sweet spot, smoothly flare down & land!
      if (!viewerMoving && spotDist < 1.05 && inViewDot > 0.65) {
        this._stillTimer += dt;
        if (this._stillTimer > 0.55) {
          this.flightTarget.copy(liveSpot);
          this.state = 'land';
        }
      } else {
        this._stillTimer = 0;
      }
    } else if (this.state === 'inspect') {
      /* -------------------------------- Hover beside a 3D temple hotspot */
      this._inspectTimer -= dt;
      const hoverY = this._inspectTarget.y + Math.sin(t * 3.0) * 0.12;
      const dx = this._inspectTarget.x - this.group.position.x;
      const dz = this._inspectTarget.z - this.group.position.z;
      const dy = hoverY - this.group.position.y;
      const hDist = Math.hypot(dx, dz);

      const spd = Math.min(11, Math.max(0.8, hDist * 2.6));
      const targetVx = hDist > 0.08 ? (dx / hDist) * spd : 0;
      const targetVz = hDist > 0.08 ? (dz / hDist) * spd : 0;
      const targetVy = Math.max(-3.5, Math.min(5.0, dy * 3.5));

      this.vel.x = damp(this.vel.x, targetVx, 5.5);
      this.vel.z = damp(this.vel.z, targetVz, 5.5);
      this.vel.y = damp(this.vel.y, targetVy, 5.0);
      this.group.position.addScaledVector(this.vel, dt);

      if (hDist > 1.2) {
        const turnErr = this._turnToward(this.vel.x, this.vel.z, 8.0, dt);
        this.pitch = damp(this.pitch, Math.max(-0.35, Math.min(0.3, -this.vel.y * 0.08)), 6);
        this.bank = damp(this.bank, Math.max(-0.45, Math.min(0.45, -turnErr * 0.85)), 6);
        animState = 'fly';
      } else {
        this._turnToward(toCamX, toCamZ, 5.0, dt);
        this.pitch = damp(this.pitch, -0.16, 6);
        this.bank = damp(this.bank, 0, 6);
        animState = 'takeoff';
        flapBoost = 0.96;
      }

      if (this._inspectTimer <= 0 || (this.followEnabled && viewerMoving)) {
        this._stillTimer = 0;
        if (this.followEnabled) {
          this.state = 'escort';
        } else {
          this.flightTarget.set(this.group.position.x, this.baseY, this.group.position.z);
          this._avoid(this.flightTarget);
          this.state = 'land';
          this._reportStatus('Staying put here');
        }
      }
    } else if (this.state === 'walk') {
      this.stateTimer -= dt;
      // Continuously track live companion spot while strolling (unless heading to grains)
      if (this.grains.length === 0 && this.followEnabled) {
        this.targetPos.copy(liveSpot);
        this.stateTimer = 2.5;
      }

      // Escalate from walking to realtime flight only if speed, distance, or turn outpaces walking
      if (this.followEnabled && (!canWalkFollow) && (this.grains.length === 0 || camDist > 4.2)) {
        if (this.grains.length > 0) this._clearGrains();
        this.vel.set(this._camVel.x, 2.8, this._camVel.z);
        this._stillTimer = 0;
        this.state = 'escort';
        this._reportStatus('Flying with you');
      }

      this._dir.subVectors(this.targetPos, this.group.position);
      this._dir.y = 0;
      const d = this._dir.length();

      if (this.state === 'walk') {
        if (d < 0.3 && !viewerMoving) {
          this.currentSpeed = 0;
          if (this.grains.length > 0) {
            this.state = 'eat';
            this.stateTimer = 4.2;
            this._reportStatus('Pecking golden grains…');
          } else {
            this.state = 'perch';
            this._reportStatus('Perched beside you');
          }
        } else if (d >= 0.08) {
          this._dir.multiplyScalar(1 / d);
          const turnErr = Math.abs(this._turnToward(this._dir.x, this._dir.z, 8.5, dt));
          // Scale Pari's trot speed smoothly to match a slow stroll (0.75..1.95 m/s)
          const desiredWalkSpd = Math.max(0.75, Math.min(1.95, camSpeed * 0.95 + d * 0.75));
          const targetSpd = desiredWalkSpd * (turnErr > 0.75 ? 0.5 : 1.0);
          this.currentSpeed = damp(this.currentSpeed, targetSpd, 9);
          this.group.position.x += Math.sin(this.yaw) * this.currentSpeed * dt;
          this.group.position.z += Math.cos(this.yaw) * this.currentSpeed * dt;
          this._avoid(this.group.position);
          this.group.position.y = damp(this.group.position.y, this.baseY, 14);
          animState = 'walk';
        } else {
          this.currentSpeed = damp(this.currentSpeed, 0, 10);
          animState = 'idle';
        }
      }
    } else if (this.state === 'eat') {
      /* -------------------------------- Grain-by-grain walk, peck & swallow */
      this.pitch = damp(this.pitch, 0, 12);
      this.bank = damp(this.bank, 0, 12);
      this.group.position.y = damp(this.group.position.y, this.baseY, 16);

      if (this.followEnabled && camDist > 4.8) {
        this._clearGrains();
        this.vel.set(this._camVel.x, 2.8, this._camVel.z);
        this.state = 'escort';
      } else if (this._eatSub === 'swallow') {
        this.currentSpeed = damp(this.currentSpeed, 0, 12);
        this._eatSubT += dt;
        const dur = 0.30;
        const u = Math.min(1, this._eatSubT / dur);
        swallowAmt = Math.sin(u * Math.PI);
        animState = 'idle';
        if (u >= 1) {
          this._eatSubT = 0;
          if (this.grains.length === 0) {
            this._clearGrains();
            this.state = 'perch';
            this.happyTimer = 0.85;
            this.playCoo(true);
            this._reportStatus('Perched beside you');
          } else {
            this._eatSub = 'seek';
            this._targetGrain = this._pickNearestGrain();
          }
        }
      } else if (this._eatSub === 'poise') {
        // Brief eye-the-grain beat (0.14s) so peckBlend reaches full ground-touching depth
        this.currentSpeed = damp(this.currentSpeed, 0, 14);
        if (this._targetGrain) {
          this._turnToward(
            this._targetGrain.position.x - this.group.position.x,
            this._targetGrain.position.z - this.group.position.z,
            12,
            dt,
          );
        }
        this._eatSubT += dt;
        peckStrikeOverride = 0;
        animState = 'peck';
        if (this._eatSubT >= 0.14) {
          this._eatSub = 'strike';
          this._eatSubT = 0;
          this._grainGrabbed = false;
        }
      } else if (this._eatSub === 'strike') {
        this.currentSpeed = damp(this.currentSpeed, 0, 14);
        if (this._targetGrain) {
          this._turnToward(
            this._targetGrain.position.x - this.group.position.x,
            this._targetGrain.position.z - this.group.position.z,
            10,
            dt,
          );
        }
        this._eatSubT += dt;
        const strikeDur = 0.42;
        const u = Math.min(1, this._eatSubT / strikeDur);
        // Smooth C1 strike: 0 → 1 (beak touches grain at y=0.005) → 0
        peckStrikeOverride = 0.5 * (1 - Math.cos(Math.PI * 2 * u));
        animState = 'peck';

        // Snatch THIS exact grain at the moment Pari's beak touches the ground!
        if (u >= 0.48 && !this._grainGrabbed && this._targetGrain) {
          this._grainGrabbed = true;
          this.scene.remove(this._targetGrain);
          const idx = this.grains.indexOf(this._targetGrain);
          if (idx !== -1) this.grains.splice(idx, 1);
          this._targetGrain = null;
          this._grainsEaten++;
        }

        if (u >= 1) {
          this._eatSubT = 0;
          this._grainGrabbed = false;
          if (this.grains.length === 0 || this._grainsEaten % 3 === 0) {
            this._eatSub = 'swallow';
          } else {
            this._eatSub = 'seek';
            this._targetGrain = this._pickNearestGrain();
          }
        }
      } else {
        // 'seek': trot right up to the nearest grain so beak lands directly on it!
        if (!this._targetGrain || !this.grains.includes(this._targetGrain)) {
          this._targetGrain = this._pickNearestGrain();
        }
        if (!this._targetGrain) {
          this._eatSub = 'swallow';
          this._eatSubT = 0;
        } else {
          // Exact world-space horizontal reach of beak tip at strike=1.0 (0.287 * scale)
          const beakReach = 0.287 * this._modelScale;
          const gx = this._targetGrain.position.x;
          const gz = this._targetGrain.position.z;
          const toGx = gx - this.group.position.x;
          const toGz = gz - this.group.position.z;
          const distG = Math.hypot(toGx, toGz) || 0.001;
          const nx = toGx / distG;
          const nz = toGz / distG;

          // Desired stand-spot exactly `beakReach` behind the grain
          const standX = gx - nx * beakReach;
          const standZ = gz - nz * beakReach;
          const errX = standX - this.group.position.x;
          const errZ = standZ - this.group.position.z;
          const errDist = Math.hypot(errX, errZ);
          const aimErr = Math.abs(this._turnToward(toGx, toGz, 10, dt));

          if (errDist > 0.065) {
            // Walk smoothly to exact strike distance
            const stepSpd = Math.min(1.05, Math.max(0.45, errDist * 2.2));
            this.currentSpeed = damp(this.currentSpeed, stepSpd, 10);
            const moveStep = Math.min(errDist, this.currentSpeed * dt);
            this.group.position.x += (errX / errDist) * moveStep;
            this.group.position.z += (errZ / errDist) * moveStep;
            animState = 'walk';
          } else if (aimErr > 0.14) {
            this.currentSpeed = damp(this.currentSpeed, 0.12, 10);
            animState = 'walk';
          } else {
            // Positioned right over the grain → poise briefly, then dip beak onto it!
            this.currentSpeed = 0;
            this._eatSub = 'poise';
            this._eatSubT = 0;
            this._grainGrabbed = false;
            peckStrikeOverride = 0;
            animState = 'peck';
          }
        }
      }
    } else if (this.state === 'crouch') {
      this.stateTimer -= dt;
      this._turnToward(
        this.flightTarget.x - this.group.position.x,
        this.flightTarget.z - this.group.position.z,
        12,
        dt,
      );
      animState = 'crouch';
      if (this.stateTimer <= 0) {
        const dx = this.flightTarget.x - this.group.position.x;
        const dz = this.flightTarget.z - this.group.position.z;
        const hd = Math.hypot(dx, dz) || 1;
        this.vel.set((dx / hd) * 4.5, 4.2, (dz / hd) * 4.5);
        this.state = 'fly';
      }
    } else if (this.state === 'fly') {
      this._dir.subVectors(this.flightTarget, this.group.position);
      const horizDist = Math.hypot(this._dir.x, this._dir.z);
      const desiredY = this.baseY + Math.min(this.flightPeakY, 1.4 + horizDist * 0.25);

      const desiredSpd = Math.max(4.5, Math.min(13.5, horizDist * 1.25));
      const hx = horizDist > 0.05 ? this._dir.x / horizDist : Math.sin(this.yaw);
      const hz = horizDist > 0.05 ? this._dir.z / horizDist : Math.cos(this.yaw);

      const targetVx = hx * desiredSpd;
      const targetVz = hz * desiredSpd;
      const targetVy = Math.max(-2.5, Math.min(4.2, (desiredY - this.group.position.y) * 2.2));

      this.vel.x = damp(this.vel.x, targetVx, 4.0);
      this.vel.z = damp(this.vel.z, targetVz, 4.0);
      this.vel.y = damp(this.vel.y, targetVy, 3.6);
      this.group.position.addScaledVector(this.vel, dt);

      const hSpd = Math.hypot(this.vel.x, this.vel.z);
      const turnErr = this._turnToward(this.vel.x, this.vel.z, 7.0, dt);
      const climbAng = Math.atan2(this.vel.y, Math.max(1.5, hSpd));
      this.pitch = damp(this.pitch, Math.max(-0.42, Math.min(0.35, -climbAng * 0.8)), 7);
      this.bank = damp(this.bank, Math.max(-0.55, Math.min(0.55, -turnErr * 1.1)), 6);

      gliding = horizDist > 5 && this.vel.y < 0.25 && Math.sin(t * 2.2) > 0.35;
      animState = this.vel.y > 1.4 ? 'takeoff' : 'fly';
      flapBoost = this.vel.y > 1.0 ? 1.2 : 1.0;

      if (horizDist < 3.4) {
        this.state = 'land';
      }
    } else if (this.state === 'land') {
      // If viewer starts walking again mid-landing (and not landing on grains), smoothly lift back into escort!
      if (this.followEnabled && this.grains.length === 0 && (viewerMoving || spotDist > 2.2)) {
        this._stillTimer = 0;
        this.state = 'escort';
      }
      this._dir.subVectors(this.flightTarget, this.group.position);
      const horizDist = Math.hypot(this._dir.x, this._dir.z);
      const heightLeft = Math.max(0, this.group.position.y - this.baseY);
      landProgress = Math.max(0, Math.min(1, 1 - Math.min(horizDist, heightLeft * 1.5) / 3.4));

      const spd = Math.max(1.2, Math.min(6.0, horizDist * 1.3 + 0.7));
      if (horizDist > 0.08) {
        this.vel.x = damp(this.vel.x, (this._dir.x / horizDist) * spd, 4.5);
        this.vel.z = damp(this.vel.z, (this._dir.z / horizDist) * spd, 4.5);
        this._turnToward(this.vel.x, this.vel.z, 7.0, dt);
      } else {
        this.vel.x = damp(this.vel.x, 0, 8);
        this.vel.z = damp(this.vel.z, 0, 8);
      }
      const timeEst = Math.max(0.28, horizDist / Math.max(1.2, spd));
      this.vel.y = damp(this.vel.y, -Math.min(4.0, heightLeft / timeEst), 5.0);
      this.group.position.addScaledVector(this.vel, dt);

      this.pitch = damp(this.pitch, 0.16 * (1 - landProgress) - 0.18 * landProgress, 7);
      this.bank = damp(this.bank, 0, 7);
      animState = 'land';
      flapBoost = 1.18;

      if (this.state === 'land' && this.group.position.y <= this.baseY + 0.06 && horizDist < 0.9) {
        this.group.position.y = this.baseY;
        this.vel.set(0, 0, 0);
        this.pitch = 0;
        this.bank = 0;
        if (this.grains.length > 0) {
          this.state = 'eat';
          this._eatSub = 'seek';
          this._eatSubT = 0;
          this._targetGrain = this._pickNearestGrain();
          this._reportStatus('Foraging grains');
        } else {
          this.state = 'perch';
          this._reportStatus('Perched beside you');
        }
      }
    }

    this.group.rotation.set(this.pitch, this.yaw, this.bank);

    // Animate skeleton + articulated wings via PigeonAnimator
    this.animator.update(dt, t, {
      state: animState,
      speed: this.currentSpeed,
      gliding,
      flapBoost,
      landProgress,
      alertLevel: this.talkTimer > 0 ? 0.75 : 0.45,
      lookYaw,
      peckStrikeOverride,
      swallowAmt,
    });

    // Real-sample spatial flapping & takeoff/landing audio synced to Pari's flight state
    const isNowAirborne = animState === 'takeoff' || animState === 'fly' || animState === 'land';
    if (this._pigeonAudio) {
      if (this.soundEnabled) {
        if (isNowAirborne && !this._wasAirborne) {
          this._pigeonAudio.playPariTakeoff({
            worldPos: this.group.position,
            worldVel: this.vel,
            camera: this.camera,
            landing: false,
          });
        } else if (!isNowAirborne && this._wasAirborne) {
          this._pigeonAudio.playPariTakeoff({
            worldPos: this.group.position,
            worldVel: this.vel,
            camera: this.camera,
            landing: true,
          });
        }
      }
      this._pigeonAudio.updatePariFlight({
        active: this.soundEnabled && isNowAirborne,
        gliding,
        intensity: animState === 'takeoff' ? 1.0 : (animState === 'land' ? 0.9 : 0.78),
        worldPos: this.group.position,
        worldVel: this.vel,
        camera: this.camera,
      });

      // Occasional soft, friendly pigeon coo while Pari is perched calmly beside you
      if (this.soundEnabled && this.state === 'perch' && this.talkTimer <= 0) {
        this._idleCooTimer -= dt;
        if (this._idleCooTimer <= 0) {
          this._idleCooTimer = 16 + Math.random() * 14;
          this.playCoo(false);
        }
      }
    }
    this._wasAirborne = isNowAirborne;

    // Subtle visual animations on halo, ground beacon ring, and dangling temple bell
    if (this._halo) {
      const talkPulse = this.talkTimer > 0 ? 0.12 * Math.sin(t * 9) : 0;
      this._halo.position.y = 0.74 + Math.sin(t * 2.8) * 0.018;
      this._halo.scale.setScalar(1 + talkPulse);
      this._halo.material.opacity = this.talkTimer > 0 ? 0.92 : 0.55 + Math.sin(t * 2.2) * 0.15;
    }
    if (this._groundRing) {
      const grounded = this.state !== 'escort' && this.state !== 'inspect' && this.state !== 'fly' && this.state !== 'land';
      this._groundRing.visible = this.group.visible && grounded;
      if (grounded) {
        this._groundRing.position.set(this.group.position.x, 0.04, this.group.position.z);
        const pulse = 1 + Math.sin(t * 3.0) * (this.talkTimer > 0 ? 0.12 : 0.05);
        this._groundRing.scale.setScalar(pulse);
        this._groundRing.material.opacity = this.talkTimer > 0 ? 0.62 : 0.34;
      }
    }
    if (this._bell) {
      const swing = (this.happyTimer > 0 ? 0.014 : 0.004) * Math.sin(t * (this.happyTimer > 0 ? 18 : 5));
      this._bell.position.x = swing;
    }

    // Project Pari's 3D head position using cached viewport size (zero per-frame layout reflow!)
    if (this._anchorListener) {
      this._proj.set(
        this.group.position.x,
        this.group.position.y + this._headOffsetY,
        this.group.position.z,
      );
      this._proj.project(this.camera);
      const w = this._viewW;
      const h = this._viewH;
      const x = (this._proj.x * 0.5 + 0.5) * w;
      const y = (-this._proj.y * 0.5 + 0.5) * h;
      const inFront = this._proj.z >= -1 && this._proj.z <= 1;
      const onScreen = inFront && x >= 16 && x <= w - 16 && y >= 24 && y <= h - 16;
      this._anchorListener({
        x,
        y,
        inFront,
        onScreen,
        width: w,
        height: h,
        visible: this.group.visible,
      });
    }
  }

  dispose() {
    this._teardownTap && this._teardownTap();
    if (this._onResize) window.removeEventListener('resize', this._onResize);
    this._clearGrains();
    if (this._groundRing) {
      this.scene.remove(this._groundRing);
      this._groundRing.geometry.dispose();
      this._groundRing.material.dispose();
    }
    if (this._halo) {
      this._halo.geometry.dispose();
      this._halo.material.dispose();
    }
    if (this._accessoryMaterials) {
      this._accessoryMaterials.forEach((m) => m.dispose());
    }
    if (this.group) {
      this.scene.remove(this.group);
    }
    if (this._ownsAudio && this._pigeonAudio) {
      this._pigeonAudio.dispose();
    }
  }
}
