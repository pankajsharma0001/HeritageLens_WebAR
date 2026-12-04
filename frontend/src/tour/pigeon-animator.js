/**
 * HeritageLens — Real-Time Skeletal Pigeon Animator & Articulated Wings
 * =====================================================================
 * Drives the rigged `pigeon.glb` (56-bone skeleton + eyelid blink morph) with
 * natural avian biomechanics and articulated, plumage-textured 3D flight wings:
 *   • Grounded foot-locked pecking (smooth C1 bell-curve taps, slight crumb-aim
 *     yaw, hip counter-rotation + vertical arc compensation so feet stay 100%
 *     planted flat and head/beak never clips into chest or pavement)
 *   • Authentic pigeon walk: alternating stance/swing stride + classic
 *     asymmetric hold-and-thrust head-bob (level head translation, not nodding)
 *   • Alert idle life: snappy saccadic avian glances (including watching nearby
 *     viewers), gentle breathing, occasional tail-flick, and natural blinking
 *   • Smooth figure-8 wingbeats with wrist-fold upstroke recovery, effortless
 *     dihedral gliding, tucked flight legs, and flared airbrake landings
 */

let _wingGeoCache = null;

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/* ---------------------------------------------------------- Wing geometry */

/**
 * Build a cambered, lofted bird-wing mesh with smooth UV mapping into the
 * pigeon's existing plumage texture (`pigeon_tex_0.png`, glTF flipY=false).
 *
 * @param {object} THREE
 * @param {number} side    +1 for left wing (+X), -1 for right wing (-X)
 * @param {boolean} isOuter false = inner arm (coverts + wing bars), true = outer primaries
 */
