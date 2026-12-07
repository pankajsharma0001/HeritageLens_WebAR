/**
 * HeritageLens — Evening Diyo Lamps & Interactive Bronze Ghanta Bell
 * ==================================================================
 * 1. Raycast-seated Terracotta Diyo Oil Lamps: Places warm flickering clay
 *    oil lamps flush on Krishna Mandir's entrance steps, plinth perimeter, and
 *    first-tier terrace ledges. Smoothly lights up during Patan dusk & night.
 * 2. Interactive Courtyard Bronze Ghanta Bell: Tapping the bell swings the
 *    bronze bell + clapper in 3D, rings a multi-partial resonant Himalayan bronze
 *    chime through Web Audio, and flushes nearby pigeons into flight.
 */

import { getProceduralMaterialSet, createContactShadowPlane } from '@/utils/pbr-enhancer';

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

    this._diyoSpots = [];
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

  /** Sample raycast-seated lamp positions directly onto real Krishna Mandir stonework. */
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

    // Candidate (x, z, startY) positions along front stairs, plinth perimeter & 1st terrace
    const candidates = [
      // Front entrance balustrade steps & parapet ledges (left & right ascending pairs)
      [-1.32, center.z + halfW * 0.68, minY + size.y * 0.42],
      [1.32, center.z + halfW * 0.68, minY + size.y * 0.42],
      [-1.32, center.z + halfW * 0.56, minY + size.y * 0.42],
      [1.32, center.z + halfW * 0.56, minY + size.y * 0.42],
      [-1.32, center.z + halfW * 0.44, minY + size.y * 0.42],
      [1.32, center.z + halfW * 0.44, minY + size.y * 0.42],

      // Flanking Garuda pillar & outer front plinth edge (unobstructed!)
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

      // First & second terrace balcony rims (clearly visible warm evening crown!)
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

    for (const [cx, cz, startY] of candidates) {
      rc.set(new THREE.Vector3(cx, Math.min(maxY - 0.5, startY), cz), down);
      const hits = rc.intersectObject(templeGroup, true);
      if (hits.length > 0) {
        const hit = hits[0];
        if (hit.point.y >= minY + 0.08 && hit.point.y <= minY + size.y * 0.72) {
          this._diyoSpots.push({
            pos: new THREE.Vector3(hit.point.x, hit.point.y + 0.012, hit.point.z),
            phase: Math.random() * Math.PI * 2,
            speed: 5.5 + Math.random() * 4.2,
          });
        }
      }
    }
    templeGroup.visible = prevVis;

    if (!this._diyoSpots.length) return;

    // 1. Terracotta clay diyo saucers (single InstancedMesh draw call)
    const profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.085, 0.0),
      new THREE.Vector2(0.135, 0.048),
      new THREE.Vector2(0.122, 0.056),
      new THREE.Vector2(0.072, 0.020),
      new THREE.Vector2(0.0, 0.018),
    ];
    const bowlGeo = this._track(new THREE.LatheGeometry(profile, 12));
    const bowlMat = this._track(new THREE.MeshStandardMaterial({
      color: 0xa44d2b,
      roughness: 0.88,
      metalness: 0.02,
      emissive: new THREE.Color(0x6b2806),
      emissiveIntensity: 0.0,
    }));
    this._bowlMat = bowlMat;

    const bowls = new THREE.InstancedMesh(bowlGeo, bowlMat, this._diyoSpots.length);
    bowls.frustumCulled = false;
    const dummy = this._dummy;
    this._diyoSpots.forEach((d, idx) => {
      dummy.position.copy(d.pos);
      dummy.rotation.set(0, d.phase, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      bowls.setMatrixAt(idx, dummy.matrix);
    });
    bowls.instanceMatrix.needsUpdate = true;
    this.group.add(bowls);

    // 2. Luminous 3D golden flame-drop cores (guaranteed 360° visibility inside every bowl)
    const flameGeo = this._track(new THREE.SphereGeometry(0.058, 10, 8));
    flameGeo.scale(0.85, 2.35, 0.85);
    const flameMat = this._track(new THREE.MeshBasicMaterial({
      color: 0xffdf7a,
      transparent: true,
      opacity: 0.96,
      fog: false,
    }));
    this._flameMat = flameMat;
    this._flames = new THREE.InstancedMesh(flameGeo, flameMat, this._diyoSpots.length);
    this._flames.frustumCulled = false;
    this._flames.renderOrder = 8;
    this._diyoSpots.forEach((d, idx) => {
      dummy.position.set(d.pos.x, d.pos.y + 0.11, d.pos.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this._flames.setMatrixAt(idx, dummy.matrix);
    });
    this._flames.instanceMatrix.needsUpdate = true;
    this._flames.visible = false;
    this.group.add(this._flames);
    console.info(`[tour/props] placed ${this._diyoSpots.length} raycast-seated diyo oil lamps`);

    // 3. Warm golden point light pools near steps & front plinth (mid/high only)
    if (!this.lowTier) {
      const stepLight = new THREE.PointLight(0xff9c34, 0, 18, 1.45);
      stepLight.position.set(0, minY + 1.6, center.z + halfW * 0.62);
      const porchLight = new THREE.PointLight(0xff8e24, 0, 20, 1.45);
      porchLight.position.set(0, minY + 3.8, center.z + halfW * 0.36);
      this.group.add(stepLight, porchLight);
      this._diyoLights.push(
        { light: stepLight, baseIntensity: 7.5, phase: 0.4 },
        { light: porchLight, baseIntensity: 5.5, phase: 2.1 },
      );
    }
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
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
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

    if (this._flames && this._diyoSpots.length) {
      const lit = this._diyoGlow > 0.015;
      this._flames.visible = lit;
      this._flameMat.opacity = Math.min(0.95, this._diyoGlow * 0.96);
      this._bowlMat.emissiveIntensity = this._diyoGlow * 0.42;

      if (lit) {
        const dummy = this._dummy;
        for (let i = 0; i < this._diyoSpots.length; i++) {
          const d = this._diyoSpots[i];
          const f1 = Math.sin(t * d.speed + d.phase);
          const f2 = Math.sin(t * (d.speed * 1.73) + d.phase * 2.1);
          const flicker = 0.88 + 0.14 * f1 + 0.06 * f2;
          const swayX = Math.sin(t * 4.2 + d.phase) * 0.012;
          const tiltZ = Math.sin(t * 5.0 + d.phase) * 0.12;

          dummy.position.set(d.pos.x + swayX, d.pos.y + 0.105, d.pos.z);
          dummy.rotation.set(0, 0, tiltZ);
          dummy.scale.set(
            (0.88 + 0.14 * f1) * this._diyoGlow,
            flicker * this._diyoGlow,
            (0.88 + 0.14 * f1) * this._diyoGlow,
          );
          dummy.updateMatrix();
          this._flames.setMatrixAt(i, dummy.matrix);
        }
        this._flames.instanceMatrix.needsUpdate = true;
      }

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
    this._teardownTap?.();
    this.scene.remove(this.group);
    for (const d of this._disposables) {
      d?.dispose?.();
    }
    this._disposables = [];
    this._hitMeshes = [];
  }
}
