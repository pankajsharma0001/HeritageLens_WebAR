/**
 * HeritageLens — Virtual Tour navigation
 * ======================================
 * Turns user input into a camera POSITION (where you stand) and ORIENTATION
 * (where you look), decoupled from the render/scene code. The controller calls
 * `update(dt)` each frame and reads `.position` / `.quaternion`.
 *
 * Parts:
 *   • LookController        — orientation: tilt-to-look ("magic window") or drag.
 *   • MoveController        — 'teleport' style: glide between fixed waypoints.
 *   • StepWalkController    — 'walk' + engine 'step': REAL physical walking. Detects
 *                             footsteps from the phone's motion sensor and moves you
 *                             forward in the facing direction — no joystick.
 *   • JoystickWalkController— 'walk' + engine 'joystick': on-screen thumbstick
 *                             (desktop / no-sensor fallback + testing).
 *   • Joystick              — the thumbstick DOM widget.
 *
 * True camera-tracked AR walking (WebXR/ARCore) is a separate, device-gated path
 * in ./tour-ar.js — it changes the render loop, so it can't live here.
 *
 * All movers are frame-rate-independent, so motion feels the same low→high end.
 */

import { loadTourDependencies } from '@/ar/deps';

const { THREE } = await loadTourDependencies();

const DEG = Math.PI / 180;

/* ===================================================================== Look */

class LookController {
  constructor(el, opts) {
    this.el = el;
    this.opts = opts;
    this.quaternion = new THREE.Quaternion();
    this._yaw = 0; this._pitch = 0;
    this._targetYaw = 0; this._targetPitch = 0;
    this._tiltActive = false;
    this._deviceEuler = new THREE.Euler();
    this._deviceQuat = new THREE.Quaternion();
    this._screenTransform = new THREE.Quaternion();
    this._worldAdjust = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
    this._zAxis = new THREE.Vector3(0, 0, 1);
    this._device = null;
    this._screenAngle = 0;
    this._yawZero = null;
    // Tilt "hold still" smoothing state.
    this._targetQuat = new THREE.Quaternion();
    this._smoothQuat = new THREE.Quaternion();
    this._smoothInit = false;
    this._bindDrag();
  }

  _bindDrag() {
    let dragging = false, lastX = 0, lastY = 0;
    const down = (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; };
    const move = (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      const s = this.opts.dragSensitivity;
      this._targetYaw -= dx * s;
      if (!this._tiltActive) {
        this._targetPitch -= dy * s;
        const lim = this.opts.pitchLimit;
        this._targetPitch = Math.max(-lim, Math.min(lim, this._targetPitch));
      }
    };
    const up = () => { dragging = false; };
    this.el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    this._teardownDrag = () => {
      this.el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }

  async enableTilt() {
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return false;
      }
    } catch (_) { return false; }
    this._onOrient = (e) => {
      if (e.alpha == null) return;
      this._device = { alpha: e.alpha * DEG, beta: (e.beta || 0) * DEG, gamma: (e.gamma || 0) * DEG };
      this._tiltActive = true;
    };
    this._onScreen = () => {
      const a = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
      this._screenAngle = a * DEG;
    };
    this._onScreen();
    window.addEventListener('deviceorientation', this._onOrient);
    window.addEventListener('orientationchange', this._onScreen);
    return true;
  }

  disableTilt() {
    this._tiltActive = false;
    if (this._onOrient) window.removeEventListener('deviceorientation', this._onOrient);
    if (this._onScreen) window.removeEventListener('orientationchange', this._onScreen);
    this._device = null; this._yawZero = null;
  }

  isTilt() { return this._tiltActive; }

  update() {
    const smoothing = this.opts.smoothing;
    this._yaw += (this._targetYaw - this._yaw) * smoothing;
    this._pitch += (this._targetPitch - this._pitch) * smoothing;
    if (this._tiltActive && this._device) {
      const { alpha, beta, gamma } = this._device;
      this._deviceEuler.set(beta, alpha, -gamma, 'YXZ');
      this._deviceQuat.setFromEuler(this._deviceEuler);
      this._deviceQuat.multiply(this._worldAdjust);
      this._deviceQuat.multiply(this._screenTransform.setFromAxisAngle(this._zAxis, -this._screenAngle));
      if (this._yawZero == null) {
        const e = new THREE.Euler().setFromQuaternion(this._deviceQuat, 'YXZ');
        this._yawZero = e.y;
      }
      const yawOffset = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this._yaw - this._yawZero);
      this._targetQuat.copy(yawOffset).multiply(this._deviceQuat);

      // Hold-still: freeze below a tiny deadband (kills sensor jitter at rest),
      // and low-pass toward the sensor above it (smooths noise while moving).
      if (!this._smoothInit) { this._smoothQuat.copy(this._targetQuat); this._smoothInit = true; }
      const deadband = (this.opts.tiltDeadbandDeg ?? 0.7) * DEG;
      if (this._smoothQuat.angleTo(this._targetQuat) > deadband) {
        this._smoothQuat.slerp(this._targetQuat, this.opts.tiltSmoothing ?? 0.28);
      }
      this.quaternion.copy(this._smoothQuat);
    } else {
      const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this._yaw);
      const qPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), this._pitch);
      this.quaternion.copy(qYaw).multiply(qPitch);
    }
  }

  dispose() { this._teardownDrag && this._teardownDrag(); this.disableTilt(); }
}

