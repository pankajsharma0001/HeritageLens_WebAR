/**
 * HeritageLens — Real-Sample Spatial Pigeon Audio Engine
 * ======================================================
 * Plays trimmed, loudness-normalized real rock pigeon (Columba livia) recordings
 * served from `/assets/audio/pigeons/` with spatial stereo panning, inverse-
 * distance rolloff, air-absorption lowpass filtering, non-repeating random
 * selection, and subtle natural pitch variation:
 *   • Pari continuous airborne flapping voice (smooth fade-in/out synced to
 *     wingbeat vs. glide/perch states + crisp takeoff/landing wing flutters)
 *   • Wild Patan flock startled takeoff bursts & overhead flyby wingbeats
 *   • Authentic close-up Pari coos & ambient courtyard flock coos
 */

import { assetUrl } from '@/utils/assetUrl';

const AUDIO_BASE = assetUrl('/assets/audio/pigeons');

const BANK = {
  takeoff: ['takeoff-1.mp3', 'takeoff-2.mp3', 'takeoff-3.mp3'],
  flock: ['flock-1.mp3', 'flock-2.mp3', 'flock-3.mp3', 'takeoff-1.mp3', 'takeoff-3.mp3'],
  flap: ['flap-1.mp3', 'flap-2.mp3'],
  cooCalm: ['coo-1.mp3', 'coo-3.mp3', 'coo-5.mp3', 'coo-6.mp3'],
  cooExcited: ['coo-2.mp3', 'coo-4.mp3', 'coo-7.mp3'],
  cooAll: ['coo-1.mp3', 'coo-2.mp3', 'coo-3.mp3', 'coo-4.mp3', 'coo-5.mp3', 'coo-6.mp3', 'coo-7.mp3'],
};

const ALL_FILES = Array.from(new Set(Object.values(BANK).flat()));

const SPEED_OF_SOUND = 343.0; // m/s (standard air at ~20 °C)
const DOPPLER_SCALE = 2.0;    // subtle game-audio emphasis so 6–13 m/s pigeon flybys are clearly audible

export class PigeonAudio {
  constructor(externalCtx = null) {
    this._ctx = externalCtx || null;
    this._ownsCtx = !externalCtx;
    this._master = null;
    this._buffers = new Map();
    this._loadingPromise = null;
    this._muted = false;
    this._enabled = true;

    // Non-repeating random picker memory per category
    this._lastPick = new Map();

    // Rate limiters so busy flocks stay natural and never clutter
    this._lastFlockBurstAt = 0;
    this._lastFlockFlybyAt = 0;
    this._lastPariTakeoffAt = 0;
    this._lastPariCooAt = 0;

    // Continuous spatial voice for Pari's active mid-air wingbeats
    this._pariVoice = null; // { src, gain, filter, panner, baseRate }

    // Active spatial one-shot voices updated every frame for live Doppler + pan
    this._activeVoices = [];

    // Listener velocity state (m/s) for true source-relative Doppler shift
    this._prevCamX = 0;
    this._prevCamY = 0;
    this._prevCamZ = 0;
    this._camVx = 0;
    this._camVy = 0;
    this._camVz = 0;
    this._camInit = false;
  }

  /** Attach an existing AudioContext (e.g. SpatialAudio's unlocked context). */
  setContext(ctx) {
    if (!ctx || this._ctx === ctx) return;
    this._stopPariVoice(0.05);
    this._ctx = ctx;
    this._ownsCtx = false;
    this._master = null;
    this._buffers.clear();
    this._loadingPromise = null;
  }

