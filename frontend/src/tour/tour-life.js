/**
 * HeritageLens — Virtual Tour: living scene (pigeons + people)
 * ===========================================================
 * Adds animated PIGEONS and low-poly PEOPLE to the tour so the square feels alive.
 * Pigeons wander, peck, look around, take off in startled waves when you walk
 * near or tap them, circle/glide overhead with flapping wings, and swoop down
 * smoothly to land; people stroll and give way.
 *
 * PIGEONS — real 3D model, populated:
 *   • If `TOUR_CONFIG.life.pigeons.model` points to a rigged .glb, it is loaded
 *     ONCE and cloned into a flock (SkeletonUtils.clone, so each bird animates
 *     independently).
 *   • If the .glb ships dedicated walk + fly clips, AnimationMixer drives them;
 *     otherwise `PigeonAnimator` drives the real 56-bone skeleton (legs, knees,
 *     toes, neck head-bob, pecking, saccadic glances, blinking, tail) AND
 *     attaches articulated, plumage-textured 3D flight wings.
 *   • If the model is missing or fails to load, it FALLS BACK to a procedural
 *     low-poly pigeon — so the feature never breaks and low-end devices still work.
 *
 * ISOLATION: lives entirely in tour/, only ever adds/removes its own meshes to
 * the tour scene, imports nothing from the AR path.
 */

import { loadTourDependencies } from '@/ar/deps';
import { PigeonAnimator, disposeWingGeometryCache } from './pigeon-animator.js';
import { downshiftMaterialForLowTier, loadCachedGLTF } from './model-cache.js';

const { THREE, GLTFLoader, skeletonClone } = await loadTourDependencies();

const PIGEON_COLORS = [0x8a8d94, 0x6f727a, 0x9aa0a8, 0x5c5f66, 0xb7bcc4];
const ROBE_COLORS = [0x9d4529, 0x2f5d74, 0x6b4a2b, 0x7a5230, 0x3f6d54, 0x8a6d3b];