function buildWingSegmentGeometry(THREE, side, isOuter) {
  const segsX = isOuter ? 9 : 7;
  const segsZ = 5;

  const positions = [];
  const uvs = [];
  const indices = [];

  const span = isOuter ? 0.45 : 0.31;

  for (let ix = 0; ix <= segsX; ix++) {
    const s = ix / segsX; // 0 = root/wrist, 1 = wrist/tip

    let zLead;
    let zTrail;
    let yArch;
    let camberScale;

    if (!isOuter) {
      zLead = 0.092 - 0.014 * s;
      zTrail = -0.15 - 0.03 * Math.sin(Math.PI * s);
      yArch = 0.012 * Math.sin(Math.PI * s * 0.65);
      camberScale = 0.032 * (1 - 0.25 * s);
    } else {
      const sPow = Math.pow(s, 1.35);
      zLead = 0.078 - 0.17 * sPow;
      const scallop = s > 0.35 ? Math.sin((s - 0.35) * Math.PI * 6) * 0.01 * (1 - s * 0.5) : 0;
      zTrail = -0.15 + 0.07 * Math.pow(s, 1.55) + scallop;
      if (s > 0.85) {
        const t = (s - 0.85) / 0.15;
        zTrail = zTrail + (zLead - 0.032 - zTrail) * (t * t);
      }
      yArch = 0.02 * s * s;
      camberScale = 0.024 * (1 - 0.85 * s);
    }

    for (let iz = 0; iz <= segsZ; iz++) {
      const c = iz / segsZ; // 0 = leading edge (+Z), 1 = trailing edge (-Z)
      const x = side * s * span;
      const z = zLead + (zTrail - zLead) * c;
      const camber = camberScale * Math.sin(Math.PI * Math.pow(c, 0.72));
      const y = yArch + camber;

      positions.push(x, y, z);

      const u = isOuter
        ? 0.31 - 0.22 * s
        : 0.56 - 0.25 * s;
      const v = 0.19 + 0.24 * c;
      uvs.push(u, v);
    }
  }

  const stride = segsZ + 1;
  for (let ix = 0; ix < segsX; ix++) {
    for (let iz = 0; iz < segsZ; iz++) {
      const a = ix * stride + iz;
      const b = (ix + 1) * stride + iz;
      const d = ix * stride + (iz + 1);
      const e = (ix + 1) * stride + (iz + 1);
      if (side > 0) {
        indices.push(a, d, b, b, d, e);
      } else {
        indices.push(a, b, d, b, e, d);
      }
    }
  }

  // Sculpted splayed primary flight-feather tips for a natural winged silhouette
  if (isOuter) {
    const featherSpecs = [
      { s0: 0.72, z0: -0.092, len: 0.155, w: 0.027, sweep: -0.052, lift: 0.016 },
      { s0: 0.80, z0: -0.082, len: 0.168, w: 0.025, sweep: -0.032, lift: 0.022 },
      { s0: 0.88, z0: -0.078, len: 0.158, w: 0.023, sweep: -0.010, lift: 0.028 },
      { s0: 0.94, z0: -0.072, len: 0.130, w: 0.019, sweep: 0.008, lift: 0.032 },
    ];
    for (const f of featherSpecs) {
      const base = positions.length / 3;
      const x0 = side * f.s0 * span;
      const x1 = side * (f.s0 * span + f.len * 0.55);
      const x2 = side * (f.s0 * span + f.len);
      const y0 = 0.018 * f.s0 * f.s0;
      const y1 = y0 + f.lift * 0.45;
      const y2 = y0 + f.lift;
      const z0 = f.z0;
      const z1 = z0 + f.sweep * 0.5;
      const z2 = z0 + f.sweep;

      positions.push(
        x0, y0, z0 + f.w * 0.5,
        x0, y0, z0 - f.w * 0.5,
        x1, y1 + 0.004, z1 + f.w * 0.42,
        x1, y1, z1 - f.w * 0.42,
        x2, y2, z2,
      );
      uvs.push(
        0.22, 0.28,
        0.22, 0.42,
        0.14, 0.30,
        0.14, 0.41,
        0.07, 0.36,
      );
      if (side > 0) {
        indices.push(
          base, base + 1, base + 2,
          base + 2, base + 1, base + 3,
          base + 2, base + 3, base + 4,
        );
      } else {
        indices.push(
          base, base + 2, base + 1,
          base + 2, base + 3, base + 1,
          base + 2, base + 4, base + 3,
        );
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const uvAttr = new THREE.Float32BufferAttribute(uvs, 2);
  geo.setAttribute('uv', uvAttr);
  geo.setAttribute('uv1', uvAttr);
  geo.setAttribute('uv2', uvAttr);
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function getWingGeometries(THREE) {
  if (!_wingGeoCache) {
    _wingGeoCache = {
      innerL: buildWingSegmentGeometry(THREE, +1, false),
      outerL: buildWingSegmentGeometry(THREE, +1, true),
      innerR: buildWingSegmentGeometry(THREE, -1, false),
      outerR: buildWingSegmentGeometry(THREE, -1, true),
    };
  }
  return _wingGeoCache;
}

export function disposeWingGeometryCache() {
  if (!_wingGeoCache) return;
  Object.values(_wingGeoCache).forEach((g) => g.dispose());
  _wingGeoCache = null;
}

/* --------------------------------------------------------- Bone rig helper */

const BONE_PATTERNS = {
  root: 'Chicken_ROOTSHJnt',
  lHip: 'Chicken_l_Leg_HipSHJnt',
  lKnee: 'Chicken_l_Leg_KneeSHJnt',
  lAnkle: 'Chicken_l_Leg_AnkleSHJnt',
  lToe1: 'Chicken_l_Toe_01_01SHJnt',
  lToe2: 'Chicken_l_Toe_02_01SHJnt',
  lToe3: 'Chicken_l_Toe_03_01SHJnt',
  rHip: 'Chicken_r_Leg_HipSHJnt',
  rKnee: 'Chicken_r_Leg_KneeSHJnt',
  rAnkle: 'Chicken_r_Leg_AnkleSHJnt',
  rToe1: 'Chicken_r_Toe_01_01SHJnt',
  rToe2: 'Chicken_r_Toe_02_01SHJnt',
  rToe3: 'Chicken_r_Toe_03_01SHJnt',
  chest1: 'Chicken_Chest_01_01SHJnt',
  chest2: 'Chicken_Chest_01_02SHJnt',
  chest3: 'Chicken_Chest_01_03SHJnt',
  neck1: 'Chicken_Neck_01_01SHJnt',
  neck2: 'Chicken_Neck_01_02SHJnt',
  neck3: 'Chicken_Neck_01_03SHJnt',
  head: 'Chicken_Head_JawSHJnt',
  tail1: 'Chicken_Tail_01_01SHJnt',
  tail2: 'Chicken_Tail_01_02SHJnt',
  tail3: 'Chicken_Tail_01_03SHJnt',
};

/**
 * Inspects a cloned `pigeon.glb` scene, binds all skeleton joints using exact
 * rest-pose world axes, and attaches articulated plumage-textured flight wings.
 */
export class PigeonAnimator {
  constructor(THREE, group) {
    this.THREE = THREE;
    this.group = group;
    this.valid = false;
    this.bones = {};
    this.mesh = null;

    // Reusable scratch quaternions (zero per-frame allocations)
    this._q1 = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._q3 = new THREE.Quaternion();

    // Per-bird individuality & smoothly damped blend channels
    this.seed = Math.random() * 100;
    this.tempo = 0.92 + Math.random() * 0.18;
    this.walkCycle = Math.random() * Math.PI * 2;
    this.walkBlend = 0;       // 0..1 smooth gait blend (prevents walk/stop snaps)
    this.flapPhase = Math.random() * Math.PI * 2;
    this._lastFlapCycle = Math.floor((this.flapPhase - 0.75 * Math.PI) / (Math.PI * 2));
    this.didDownstroke = false;
    this.wingSpread = 0;      // 0 = folded/hidden on ground, 1 = fully extended
    this.flightBlend = 0;     // 0 = standing posture, 1 = flight posture
    this.peckBlend = 0;       // 0..1 foraging posture
    this.landBlend = 0;       // 0..1 braking flare posture
    this.glideBlend = 0;      // 0 = active flapping, 1 = soaring glide
    this.alertBlend = 0;      // 0..1 neck-tall caution when viewer is nearby
    this.crouchBlend = 0;     // 0..1 pre-takeoff spring crouch

    // Saccadic avian head-look state (fast crisp snaps with calm holds)
    this.headTargetYaw = 0;
    this.headTargetPitch = 0;
    this.headTargetRoll = 0;
    this.headYaw = 0;
    this.headPitch = 0;
    this.headRoll = 0;
    this.headHoldTimer = 0.5 + Math.random() * 1.5;

    // Smooth C1 pecking state machine (approach → 1..3 smooth bell-curve taps → pause)
    this._wasPecking = false;
    this.peckPhase = 'pause';   // 'tap' | 'pause'
    this.peckSubT = 0;
    this.peckDur = 0.35;
    this.peckTapsLeft = 0;
    this.peckStrike = 0;        // smoothly filtered 0..1 strike depth
    this.peckYaw = 0;           // subtle crumb-aim yaw
    this.peckTargetYaw = 0;

    // Occasional idle tail-flick & subtle weight-shift micro-motion
    this.tailFlickTimer = 2.0 + Math.random() * 4.0;
    this.tailFlickProg = 0;
    this.shiftPhase = Math.random() * Math.PI * 2;

    // Smooth eyelid blink state
    this.blinkTimer = 1.8 + Math.random() * 3.8;
    this.blinkProg = 0;

    this._bindSkeleton();
    if (this.valid) {
      this._attachWings();
    }
  }

  _bindSkeleton() {
    const THREE = this.THREE;
    const found = {};
    let skinnedMesh = null;

    this.group.traverse((o) => {
      if (o.isSkinnedMesh && !skinnedMesh) {
        skinnedMesh = o;
      }
      if (!o.name) return;
      for (const [key, prefix] of Object.entries(BONE_PATTERNS)) {
        if (!found[key] && o.name.startsWith(prefix)) {
          found[key] = o;
        }
      }
    });

    if (!found.root || !found.lHip || !found.rHip || !found.neck1) {
      return;
    }

    this.mesh = skinnedMesh;

    this.group.updateMatrixWorld(true);
    const invGroupQuat = new THREE.Quaternion();
    this.group.getWorldQuaternion(invGroupQuat).invert();

    const boneWorldQuat = new THREE.Quaternion();
    const restModelQuat = new THREE.Quaternion();
    const invRestModelQuat = new THREE.Quaternion();

    for (const [key, bone] of Object.entries(found)) {
      bone.getWorldQuaternion(boneWorldQuat);
      restModelQuat.copy(invGroupQuat).multiply(boneWorldQuat);
      invRestModelQuat.copy(restModelQuat).invert();

      const axX = new THREE.Vector3(1, 0, 0).applyQuaternion(invRestModelQuat).normalize();
      const axY = new THREE.Vector3(0, 1, 0).applyQuaternion(invRestModelQuat).normalize();
      const axZ = new THREE.Vector3(0, 0, 1).applyQuaternion(invRestModelQuat).normalize();

      this.bones[key] = {
        bone,
        restQuat: bone.quaternion.clone(),
        restPos: bone.position.clone(),
        axX, // +angle pitches nose DOWN (right-hand rule around +X, pigeon faces +Z)
        axY, // +angle yaws nose LEFT (+Y)
        axZ, // +angle rolls bird RIGHT-wing-down (+Z)
      };
    }

    this.valid = true;
  }

  _attachWings() {
    const THREE = this.THREE;
    const geos = getWingGeometries(THREE);

    const mat = this.mesh?.material || new THREE.MeshStandardMaterial({
      color: 0x7a7e86,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });

    // Wing rig pivots at the EXACT origin of Chicken_ROOTSHJnt_54 (0, 0.288, -0.007)
    // so pitching wingRig by `rootPitch` keeps the shoulders locked flush against
    // the torso in both horizontal cruise flight and upright landing flares.
    const rig = new THREE.Group();
    rig.name = 'PigeonWingRig';
    rig.position.set(0, 0.288, -0.007);

    const wingL = new THREE.Group();
    wingL.position.set(0.068, 0.067, 0.032);
    const innerMeshL = new THREE.Mesh(geos.innerL, mat);
    innerMeshL.castShadow = false;
    innerMeshL.frustumCulled = false;
    wingL.add(innerMeshL);

    const outerL = new THREE.Group();
    outerL.position.set(0.305, 0.008, -0.005);
    const outerMeshL = new THREE.Mesh(geos.outerL, mat);
    outerMeshL.castShadow = false;
    outerMeshL.frustumCulled = false;
    outerL.add(outerMeshL);
    wingL.add(outerL);

    const wingR = new THREE.Group();
    wingR.position.set(-0.068, 0.067, 0.032);
    const innerMeshR = new THREE.Mesh(geos.innerR, mat);
    innerMeshR.castShadow = false;
    innerMeshR.frustumCulled = false;
    wingR.add(innerMeshR);

    const outerR = new THREE.Group();
    outerR.position.set(-0.305, 0.008, -0.005);
    const outerMeshR = new THREE.Mesh(geos.outerR, mat);
    outerMeshR.castShadow = false;
    outerMeshR.frustumCulled = false;
    outerR.add(outerMeshR);
    wingR.add(outerR);

    rig.add(wingL, wingR);
    rig.visible = false;
    this.group.add(rig);

    this.wingRig = rig;
    this.wingL = wingL;
    this.outerL = outerL;
    this.wingR = wingR;
    this.outerR = outerR;
  }

  _pose(key, pitch = 0, yaw = 0, roll = 0) {
    const rec = this.bones[key];
    if (!rec) return;
    const q = rec.bone.quaternion;
    q.copy(rec.restQuat);
    if (pitch !== 0) {
      this._q1.setFromAxisAngle(rec.axX, pitch);
      q.multiply(this._q1);
    }
    if (yaw !== 0) {
      this._q2.setFromAxisAngle(rec.axY, yaw);
      q.multiply(this._q2);
    }
    if (roll !== 0) {
      this._q3.setFromAxisAngle(rec.axZ, roll);
      q.multiply(this._q3);
    }
  }

  /**
   * Update all skeleton bones, eyelid blink, and articulated wings for one frame.
   *
   * @param {number} dt      Frame delta (seconds)
   * @param {number} t       Global elapsed time (seconds)
   * @param {object} motion
   *   { state: 'idle'|'peck'|'walk'|'crouch'|'takeoff'|'fly'|'land',
   *     speed: number,
   *     gliding: boolean,
   *     flapBoost: number,
   *     landProgress: number,
   *     alertLevel: number,   // 0..1 when viewer is nearby
   *     lookYaw: number|null } // optional angle toward viewer when alert
   */
  update(dt, t, motion) {
    if (!this.valid) return;

    const {
      state = 'idle',
      speed = 0,
      gliding = false,
      flapBoost = 1,
      landProgress = 0,
      alertLevel = 0,
      lookYaw = null,
      peckStrikeOverride = null, // optional 0..1 synchronized grain-strike depth
      swallowAmt = 0,            // optional 0..1 upward throat-swallow lift
    } = motion;

    const isCrouching = state === 'crouch';
    const isAirborne = state === 'takeoff' || state === 'fly' || state === 'land';
    const isWalking = state === 'walk' && speed > 0.03;
    const isPecking = state === 'peck';
    const isLanding = state === 'land';

    const damp = (cur, target, rate) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

    this.flightBlend = damp(this.flightBlend, isAirborne ? 1 : 0, isAirborne ? 9.5 : 6.5);
    this.wingSpread = damp(
      this.wingSpread,
      isAirborne ? 1 : (isCrouching ? 0.35 : 0),
      isAirborne ? 13 : 8,
    );
    this.peckBlend = damp(this.peckBlend, isPecking ? 1 : 0, isPecking ? 12.5 : 8.5);
    this.landBlend = damp(this.landBlend, isLanding ? Math.min(1, 0.35 + landProgress * 0.85) : 0, 7);
    this.glideBlend = damp(this.glideBlend, (state === 'fly' && gliding) ? 1 : 0, 4.5);
    this.alertBlend = damp(this.alertBlend, (!isAirborne && !isPecking) ? alertLevel : 0, 5.5);
    this.crouchBlend = damp(this.crouchBlend, isCrouching ? 1 : 0, 16);

    const targetWalkAmt = isWalking ? Math.min(1.25, speed / 0.58) : 0;
    this.walkBlend = damp(this.walkBlend, targetWalkAmt * (1 - this.flightBlend), 9.0);

    /* -------------------------------------------------- 1. Walk stride phase */
    if (this.walkBlend > 0.01) {
      // Natural brisk pigeon stride (~2.8–3.6 steps/sec, synced to speed)
      this.walkCycle += dt * (6.2 + this.walkBlend * 4.4) * this.tempo;
    }

    /* -------------------------------------------------- 2. Saccadic head look */
    this.headHoldTimer -= dt;
    if (this.headHoldTimer <= 0) {
      if (state === 'idle') {
        if (lookYaw !== null && alertLevel > 0.25 && Math.random() < 0.72) {
          // Turn one eye slightly sideways to watch the approaching viewer!
          const sideEye = (lookYaw >= 0 ? -0.35 : 0.35);
          this.headTargetYaw = Math.max(-0.95, Math.min(0.95, lookYaw + sideEye));
          this.headTargetPitch = -0.10 * alertLevel;
          this.headTargetRoll = (Math.random() - 0.5) * 0.16;
          this.headHoldTimer = 0.4 + Math.random() * 0.9;
        } else {
          this.headTargetYaw = (Math.random() - 0.5) * 1.1;
          this.headTargetPitch = (Math.random() - 0.45) * 0.28;
          this.headTargetRoll = (Math.random() - 0.5) * 0.24;
          this.headHoldTimer = 0.55 + Math.random() * 1.5;
        }
      } else if (isWalking) {
        this.headTargetYaw = (Math.random() - 0.5) * 0.28;
        this.headTargetPitch = 0.04;
        this.headTargetRoll = 0;
        this.headHoldTimer = 0.7 + Math.random() * 1.1;
      } else {
        this.headTargetYaw = 0;
        this.headTargetPitch = 0;
        this.headTargetRoll = 0;
        this.headHoldTimer = 0.35;
      }
    }
    // Crisp avian saccades on ground, smooth aerodynamic alignment in air
    const snapRate = isAirborne ? 7 : 15;
    this.headYaw = damp(this.headYaw, isAirborne || isPecking ? 0 : this.headTargetYaw, snapRate);
    this.headPitch = damp(this.headPitch, isAirborne || isPecking ? 0 : this.headTargetPitch, snapRate);
    this.headRoll = damp(this.headRoll, isAirborne || isPecking ? 0 : this.headTargetRoll, snapRate);

    /* -------------------------------------------------- 3. Smooth C1 pecking */
    // Reset cleanly on entering `peck` so we always start smoothly from 0 (no snap/flash)
    if (isPecking && !this._wasPecking) {
      this.peckPhase = 'pause';
      this.peckSubT = 0;
      this.peckDur = 0.22 + Math.random() * 0.18; // brief eye-the-ground beat first
      this.peckTapsLeft = 1 + ((Math.random() * 3) | 0);
      this.peckTargetYaw = (Math.random() - 0.5) * 0.34;
    }
    this._wasPecking = isPecking;

    let rawPeckStrike = 0;
    if (peckStrikeOverride !== null) {
      rawPeckStrike = Math.max(0, Math.min(1, peckStrikeOverride));
      this.peckStrike = damp(this.peckStrike, rawPeckStrike, 32);
      this.peckYaw = damp(this.peckYaw, 0, 14);
    } else {
      if (isPecking) {
        this.peckSubT += dt;
        if (this.peckPhase === 'tap') {
          const u = Math.min(1, this.peckSubT / this.peckDur);
          // Pure C1 raised-cosine bell curve: zero velocity at u=0 and u=1 → zero flash/snap!
          rawPeckStrike = 0.5 * (1 - Math.cos(Math.PI * 2 * u));
          if (this.peckSubT >= this.peckDur) {
            this.peckSubT = 0;
            this.peckTapsLeft--;
            if (this.peckTapsLeft > 0) {
              this.peckPhase = 'pause';
              this.peckDur = 0.08 + Math.random() * 0.12;
              this.peckTargetYaw = Math.max(-0.32, Math.min(0.32, this.peckTargetYaw + (Math.random() - 0.5) * 0.18));
            } else {
              this.peckPhase = 'pause';
              this.peckDur = 0.45 + Math.random() * 0.55;
              this.peckTapsLeft = 1 + ((Math.random() * 3) | 0);
              this.peckTargetYaw = (Math.random() - 0.5) * 0.36;
            }
          }
        } else {
          rawPeckStrike = 0;
          if (this.peckSubT >= this.peckDur) {
            this.peckSubT = 0;
            this.peckPhase = 'tap';
            this.peckDur = 0.28 + Math.random() * 0.10;
          }
        }
      }
      this.peckStrike = damp(this.peckStrike, rawPeckStrike, 24);
      this.peckYaw = damp(this.peckYaw, isPecking ? this.peckTargetYaw : 0, 10);
    }

    /* -------------------------------------------------- 4. Wing flap cycle */
    let flapPos = 0;
    let flapVel = 0;
    this.didDownstroke = false;
    if (this.wingSpread > 0.01) {
      const baseFreq = state === 'takeoff' ? 8.4 : (isLanding ? 7.8 : 6.4);
      const freq = baseFreq * this.tempo * flapBoost * (1 - this.glideBlend * 0.88);
      this.flapPhase += dt * freq * Math.PI * 2;
      const p = this.flapPhase;
      // Detect exact downstroke crossing for phase-locked wing-flap audio
      const cycle = Math.floor((p - 0.75 * Math.PI) / (Math.PI * 2));
      if (cycle !== this._lastFlapCycle) {
        this._lastFlapCycle = cycle;
        if (this.wingSpread > 0.35 && this.glideBlend < 0.6) {
          this.didDownstroke = true;
        }
      }
      // Organic avian beat: strong fast downstroke, fluid wrist-bent recovery upstroke
      const rawFlap = Math.sin(p) + 0.18 * Math.sin(2 * p - 0.55);
      const rawVel = Math.cos(p) + 0.36 * Math.cos(2 * p - 0.55);
      flapPos = rawFlap * (1 - this.glideBlend);
      flapVel = rawVel * (1 - this.glideBlend);
    }

    /* -------------------------------------------------- 5. Root / Torso pose */
    const breath = Math.sin(t * 2.3 + this.seed) * 0.014;
    const idleShift = Math.sin(t * 0.75 + this.shiftPhase) * 0.016 * (1 - this.walkBlend) * (1 - this.flightBlend);
    const walkSin = Math.sin(this.walkCycle);
    const walkCos = Math.cos(this.walkCycle);
    const walkAmt = this.walkBlend;

    // Calibrated ground-touching foraging lean + natural knee bend:
    // At strike=1.0, beak tip reaches y=0.005 (z=+0.287), touching the grain on
    // the stone floor while total pitch stays at 84.8° (zero chest self-clip)
    // and analytical foot-lock keeps toe_y === 0.000!
    const strike = this.peckStrike;
    const peckRootPitch = this.peckBlend * (0.26 + strike * 0.68);
    const peckKneeBend = this.peckBlend * (0.16 + strike * 0.68);
    const groundPitch = breath * 0.5
      - this.alertBlend * 0.08
      - swallowAmt * 0.08
      + this.crouchBlend * 0.28
      + walkAmt * (0.045 + Math.abs(walkSin) * 0.025)
      + peckRootPitch;

    // Flight torso pitch: horizontal aerodynamic cruise (+0.48), upright braking flare (-0.28)
    const airPitch = 0.48 * (1 - this.landBlend) - 0.28 * this.landBlend - flapPos * 0.05;
    const rootPitch = groundPitch * (1 - this.flightBlend) + airPitch * this.flightBlend;

    const rootRoll = walkSin * 0.045 * walkAmt + idleShift;
    const rootYaw = -walkCos * 0.035 * walkAmt + this.peckYaw * 0.35 * this.peckBlend;
    this._pose('root', rootPitch, rootYaw, rootRoll);

    // Exact closed-form foot-lock vertical compensation from the 4-segment leg
    // chain (root → hip → knee → ankle → toe) so both feet stay 100.0% planted
    // flat at y = 0.000 throughout deep knee-bend pecking & leaning!
    const rootRec = this.bones.root;
    if (rootRec) {
      const groundLean = groundPitch * (1 - this.flightBlend);
      const totalKneeBend = (peckKneeBend + this.crouchBlend * 0.38) * (1 - this.flightBlend);
      const a0 = groundLean;
      const a1 = -totalKneeBend * 0.55;             // hip counter-rotates -groundLean then tilts thigh forward
      const a2 = a1 + totalKneeBend * 1.15;         // knee folds back smoothly
      const a3 = a2 - totalKneeBend * 0.60;         // ankle levels foot flat on stone
      const rawToeY = 0.288
        + (-0.103 * Math.cos(a0) + 0.011 * Math.sin(a0))
        + (-0.090 * Math.cos(a1) + 0.019 * Math.sin(a1))
        + (-0.068 * Math.cos(a2) - 0.026 * Math.sin(a2))
        + (-0.027 * Math.cos(a3) - 0.051 * Math.sin(a3));
      const footLockDrop = -rawToeY * (1 - this.flightBlend);
      const walkBounce = Math.abs(walkSin) * 0.008 * walkAmt;
      const flapLift = -flapPos * 0.026 * this.flightBlend;

      rootRec.bone.position.set(
        rootRec.restPos.x,
        rootRec.restPos.y + footLockDrop + walkBounce + flapLift,
        rootRec.restPos.z,
      );
    }

    /* -------------------------------------------------- 6. Chest, Neck & Head */
    // Authentic pigeon hold-and-thrust head-bob!
    const stepFrac = ((this.walkCycle / Math.PI) % 1 + 1) % 1;
    let bobCurve;
    if (stepFrac < 0.36) {
      bobCurve = smoothstep(0, 0.36, stepFrac) * 2 - 1;
    } else {
      bobCurve = 1 - ((stepFrac - 0.36) / 0.64) * 2;
    }
    const headBob = walkAmt * 0.24 * bobCurve;

    const airNeckStretch = 0.30 * this.flightBlend * (1 - this.landBlend * 0.65);
    const alertNeckTall = -0.14 * this.alertBlend;
    const swallowLift = -0.24 * swallowAmt;

    // Gentle chest curve (+5° → +17° at peak peck)
    const peckChest = this.peckBlend * (0.08 + strike * 0.22);
    const chestPitch = breath + peckChest + airNeckStretch * 0.32 + alertNeckTall * 0.4 + swallowLift * 0.35;
    this._pose('chest1', chestPitch * 0.30, this.peckYaw * 0.20 * this.peckBlend, 0);
    this._pose('chest2', chestPitch * 0.40, 0, 0);
    this._pose('chest3', chestPitch * 0.30, 0, 0);

    // Crane-like forward-down neck reach: neck1/neck2 reach down toward the grain,
    // while neck3 counter-extends slightly (-0.04 → -0.22) so the beak reaches
    // straight down-forward to y=0.005 without ever curling into the chest!
    const peckN1 = this.peckBlend * (0.06 + strike * 0.28);
    const peckN2 = this.peckBlend * (0.02 + strike * 0.10);
    const peckN3 = this.peckBlend * (-0.04 - strike * 0.18);
    const peckHeadYaw = this.peckYaw * 0.45 * this.peckBlend;

    const n1Pitch = headBob * 1.05 + peckN1 + airNeckStretch * 0.62 + alertNeckTall * 0.6 + swallowLift * 0.55 + this.headPitch * 0.30;
    const n2Pitch = -headBob * 0.25 + peckN2 + airNeckStretch * 0.26 + swallowLift * 0.30 + this.headPitch * 0.35;
    const n3Pitch = -headBob * 0.80 + peckN3 - airNeckStretch * 0.55 - swallowLift * 0.45 + this.headPitch * 0.40;

    this._pose('neck1', n1Pitch, this.headYaw * 0.28 + peckHeadYaw * 0.4, this.headRoll * 0.22);
    this._pose('neck2', n2Pitch, this.headYaw * 0.34 + peckHeadYaw * 0.35, this.headRoll * 0.34);
    this._pose('neck3', n3Pitch, this.headYaw * 0.42 + peckHeadYaw * 0.25, this.headRoll * 0.44);
    // Tiny beak nibble at grain contact + subtle throat gulp on swallow
    this._pose('head', this.peckBlend * Math.pow(strike, 3) * 0.06 - swallowAmt * 0.08, 0, 0);

    /* -------------------------------------------------- 7. Foot-locked Legs */
    const hipCounter = -groundPitch;
    const bendTotal = peckKneeBend + this.crouchBlend * 0.38;

    const computeLeg = (phaseOffset) => {
      const ph = ((this.walkCycle + phaseOffset) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const frac = ph / (Math.PI * 2);

      let strideAngle;
      let liftAmt;
      if (frac < 0.55) {
        const u = frac / 0.55;
        strideAngle = 1 - 2 * u;
        liftAmt = 0;
      } else {
        const u = (frac - 0.55) / 0.45;
        strideAngle = -1 + 2 * smoothstep(0, 1, u);
        liftAmt = Math.sin(u * Math.PI);
      }

      const wHip = (-strideAngle * 0.42 - liftAmt * 0.14) * walkAmt;
      const wKnee = (liftAmt * 0.62 - Math.max(0, strideAngle) * 0.08) * walkAmt;
      const wAnkle = (-liftAmt * 0.42 - wHip * 0.35) * walkAmt;
      const wToe = liftAmt * 0.36 * walkAmt;

      // Exact matched knee bend for pecking & pre-takeoff crouch (mirrors footLockDrop!)
      const crouchHip = -bendTotal * 0.55;
      const crouchKnee = bendTotal * 1.15;
      const crouchAnkle = -bendTotal * 0.60;

      const gHip = hipCounter + wHip + crouchHip;
      const gKnee = wKnee + crouchKnee;
      const gAnkle = wAnkle + crouchAnkle;
      const gToe = wToe;

      // Flight tuck: legs fold neatly backward under belly
      const tuckAmt = this.flightBlend * (1 - this.landBlend);
      const fHip = 0.82 * tuckAmt;
      const fKnee = 0.72 * tuckAmt;
      const fAnkle = 0.42 * tuckAmt;
      const fToe = 0.60 * tuckAmt;

      // Landing reach: legs extend forward & down to catch the stone floor
      const lAmt = this.landBlend * this.flightBlend;
      const lHip = -0.54 * lAmt;
      const lKnee = -0.18 * lAmt;
      const lAnkle = 0.22 * lAmt;
      const lToe = -0.25 * lAmt;

      return {
        hip: gHip * (1 - this.flightBlend) + fHip + lHip,
        knee: gKnee * (1 - this.flightBlend) + fKnee + lKnee,
        ankle: gAnkle * (1 - this.flightBlend) + fAnkle + lAnkle,
        toe: gToe * (1 - this.flightBlend) + fToe + lToe,
      };
    };

    const leftLeg = computeLeg(0);
    const rightLeg = computeLeg(Math.PI);

    this._pose('lHip', leftLeg.hip, 0, 0);
    this._pose('lKnee', leftLeg.knee, 0, 0);
    this._pose('lAnkle', leftLeg.ankle, 0, 0);
    this._pose('lToe1', leftLeg.toe, 0, 0);
    this._pose('lToe2', leftLeg.toe, 0, 0);
    this._pose('lToe3', leftLeg.toe, 0, 0);

    this._pose('rHip', rightLeg.hip, 0, 0);
    this._pose('rKnee', rightLeg.knee, 0, 0);
    this._pose('rAnkle', rightLeg.ankle, 0, 0);
    this._pose('rToe1', rightLeg.toe, 0, 0);
    this._pose('rToe2', rightLeg.toe, 0, 0);
    this._pose('rToe3', rightLeg.toe, 0, 0);

    /* -------------------------------------------------- 8. Tail stabilizer */
    // Occasional subtle bird tail-flick while idling
    let tailFlick = 0;
    if (!isAirborne) {
      this.tailFlickTimer -= dt;
      if (this.tailFlickTimer <= 0) {
        this.tailFlickProg += dt * 7.5;
        if (this.tailFlickProg >= Math.PI * 2) {
          this.tailFlickProg = 0;
          this.tailFlickTimer = 2.8 + Math.random() * 5.0;
        } else {
          tailFlick = Math.sin(this.tailFlickProg) * 0.09;
        }
      }
    }

    const tailWalk = Math.sin(this.walkCycle * 2.0) * 0.055 * walkAmt;
    const tailIdle = Math.sin(t * 1.8 + this.seed) * 0.025 + tailFlick;
    const tailPeck = this.peckBlend * (0.12 + this.peckStrike * 0.14);
    const tailAir = (-0.16 + flapPos * 0.13) * (1 - this.landBlend) - 0.56 * this.landBlend;
    const tailPitch = (tailWalk + tailIdle + tailPeck) * (1 - this.flightBlend) + tailAir * this.flightBlend;

    this._pose('tail1', tailPitch * 0.45, rootYaw * 0.55, 0);
    this._pose('tail2', tailPitch * 0.35, 0, 0);
    this._pose('tail3', tailPitch * 0.25, 0, 0);

    /* -------------------------------------------------- 9. Smooth eyelid blink */
    if (this.mesh?.morphTargetInfluences?.length) {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkProg += dt * 10;
        if (this.blinkProg >= Math.PI) {
          this.blinkProg = 0;
          this.blinkTimer = 2.2 + Math.random() * 4.5;
          this.mesh.morphTargetInfluences[0] = 0;
        } else {
          this.mesh.morphTargetInfluences[0] = Math.sin(this.blinkProg);
        }
      }
    }

    /* -------------------------------------------------- 10. Articulated wings */
    if (this.wingRig) {
      const sp = this.wingSpread;
      if (sp < 0.025) {
        this.wingRig.visible = false;
      } else {
        this.wingRig.visible = true;
        this.wingRig.rotation.x = rootPitch;
        this.wingRig.position.y = 0.288 - flapPos * 0.026 * this.flightBlend;

        const unfold = smoothstep(0.02, 0.96, sp);
        const spanScale = 0.18 + 0.82 * unfold;
        const foldBackYaw = (1 - unfold) * 1.32;

        // Glide V-dihedral with gentle wind-current shimmer
        const shimmer = Math.sin(t * 3.8 + this.seed) * 0.03 * this.glideBlend;
        const glideDihedral = 0.20 * this.glideBlend + shimmer;

        // Deeper power sweep on takeoff (pigeons nearly clap wingtips overhead!)
        const flapAmp = state === 'takeoff' ? 0.84 : (isLanding ? 0.74 : 0.68);
        const innerFlapZ = (flapPos * flapAmp + glideDihedral) * unfold;

        // Figure-8 wing sweep: forward (-Y) on downstroke, back (+Y) on upstroke
        const sweepY = flapVel * 0.18 - this.landBlend * 0.36 + foldBackYaw;

        // Pronation/supination: leading edge dips (+X) on downstroke, lifts (-X) on upstroke/flare
        const pronationX = (-flapVel * 0.24 - this.landBlend * 0.36) * unfold;

        // Wrist/outer-primary articulation: straight & taut on downstroke, smoothly folded on upstroke
        const upstrokeRecovery = Math.max(0, flapVel);
        const wristBendZ = -(0.06 + upstrokeRecovery * 0.76 + (1 - unfold) * 0.88 + this.glideBlend * 0.16);
        const wristSweepY = upstrokeRecovery * 0.32 + (1 - unfold) * 0.68;

        this.wingL.scale.set(spanScale, 1, 0.45 + 0.55 * unfold);
        this.wingL.rotation.set(pronationX, sweepY, innerFlapZ);
        this.outerL.rotation.set(0, wristSweepY, wristBendZ);

        this.wingR.scale.set(spanScale, 1, 0.45 + 0.55 * unfold);
        this.wingR.rotation.set(pronationX, -sweepY, -innerFlapZ);
        this.outerR.rotation.set(0, -wristSweepY, -wristBendZ);
      }
    }
  }
}
