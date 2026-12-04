/**
 * HeritageLens IPCV Core — Confidence-Weighted Multi-Face SE(3) Pose Fusion
 * =========================================================================
 * Resolves every simultaneously visible marker face i into the shared
 * object-center coordinate frame via:
 *
 *     T_center^(i) = T_cam<-marker_i * O_i^(-1)
 *
 * When multiple faces are visible near a corner (e.g. 45° between Front and
 * Right faces), naive winner-take-all switching causes abrupt visual jumps.
 * Instead, each visible face is weighted by its viewing-angle geometry:
 *
 *     w_i = max(0.02, (n_i · v_i)^gamma) * areaScale_i
 *
 * Translations are fused by normalized weighted average, and rotations are
 * fused via antipodal-aligned weighted quaternion averaging on SO(3).
 * Also computes live hand-off jump telemetry (Δpos, Δdeg) for evaluation.
 */

export class PoseStitcher {
  constructor(THREE, markerConfigs = [], useOffsets = true) {
    this.THREE = THREE
    this._inverseOffsets = new Map()
    this._useOffsets = !!useOffsets

    for (const m of markerConfigs) {
      const inverse = useOffsets
        ? new THREE.Matrix4().copy(this._composeOffsetMatrix(m.offset)).invert()
        : new THREE.Matrix4()
      this._inverseOffsets.set(m.index, inverse)
    }

    // Zero-allocation scratch math objects
    this._scratchCenter = new THREE.Matrix4()
    this._candPos = new THREE.Vector3()
    this._candQuat = new THREE.Quaternion()
    this._candScale = new THREE.Vector3()
    this._markerPos = new THREE.Vector3()
    this._markerNormal = new THREE.Vector3()
    this._viewRay = new THREE.Vector3()
    this._refQuat = new THREE.Quaternion()
    this._prevPos = new THREE.Vector3()
    this._prevQuat = new THREE.Quaternion()
    this._hasPrev = false
    this._prevFaceKey = ''

    // Live IPCV telemetry exposed to ?eval=1 benchmark recorder
    this.stats = {
      activeFaces: [],
      weights: {},
      fusedCount: 0,
      lastHandoffJumpPos: 0,
      lastHandoffJumpDeg: 0,
      handoffEvents: 0,
    }
  }

  _composeOffsetMatrix({ position, rotation }) {
    const { THREE } = this
    const t = new THREE.Vector3(position.x, position.y, position.z)
    const euler = new THREE.Euler(
      THREE.MathUtils.degToRad(rotation.x),
      THREE.MathUtils.degToRad(rotation.y),
      THREE.MathUtils.degToRad(rotation.z),
      'XYZ',
    )
    const q = new THREE.Quaternion().setFromEuler(euler)
    const s = new THREE.Vector3(1, 1, 1)
    return new THREE.Matrix4().compose(t, q, s)
  }

  /** Single-marker center resolution (backward-compatible helper). */
  resolveCenterPose(markerIndex, markerMatrix, out = this._scratchCenter) {
    const inverseOffset = this._inverseOffsets.get(markerIndex)
    if (!inverseOffset) return null
    return out.multiplyMatrices(markerMatrix, inverseOffset)
  }

  /**
   * Compute geometric reliability weight for a detected marker matrix in camera
   * space: faces viewed head-on (n · v ≈ 1) receive much higher weight than
   * grazing-angle faces (n · v → 0) where planar homography noise spikes.
   */
  _computeFaceWeight(markerMatrix) {
    const e = markerMatrix.elements
    // Marker's +Z normal in camera space (3rd column of 4x4 matrix)
    this._markerNormal.set(e[8], e[9], e[10])
    const normLen = this._markerNormal.length()
    if (normLen < 1e-6) return 0.02
    this._markerNormal.divideScalar(normLen)

    // Marker position in camera space → view ray from marker toward camera origin
    this._markerPos.set(e[12], e[13], e[14])
    const dist = this._markerPos.length()
    if (dist < 1e-5) return 0.02
    this._viewRay.copy(this._markerPos).multiplyScalar(-1 / dist)

    // Cosine of incidence angle (camera sees marker's +Z or -Z depending on handedness)
    const cosIncidence = Math.abs(this._markerNormal.dot(this._viewRay))
    // Scale / projected-area proxy from 1st column magnitude divided by distance
    const col0Len = Math.hypot(e[0], e[1], e[2])
    const areaProxy = Math.max(0.1, col0Len / Math.max(dist, 0.1))

    return Math.max(0.02, Math.pow(cosIncidence, 2.2) * areaProxy)
  }