/** Shortest signed angle difference from `a` to `b` in [-π, π]. */
function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class TourLife {
  constructor(scene, camera, el, cfg, tier, pigeonAudio = null) {
    this.scene = scene;
    this.camera = camera;
    this.el = el;
    this.cfg = cfg;
    this.tier = tier;
    this._pigeonAudio = pigeonAudio;
    this.pigeons = [];
    this.people = [];
    this._pigeonProto = null; // { scene, clips } shared source for the flock
    this._ambientCooTimer = 5 + Math.random() * 6;

    this._tmp = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._steer = new THREE.Vector3();
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();

    // Surrounding-temple collision circles ({x,z,radius}), set live by the
    // controller each frame so creatures never walk through a temple.
    this.obstacles = [];

    // Periodic spontaneous flight timer so the sky stays lively even when idle
    this._ambientFlightTimer = 6 + Math.random() * 8;
    this._frameCounter = 0;
    this._lowTierMat = null;

    const p = new URLSearchParams(location.search);
    this._pigeonsOn = cfg.pigeons.enabled && p.get('pigeons') !== '0';
    this._peopleOn = cfg.people.enabled && p.get('people') !== '0';
  }

  spawn() {
    if (this._pigeonsOn) this._spawnPigeons();               // async (model load)
    if (this._peopleOn) {
      const n = this.cfg.people.count[this.tier] ?? 4;
      for (let i = 0; i < n; i++) this.people.push(this._makePerson());
    }
    this._bindTap();
  }

  /* ------------------------------------------------------------ pigeon flock */

  async _spawnPigeons() {
    const n = this.cfg.pigeons.count[this.tier] ?? 8;
    const path = this.cfg.pigeons.model;
    if (path) {
      try {
        const gltf = await loadCachedGLTF(GLTFLoader, path);
        this._pigeonProto = { scene: gltf.scene, clips: gltf.animations || [] };
        gltf.scene.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = false;
            o.receiveShadow = false;
            // Pad bounding sphere once so frustum culling skips off-screen birds
            // cleanly without ever clipping animated pecking/flying poses.
            if (o.geometry && !o.geometry.userData._hlSpherePadded) {
              o.geometry.computeBoundingSphere();
              if (o.geometry.boundingSphere) {
                o.geometry.boundingSphere.radius *= 1.85;
              }
              o.geometry.userData._hlSpherePadded = true;
            }
            o.frustumCulled = true;
          }
        });
        if (this.tier === 'low') {
          gltf.scene.traverse((o) => {
            if (o.isMesh && o.material && !this._lowTierMat) {
              this._lowTierMat = downshiftMaterialForLowTier(THREE, o.material);
            }
          });
        }
        const names = this._pigeonProto.clips.map((c) => c.name);
        console.info(`[tour/life] pigeon model loaded → flock of ${n} (tier=${this.tier}). Clips: ${names.length ? names.join(', ') : '(procedural rig)'}`);
      } catch (e) {
        console.info('[tour/life] no pigeon model, using procedural birds:', e.message);
      }
    }
    if (this._pigeonProto) {
      // Auto-fit the downloaded model: normalise its longest dimension to
      // modelTargetSize and drop its feet to the ground.
      const box = new THREE.Box3().setFromObject(this._pigeonProto.scene);
      const size = new THREE.Vector3(); box.getSize(size);
      const longest = Math.max(size.x, size.y, size.z) || 1;
      this._pigeonScale = ((this.cfg.pigeons.modelTargetSize || 0.35) / longest)
        * (this.cfg.pigeons.modelScale || 1) * (this.cfg.pigeons.sizeScale || 1);
      this._pigeonFootY = -box.min.y * this._pigeonScale;
    }

    // Start ~25% of the flock already soaring overhead so the courtyard feels
    // alive immediately with both ground foraging and airborne birds.
    const initialFlyers = Math.max(1, Math.round(n * 0.25));

    for (let i = 0; i < n; i++) {
      const startFlying = i < initialFlyers;
      // Place a couple of ground pigeons near the front approach courtyard so
      // the user sees walking/pecking birds up close right away.
      const nearFront = !startFlying && i < initialFlyers + 3;
      const pg = this._pigeonProto
        ? this._makeModelPigeon(startFlying, nearFront)
        : this._makePigeon(startFlying, nearFront);
      this.pigeons.push(pg);
    }
  }

  _matchClip(clips, csv) {
    const wants = String(csv || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    for (const w of wants) {
      const c = clips.find((cl) => cl.name.toLowerCase().includes(w));
      if (c) return c;
    }
    return null;
  }

  _pickSpawnSpot(nearFront) {
    if (nearFront) {
      // Front plaza between the opening camera (z=20) and temple steps (z=11)
      for (let tries = 0; tries < 8; tries++) {
        const x = (Math.random() - 0.5) * 11;
        const z = 11.5 + Math.random() * 6.5;
        if (!this._blocked(x, z)) return new THREE.Vector3(x, 0, z);
      }
    }
    return this._clearSpot(this.cfg.innerRadius + 1.2, this.cfg.areaRadius * 0.88);
  }

  _initPigeonState(group, footY, startFlying, nearFront) {
    const spot = this._pickSpawnSpot(nearFront);
    const yaw = Math.random() * Math.PI * 2;
    group.position.set(spot.x, footY, spot.z);
    group.rotation.order = 'YXZ';
    group.rotation.y = yaw;
    this.scene.add(group);

    const groundBaseSpeed = (this.cfg.pigeons.groundSpeed || 0.6) * (0.85 + Math.random() * 0.45);
    const cruiseSpeed = Math.min(10.5, (this.cfg.pigeons.fleeSpeed || 12) * (0.58 + Math.random() * 0.22));
    const h = this.cfg.pigeons.scatterHeight || [6, 12];

    const pg = {
      group,
      animated: false,
      animator: null,
      mixer: null,
      actions: {},
      current: null,
      hasWalk: false,
      hasFly: false,

      // Movement & posture state
      state: 'idle', // 'idle' | 'peck' | 'walk' | 'crouch' | 'takeoff' | 'fly' | 'land'
      stateTimer: 0.6 + Math.random() * 2.0,
      phase: Math.random() * Math.PI * 2,
      baseY: footY,
      gait: Math.random() * Math.PI * 2,
      yaw,
      pitch: 0,
      bank: 0,
      launchDir: new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)),

      // Ground foraging
      groundSpeed: groundBaseSpeed,
      currentSpeed: 0,
      groundTarget: this._clearSpot(this.cfg.innerRadius + 1.2, this.cfg.areaRadius * 0.9),

      // Flight & steering
      vel: new THREE.Vector3(Math.sin(yaw) * cruiseSpeed, 0, Math.cos(yaw) * cruiseSpeed),
      cruiseSpeed,
      orbitRadius: (this.cfg.innerRadius || 9) + 5 + Math.random() * 14,
      orbitDir: Math.random() < 0.5 ? 1 : -1,
      orbitAngle: Math.atan2(spot.z, spot.x),
      cruiseHeight: h[0] + Math.random() * (h[1] - h[0]),
      flyTimer: 0,
      gliding: false,
      glideTimer: 1.5 + Math.random() * 2.0,
      landTarget: new THREE.Vector3(),
      landStartDist: 10,
      startleDelay: 0,
      startleThreat: new THREE.Vector3(),
      animAccum: 0,
      animSlot: (Math.random() * 4) | 0,
    };

    if (startFlying) {
      const a = pg.orbitAngle;
      const r = pg.orbitRadius;
      group.position.set(Math.cos(a) * r, pg.cruiseHeight, Math.sin(a) * r);
      const tx = -Math.sin(a) * pg.orbitDir;
      const tz = Math.cos(a) * pg.orbitDir;
      pg.vel.set(tx * pg.cruiseSpeed, 0, tz * pg.cruiseSpeed);
      pg.yaw = Math.atan2(tx, tz) + (this.cfg.pigeons.modelYawDeg || 0) * Math.PI / 180;
      group.rotation.y = pg.yaw;
      pg.state = 'fly';
      pg.flyTimer = 5 + Math.random() * 9;
    } else {
      // Mix initial ground states so birds are already walking & pecking at load
      const r = Math.random();
      if (r < 0.45) {
        pg.state = 'walk';
        pg.stateTimer = 2.5 + Math.random() * 3.5;
      } else if (r < 0.78) {
        pg.state = 'peck';
        pg.stateTimer = 1.6 + Math.random() * 2.4;
      } else {
        pg.state = 'idle';
        pg.stateTimer = 1.0 + Math.random() * 2.0;
      }
    }

    return pg;
  }

  _makeModelPigeon(startFlying, nearFront) {
    const proto = this._pigeonProto;
    const group = skeletonClone(proto.scene);
    if (this._lowTierMat) {
      group.traverse((o) => {
        if (o.isMesh) o.material = this._lowTierMat;
      });
    }
    group.scale.setScalar(this._pigeonScale || (this.cfg.pigeons.modelScale || 1));

    const footY = this._pigeonFootY || 0;
    const pg = this._initPigeonState(group, footY, startFlying, nearFront);
    pg.animated = true;

    // Only use baked AnimationMixer if the model actually ships dedicated
    // walk + fly clips (never blindly assign a single static idle clip to fly/walk).
    const clipsCfg = this.cfg.pigeons.clips || {};
    const idleClip = this._matchClip(proto.clips, clipsCfg.idle || 'idle,peck,stand,eat');
    const walkClip = this._matchClip(proto.clips, clipsCfg.walk || 'walk,ground,strut');
    const flyClip = this._matchClip(proto.clips, clipsCfg.fly || 'fly,flap,jump,takeoff');

    if (walkClip && flyClip) {
      pg.mixer = new THREE.AnimationMixer(group);
      if (idleClip) pg.actions.idle = pg.mixer.clipAction(idleClip);
      pg.actions.walk = pg.mixer.clipAction(walkClip);
      pg.actions.fly = pg.mixer.clipAction(flyClip);
      pg.hasWalk = true;
      pg.hasFly = true;
      this._play(pg, startFlying ? 'fly' : 'idle');
    } else {
      // Drive the real 56-bone skeleton + articulated plumage-textured wings!
      const animator = new PigeonAnimator(THREE, group);
      if (animator.valid) {
        pg.animator = animator;
        pg.hasWalk = true;
        pg.hasFly = true;
        if (startFlying) {
          animator.flightBlend = 1;
          animator.wingSpread = 1;
        }
      } else if (proto.clips.length) {
        // Fallback for an unknown rigged model with only 1 generic clip
        pg.mixer = new THREE.AnimationMixer(group);
        pg.actions.idle = pg.mixer.clipAction(proto.clips[0]);
        this._play(pg, 'idle');
      }
    }

    return pg;
  }

  _play(pg, name) {
    if (!pg.mixer || !pg.actions[name] || pg.current === name) return;
    const next = pg.actions[name];
    const prev = pg.current && pg.actions[pg.current];
    next.enabled = true; next.setEffectiveTimeScale(1); next.setEffectiveWeight(1);
    next.reset().play();
    if (prev && prev !== next) prev.crossFadeTo(next, 0.25, false);
    pg.current = name;
  }

  /* ------------------------------------------------------------ procedural fallback */

  _makePigeon(startFlying, nearFront) {
    const g = new THREE.Group();
    const color = PIGEON_COLORS[(Math.random() * PIGEON_COLORS.length) | 0];
    const mat = new THREE.MeshLambertMaterial({ color });

    // Procedural pigeon faces +Z so heading math matches pigeon.glb
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.12, 7, 5), mat);
    body.scale.set(1.0, 1.0, 1.7);
    const headG = new THREE.Group();
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), mat);
    head.position.set(0, 0.09, 0.2);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 5), new THREE.MeshLambertMaterial({ color: 0xd9922e }));
    beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.08, 0.28);
    headG.add(head, beak);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.12), mat);
    tail.position.set(0, 0.02, -0.2);
    const wingGeo = new THREE.PlaneGeometry(0.24, 0.14);
    const wingL = new THREE.Group(); const wingR = new THREE.Group();
    const wlm = new THREE.Mesh(wingGeo, mat); wlm.position.set(0.13, 0, -0.02); wlm.rotation.x = -Math.PI / 2;
    const wrm = new THREE.Mesh(wingGeo, mat); wrm.position.set(-0.13, 0, -0.02); wrm.rotation.x = -Math.PI / 2;
    wingL.add(wlm); wingR.add(wrm);
    g.add(body, headG, tail, wingL, wingR);

    const sizeScale = this.cfg.pigeons.sizeScale || 1;
    g.scale.setScalar(sizeScale);
    const baseY = 0.12 * sizeScale;
    const pg = this._initPigeonState(g, baseY, startFlying, nearFront);
    pg.wingL = wingL;
    pg.wingR = wingR;
    pg.headG = headG;
    return pg;
  }

  _makePerson() {
    const g = new THREE.Group();
    const robe = ROBE_COLORS[(Math.random() * ROBE_COLORS.length) | 0];
    const bodyMat = new THREE.MeshLambertMaterial({ color: robe });
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xcaa472 });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.15, 7), bodyMat);
    torso.position.y = 0.58;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 6), skinMat);
    head.position.y = 1.28;
    g.add(torso, head);
    const spot = this._clearSpot(this.cfg.innerRadius + 2, this.cfg.areaRadius);
    g.position.copy(spot);
    this.scene.add(g);
    return { group: g, phase: Math.random() * 6.28, target: this._clearSpot(this.cfg.innerRadius + 2, this.cfg.areaRadius) };
  }

  _groundSpot(minR, maxR) {
    const a = Math.random() * Math.PI * 2;
    const r = minR + Math.random() * (maxR - minR);
    return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
  }

  /* ------------------------------------------------------- obstacle avoidance */

  /** True if (x,z) is inside the main temple or any surrounding-temple footprint. */
  _blocked(x, z) {
    if (Math.hypot(x, z) < (this.cfg.innerRadius || 9)) return true; // main temple
    const obs = this.obstacles;
    if (obs) for (let i = 0; i < obs.length; i++) {
      const o = obs[i];
      if (Math.hypot(x - o.x, z - o.z) < o.radius + 0.5) return true;
    }
    return false;
  }

  /** A random ground spot that is NOT inside any temple (retries, then gives up). */
  _clearSpot(minR, maxR) {
    for (let tries = 0; tries < 10; tries++) {
      const s = this._groundSpot(minR, maxR);
      if (!this._blocked(s.x, s.z)) return s;
    }
    return this._groundSpot(minR, maxR);
  }

  /** Push a ground position out of the main temple + any surrounding footprint. */
  _avoid(pos) {
    const cR = this.cfg.innerRadius || 9;                 // main temple
    const cd = Math.hypot(pos.x, pos.z);
    if (cd < cR) {
      if (cd < 1e-4) { pos.x = cR; } else { const s = cR / cd; pos.x *= s; pos.z *= s; }
    }
    const obs = this.obstacles;
    if (obs) for (let i = 0; i < obs.length; i++) {
      const o = obs[i]; const R = o.radius + 0.5;
      let dx = pos.x - o.x, dz = pos.z - o.z; let d = Math.hypot(dx, dz);
      if (d < R) {
        if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
        const s = R / d; pos.x = o.x + dx * s; pos.z = o.z + dz * s;
      }
    }
  }

  /* ------------------------------------------------------------ interaction */

  _bindTap() {
    let downX = 0, downY = 0, downT = 0;
    const down = (e) => { downX = e.clientX; downY = e.clientY; downT = performance.now(); };
    const up = (e) => {
      if (!this.pigeons.length) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10 || performance.now() - downT >= 400) return;
      const rect = this.el.getBoundingClientRect();
      this._ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this._ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._raycaster.setFromCamera(this._ndc, this.camera);
      const hit = this._raycaster.intersectObjects(this.pigeons.map((p) => p.group), true)[0];
      if (hit) {
        const node = hit.object;
        const pg = this.pigeons.find((p) => { let n = node; while (n) { if (n === p.group) return true; n = n.parent; } return false; });
        if (pg && (pg.state === 'idle' || pg.state === 'peck' || pg.state === 'walk')) {
          this._startTakeoff(pg, this.camera.position, true);
        }
      }
    };
    this.el.addEventListener('pointerdown', down);
    this.el.addEventListener('pointerup', up);
    this._teardownTap = () => {
      this.el.removeEventListener('pointerdown', down);
      this.el.removeEventListener('pointerup', up);
    };
  }

  /**
   * Flush ground pigeons near an event (such as ringing the bronze Ghanta bell)
   * into dramatic staggered flight across the courtyard.
   */
  startleNear(worldPos, radius = 12) {
    if (!this.ready || !worldPos) return;
    const r2 = radius * radius;
    const tmp = this._dir;
    for (const pg of this.pigeons) {
      if (pg.state === 'crouch' || pg.state === 'takeoff' || pg.state === 'fly' || pg.state === 'land') continue;
      const d2 = pg.group.position.distanceToSquared(worldPos);
      if (d2 <= r2) {
        tmp.copy(worldPos);
        pg.startleDelay = 0.04 + Math.sqrt(d2) * 0.045 + Math.random() * 0.12;
        pg.startleThreat.copy(tmp);
      }
    }
  }

  /**
   * Launch a pigeon into flight (starting with a brief natural spring crouch)
   * and optionally startle nearby ground birds in a staggered mini-flock wave.
   */
  _startTakeoff(pg, threatPos, propagate = true) {
    if (pg.state === 'crouch' || pg.state === 'takeoff' || pg.state === 'fly' || pg.state === 'land') return;

    this._dir.subVectors(pg.group.position, threatPos);
    this._dir.y = 0;
    if (this._dir.lengthSq() < 1e-4) {
      const a = Math.random() * Math.PI * 2;
      this._dir.set(Math.cos(a), 0, Math.sin(a));
    }
    // Slight escape fan-out so a flushed cluster spreads organically
    const spread = (Math.random() - 0.5) * 0.85;
    const cs = Math.cos(spread), sn = Math.sin(spread);
    const dx = this._dir.x * cs - this._dir.z * sn;
    const dz = this._dir.x * sn + this._dir.z * cs;
    this._dir.set(dx, 0, dz).normalize();

    const h = this.cfg.pigeons.scatterHeight || [6, 12];
    pg.cruiseHeight = h[0] + Math.random() * (h[1] - h[0]);
    pg.orbitRadius = (this.cfg.innerRadius || 9) + 4 + Math.random() * 14;
    pg.orbitDir = Math.random() < 0.5 ? 1 : -1;
    pg.orbitAngle = Math.atan2(pg.group.position.z, pg.group.position.x);

    pg.launchDir.copy(this._dir);
    pg.state = 'crouch';
    pg.stateTimer = 0.10 + Math.random() * 0.05; // crisp spring-load crouch before leap
    pg.currentSpeed = 0;
    pg.startleDelay = 0;

    // Flock contagion: startle neighboring ground pigeons within 4.5m
    if (propagate) {
      const contagionR2 = 4.5 * 4.5;
      for (const other of this.pigeons) {
        if (other === pg) continue;
        if (other.state !== 'idle' && other.state !== 'peck' && other.state !== 'walk') continue;
        if (other.startleDelay > 0) continue;
        const d2 = other.group.position.distanceToSquared(pg.group.position);
        if (d2 < contagionR2) {
          other.startleDelay = 0.08 + Math.sqrt(d2) * 0.06 + Math.random() * 0.14;
          other.startleThreat.copy(threatPos);
        }
      }
    }
  }

  _beginLanding(pg, cameraPos) {
    const fleeR2 = (this.cfg.pigeons.fleeRadius || 6) ** 2;
    let spot;
    let tries = 0;
    do {
      spot = this._clearSpot(this.cfg.innerRadius + 1.5, this.cfg.areaRadius * 0.85);
      tries++;
    } while (spot.distanceToSquared(cameraPos) < fleeR2 * 2.2 && tries < 12);

    pg.landTarget.set(spot.x, pg.baseY, spot.z);
    pg.landStartDist = Math.max(4, Math.hypot(spot.x - pg.group.position.x, spot.z - pg.group.position.z));
    pg.gliding = false;
    pg.state = 'land';
  }

  _turnToward(pg, dirX, dirZ, rate, dt) {
    const targetYaw = Math.atan2(dirX, dirZ) + (this.cfg.pigeons.modelYawDeg || 0) * Math.PI / 180;
    const diff = angleDelta(pg.yaw, targetYaw);
    const factor = 1 - Math.exp(-rate * dt);
    pg.yaw += diff * factor;
    return diff; // signed remaining turn error (useful for flight banking!)
  }

  /* ------------------------------------------------------------ fallback gait */

  _updateFallbackProcedural(pg, dt, t, isAirborne, isMoving, isPecking) {
    const sizeScale = this.cfg.pigeons.sizeScale || 1;
    if (isAirborne) {
      const flap = 0.25 + Math.sin(t * 24 + pg.phase) * 0.85;
      if (pg.wingL) { pg.wingL.rotation.z = flap; pg.wingR.rotation.z = -flap; }
      if (pg.headG) { pg.headG.position.z = 0; pg.headG.rotation.x = 0; }
      return;
    }
    if (isMoving) {
      pg.gait += dt * 10;
      const b = Math.sin(pg.gait);
      pg.group.position.y = pg.baseY + Math.abs(b) * 0.02 * sizeScale;
      pg.group.rotation.z = b * 0.06;
      if (pg.headG) { pg.headG.position.z = b * 0.03 * sizeScale; pg.headG.rotation.x = 0; }
      if (pg.wingL) { pg.wingL.rotation.z = -0.15; pg.wingR.rotation.z = 0.15; }
    } else {
      pg.group.rotation.z *= 0.85;
      pg.group.position.y = pg.baseY + Math.sin(t * 3 + pg.phase) * 0.006 * sizeScale;
      if (pg.headG) {
        const peck = isPecking ? Math.max(0, Math.sin(t * 9 + pg.phase)) : 0;
        pg.headG.rotation.x = peck * 0.65;
        pg.headG.position.z = 0;
      }
      if (pg.wingL) { pg.wingL.rotation.z = -0.2; pg.wingR.rotation.z = 0.2; }
    }
  }

  /* ------------------------------------------------------------ per-frame */

  update(dt, cameraPos) {
    const t = performance.now() * 0.001;
    const fleeR2 = (this.cfg.pigeons.fleeRadius || 6) ** 2;
    const innerR = this.cfg.innerRadius || 9;
    const damp = (cur, target, rate) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

    // Spontaneous ambient flights (zero-alloc loop instead of .filter())
    this._frameCounter = (this._frameCounter + 1) & 1023;
    this._ambientFlightTimer -= dt;
    if (this._ambientFlightTimer <= 0 && this.pigeons.length > 0) {
      this._ambientFlightTimer = 10 + Math.random() * 12;
      let airborneCount = 0;
      let groundedCount = 0;
      let chosenGround = null;
      for (let i = 0; i < this.pigeons.length; i++) {
        const st = this.pigeons[i].state;
        if (st === 'crouch' || st === 'takeoff' || st === 'fly' || st === 'land') {
          airborneCount++;
        } else {
          groundedCount++;
          if (Math.random() * groundedCount < 1) chosenGround = this.pigeons[i];
        }
      }
      if (chosenGround && airborneCount < Math.max(2, Math.ceil(this.pigeons.length * 0.35))) {
        this._startTakeoff(chosenGround, this._tmp.set(0, 0, 0), false);
      }
    }

    const fleeR = this.cfg.pigeons.fleeRadius || 6;

    for (const pg of this.pigeons) {
      let landProgress = 0;
      let flapBoost = 1;
      let alertLevel = 0;
      let lookYaw = null;

      // Handle delayed startle from nearby flushed flockmates
      if (pg.startleDelay > 0) {
        pg.startleDelay -= dt;
        if (pg.startleDelay <= 0) {
          this._startTakeoff(pg, pg.startleThreat, false);
        }
      }

      if (pg.state === 'idle' || pg.state === 'peck' || pg.state === 'walk') {
        /* ---------------------------------------- Ground life state machine */
        pg.stateTimer -= dt;

        // Compute viewer proximity for natural alert glances & gentle avoidance
        this._tmp.set(cameraPos.x - pg.group.position.x, 0, cameraPos.z - pg.group.position.z);
        const camDistSq = this._tmp.lengthSq();
        const camDist = Math.sqrt(camDistSq);
        if (camDist < fleeR + 6.0) {
          alertLevel = Math.max(0, Math.min(1, (fleeR + 6.0 - camDist) / 6.0));
          const toCamYaw = Math.atan2(this._tmp.x, this._tmp.z);
          lookYaw = angleDelta(pg.yaw, toCamYaw);
        }

        if (pg.state === 'walk') {
          this._dir.subVectors(pg.groundTarget, pg.group.position);
          this._dir.y = 0;
          const d = this._dir.length();

          if (d < 0.35 || pg.stateTimer <= 0) {
            pg.currentSpeed = damp(pg.currentSpeed, 0, 12);
            if (Math.random() < 0.62) {
              pg.state = 'peck';
              pg.stateTimer = 1.6 + Math.random() * 2.6;
            } else {
              pg.state = 'idle';
              pg.stateTimer = 1.1 + Math.random() * 2.4;
            }
          } else {
            this._dir.multiplyScalar(1 / d);
            // Slightly hurry away if viewer is getting moderately close
            const waryBoost = alertLevel > 0.45 ? 1 + alertLevel * 0.35 : 1;
            const turnErr = Math.abs(this._turnToward(pg, this._dir.x, this._dir.z, 5.5, dt));
            const targetSpd = pg.groundSpeed * waryBoost * (turnErr > 0.65 ? 0.4 : 1.0);
            pg.currentSpeed = damp(pg.currentSpeed, targetSpd, 6.5);
            // Move along current heading so bird walks naturally in an arc while turning
            pg.group.position.x += Math.sin(pg.yaw) * pg.currentSpeed * dt;
            pg.group.position.z += Math.cos(pg.yaw) * pg.currentSpeed * dt;
          }
        } else {
          pg.currentSpeed = damp(pg.currentSpeed, 0, 10);
          if (pg.stateTimer <= 0) {
            if (pg.state === 'idle' && Math.random() < 0.52) {
              pg.state = 'peck';
              pg.stateTimer = 1.6 + Math.random() * 2.5;
            } else {
              // Short organic foraging hops/struts (1.4–4.8m) rather than long marches
              if (Math.random() < 0.78) {
                const a = pg.yaw + (Math.random() - 0.5) * 2.4;
                const r = 1.4 + Math.random() * 3.4;
                const nx = pg.group.position.x + Math.sin(a) * r;
                const nz = pg.group.position.z + Math.cos(a) * r;
                if (!this._blocked(nx, nz) && Math.hypot(nx, nz) < this.cfg.areaRadius * 0.92) {
                  pg.groundTarget.set(nx, 0, nz);
                } else {
                  pg.groundTarget = this._clearSpot(innerR + 1.2, this.cfg.areaRadius * 0.88);
                }
              } else {
                pg.groundTarget = this._clearSpot(innerR + 1.2, this.cfg.areaRadius * 0.88);
              }
              pg.state = 'walk';
              pg.stateTimer = 2.2 + Math.random() * 3.6;
            }
          }
        }

        // Keep feet grounded and outside all temple footprints
        this._avoid(pg.group.position);
        pg.group.position.y = damp(pg.group.position.y, pg.baseY, 14);
        pg.pitch = damp(pg.pitch, 0, 10);
        pg.bank = damp(pg.bank, 0, 10);

        if (pg.mixer) {
          this._play(pg, pg.state === 'walk' && pg.currentSpeed > 0.08 ? 'walk' : 'idle');
        }

        // Scatter if the viewer walks too close
        if (camDistSq < fleeR2) {
          this._startTakeoff(pg, cameraPos, true);
        }
      } else if (pg.state === 'crouch') {
        /* ---------------------------------------- Pre-takeoff spring crouch */
        pg.stateTimer -= dt;
        this._turnToward(pg, pg.launchDir.x, pg.launchDir.z, 12, dt);
        if (pg.stateTimer <= 0) {
          pg.vel.set(pg.launchDir.x * 3.8, 4.3 + Math.random() * 1.3, pg.launchDir.z * 3.8);
          pg.state = 'takeoff';
          pg.stateTimer = 0.72 + Math.random() * 0.32;
          pg.flyTimer = 5.5 + Math.random() * 7.0;
          pg.gliding = false;
          pg.glideTimer = 1.6 + Math.random() * 1.8;
          if (pg.mixer) this._play(pg, 'fly');
          if (this._pigeonAudio) {
            this._pigeonAudio.playFlockTakeoff({
              worldPos: pg.group.position,
              worldVel: pg.vel,
              camera: this.camera,
              intensity: 0.95,
            });
          }
        }
      } else if (pg.state === 'takeoff') {
        /* ---------------------------------------- Steep wingbeat launch */
        pg.stateTimer -= dt;
        flapBoost = 1.28;

        // Accelerate into forward climb while curving away from central temple
        const horizSpeed = Math.hypot(pg.vel.x, pg.vel.z);
        const hDirX = horizSpeed > 0.01 ? pg.vel.x / horizSpeed : Math.sin(pg.yaw);
        const hDirZ = horizSpeed > 0.01 ? pg.vel.z / horizSpeed : Math.cos(pg.yaw);
        const targetHoriz = pg.cruiseSpeed * 0.92;
        const newHoriz = damp(horizSpeed, targetHoriz, 2.8);
        pg.vel.x = hDirX * newHoriz;
        pg.vel.z = hDirZ * newHoriz;
        pg.vel.y = damp(pg.vel.y, 3.6, 3.0);

        pg.group.position.addScaledVector(pg.vel, dt);

        // Keep clear of main temple spire during takeoff
        const rFromCenter = Math.hypot(pg.group.position.x, pg.group.position.z);
        if (rFromCenter < innerR + 1.5) {
          const push = (innerR + 1.5) / Math.max(0.1, rFromCenter);
          pg.group.position.x *= push;
          pg.group.position.z *= push;
        }

        this._turnToward(pg, pg.vel.x, pg.vel.z, 7.5, dt);
        const climbAngle = Math.atan2(pg.vel.y, Math.max(1.5, newHoriz));
        pg.pitch = damp(pg.pitch, -Math.min(0.48, climbAngle * 0.75), 8);
        pg.bank = damp(pg.bank, 0, 5);

        if (pg.stateTimer <= 0 || pg.group.position.y >= pg.cruiseHeight * 0.75) {
          pg.orbitAngle = Math.atan2(pg.group.position.z, pg.group.position.x);
          pg.state = 'fly';
        }
      } else if (pg.state === 'fly') {
        /* ---------------------------------------- Curved soaring & circling */
        pg.flyTimer -= dt;

        // Flap-and-glide cadence (real pigeons burst-flap then briefly glide)
        pg.glideTimer -= dt;
        if (pg.glideTimer <= 0) {
          pg.gliding = !pg.gliding;
          pg.glideTimer = pg.gliding
            ? (0.9 + Math.random() * 1.5)   // graceful glide stretch
            : (1.5 + Math.random() * 2.2);  // active flapping burst
        }

        // Advance curved orbit around the temple plaza with organic radius/height waves
        const angularSpd = (pg.cruiseSpeed / Math.max(10, pg.orbitRadius)) * pg.orbitDir;
        pg.orbitAngle += angularSpd * dt;
        const targetR = pg.orbitRadius + Math.sin(t * 0.45 + pg.phase) * 3.5;
        const targetY = pg.cruiseHeight + Math.sin(t * 0.7 + pg.phase * 1.7) * 1.3;

        // Look-ahead point slightly ahead along the orbit circle
        const aheadAngle = pg.orbitAngle + pg.orbitDir * 0.32;
        const goalX = Math.cos(aheadAngle) * targetR;
        const goalZ = Math.sin(aheadAngle) * targetR;

        this._steer.set(goalX - pg.group.position.x, targetY - pg.group.position.y, goalZ - pg.group.position.z);
        const dist = this._steer.length();
        if (dist > 0.01) {
          this._steer.multiplyScalar(pg.cruiseSpeed / dist);
        }

        // Smooth velocity steering
        const steerRate = 2.6;
        pg.vel.lerp(this._steer, 1 - Math.exp(-steerRate * dt));

        // Maintain comfortable airspeed
        const spd = pg.vel.length();
        if (spd > 0.1) {
          const desiredSpd = pg.gliding ? pg.cruiseSpeed * 0.94 : pg.cruiseSpeed * 1.05;
          pg.vel.multiplyScalar(damp(spd, desiredSpd, 3) / spd);
        }

        // Slight glide sink vs flap climb lift
        if (pg.gliding && pg.group.position.y > 4.5) {
          pg.vel.y -= 0.45 * dt;
        }

        pg.group.position.addScaledVector(pg.vel, dt);

        // Keep altitude above rooftops & clear of central spire
        if (pg.group.position.y < 3.8) pg.vel.y += 4.0 * dt;
        const horizSpd = Math.hypot(pg.vel.x, pg.vel.z);
        const turnErr = this._turnToward(pg, pg.vel.x, pg.vel.z, 6.0, dt);

        // Realistic aerodynamic bank into the turn + pitch matching climb/dive
        const climbAngle = Math.atan2(pg.vel.y, Math.max(1.5, horizSpd));
        pg.pitch = damp(pg.pitch, Math.max(-0.42, Math.min(0.38, -climbAngle * 0.85)), 6);
        const targetBank = Math.max(-0.62, Math.min(0.62, -turnErr * 1.3 - pg.orbitDir * 0.22));
        pg.bank = damp(pg.bank, targetBank, 5);

        // Increase flap effort slightly when climbing
        if (pg.vel.y > 0.6) {
          pg.gliding = false;
          flapBoost = 1.15;
        }

        if (pg.flyTimer <= 0) {
          this._beginLanding(pg, cameraPos);
        }
      } else if (pg.state === 'land') {
        /* ---------------------------------------- Smooth curved descent & flare */
        this._dir.subVectors(pg.landTarget, pg.group.position);
        const horizDist = Math.hypot(this._dir.x, this._dir.z);
        const heightLeft = Math.max(0, pg.group.position.y - pg.baseY);

        // Progress from approach (0) → final braking flare right before touchdown (1)
        landProgress = Math.max(0, Math.min(1, 1 - Math.min(horizDist, heightLeft * 1.6) / 4.5));
        flapBoost = 1.0 + landProgress * 0.25;

        // Smooth speed ramp-down from cruise to gentle touchdown speed
        const desiredSpd = Math.max(1.3, Math.min(pg.cruiseSpeed * 0.88, horizDist * 1.15 + 0.9));
        if (horizDist > 0.08) {
          const hx = this._dir.x / horizDist;
          const hz = this._dir.z / horizDist;
          pg.vel.x = damp(pg.vel.x, hx * desiredSpd, 3.8);
          pg.vel.z = damp(pg.vel.z, hz * desiredSpd, 3.8);
          const turnErr = this._turnToward(pg, pg.vel.x, pg.vel.z, 6.5, dt);
          pg.bank = damp(pg.bank, Math.max(-0.4, Math.min(0.4, -turnErr * 0.9)) * (1 - landProgress), 6);
        } else {
          pg.vel.x = damp(pg.vel.x, 0, 8);
          pg.vel.z = damp(pg.vel.z, 0, 8);
          pg.bank = damp(pg.bank, 0, 8);
        }

        // Smooth glide slope toward ground height
        const timeToTarget = Math.max(0.35, horizDist / Math.max(1.4, desiredSpd));
        const targetVy = -Math.min(4.2, heightLeft / timeToTarget);
        pg.vel.y = damp(pg.vel.y, targetVy, 4.5);

        pg.group.position.addScaledVector(pg.vel, dt);

        // Gentle nose-down on glide approach → nose-up braking flare right before touchdown
        const approachPitch = 0.22 * (1 - landProgress) - 0.18 * landProgress;
        pg.pitch = damp(pg.pitch, approachPitch, 7);

        // Touchdown! Take 1–2 brief settling steps forward then relax into foraging
        if (pg.group.position.y <= pg.baseY + 0.06 && horizDist < 1.1) {
          pg.group.position.y = pg.baseY;
          pg.vel.set(0, 0, 0);
          pg.pitch = 0;
          pg.bank = 0;
          pg.currentSpeed = 0.45;
          const settleX = pg.group.position.x + Math.sin(pg.yaw) * 1.1;
          const settleZ = pg.group.position.z + Math.cos(pg.yaw) * 1.1;
          if (!this._blocked(settleX, settleZ)) {
            pg.groundTarget.set(settleX, 0, settleZ);
            pg.state = 'walk';
            pg.stateTimer = 1.4;
          } else {
            pg.state = 'idle';
            pg.stateTimer = 0.8 + Math.random() * 1.6;
            pg.groundTarget = this._clearSpot(innerR + 1.2, this.cfg.areaRadius * 0.88);
          }
          if (pg.mixer) this._play(pg, 'idle');
        }
      }

      // Apply smooth root orientation (YXZ order: yaw heading, pitch climb/dive, roll bank)
      pg.group.rotation.set(pg.pitch, pg.yaw, pg.bank);

      // Distance-based skeletal animation LOD (60 FPS close, 30 FPS mid, 15 FPS far)
      if (pg.animator) {
        const dx = cameraPos.x - pg.group.position.x;
        const dz = cameraPos.z - pg.group.position.z;
        const distSq = dx * dx + dz * dz;
        const stride = distSq < 256 ? 1 : (distSq < 784 ? 2 : 4);
        pg.animAccum += dt;
        if (((this._frameCounter + pg.animSlot) % stride) === 0) {
          pg.animator.update(pg.animAccum, t, {
            state: pg.state,
            speed: pg.currentSpeed,
            gliding: pg.gliding,
            flapBoost,
            landProgress,
            alertLevel,
            lookYaw,
          });
          if (
            this._pigeonAudio
            && !pg.gliding
            && distSq < 256
            && (pg.state === 'fly' || pg.state === 'land')
          ) {
            this._pigeonAudio.playFlockFlyby({
              worldPos: pg.group.position,
              worldVel: pg.vel,
              camera: this.camera,
              intensity: pg.state === 'land' ? 0.82 : 0.65,
            });
          }
          pg.animAccum = 0;
        }
      } else if (pg.mixer) {
        pg.mixer.update(dt);
      } else {
        const isAirborne = pg.state === 'takeoff' || pg.state === 'fly' || pg.state === 'land';
        this._updateFallbackProcedural(pg, dt, t, isAirborne, pg.state === 'walk', pg.state === 'peck');
      }
    }

    // Subtle ambient courtyard coos from nearby perched pigeons
    if (this._pigeonAudio && this.pigeons.length > 0) {
      this._ambientCooTimer -= dt;
      if (this._ambientCooTimer <= 0) {
        this._ambientCooTimer = 7 + Math.random() * 7;
        const nearby = this.pigeons.filter(
          (pg) => (pg.state === 'idle' || pg.state === 'peck' || pg.state === 'walk')
            && pg.group.position.distanceToSquared(cameraPos) < 324,
        );
        if (nearby.length > 0) {
          const pick = nearby[(Math.random() * nearby.length) | 0];
          this._pigeonAudio.playCoo({
            excited: false,
            worldPos: pick.group.position,
            camera: this.camera,
            isPari: false,
          });
        }
      }
    }

    // People: stroll, give way when the viewer is close.
    const giveWay2 = 2.2 * 2.2;
    for (const pr of this.people) {
      this._dir.subVectors(pr.target, pr.group.position); this._dir.y = 0;
      const d = this._dir.length();
      if (d < 0.5) { pr.target.copy(this._clearSpot(innerR + 2, this.cfg.areaRadius)); }
      else {
        this._dir.multiplyScalar(1 / d);
        this._tmp.set(pr.group.position.x - cameraPos.x, 0, pr.group.position.z - cameraPos.z);
        if (this._tmp.lengthSq() < giveWay2) { this._tmp.normalize(); this._dir.addScaledVector(this._tmp, 1.2).normalize(); }
        pr.group.position.addScaledVector(this._dir, this.cfg.people.walkSpeed * dt);
        this._avoid(pr.group.position); // don't stroll through temples
        pr.group.rotation.y = Math.atan2(this._dir.x, this._dir.z);
        pr.group.position.y = Math.abs(Math.sin(t * 3 + pr.phase)) * 0.04;
      }
    }
  }

  /** Show/hide all creatures (used when entering/leaving AR walk). */
  setVisible(v) {
    this.pigeons.forEach((p) => { p.group.visible = v; });
    this.people.forEach((p) => { p.group.visible = v; });
  }

  dispose() {
    this._teardownTap && this._teardownTap();
    this.pigeons.forEach((p) => {
      if (p.mixer) p.mixer.stopAllAction();
      this.scene.remove(p.group);
      if (!p.animated) p.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    });
    if (this._lowTierMat) {
      this._lowTierMat.dispose();
      this._lowTierMat = null;
    }
    disposeWingGeometryCache();
    this.people.forEach((p) => { this.scene.remove(p.group); p.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); });
    this.pigeons = []; this.people = [];
  }
}