  /** Unlock Web Audio inside a user gesture and preload all pigeon buffers. */
  async unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') await ctx.resume();
    } catch {
      // Ignore unlock failure
    }
    this.preload();
    return ctx.state === 'running';
  }

  /** Preload & decode all real pigeon MP3 clips once (~276 KB total). */
  preload() {
    const ctx = this._ensureContext();
    if (!ctx) return Promise.resolve();
    if (this._loadingPromise) return this._loadingPromise;

    this._loadingPromise = Promise.all(
      ALL_FILES.map(async (file) => {
        if (this._buffers.has(file)) return;
        try {
          const res = await fetch(`${AUDIO_BASE}/${file}`);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          this._buffers.set(file, decoded);
        } catch {
          // Skip unavailable clip gracefully
        }
      }),
    );
    return this._loadingPromise;
  }

  setEnabled(enabled) {
    this._enabled = !!enabled;
    this._syncMasterGain();
    if (!this._enabled) this._stopPariVoice(0.1);
  }

  setMuted(muted) {
    this._muted = !!muted;
    this._syncMasterGain();
    if (this._muted) this._stopPariVoice(0.08);
  }

  _syncMasterGain() {
    if (!this._master || !this._ctx) return;
    const target = this._enabled && !this._muted ? 1.0 : 0.0;
    this._master.gain.setTargetAtTime(target, this._ctx.currentTime, 0.04);
  }

  _ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!this._ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this._ctx = new AudioCtx();
      this._ownsCtx = true;
    }
    if (!this._master) {
      this._master = this._ctx.createGain();
      this._master.gain.value = this._enabled && !this._muted ? 1.0 : 0.0;
      this._master.connect(this._ctx.destination);
    }
    return this._ctx;
  }

  /** Pick a random loaded AudioBuffer from `category` without repeating back-to-back. */
  _pickBuffer(category) {
    const list = BANK[category] || [];
    const loaded = list.filter((f) => this._buffers.has(f));
    if (!loaded.length) return null;

    const prev = this._lastPick.get(category);
    const pool = loaded.length > 1 ? loaded.filter((f) => f !== prev) : loaded;
    const file = pool[(Math.random() * pool.length) | 0];
    this._lastPick.set(category, file);
    return { file, buffer: this._buffers.get(file) };
  }

  /** Compute distance, stereo pan [-0.85, +0.85], and physical Doppler pitch multiplier. */
  _spatial(worldPos, camera, worldVel = null) {
    if (!worldPos || !camera) return { dist: 2.4, pan: 0, doppler: 1.0 };
    const dx = worldPos.x - camera.position.x;
    const dy = worldPos.y - camera.position.y;
    const dz = worldPos.z - camera.position.z;
    const dist = Math.hypot(dx, dy, dz);

    const e = camera.matrixWorld?.elements;
    let pan = 0;
    if (e && dist > 1e-3) {
      const dotR = (dx * e[0] + dy * e[1] + dz * e[2]) / dist;
      pan = Math.max(-0.85, Math.min(0.85, dotR * 0.95));
    }

    // Acoustic Doppler: radial closing speed v_rel = -((v_src - v_cam) · u_hat)
    let doppler = 1.0;
    if (dist > 0.05) {
      const svx = worldVel ? worldVel.x : 0;
      const svy = worldVel ? worldVel.y : 0;
      const svz = worldVel ? worldVel.z : 0;
      const relVx = svx - this._camVx;
      const relVy = svy - this._camVy;
      const relVz = svz - this._camVz;
      const closingSpeed = -((relVx * dx + relVy * dy + relVz * dz) / dist);
      const shifted = SPEED_OF_SOUND / Math.max(120, SPEED_OF_SOUND - closingSpeed * DOPPLER_SCALE);
      doppler = Math.max(0.82, Math.min(1.20, shifted));
    }

    return { dist, pan, doppler };
  }

  /**
   * Call once per frame from TourController._tick() to track camera velocity
   * and continuously update live Doppler shift, stereo pan, and distance filter
   * on every active flying pigeon sound.
   */
  updateListener(camera, dt) {
    if (!camera) return;
    const safeDt = Math.max(0.004, Math.min(0.1, dt || 0.016));
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;

    if (!this._camInit) {
      this._prevCamX = cx;
      this._prevCamY = cy;
      this._prevCamZ = cz;
      this._camInit = true;
    } else {
      const alpha = 1 - Math.exp(-12 * safeDt);
      this._camVx += (((cx - this._prevCamX) / safeDt) - this._camVx) * alpha;
      this._camVy += (((cy - this._prevCamY) / safeDt) - this._camVy) * alpha;
      this._camVz += (((cz - this._prevCamZ) / safeDt) - this._camVz) * alpha;
      this._prevCamX = cx;
      this._prevCamY = cy;
      this._prevCamZ = cz;
    }

    if (!this._ctx || this._ctx.state !== 'running' || !this._activeVoices.length) return;

    const now = this._ctx.currentTime;
    for (let i = this._activeVoices.length - 1; i >= 0; i--) {
      const v = this._activeVoices[i];
      if (now >= v.endAt) {
        this._activeVoices.splice(i, 1);
        continue;
      }
      const { dist, pan, doppler } = this._spatial(v.worldPos, camera, v.worldVel);
      const airCut = Math.max(1500, 9500 - (dist / v.maxDist) * 7600);
      v.src.playbackRate.setTargetAtTime(v.baseRate * doppler, now, 0.045);
      v.lp.frequency.setTargetAtTime(airCut, now, 0.06);
      if (v.panner) v.panner.pan.setTargetAtTime(pan, now, 0.045);
    }
  }

  /** Play a one-shot spatialized real recording from the buffer bank. */
  _playOneShot({
    category,
    worldPos = null,
    worldVel = null,
    camera = null,
    gain = 0.5,
    maxDist = 28,
    minRate = 0.94,
    maxRate = 1.07,
    delaySec = 0,
    fadeOutSec = 0.08,
    maxDurSec = null,
    trackDoppler = false,
  }) {
    if (!this._enabled || this._muted) return false;
    const ctx = this._ensureContext();
    if (!ctx || ctx.state !== 'running') return false;

    const pick = this._pickBuffer(category);
    if (!pick) {
      this.preload();
      return false;
    }

    const { dist, pan, doppler } = this._spatial(worldPos, camera, worldVel);
    if (dist > maxDist) return false;

    const distGain = 1 / (1 + 0.18 * Math.pow(Math.max(0, dist - 1.4), 1.32));
    const vol = gain * distGain;
    if (vol < 0.008) return false;

    const t0 = ctx.currentTime + delaySec;
    const baseRate = minRate + Math.random() * (maxRate - minRate);
    const rate = baseRate * doppler;
    const clipDur = Math.min(
      pick.buffer.duration / Math.max(0.5, rate),
      maxDurSec != null ? maxDurSec : pick.buffer.duration / Math.max(0.5, rate),
    );

    const src = ctx.createBufferSource();
    src.buffer = pick.buffer;
    src.playbackRate.setValueAtTime(rate, t0);

    // Subtle distance air-absorption filter (crisp close up, warmer farther away)
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const airCut = Math.max(1500, 9500 - (dist / maxDist) * 7600);
    lp.frequency.setValueAtTime(airCut, t0);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.02);
    const fadeStart = Math.max(t0 + 0.03, t0 + clipDur - fadeOutSec);
    g.gain.setValueAtTime(vol, fadeStart);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + clipDur);

    let panner = null;
    src.connect(lp);
    lp.connect(g);
    if (typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(pan, t0);
      g.connect(panner);
      panner.connect(this._master);
    } else {
      g.connect(this._master);
    }

    src.start(t0);
    src.stop(t0 + clipDur + 0.02);

    if (trackDoppler && worldPos) {
      this._activeVoices.push({
        src,
        lp,
        panner,
        baseRate,
        worldPos,
        worldVel,
        maxDist,
        endAt: t0 + clipDur,
      });
    }
    return true;
  }

  /* ------------------------------------------------ Pari Continuous Flight */

  /** Crisp real wing-burst when Pari lifts off from ground or lands gently. */
  playPariTakeoff({ worldPos, worldVel = null, camera, landing = false } = {}) {
    const now = performance.now();
    if (now - this._lastPariTakeoffAt < 420) return;
    this._lastPariTakeoffAt = now;

    this._playOneShot({
      category: 'takeoff',
      worldPos,
      worldVel,
      camera,
      gain: landing ? 0.32 : 0.48,
      maxDist: 32,
      minRate: landing ? 0.90 : 0.97,
      maxRate: landing ? 1.00 : 1.09,
      maxDurSec: landing ? 0.72 : 1.15,
      fadeOutSec: 0.14,
      trackDoppler: true,
    });
  }

  /**
   * Drive Pari's continuous mid-air flapping loop smoothly each frame:
   * fades in real wingbeats while actively flapping, updates stereo pan,
   * distance gain, AND live Doppler pitch shift, and fades out on glide/land.
   */
  updatePariFlight({
    active,
    gliding = false,
    intensity = 0.75,
    worldPos,
    worldVel = null,
    camera,
  } = {}) {
    const shouldFlap = Boolean(active && !gliding && this._enabled && !this._muted);
    const ctx = this._ctx;

    if (!shouldFlap || !ctx || ctx.state !== 'running') {
      if (this._pariVoice) this._stopPariVoice(0.14);
      return;
    }

    const { dist, pan, doppler } = this._spatial(worldPos, camera, worldVel);
    const distGain = 1 / (1 + 0.18 * Math.pow(Math.max(0, dist - 1.4), 1.32));
    const targetGain = Math.min(0.46, 0.36 * intensity * distGain);
    const airCut = Math.max(1800, 9500 - (dist / 32) * 7200);
    const now = ctx.currentTime;

    if (!this._pariVoice) {
      const pick = this._pickBuffer('flap');
      if (!pick) {
        this.preload();
        return;
      }

      const baseRate = 0.95 + Math.random() * 0.12;
      const src = ctx.createBufferSource();
      src.buffer = pick.buffer;
      src.loop = true;
      src.loopStart = 0.08;
      src.loopEnd = Math.max(0.4, pick.buffer.duration - 0.12);
      src.playbackRate.setValueAtTime(baseRate * doppler, now);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(airCut, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(targetGain, now + 0.11);

      let panner = null;
      src.connect(filter);
      filter.connect(gain);
      if (typeof ctx.createStereoPanner === 'function') {
        panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(pan, now);
        gain.connect(panner);
        panner.connect(this._master);
      } else {
        gain.connect(this._master);
      }

      src.start(now, Math.random() * 0.25);
      this._pariVoice = { src, gain, filter, panner, baseRate };
    } else {
      this._pariVoice.src.playbackRate.setTargetAtTime(this._pariVoice.baseRate * doppler, now, 0.045);
      this._pariVoice.gain.gain.setTargetAtTime(targetGain, now, 0.06);
      this._pariVoice.filter.frequency.setTargetAtTime(airCut, now, 0.08);
      if (this._pariVoice.panner) {
        this._pariVoice.panner.pan.setTargetAtTime(pan, now, 0.05);
      }
    }
  }

  _stopPariVoice(fadeSec = 0.12) {
    const v = this._pariVoice;
    if (!v) return;
    this._pariVoice = null;
    try {
      const now = this._ctx ? this._ctx.currentTime : 0;
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setTargetAtTime(0.0001, now, fadeSec * 0.35);
      v.src.stop(now + fadeSec + 0.04);
    } catch {
      // Already stopped
    }
  }

  /* -------------------------------------------- Wild Courtyard Flock Audio */

  /** Real multi-bird startled takeoff flurry when walking near or tapping pigeons. */
  playFlockTakeoff({ worldPos, worldVel = null, camera, intensity = 1.0 } = {}) {
    const now = performance.now();
    if (now - this._lastFlockBurstAt < 340) return;
    this._lastFlockBurstAt = now;

    this._playOneShot({
      category: 'flock',
      worldPos,
      worldVel,
      camera,
      gain: 0.56 * intensity,
      maxDist: 28,
      minRate: 0.91,
      maxRate: 1.09,
      fadeOutSec: 0.16,
      trackDoppler: true,
    });

    // 45% chance to layer a quick staggered second bird for rich Patan flock scatter
    if (Math.random() < 0.45) {
      this._playOneShot({
        category: 'takeoff',
        worldPos,
        worldVel,
        camera,
        gain: 0.34 * intensity,
        maxDist: 26,
        minRate: 0.94,
        maxRate: 1.12,
        delaySec: 0.11 + Math.random() * 0.09,
        maxDurSec: 1.05,
        fadeOutSec: 0.14,
        trackDoppler: true,
      });
    }
  }

  /** Soft overhead wing-flutter when a flying courtyard bird passes nearby. */
  playFlockFlyby({ worldPos, worldVel = null, camera, intensity = 0.65 } = {}) {
    const now = performance.now();
    if (now - this._lastFlockFlybyAt < 1050) return;
    this._lastFlockFlybyAt = now;

    this._playOneShot({
      category: 'flap',
      worldPos,
      worldVel,
      camera,
      gain: 0.30 * intensity,
      maxDist: 20,
      minRate: 0.90,
      maxRate: 1.10,
      maxDurSec: 0.95,
      fadeOutSec: 0.18,
      trackDoppler: true,
    });
  }

  /* --------------------------------------------------- Real Pigeon Cooing */

  /** Play an authentic randomized rock-pigeon coo (Pari close-up or distant flock). */
  playCoo({ excited = false, worldPos = null, camera = null, isPari = true } = {}) {
    if (isPari) {
      const now = performance.now();
      if (now - this._lastPariCooAt < 500) return;
      this._lastPariCooAt = now;
    }

    const category = isPari
      ? (excited ? 'cooExcited' : 'cooCalm')
      : 'cooAll';

    this._playOneShot({
      category,
      worldPos,
      camera,
      gain: isPari ? (excited ? 0.46 : 0.38) : 0.28,
      maxDist: isPari ? 30 : 22,
      minRate: isPari ? 0.96 : 0.88,
      maxRate: isPari ? 1.06 : 1.13,
      fadeOutSec: 0.09,
    });
  }

  dispose() {
    this._stopPariVoice(0.05);
    this._activeVoices.length = 0;
    if (this._master) {
      try { this._master.disconnect(); } catch { /* ignore */ }
      this._master = null;
    }
    if (this._ownsCtx && this._ctx) {
      this._ctx.close().catch(() => {});
    }
    this._ctx = null;
    this._buffers.clear();
  }
}
