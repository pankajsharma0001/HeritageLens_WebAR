/**
 * HeritageLens — Virtual Tour: living scene (pigeons + people)
 * ===========================================================
 * Adds animated PIGEONS and low-poly PEOPLE to the tour so the square feels alive.
 * Pigeons wander + peck, then SCATTER (fly off) when you walk near or tap them;
 * people stroll and give way.
 *
 * PIGEONS — real 3D model, populated:
 *   • If `TOUR_CONFIG.life.pigeons.model` points to a rigged .glb, it is loaded
 *     ONCE and cloned into a flock (SkeletonUtils.clone, so each bird animates
 *     independently). Baked animation clips (walk / idle-peck / fly) are played
 *     per-bird via AnimationMixer and chosen by the behaviour state machine.
 *   • If the model is missing or fails to load, it FALLS BACK to a procedural
 *     low-poly pigeon — so the feature never breaks and low-end devices still work.
 *
 * ISOLATION: lives entirely in js/tour/, only ever adds/removes its own meshes to
 * the tour scene, imports nothing from the AR path. Deleting this file + the three
 * `this.life` lines in tour-controller.js removes it with zero effect on WebAR/AR.
 *
 * PERFORMANCE: counts are tier-gated (few on low-end, more on high-end). An
 * animated flock is heavier than primitives, so if a heavy model drags a weak
 * phone, lower `life.pigeons.count.low` or use `?pigeons=0`.
 */

import { loadTourDependencies } from '@/ar/deps';

const { THREE, GLTFLoader, skeletonClone } = await loadTourDependencies();

const PIGEON_COLORS = [0x8a8d94, 0x6f727a, 0x9aa0a8, 0x5c5f66, 0xb7bcc4];
const ROBE_COLORS = [0x9d4529, 0x2f5d74, 0x6b4a2b, 0x7a5230, 0x3f6d54, 0x8a6d3b];