/* ================================================================ helpers */

function clampToPlaza(pos, minR, maxR) {
  const r = Math.hypot(pos.x, pos.z);
  if (r > maxR) { const s = maxR / r; pos.x *= s; pos.z *= s; }
  else if (r < minR && r > 1e-3) { const s = minR / r; pos.x *= s; pos.z *= s; }
}

/**
 * Push `pos` out of any obstacle circle it has entered, so the walker can't pass
 * through a surrounding temple. `obstacles` is a list of {x, z, radius}; `pad` is
 * the walker's own radius. Simple radial push-out — cheap and jitter-free.
 */
function resolveObstacles(pos, obstacles, pad) {
  if (!obstacles || !obstacles.length) return;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const R = o.radius + pad;
    let dx = pos.x - o.x, dz = pos.z - o.z;
    let d = Math.hypot(dx, dz);
    if (d < R) {
      if (d < 1e-4) { dx = 1; dz = 0; d = 1; } // dead-centre → shove in +x
      const s = R / d;
      pos.x = o.x + dx * s;
      pos.z = o.z + dz * s;
    }
  }
}

/* ============================================================ Move: teleport */

class MoveController {
  constructor(waypoints, eyeHeight, glideSeconds) {
    this.waypoints = waypoints.map((w) => new THREE.Vector3(w.position[0], eyeHeight, w.position[2]));
    this.names = waypoints.map((w) => w.name);
    this.glide = Math.max(0.1, glideSeconds);
    this.index = 0;
    this.position = this.waypoints[0] ? this.waypoints[0].clone() : new THREE.Vector3(0, eyeHeight, 20);
    this._from = this.position.clone(); this._to = this.position.clone(); this._t = 1;
  }
  goTo(index) {
    if (index < 0 || index >= this.waypoints.length) return;
    this.index = index; this._from.copy(this.position); this._to.copy(this.waypoints[index]); this._t = 0;
  }
  goToNext() { this.goTo((this.index + 1) % this.waypoints.length); }
  goToPrev() { this.goTo((this.index - 1 + this.waypoints.length) % this.waypoints.length); }
  update(dt) {
    if (this._t < 1) {
      this._t = Math.min(1, this._t + dt / this.glide);
      const e = this._t * this._t * (3 - 2 * this._t);
      this.position.lerpVectors(this._from, this._to, e);
    }
  }
  currentName() { return this.names[this.index] || ''; }
}

