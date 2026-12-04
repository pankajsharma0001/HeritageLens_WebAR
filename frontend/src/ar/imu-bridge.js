/**
 * HeritageLens IPCV Core — Visual-Inertial IMU Bridge & Adaptive One-Euro Filter
 * ==============================================================================
 * 1. OneEuroPoseFilter: Casiez et al. (CHI 2012) adaptive low-pass filter on
 *    both 3D translation and SO(3) quaternion rotation. Delivers rock-steady
 *    pose when stationary (low cutoff) and snappy responsiveness during motion.
 * 2. IMUBridge: Integrates phone DeviceOrientationEvent gyroscope orientation
 *    to seamlessly bridge brief visual marker occlusions or fast 360° corner
 *    turns for up to ~2.4 seconds, then SLERPs smoothly back to visual lock.
 */

const DEG = Math.PI / 180

/* ----------------------------------------------------- Adaptive One-Euro */

function smoothingAlpha(dt, cutoffHz) {
  const tau = 1 / (2 * Math.PI * Math.max(cutoffHz, 1e-4))
  return 1 / (1 + tau / Math.max(dt, 1e-4))
}

export class OneEuroPoseFilter {
  constructor(THREE, { minCutoff = 1.2, beta = 0.04, dCutoff = 1.0 } = {}) {
    this.THREE = THREE
    this.minCutoff = minCutoff
    this.beta = beta
    this.dCutoff = dCutoff

    this._init = false
    this._pos = new THREE.Vector3()
    this._quat = new THREE.Quaternion()
    this._scale = new THREE.Vector3(1, 1, 1)
    this._dPosMag = 0
    this._dAngMag = 0
  }

  reset() {
    this._init = false
    this._dPosMag = 0
    this._dAngMag = 0
  }

  filter(rawPos, rawQuat, rawScale, dt, outPos, outQuat, outScale) {
    if (!this._init) {
      this._pos.copy(rawPos)
      this._quat.copy(rawQuat)
      this._scale.copy(rawScale)
      this._init = true
      outPos.copy(this._pos)
      outQuat.copy(this._quat)
      outScale.copy(this._scale)
      return
    }

    const safeDt = Math.max(dt, 1 / 120)
    const aDeriv = smoothingAlpha(safeDt, this.dCutoff)

    // Normalize translation velocity by distance so filter works across any scale
    const dist = Math.max(rawPos.length(), 1e-3)
    const rawPosVel = (this._pos.distanceTo(rawPos) / dist) / safeDt
    this._dPosMag += aDeriv * (rawPosVel - this._dPosMag)
    const posCutoff = this.minCutoff + this.beta * this._dPosMag * 25
    const aPos = smoothingAlpha(safeDt, posCutoff)

    const rawAngVel = this._quat.angleTo(rawQuat) / safeDt
    this._dAngMag += aDeriv * (rawAngVel - this._dAngMag)
    const angCutoff = this.minCutoff + this.beta * this._dAngMag * 12
    const aAng = smoothingAlpha(safeDt, angCutoff)

    this._pos.lerp(rawPos, aPos)
    this._quat.slerp(rawQuat, aAng)
    this._scale.lerp(rawScale, aPos)

    outPos.copy(this._pos)
    outQuat.copy(this._quat)
    outScale.copy(this._scale)
  }
}

/* ----------------------------------------------------- Visual-Inertial IMU */