  /**
   * Fuse all simultaneously visible face poses into one continuous SE(3) pose.
   *
   * @param {Array<{index: number, matrix: THREE.Matrix4}>} candidates
   * @param {{pos: THREE.Vector3, quat: THREE.Quaternion, scale: THREE.Vector3}} out
   * @returns {boolean} true if a valid fused pose was written to `out`
   */
  fuseVisiblePoses(candidates, out) {
    if (!candidates || candidates.length === 0) return false

    let wSum = 0
    let px = 0, py = 0, pz = 0
    let sx = 0, sy = 0, sz = 0
    let qx = 0, qy = 0, qz = 0, qw = 0
    let hasRef = false

    const activeFaces = []
    const rawWeights = {}

    for (let i = 0; i < candidates.length; i++) {
      const { index, matrix } = candidates[i]
      const centerMat = this.resolveCenterPose(index, matrix, this._scratchCenter)
      if (!centerMat) continue

      centerMat.decompose(this._candPos, this._candQuat, this._candScale)
      const w = candidates.length === 1 ? 1.0 : this._computeFaceWeight(matrix)

      activeFaces.push(index)
      rawWeights[index] = w
      wSum += w

      px += this._candPos.x * w
      py += this._candPos.y * w
      pz += this._candPos.z * w
      sx += this._candScale.x * w
      sy += this._candScale.y * w
      sz += this._candScale.z * w

      // Align quaternion hemisphere so antipodal q and -q never cancel out
      if (!hasRef) {
        this._refQuat.copy(this._candQuat)
        hasRef = true
      }
      const sign = this._candQuat.dot(this._refQuat) < 0 ? -1 : 1
      qx += this._candQuat.x * sign * w
      qy += this._candQuat.y * sign * w
      qz += this._candQuat.z * sign * w
      qw += this._candQuat.w * sign * w
    }

    if (wSum <= 0 || !hasRef) return false

    const invW = 1 / wSum
    out.pos.set(px * invW, py * invW, pz * invW)
    out.scale.set(sx * invW, sy * invW, sz * invW)
    out.quat.set(qx, qy, qz, qw).normalize()

    // Normalize weights for telemetry inspection
    const normWeights = {}
    for (const id of activeFaces) {
      normWeights[id] = +(rawWeights[id] * invW).toFixed(3)
    }

    // Measure hand-off discontinuity whenever the set of visible faces changes
    const faceKey = activeFaces.slice().sort((a, b) => a - b).join(',')
    if (this._hasPrev && this._prevFaceKey && faceKey !== this._prevFaceKey) {
      this.stats.lastHandoffJumpPos = this._prevPos.distanceTo(out.pos)
      this.stats.lastHandoffJumpDeg = this.THREE.MathUtils.radToDeg(
        this._prevQuat.angleTo(out.quat),
      )
      this.stats.handoffEvents++
    }

    this._prevPos.copy(out.pos)
    this._prevQuat.copy(out.quat)
    this._hasPrev = true
    this._prevFaceKey = faceKey

    this.stats.activeFaces = activeFaces
    this.stats.weights = normWeights
    this.stats.fusedCount = activeFaces.length
    return true
  }

  resetHistory() {
    this._hasPrev = false
    this._prevFaceKey = ''
  }
}
