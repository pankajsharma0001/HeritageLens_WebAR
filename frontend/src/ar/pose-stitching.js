/**
 * Multi-marker pose stitching
 * ---------------------------
 * Inverts per-marker offsets so any visible face resolves to the same shared
 * object-centre pose: C = A_i * O_i^-1.
 */
export class PoseStitcher {
  constructor(THREE, markerConfigs = [], useOffsets = true) {
    this.THREE = THREE
    this._inverseOffsets = new Map()

    for (const m of markerConfigs) {
      const inverse = useOffsets
        ? new THREE.Matrix4().copy(this._composeOffsetMatrix(m.offset)).invert()
        : new THREE.Matrix4()
      this._inverseOffsets.set(m.index, inverse)
    }

    this._scratchCenter = new THREE.Matrix4()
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

  resolveCenterPose(markerIndex, markerMatrix, out = this._scratchCenter) {
    const inverseOffset = this._inverseOffsets.get(markerIndex)
    if (!inverseOffset) return null
    return out.multiplyMatrices(markerMatrix, inverseOffset)
  }
}
