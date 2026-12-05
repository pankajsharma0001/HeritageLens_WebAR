/**
 * HeritageLens — 3D Interactive Architectural Hotspots on Krishna Mandir
 * ======================================================================
 * Places clickable, subtly pulsing golden 3D markers directly onto Krishna
 * Mandir's iconic architectural features. Clicking any hotspot (or asking Pari
 * to show a feature) highlights it in 3D and dispatches Pari to fly straight
 * up beside that landmark and narrate its history.
 */

import { loadTourDependencies } from '@/ar/deps'
import { assetUrl } from '@/utils/assetUrl'

const { THREE } = await loadTourDependencies()

/**
 * Normalized coordinates relative to `templeHeight` (default 12m), so hotspots
 * scale accurately if `TOUR_CONFIG.scene.templeHeight` changes.
 */
export const HOTSPOT_PHOTOS = {
  garuda: assetUrl('/assets/photos/krishna-mandir/hotspot-garuda.jpg'),
  shrine: assetUrl('/assets/photos/krishna-mandir/hotspot-shrine.jpg'),
  mahabharata: assetUrl('/assets/photos/krishna-mandir/hotspot-mahabharata.jpg'),
  ramayana: assetUrl('/assets/photos/krishna-mandir/hotspot-ramayana.jpg'),
  pinnacles: assetUrl('/assets/photos/krishna-mandir/hotspot-pinnacles.jpg'),
}

export const KRISHNA_HOTSPOTS = [
  {
    id: 'garuda',
    query: 'Tell me about the Garuda pillar',
    photo: HOTSPOT_PHOTOS.garuda,
    pos: [0.0, 0.28, 0.50],
    pariHover: [0.14, 0.30, 0.62],
  },
  {
    id: 'shrine',
    query: 'What is inside the three floors?',
    photo: HOTSPOT_PHOTOS.shrine,
    pos: [0.0, 0.27, 0.30],
    pariHover: [0.16, 0.28, 0.44],
  },
  {
    id: 'mahabharata',
    query: 'Tell me about the stone carvings',
    photo: HOTSPOT_PHOTOS.mahabharata,
    pos: [0.18, 0.38, 0.31],
    pariHover: [0.30, 0.38, 0.44],
  },
  {
    id: 'ramayana',
    query: 'Tell me about the Ramayana frieze',
    photo: HOTSPOT_PHOTOS.ramayana,
    pos: [-0.17, 0.56, 0.27],
    pariHover: [-0.29, 0.54, 0.40],
  },
  {
    id: 'pinnacles',
    query: 'Tell me about the architecture and pinnacles',
    photo: HOTSPOT_PHOTOS.pinnacles,
    pos: [0.0, 0.86, 0.08],
    pariHover: [0.22, 0.78, 0.28],
  },
]

export class TourHotspots {
  constructor(scene, camera, el, templeHeight = 12, { onSelect } = {}) {
    this.scene = scene
    this.camera = camera
    this.el = el
    this.scale = templeHeight
    this._onSelect = onSelect || null

    this.group = new THREE.Group()
    this.group.name = 'KrishnaHotspots'
    this.items = []
    this._hitMeshes = []
    this._activeId = null
    this._activeTimer = 0
    this._raycaster = new THREE.Raycaster()
    this._ndc = new THREE.Vector2()

    this._build()
    this._bindTap()
  }

  _build() {
    const outerGeo = new THREE.RingGeometry(0.18, 0.26, 24)
    const dotGeo = new THREE.CircleGeometry(0.09, 16)
    const hitGeo = new THREE.SphereGeometry(0.45, 8, 6)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false })

    this._sharedGeos = [outerGeo, dotGeo, hitGeo]
    this._hitMat = hitMat

    for (const def of KRISHNA_HOTSPOTS) {
      const node = new THREE.Group()
      const wx = def.pos[0] * this.scale
      const wy = def.pos[1] * this.scale
      const wz = def.pos[2] * this.scale
      node.position.set(wx, wy, wz)

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffd98a,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
      const dotMat = new THREE.MeshBasicMaterial({
        color: 0xfff3d1,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })

      const ring = new THREE.Mesh(outerGeo, ringMat)
      const dot = new THREE.Mesh(dotGeo, dotMat)
      const hit = new THREE.Mesh(hitGeo, hitMat)
      hit.userData.hotspotId = def.id

      ring.renderOrder = 6
      dot.renderOrder = 7
      node.add(ring, dot, hit)
      this.group.add(node)

      const hoverPos = new THREE.Vector3(
        def.pariHover[0] * this.scale,
        def.pariHover[1] * this.scale,
        def.pariHover[2] * this.scale,
      )
      const worldPos = new THREE.Vector3(wx, wy, wz)

      this.items.push({
        ...def,
        node,
        ring,
        dot,
        ringMat,
        dotMat,
        worldPos,
        hoverPos,
      })
      this._hitMeshes.push(hit)
    }

    this.scene.add(this.group)
  }

  _bindTap() {
    let downX = 0, downY = 0, downT = 0
    const down = (e) => { downX = e.clientX; downY = e.clientY; downT = performance.now() }
    const up = (e) => {
      if (!this.group.visible || !this._hitMeshes.length) return
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10 || performance.now() - downT >= 400) return
      const rect = this.el.getBoundingClientRect()
      this._ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      this._ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      this._raycaster.setFromCamera(this._ndc, this.camera)
      const hit = this._raycaster.intersectObjects(this._hitMeshes, false)[0]
      if (hit?.object?.userData?.hotspotId) {
        const item = this.focus(hit.object.userData.hotspotId)
        if (item) this._onSelect?.(item)
      }
    }
    this.el.addEventListener('pointerdown', down)
    this.el.addEventListener('pointerup', up)
    this._teardownTap = () => {
      this.el.removeEventListener('pointerdown', down)
      this.el.removeEventListener('pointerup', up)
    }
  }

  /** Highlight a specific hotspot by id and return its world positions for Pari. */
  focus(id) {
    const item = this.items.find((it) => it.id === id) || null
    if (item) {
      this._activeId = item.id
      this._activeTimer = 7.5
    }
    return item
  }

  update(dt, t) {
    if (!this.group.visible) return
    if (this._activeTimer > 0) {
      this._activeTimer = Math.max(0, this._activeTimer - dt)
      if (this._activeTimer === 0) this._activeId = null
    }

    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i]
      // Billboard cleanly toward camera
      it.node.quaternion.copy(this.camera.quaternion)
      const active = it.id === this._activeId
      const pulse = active
        ? 1.45 + 0.25 * Math.sin(t * 7.5)
        : 0.92 + 0.14 * Math.sin(t * 2.6 + i * 1.1)
      it.ring.scale.setScalar(pulse)
      it.ringMat.opacity = active ? 0.96 : 0.48
      it.dotMat.opacity = active ? 1.0 : 0.72
    }
  }

  setVisible(v) {
    this.group.visible = v
  }

  dispose() {
    this._teardownTap && this._teardownTap()
    this.scene.remove(this.group)
    this._sharedGeos.forEach((g) => g.dispose())
    this._hitMat.dispose()
    this.items.forEach((it) => {
      it.ringMat.dispose()
      it.dotMat.dispose()
    })
    this.items = []
    this._hitMeshes = []
  }
}
