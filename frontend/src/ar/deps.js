/**
 * Lazy CDN loader for Three.js + MindAR
 * -------------------------------------
 * Loaded dynamically only when the user opens `/ar` or `/tour`, keeping the
 * landing and collection pages lightweight while sharing the exact same
 * `three@0.160.0` singleton instance with MindAR via `index.html` importmap.
 */

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js'
const GLTF_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js'
const ROOM_ENV_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/environments/RoomEnvironment.js'
const SKELETON_UTILS_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/utils/SkeletonUtils.js'
const MINDAR_URL = 'https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image-three.prod.js'

let cachedArPromise = null
let cachedTourPromise = null

export function loadARDependencies() {
  if (!cachedArPromise) {
    cachedArPromise = Promise.all([
      import(/* @vite-ignore */ THREE_URL),
      import(/* @vite-ignore */ GLTF_URL),
      import(/* @vite-ignore */ ROOM_ENV_URL),
      import(/* @vite-ignore */ MINDAR_URL),
    ]).then(([THREE, { GLTFLoader }, { RoomEnvironment }, { MindARThree }]) => ({
      THREE,
      GLTFLoader,
      RoomEnvironment,
      MindARThree,
    }))
  }
  return cachedArPromise
}

export function loadTourDependencies() {
  if (!cachedTourPromise) {
    cachedTourPromise = Promise.all([
      import(/* @vite-ignore */ THREE_URL),
      import(/* @vite-ignore */ GLTF_URL),
      import(/* @vite-ignore */ ROOM_ENV_URL),
      import(/* @vite-ignore */ SKELETON_UTILS_URL),
    ]).then(([THREE, { GLTFLoader }, { RoomEnvironment }, { clone: skeletonClone }]) => ({
      THREE,
      GLTFLoader,
      RoomEnvironment,
      skeletonClone,
    }))
  }
  return cachedTourPromise
}
