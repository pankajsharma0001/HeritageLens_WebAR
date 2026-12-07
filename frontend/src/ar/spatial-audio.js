/**
 * SpatialAudio — Web Audio API positional + weather sound engine
 * --------------------------------------------------------------
 * Reads asset URLs and attenuation distances from the backend `/api/config`.
 */
export class SpatialAudio {
  constructor(config) {
    this.config = config
    this.ctx = null
    this.panner = null
    this.masterGain = null
    this.mediaEl = null
    this._started = false
    this._ready = false
    this._disposed = false
    this._walkIdleSec = 0
  }

  init() {
    if (this.ctx) return true
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return false

    const audioCfg = this.config.audio || {}
    const assets = this.config.assets || {}

    this.ctx = new AudioCtx()
    this.mediaEl = new Audio(assets.ambientAudio)
    this.mediaEl.loop = true
    this.mediaEl.preload = 'auto'
    this.mediaEl.addEventListener('error', () => {})

    const source = this.ctx.createMediaElementSource(this.mediaEl)

    this.panner = this.ctx.createPanner()
    this.panner.panningModel = 'HRTF'
    this.panner.distanceModel = 'inverse'
    this.panner.refDistance = audioCfg.refDistance ?? 1000
    this.panner.maxDistance = audioCfg.maxDistance ?? 3000
    this.panner.rolloffFactor = audioCfg.rolloffFactor ?? 1.0
    this.panner.coneInnerAngle = 360
    this.panner.coneOuterAngle = 0

    this.masterGain = this.ctx.createGain()
    this.masterGain.gain.value = 0

    source.connect(this.panner)
    this.panner.connect(this.masterGain)
    this.masterGain.connect(this.ctx.destination)

    this._configureListener()
    this._ready = true
    return true
  }

  _configureListener() {
    const l = this.ctx.listener
    if (l.positionX) {
      l.positionX.value = 0; l.positionY.value = 0; l.positionZ.value = 0
      l.forwardX.value = 0; l.forwardY.value = 0; l.forwardZ.value = -1
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0
    } else {
      l.setPosition(0, 0, 0)
      l.setOrientation(0, 0, -1, 0, 1, 0)
    }
  }