/* ================================================= Move: real physical steps */

class StepWalkController {
  constructor(cfg, eyeHeight, startPos) {
    this.cfg = cfg;
    this.eyeHeight = eyeHeight;
    this.position = startPos ? startPos.clone() : new THREE.Vector3(0, eyeHeight, 20);
    this._target = this.position.clone();
    this._fwd = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._enabled = false;
    this._lastStep = 0;
    this._peaked = false;
    this._pendingSigned = 0; // signed step count (+forward / −backward)
    this.stepCount = 0;

    // Experimental forward/back detection state (only used when cfg.directional).
    this._lookQuat = new THREE.Quaternion();
    this._canDir = false;
    this._vFwd = 0;          // leaky-integrated forward velocity estimate
    this._aWorld = new THREE.Vector3();
    this._fwdH = new THREE.Vector3();
  }

  /** Feed the current look orientation + whether tilt is active (for direction). */
  setDirectionalContext(lookQuat, tiltActive) {
    this._lookQuat.copy(lookQuat);
    this._canDir = !!this.cfg.directional && !!tiltActive;
  }

  /** Ask for motion-sensor permission (iOS) and start listening for footsteps. */
  async enable() {
    if (this._enabled) return true;
    if (typeof DeviceMotionEvent === 'undefined') return false;
    try {
      if (typeof DeviceMotionEvent.requestPermission === 'function') {
        const r = await DeviceMotionEvent.requestPermission();
        if (r !== 'granted') return false;
      }
    } catch (_) { return false; }
    this._onMotion = (e) => this._detect(e);
    window.addEventListener('devicemotion', this._onMotion);
    this._enabled = true;
    return true;
  }

  disable() {
    if (this._onMotion) window.removeEventListener('devicemotion', this._onMotion);
    this._enabled = false;
  }

  isEnabled() { return this._enabled; }

  _detect(e) {
    const a = e.accelerationIncludingGravity || e.acceleration;
    if (!a) return;

    // EXPERIMENTAL: estimate forward velocity by integrating the linear (gravity-
    // removed) acceleration projected onto the facing direction. Sign at step time
    // tells forward vs backward. Best-effort — noisy for a handheld phone.
    if (this._canDir && e.acceleration) {
      const dt = Math.min(0.05, (e.interval || 16) / 1000);
      this._aWorld.set(e.acceleration.x || 0, e.acceleration.y || 0, e.acceleration.z || 0)
        .applyQuaternion(this._lookQuat);
      this._fwdH.set(0, 0, -1).applyQuaternion(this._lookQuat); this._fwdH.y = 0;
      if (this._fwdH.lengthSq() > 1e-6) this._fwdH.normalize();
      const aFwd = this._aWorld.x * this._fwdH.x + this._aWorld.z * this._fwdH.z;
      this._vFwd = this._vFwd * 0.9 + aFwd * dt; // leaky integrator
    }

    const mag = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
    const now = performance.now();
    // Rising-edge peak detection with a debounce: one step per foot-strike.
    if (mag > this.cfg.stepThreshold && !this._peaked && now - this._lastStep > this.cfg.stepMinIntervalMs) {
      this._peaked = true; this._lastStep = now; this.stepCount += 1;
      let dir = 1;
      if (this._canDir) {
        const dz = this.cfg.dirDeadzone || 0.06;
        dir = this._vFwd < -dz ? -1 : 1; // clearly-negative velocity → backward
      }
      this._pendingSigned += dir;
    } else if (mag < this.cfg.stepThreshold - 1.5) {
      this._peaked = false;
    }
  }