export class IMUBridge {
  constructor(THREE, { maxBridgeSeconds = 2.4 } = {}) {
    this.THREE = THREE
    this.maxBridgeSeconds = maxBridgeSeconds

    this._enabled = false
    this._hasImu = false
    this._imuQuat = new THREE.Quaternion()
    this._anchorImuInv = new THREE.Quaternion()
    this._anchorPos = new THREE.Vector3()
    this._anchorQuat = new THREE.Quaternion()
    this._anchorScale = new THREE.Vector3(1, 1, 1)
    this._hasVisualAnchor = false

    this._euler = new THREE.Euler()
    this._deltaQuat = new THREE.Quaternion()
    this._deltaInv = new THREE.Quaternion()
    this._screenQuat = new THREE.Quaternion()
    this._worldAdj = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5))
    this._zAxis = new THREE.Vector3(0, 0, 1)

    this._lostAt = 0
    this.isBridging = false
    this.stats = {
      imuAvailable: false,
      bridgeEvents: 0,
      lastBridgeMs: 0,
      lastReacquireMs: 0,
    }
  }

  /** Must be called inside a user gesture on iOS so DeviceOrientation unlocks. */
  async start() {
    if (this._enabled) return true
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      return false
    }
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission()
        if (res !== 'granted') return false
      }
    } catch {
      return false
    }

    this._onOrient = (e) => {
      if (e.alpha == null || e.beta == null || e.gamma == null) return
      const screenAng = ((window.screen?.orientation?.angle ?? window.orientation ?? 0) * DEG)
      this._euler.set(e.beta * DEG, e.alpha * DEG, -e.gamma * DEG, 'YXZ')
      this._imuQuat.setFromEuler(this._euler)
      this._imuQuat.multiply(this._worldAdj)
      this._imuQuat.multiply(this._screenQuat.setFromAxisAngle(this._zAxis, -screenAng))
      this._hasImu = true
      this.stats.imuAvailable = true
    }

    window.addEventListener('deviceorientation', this._onOrient)
    this._enabled = true
    return true
  }

  /** Record the latest visually locked pose & matching IMU orientation. */
  syncVisualPose(pos, quat, scale, nowSec) {
    if (this.isBridging && this._lostAt > 0) {
      this.stats.lastReacquireMs = Math.round((nowSec - this._lostAt) * 1000)
      this.stats.lastBridgeMs = this.stats.lastReacquireMs
      this.isBridging = false
    }
    this._anchorPos.copy(pos)
    this._anchorQuat.copy(quat)
    this._anchorScale.copy(scale)
    if (this._hasImu) {
      this._anchorImuInv.copy(this._imuQuat).invert()
    }
    this._hasVisualAnchor = true
    this._lostAt = 0
  }

  /**
   * Predict object pose in camera space during temporary visual marker loss.
   * Returns `{ active, confidence }` — `active = false` once bridge expires.
   */
  predictPose(nowSec, outPos, outQuat, outScale) {
    if (!this._hasVisualAnchor) return { active: false, confidence: 0 }

    if (this._lostAt === 0) {
      this._lostAt = nowSec
      this.isBridging = true
      this.stats.bridgeEvents++
    }

    const elapsed = nowSec - this._lostAt
    if (elapsed > this.maxBridgeSeconds) {
      this.isBridging = false
      return { active: false, confidence: 0 }
    }

    const confidence = Math.max(0, 1 - elapsed / this.maxBridgeSeconds)
    outScale.copy(this._anchorScale)

    if (this._hasImu) {
      // Relative phone rotation since last visual lock: Δq = q_imu(t) * q_imu(t0)^-1
      // Object in camera frame rotates inversely by Δq^-1
      this._deltaQuat.copy(this._imuQuat).multiply(this._anchorImuInv)
      this._deltaInv.copy(this._deltaQuat).invert()
      outPos.copy(this._anchorPos).applyQuaternion(this._deltaInv)
      outQuat.copy(this._deltaInv).multiply(this._anchorQuat)
    } else {
      // Desktop / no-gyro graceful hold for short sub-second flicker tolerance
      if (elapsed > 0.65) {
        this.isBridging = false
        return { active: false, confidence: 0 }
      }
      outPos.copy(this._anchorPos)
      outQuat.copy(this._anchorQuat)
    }

    return { active: true, confidence }
  }

  dispose() {
    if (this._onOrient) {
      window.removeEventListener('deviceorientation', this._onOrient)
      this._onOrient = null
    }
    this._enabled = false
    this._hasImu = false
    this._hasVisualAnchor = false
    this.isBridging = false
  }
}