export class TourLife {
  constructor(scene, camera, el, cfg, tier) {
    this.scene = scene;
    this.camera = camera;
    this.el = el;
    this.cfg = cfg;
    this.tier = tier;
    this.pigeons = [];
    this.people = [];
    this._pigeonProto = null; // { scene, clips } shared source for the flock

    this._tmp = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();

    // Surrounding-temple collision circles ({x,z,radius}), set live by the
    // controller each frame so creatures never walk through a temple. Empty until
    // the surroundings load (or if the feature is off).
    this.obstacles = [];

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
        const gltf = await new GLTFLoader().loadAsync(path);
        this._pigeonProto = { scene: gltf.scene, clips: gltf.animations || [] };
        gltf.scene.traverse((o) => { if (o.isMesh) { o.frustumCulled = true; o.castShadow = false; } });
        const names = this._pigeonProto.clips.map((c) => c.name);
        console.info(`[tour/life] pigeon model loaded → flock of ${n}. Animation clips: ${names.length ? names.join(', ') : '(none — static model)'}`);
        if (names.length) console.info('[tour/life] if the walk/idle/fly clips aren\'t matched, set life.pigeons.clips to these names.');
      } catch (e) {
        console.info('[tour/life] no pigeon model, using procedural birds:', e.message);
      }
    }
    if (this._pigeonProto) {
      // Auto-fit the downloaded model: normalise its longest dimension to
      // modelTargetSize and drop its feet to the ground, so ANY pigeon .glb sits
      // at the right size/height without manual tweaking.
      const box = new THREE.Box3().setFromObject(this._pigeonProto.scene);
      const size = new THREE.Vector3(); box.getSize(size);
      const longest = Math.max(size.x, size.y, size.z) || 1;
      this._pigeonScale = ((this.cfg.pigeons.modelTargetSize || 0.35) / longest)
        * (this.cfg.pigeons.modelScale || 1) * (this.cfg.pigeons.sizeScale || 1);
      this._pigeonFootY = -box.min.y * this._pigeonScale;
    }
    for (let i = 0; i < n; i++) {
      this.pigeons.push(this._pigeonProto ? this._makeModelPigeon() : this._makePigeon());
    }
  }

  _pickClip(clips, csv) {
    const wants = String(csv || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    for (const w of wants) {
      const c = clips.find((cl) => cl.name.toLowerCase().includes(w));
      if (c) return c;
    }
    return clips[0] || null; // any clip is better than none
  }

  _makeModelPigeon() {
    const proto = this._pigeonProto;
    const group = skeletonClone(proto.scene);
    group.scale.setScalar(this._pigeonScale || (this.cfg.pigeons.modelScale || 1));

    const spot = this._clearSpot(this.cfg.innerRadius + 1, this.cfg.areaRadius);
    const footY = this._pigeonFootY || 0;
    group.position.set(spot.x, footY, spot.z);
    group.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(group);

    const pg = {
      group, animated: true, mixer: null, actions: {}, current: null, hasWalk: false,
      state: 'ground', phase: Math.random() * 6.28, baseY: footY, gait: 0,
      target: new THREE.Vector3(),
      groundTarget: this._clearSpot(this.cfg.innerRadius + 1, this.cfg.areaRadius),
      pause: Math.random() * 2, fleeTimer: 0,
    };

    if (proto.clips.length) {
      pg.mixer = new THREE.AnimationMixer(group);
      const clipsCfg = this.cfg.pigeons.clips || {};
      const idle = this._pickClip(proto.clips, clipsCfg.idle || 'idle,peck,stand,eat');
      const walk = this._pickClip(proto.clips, clipsCfg.walk || 'walk,ground,strut');
      const fly = this._pickClip(proto.clips, clipsCfg.fly || 'fly,flap,jump,takeoff');
      if (idle) pg.actions.idle = pg.mixer.clipAction(idle);
      if (walk) pg.actions.walk = pg.mixer.clipAction(walk);
      if (fly) pg.actions.fly = pg.mixer.clipAction(fly);
      pg.hasWalk = !!pg.actions.walk; // no baked walk clip → _gait() fakes a gait
      this._play(pg, pg.actions.idle ? 'idle' : (pg.actions.walk ? 'walk' : 'fly'));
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

  _makePigeon() {
    const g = new THREE.Group();
    const color = PIGEON_COLORS[(Math.random() * PIGEON_COLORS.length) | 0];
    const mat = new THREE.MeshLambertMaterial({ color });

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.12, 7, 5), mat);
    body.scale.set(1.7, 1.0, 1.0);
    // Head + beak live in their OWN group so the classic pigeon head-bob (a
    // forward/back thrust while walking, a downward peck while idle) can be
    // animated by moving/rotating just this group — see _gait().
    const headG = new THREE.Group();
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), mat);
    head.position.set(0.2, 0.09, 0);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 5), new THREE.MeshLambertMaterial({ color: 0xd9922e }));
    beak.rotation.z = -Math.PI / 2; beak.position.set(0.28, 0.08, 0);
    headG.add(head, beak);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.1), mat);
    tail.position.set(-0.2, 0.02, 0);
    const wingGeo = new THREE.PlaneGeometry(0.22, 0.12);
    const wingL = new THREE.Group(); const wingR = new THREE.Group();
    const wlm = new THREE.Mesh(wingGeo, mat); wlm.position.set(-0.02, 0, 0.11); wlm.rotation.x = -Math.PI / 2;
    const wrm = new THREE.Mesh(wingGeo, mat); wrm.position.set(-0.02, 0, -0.11); wrm.rotation.x = Math.PI / 2;
    wingL.add(wlm); wingR.add(wrm);
    g.add(body, headG, tail, wingL, wingR);

    const sizeScale = this.cfg.pigeons.sizeScale || 1;
    g.scale.setScalar(sizeScale);
    const baseY = 0.12 * sizeScale;
    const spot = this._clearSpot(this.cfg.innerRadius + 1, this.cfg.areaRadius);
    g.position.set(spot.x, baseY, spot.z);
    g.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(g);

    return {
      group: g, animated: false, wingL, wingR, headG,
      state: 'ground', phase: Math.random() * 6.28, baseY, gait: 0,
      target: new THREE.Vector3(),
      groundTarget: this._clearSpot(this.cfg.innerRadius + 1, this.cfg.areaRadius),
      pause: Math.random() * 2, fleeTimer: 0,
    };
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
      if (Math.hypot(x - o.x, z - o.z) < o.radius + 0.4) return true;
    }
    return false;
  }

  /** A random ground spot that is NOT inside any temple (retries, then gives up). */
  _clearSpot(minR, maxR) {
    for (let tries = 0; tries < 8; tries++) {
      const s = this._groundSpot(minR, maxR);
      if (!this._blocked(s.x, s.z)) return s;
    }
    return this._groundSpot(minR, maxR); // rare: crowded config → accept a raw spot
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
      const o = obs[i]; const R = o.radius + 0.4;
      let dx = pos.x - o.x, dz = pos.z - o.z; let d = Math.hypot(dx, dz);
      if (d < R) {
        if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
        const s = R / d; pos.x = o.x + dx * s; pos.z = o.z + dz * s;
      }
    }
  }

  /* --------------------------------------------------------------- pigeon gait */

  /**
   * Make a ground pigeon actually LOOK like it's walking instead of sliding:
   *   • Model with a baked 'walk' clip → let the clip drive the legs.
   *   • Procedural / clip-less model → fake a real pigeon gait: a step bounce, a
   *     side-to-side waddle, and the signature forward/back HEAD-BOB while moving;
   *     a settle + downward peck while idle.
   */
  _gait(pg, dt, moving, t) {
    const sizeScale = this.cfg.pigeons.sizeScale || 1;
    if (pg.animated) {
      this._play(pg, moving ? 'walk' : 'idle');
      if (pg.hasWalk) return; // baked clip already animates the legs — don't double up
    }
    if (moving) {
      pg.gait += dt * 9;                                   // step cadence
      const b = Math.sin(pg.gait);
      pg.group.position.y = pg.baseY + Math.abs(b) * 0.02 * sizeScale; // step bounce
      pg.group.rotation.z = b * 0.06;                      // waddle
      if (pg.headG) { pg.headG.position.x = b * 0.03 * sizeScale; pg.headG.rotation.z = 0; }
      if (pg.wingL) { const f = 0.06 + Math.sin(t * 6 + pg.phase) * 0.03; pg.wingL.rotation.x = f; pg.wingR.rotation.x = -f; }
    } else {
      pg.group.rotation.z *= 0.85;                         // settle the waddle
      pg.group.position.y = pg.baseY + Math.sin(t * 3 + pg.phase) * 0.008 * sizeScale;
      if (pg.headG) {
        const peck = Math.max(0, Math.sin(t * 1.5 + pg.phase * 2.0));
        pg.headG.rotation.z = -peck * peck * 0.6;          // dip beak to the ground
        pg.headG.position.x = 0;
      }
      if (pg.wingL) { pg.wingL.rotation.x = 0.05; pg.wingR.rotation.x = -0.05; }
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
        let node = hit.object;
        const pg = this.pigeons.find((p) => { let n = node; while (n) { if (n === p.group) return true; n = n.parent; } return false; });
        if (pg && pg.state === 'ground') this._startFlee(pg, this.camera.position);
      }
    };
    this.el.addEventListener('pointerdown', down);
    this.el.addEventListener('pointerup', up);
    this._teardownTap = () => {
      this.el.removeEventListener('pointerdown', down);
      this.el.removeEventListener('pointerup', up);
    };
  }

  _startFlee(pg, threatPos) {
    this._dir.subVectors(pg.group.position, threatPos); this._dir.y = 0;
    if (this._dir.lengthSq() < 1e-4) this._dir.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    this._dir.normalize();
    const h = this.cfg.pigeons.scatterHeight;
    pg.target.copy(pg.group.position).addScaledVector(this._dir, 8 + Math.random() * 6);
    pg.target.y = h[0] + Math.random() * (h[1] - h[0]);
    pg.state = 'flee';
    pg.fleeTimer = 2.5 + Math.random() * 2;
    if (pg.animated) this._play(pg, 'fly');
  }

  _faceHeading(pg) {
    const yaw = Math.atan2(this._dir.x, this._dir.z) + (this.cfg.pigeons.modelYawDeg || 0) * Math.PI / 180;
    pg.group.rotation.y += (yaw - pg.group.rotation.y) * 0.2;
  }

  /* ------------------------------------------------------------ per-frame */

  update(dt, cameraPos) {
    const t = performance.now() * 0.001;
    const fleeR2 = this.cfg.pigeons.fleeRadius * this.cfg.pigeons.fleeRadius;
    const groundSpeed = this.cfg.pigeons.groundSpeed || 0.6;

    for (const pg of this.pigeons) {
      if (pg.state === 'ground') {
        // Wander to a ground spot, pause to peck, repeat.
        this._dir.subVectors(pg.groundTarget, pg.group.position); this._dir.y = 0;
        const d = this._dir.length();
        let moving = false;
        if (pg.pause > 0) { pg.pause -= dt; }
        else if (d < 0.35) { pg.pause = 1.2 + Math.random() * 2.5; pg.groundTarget = this._clearSpot(this.cfg.innerRadius + 1, this.cfg.areaRadius); }
        else { this._dir.multiplyScalar(1 / d); pg.group.position.addScaledVector(this._dir, groundSpeed * dt); this._faceHeading(pg); moving = true; }

        // Never overlap a temple: push out of the main + surrounding footprints.
        this._avoid(pg.group.position);

        // Real walking gait (head-bob / waddle / peck) instead of a slide.
        this._gait(pg, dt, moving, t);

        // Scatter if the viewer gets close.
        this._tmp.set(cameraPos.x - pg.group.position.x, 0, cameraPos.z - pg.group.position.z);
        if (this._tmp.lengthSq() < fleeR2) this._startFlee(pg, cameraPos);
      } else {
        // Flying away, then land somewhere away from the viewer.
        this._dir.subVectors(pg.target, pg.group.position);
        const d = this._dir.length();
        if (d > 0.001) { this._dir.multiplyScalar(1 / d); pg.group.position.addScaledVector(this._dir, Math.min(d, this.cfg.pigeons.fleeSpeed * dt)); this._faceHeading(pg); }
        if (!pg.animated) {
          const flap = 0.9 + Math.sin(t * 22 + pg.phase) * 0.5;
          pg.wingL.rotation.x = flap; pg.wingR.rotation.x = -flap;
        }
        pg.fleeTimer -= dt;
        if (pg.fleeTimer <= 0 || d < 0.3) {
          // Land clear of the viewer AND not inside any temple.
          let spot, tries = 0;
          do { spot = this._clearSpot(this.cfg.innerRadius + 1, this.cfg.areaRadius); tries++; }
          while (spot.distanceToSquared(cameraPos) < fleeR2 * 2.2 && tries < 12);
          pg.group.position.set(spot.x, pg.baseY, spot.z); // land at foot height
          pg.group.rotation.z = 0;                          // reset any waddle tilt
          pg.groundTarget = this._clearSpot(this.cfg.innerRadius + 1, this.cfg.areaRadius);
          pg.pause = 0.5 + Math.random();
          pg.state = 'ground';
          if (pg.animated) this._play(pg, 'idle');
        }
      }
      if (pg.mixer) pg.mixer.update(dt);
    }

    // People: stroll, give way when the viewer is close.
    const giveWay2 = 2.2 * 2.2;
    for (const pr of this.people) {
      this._dir.subVectors(pr.target, pr.group.position); this._dir.y = 0;
      const d = this._dir.length();
      if (d < 0.5) { pr.target.copy(this._clearSpot(this.cfg.innerRadius + 2, this.cfg.areaRadius)); }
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
    // The model flock shares one prototype's geometry/materials — dispose once.
    if (this._pigeonProto) this._pigeonProto.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    this.people.forEach((p) => { this.scene.remove(p.group); p.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); });
    this.pigeons = []; this.people = [];
  }
}