  update(dt, lookQuat) {
    // Each detected step pushes the TARGET forward (or back) one stride; the
    // position eases toward it, turning discrete steps into a smooth glide.
    if (this._pendingSigned !== 0) {
      this._fwd.set(0, 0, -1).applyQuaternion(lookQuat); this._fwd.y = 0;
      if (this._fwd.lengthSq() < 1e-6) this._fwd.set(0, 0, -1); else this._fwd.normalize();
      this._target.addScaledVector(this._fwd, this.cfg.strideLength * this._pendingSigned);
      this._target.y = this.eyeHeight;
      clampToPlaza(this._target, this.cfg.minTempleDist, this.cfg.maxRadius);
      this._pendingSigned = 0;
    }
    const k = Math.min(1, dt * this.cfg.stepGlide);
    this.position.lerp(this._target, k);
    this.position.y = this.eyeHeight;
  }

  setStart(pos) {
    this.position.copy(pos); this.position.y = this.eyeHeight;
    this._target.copy(this.position);
  }
}

/* ==================================================== Move: joystick fallback */

class JoystickWalkController {
  constructor(cfg, eyeHeight, startPos) {
    this.cfg = cfg;
    this.eyeHeight = eyeHeight;
    this.position = startPos ? startPos.clone() : new THREE.Vector3(0, eyeHeight, 20);
    this.input = new THREE.Vector2();
    this._smooth = new THREE.Vector2();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._move = new THREE.Vector3();
  }
  setInput(x, y) { this.input.set(x, y); }
  update(dt, lookQuat) {
    const k = Math.min(1, dt * this.cfg.accel);
    this._smooth.lerp(this.input, k);
    this._fwd.set(0, 0, -1).applyQuaternion(lookQuat); this._fwd.y = 0;
    if (this._fwd.lengthSq() < 1e-6) this._fwd.set(0, 0, -1); else this._fwd.normalize();
    this._right.crossVectors(this._fwd, this._up).normalize();
    this._move.set(0, 0, 0).addScaledVector(this._fwd, this._smooth.y).addScaledVector(this._right, this._smooth.x);
    if (this._move.lengthSq() > 1) this._move.normalize();
    this._move.multiplyScalar(this.cfg.speed * dt);
    this.position.add(this._move);
    this.position.y = this.eyeHeight;
    clampToPlaza(this.position, this.cfg.minTempleDist, this.cfg.maxRadius);
  }
  setStart(pos) { this.position.copy(pos); this.position.y = this.eyeHeight; this._smooth.set(0, 0); }
}

/* =================================================================== Joystick */

class Joystick {
  constructor(size, onChange) {
    this.onChange = onChange;
    this.radius = size / 2;
    const base = document.createElement('div');
    base.className = 'hl-tour-stick';
    base.style.cssText =
      `position:fixed;left:calc(env(safe-area-inset-left) + 1.2rem);bottom:calc(env(safe-area-inset-bottom) + 5.5rem);` +
      `width:${size}px;height:${size}px;border-radius:50%;z-index:20;display:none;` +
      `background:rgba(18,14,10,.35);border:1px solid rgba(255,217,168,.35);backdrop-filter:blur(4px);touch-action:none;`;
    const knob = document.createElement('div');
    knob.style.cssText =
      `position:absolute;left:50%;top:50%;width:${size * 0.42}px;height:${size * 0.42}px;` +
      `transform:translate(-50%,-50%);border-radius:50%;background:rgba(255,217,168,.8);pointer-events:none;`;
    base.appendChild(knob);
    document.body.appendChild(base);
    this.el = base; this.knob = knob;
    let active = false;
    const setFrom = (cx, cy) => {
      const rect = base.getBoundingClientRect();
      let dx = cx - (rect.left + this.radius), dy = cy - (rect.top + this.radius);
      const len = Math.hypot(dx, dy);
      if (len > this.radius) { dx *= this.radius / len; dy *= this.radius / len; }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      this.onChange(dx / this.radius, -dy / this.radius);
    };
    const reset = () => { active = false; knob.style.transform = 'translate(-50%,-50%)'; this.onChange(0, 0); };
    base.addEventListener('pointerdown', (e) => { active = true; base.setPointerCapture(e.pointerId); setFrom(e.clientX, e.clientY); });
    base.addEventListener('pointermove', (e) => { if (active) setFrom(e.clientX, e.clientY); });
    base.addEventListener('pointerup', reset);
    base.addEventListener('pointercancel', reset);
    this._reset = reset;
  }
  show() { this.el.style.display = 'block'; }
  hide() { this.el.style.display = 'none'; this._reset(); }
  dispose() { this.el.remove(); }
}