  async resume() {
    if (this._disposed) return
    if (!this._ready && !this.init()) return
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume()
    }
    if (!this._disposed && !this._started && this.mediaEl) {
      try {
        await this.mediaEl.play()
        if (this._disposed) {
          this.mediaEl.pause()
          return
        }
        this._started = true
      } catch {
        // Ignore missing/blocked audio so AR still runs.
      }
    }
  }

  updatePosition(position) {
    if (!this.panner) return
    const now = this.ctx ? this.ctx.currentTime : 0
    if (this.panner.positionX) {
      this.panner.positionX.setTargetAtTime(position.x, now, 0.02)
      this.panner.positionY.setTargetAtTime(position.y, now, 0.02)
      this.panner.positionZ.setTargetAtTime(position.z, now, 0.02)
    } else {
      this.panner.setPosition(position.x, position.y, position.z)
    }
  }

  playThunder(volume = 0.9) {
    if (this._disposed) return
    try {
      const src = this.config.assets?.thunderAudio
      if (!src) return
      const v = Math.min(1, Math.max(0, volume))
      if (!this._thunderPool) {
        this._thunderPool = []
        this._thunderIdx = 0
        this._thunderGain = this.ctx ? this.ctx.createGain() : null
        if (this._thunderGain) this._thunderGain.connect(this.ctx.destination)
        for (let i = 0; i < 3; i++) {
          const a = new Audio(src)
          a.preload = 'auto'
          a.addEventListener('error', () => {})
          if (this.ctx && this._thunderGain) {
            try { this.ctx.createMediaElementSource(a).connect(this._thunderGain) } catch {}
          }
          this._thunderPool.push(a)
        }
      }
      if (this._thunderGain && this.ctx) {
        this._thunderGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.01)
      }
      const el = this._thunderPool[this._thunderIdx++ % this._thunderPool.length]
      el.volume = v
      el.currentTime = 0
      el.play()?.catch(() => {})
    } catch {}
  }

  startRain() {
    if (this._disposed) return
    try {
      const src = this.config.assets?.rainAudio
      if (!src) return
      if (!this._rainEl) {
        this._rainEl = new Audio(src)
        this._rainEl.loop = true
        this._rainEl.preload = 'auto'
        this._rainEl.addEventListener('error', () => {})
        if (this.ctx) {
          try {
            this._rainSrc = this.ctx.createMediaElementSource(this._rainEl)
            this._rainGain = this.ctx.createGain()
            this._rainGain.gain.value = 0
            this._rainSrc.connect(this._rainGain)
            this._rainGain.connect(this.ctx.destination)
          } catch {
            this._rainGain = null
          }
        }
      }
      if (this._rainEl.paused) {
        this._rainEl.play()?.catch(() => {})
      }
    } catch {}
  }

  stopRain() {
    try { if (this._rainEl && !this._rainEl.paused) this._rainEl.pause() } catch {}
  }

  stopThunder() {
    try {
      if (this._thunderPool) {
        for (const el of this._thunderPool) {
          if (!el.paused) { el.pause(); el.currentTime = 0 }
        }
      }
    } catch {}
  }

  setRainVolume(v) {
    const val = Math.min(1, Math.max(0, v))
    if (this._rainGain && this.ctx) {
      this._rainGain.gain.setTargetAtTime(val, this.ctx.currentTime, 0.08)
    } else if (this._rainEl) {
      this._rainEl.volume = val
    }
  }

  startNight() {
    if (this._disposed) return
    try {
      const src = this.config.assets?.nightAudio
      if (!src) return
      if (!this._nightEl) {
        this._nightEl = new Audio(src)
        this._nightEl.loop = true
        this._nightEl.preload = 'auto'
        this._nightEl.addEventListener('error', () => {})
        if (this.ctx) {
          try {
            this._nightSrc = this.ctx.createMediaElementSource(this._nightEl)
            this._nightGain = this.ctx.createGain()
            this._nightGain.gain.value = 0
            this._nightSrc.connect(this._nightGain)
            this._nightGain.connect(this.ctx.destination)
          } catch {
            this._nightGain = null
          }
        }
      }
      if (this._nightEl.paused) {
        this._nightEl.play()?.catch(() => {})
      }
    } catch {}
  }

  stopNight() {
    try { if (this._nightEl && !this._nightEl.paused) this._nightEl.pause() } catch {}
  }

  setNightVolume(v) {
    const val = Math.min(1, Math.max(0, v))
    if (this._nightGain && this.ctx) {
      this._nightGain.gain.setTargetAtTime(val, this.ctx.currentTime, 0.1)
    } else if (this._nightEl) {
      this._nightEl.volume = val
    }
  }

  /** True while the looping footstep/walking audio is actively playing. */
  isWalking() {
    return !!(this._walkEl && !this._walkEl.paused)
  }

  /** Start the looping walking sound effect (safe if `walk.mp3` is missing). */
  startWalk() {
    if (this._disposed) return
    try {
      const src = this.config.assets?.walkAudio || '/assets/audio/walk.mp3'
      if (!src) return
      if (!this._walkEl) {
        this._walkEl = new Audio(src)
        this._walkEl.loop = true
        this._walkEl.preload = 'auto'
        this._walkEl.addEventListener('error', () => {})
        if (this.ctx) {
          try {
            this._walkSrc = this.ctx.createMediaElementSource(this._walkEl)
            this._walkGain = this.ctx.createGain()
            this._walkGain.gain.value = 0
            this._walkSrc.connect(this._walkGain)
            this._walkGain.connect(this.ctx.destination)
          } catch {
            this._walkGain = null
          }
        }
      }
      if (this._walkEl.paused) {
        this._walkEl.play()?.catch(() => {})
      }
    } catch {}
  }

  /** Pause the walking sound immediately when movement stops. */
  stopWalk() {
    this._walkIdleSec = 0
    try {
      if (this._walkEl && !this._walkEl.paused) {
        this._walkEl.pause()
        this._walkEl.currentTime = 0
      }
    } catch {}
  }

  setWalkVolume(v) {
    const val = Math.min(1, Math.max(0, v))
    if (this._walkGain && this.ctx) {
      this._walkGain.gain.setTargetAtTime(val, this.ctx.currentTime, 0.06)
    } else if (this._walkEl) {
      this._walkEl.volume = val
    }
  }

  /**
   * Shared frame helper for AR and Virtual Tour: starts walking audio while
   * `isMoving` is true, and stops it after a brief 140ms idle grace period so
   * short tracking/stepping gaps do not stutter.
   */
  updateWalking(isMoving, dt, volume = 0.75) {
    if (this._disposed) return
    if (isMoving) {
      this._walkIdleSec = 0
      this.startWalk()
      this.setWalkVolume(volume)
    } else if (this.isWalking()) {
      this._walkIdleSec += Math.max(0, dt)
      if (this._walkIdleSec >= 0.14) {
        this.stopWalk()
      }
    }
  }

  mute() {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15)
    }
  }

  unmute() {
    if (this.masterGain && this.ctx) {
      const gain = this.config.audio?.masterGain ?? 0.9
      this.masterGain.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.25)
    }
  }

  setToneFactor(factor) {
    if (!this.masterGain || !this.ctx) return
    const base = this.config.audio?.masterGain ?? 0.9
    const target = base * Math.min(1, Math.max(0, factor))
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.5)
  }

  _teardownElement(el) {
    if (!el) return
    try {
      el.pause()
      el.currentTime = 0
      el.removeAttribute('src')
      el.load()
    } catch {}
  }

  dispose() {
    this._disposed = true
    this.stopRain()
    this.stopThunder()
    this.stopNight()
    this.stopWalk()
    this.mute()

    this._teardownElement(this.mediaEl)
    this._teardownElement(this._rainEl)
    this._teardownElement(this._nightEl)
    this._teardownElement(this._walkEl)
    if (this._thunderPool) {
      for (const el of this._thunderPool) this._teardownElement(el)
      this._thunderPool = null
    }

    try {
      if (this.ctx && this.ctx.state !== 'closed') {
        this.ctx.close().catch(() => {})
      }
    } catch {}
    this.ctx = null
    this.panner = null
    this.masterGain = null
  }
}