/* =============================================================== Facade + UI */

export class TourNavigation {
  constructor(el, scene, camera, cfg) {
    this.el = el;
    this.scene = scene;
    this.camera = camera;
    this.mode = cfg.mode || 'waypoint'; // 'waypoint' (teleport) | 'walk'
    // Surrounding-temple collision circles ({x,z,radius}); set live by the
    // controller each frame. Empty = no obstacles (feature off or still loading).
    this.obstacles = [];

    this.look = new LookController(el, cfg.look);
    this.move = new MoveController(cfg.waypoints, cfg.eyeHeight, cfg.glideSeconds);
    this.stepWalk = new StepWalkController(cfg.walk, cfg.eyeHeight, this.move.position);
    this.joyWalk = new JoystickWalkController(cfg.walk, cfg.eyeHeight, this.move.position);
    this.walkEngine = this._resolveEngine(cfg.walk.engine);

    this._keys = new Set();
    this._stickInput = new THREE.Vector2();
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._markers = [];
    this._buildMarkers(cfg.waypoints);
    this.joystick = new Joystick(cfg.walk.joystickSize, (x, y) => this._stickInput.set(x, y));

    this._bindTap();
    this._bindKeys();
    this._applyModeVisibility();
  }

  _resolveEngine(configured) {
    const forced = new URLSearchParams(location.search).get('walk'); // step|joystick|ar
    const pick = (forced === 'ar' ? 'auto' : forced) || configured || 'auto';
    if (pick === 'step' || pick === 'joystick') return pick;
    // 'auto': step-sensing when the device has motion sensors AND is touch-capable.
    const hasMotion = typeof DeviceMotionEvent !== 'undefined';
    const touch = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
    return (hasMotion && touch) ? 'step' : 'joystick';
  }

  _activeWalker() { return this.walkEngine === 'step' ? this.stepWalk : this.joyWalk; }

  /** Start the step-sensor (call from a user gesture). Falls back to joystick if denied. */
  async enableStepSensor() {
    if (this.walkEngine !== 'step') return false;
    const ok = await this.stepWalk.enable();
    if (!ok) { this.walkEngine = 'joystick'; this._applyModeVisibility(); }
    return ok;
  }

  setWalkEngine(name) {
    if (name === this.walkEngine) return this.walkEngine;
    const from = this._activeWalker();
    this.walkEngine = name;
    this._activeWalker().setStart(from.position); // keep position across engine swap
    if (name === 'step') this.stepWalk.enable();
    this._applyModeVisibility();
    return this.walkEngine;
  }

  _buildMarkers(waypoints) {
    const ringGeo = new THREE.RingGeometry(0.7, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    waypoints.forEach((w, i) => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd9a8, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
      const ring = new THREE.Mesh(ringGeo, mat);
      ring.position.set(w.position[0], 0.05, w.position[2]);
      ring.userData.waypointIndex = i; ring.renderOrder = 2;
      this.scene.add(ring); this._markers.push(ring);
    });
    this._ringGeo = ringGeo;
  }

  _bindTap() {
    let downX = 0, downY = 0, downT = 0;
    const down = (e) => { downX = e.clientX; downY = e.clientY; downT = performance.now(); };
    const up = (e) => {
      if (this.mode !== 'waypoint') return;
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moved > 10 || performance.now() - downT >= 400) return;
      const rect = this.el.getBoundingClientRect();
      this._ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this._ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._raycaster.setFromCamera(this._ndc, this.camera);
      const hit = this._raycaster.intersectObjects(this._markers, false)[0];
      if (hit) this.move.goTo(hit.object.userData.waypointIndex);
    };
    this.el.addEventListener('pointerdown', down);
    this.el.addEventListener('pointerup', up);
    this._teardownTap = () => { this.el.removeEventListener('pointerdown', down); this.el.removeEventListener('pointerup', up); };
  }

  _bindKeys() {
    this._onKeyDown = (e) => {
      // Never hijack keyboard input while the user is typing in the guide chat
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
      const k = e.key.toLowerCase();
      if (this.mode === 'waypoint') {
        if (e.key === 'ArrowRight') this.move.goToNext();
        else if (e.key === 'ArrowLeft') this.move.goToPrev();
      } else {
        if (k.startsWith('arrow')) e.preventDefault();
        this._keys.add(k);
      }
    };
    this._onKeyUp = (e) => this._keys.delete(e.key.toLowerCase());
    this._onBlur = () => this._keys.clear();
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  _keyboardWalkInput() {
    const k = this._keys;
    const fwd = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
    const str = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    return { fwd, str };
  }

  _applyModeVisibility() {
    const walk = this.mode === 'walk';
    this._markers.forEach((m) => { m.visible = !walk; });
    // Joystick shows only in walk mode when the joystick engine is active.
    if (walk && this.walkEngine === 'joystick') this.joystick.show(); else this.joystick.hide();
  }

  setMode(mode) {
    if (mode === this.mode) return this.mode;
    if (mode === 'walk') this._activeWalker().setStart(this.camera.position);
    else { this.move.position.copy(this.camera.position); this.move._t = 1; }
    this.mode = mode;
    this._keys.clear();
    this._stickInput.set(0, 0);
    this.joyWalk.setInput(0, 0);
    this._applyModeVisibility();
    return this.mode;
  }

  async enableTilt() { return this.look.enableTilt(); }
  isTilt() { return this.look.isTilt(); }
  goToNext() { this.move.goToNext(); }
  currentName() {
    if (this.mode !== 'walk') return this.move.currentName();
    return 'Walking';
  }

  update(dt) {
    this.look.update();
    if (this.mode === 'walk') {
      const walker = this._activeWalker();
      if (walker === this.joyWalk) {
        const kb = this._keyboardWalkInput();
        this.joyWalk.setInput(this._stickInput.x + kb.str, this._stickInput.y + kb.fwd);
      } else if (walker === this.stepWalk) {
        this.stepWalk.setDirectionalContext(this.look.quaternion, this.look.isTilt());
      }
      walker.update(dt, this.look.quaternion);
      resolveObstacles(walker.position, this.obstacles, 0.5); // can't walk through temples
      this.camera.position.copy(walker.position);
    } else {
      this.move.update(dt);
      this.camera.position.copy(this.move.position);
      const now = performance.now() * 0.003;
      this._markers.forEach((m, i) => {
        const active = i === this.move.index;
        m.material.opacity = active ? 0.35 + 0.25 * (0.5 + 0.5 * Math.sin(now)) : 0.4;
        m.scale.setScalar(active ? 1.0 + 0.06 * Math.sin(now) : 1.0);
      });
    }
    this.camera.quaternion.copy(this.look.quaternion);
  }

  dispose() {
    this.look.dispose();
    this.joystick.dispose();
    this.stepWalk.disable();
    this._teardownTap && this._teardownTap();
    if (this._onKeyDown) window.removeEventListener('keydown', this._onKeyDown);
    if (this._onKeyUp) window.removeEventListener('keyup', this._onKeyUp);
    if (this._onBlur) window.removeEventListener('blur', this._onBlur);
    this._markers.forEach((m) => { this.scene.remove(m); m.material.dispose(); });
    this._ringGeo && this._ringGeo.dispose();
  }
}
