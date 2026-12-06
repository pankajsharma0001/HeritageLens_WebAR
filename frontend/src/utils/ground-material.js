/**
 * createGroundMaterial — Shared procedural Newari brick-paving ground shader
 * ---------------------------------------------------------------------------
 * Used by BOTH WebAR (`ARController`) and Virtual Tour (`TourEnvironment`) so
 * the plaza floor looks identical across both experiences.
 */
export function createGroundMaterial(
  THREE,
  {
    tileSize = 2.2,   // world units covered by one 512px texture tile
    radius,           // CircleGeometry radius (used to derive span if size omitted)
    size,             // width/depth of the ground plane this material is used on
    seed = 11,
    fog = true,
  } = {},
) {
  // seeded random so the pattern is identical on every load
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const x = canvas.getContext('2d');
  const w = 512, h = 512;

  // pale dusty joints
  x.fillStyle = '#8a6a5e';
  x.fillRect(0, 0, w, h);

  // running-bond red brick pavers, long and flat (about 2:1), each with its own tone
  for (let r = 0; r < h / 32; r++) {
    for (let c = -1; c < w / 64 + 1; c++) {
      x.fillStyle = `hsl(${6 + rnd() * 14},${18 + rnd() * 30}%,${40 + rnd() * 20}%)`;
      x.fillRect(c * 64 + (r % 2) * 32 + 2, r * 32 + 2, 60, 28);
    }
  }

  // fine grain
  for (let i = 0; i < 6000; i++) {
    x.fillStyle = rnd() < 0.5
      ? 'rgba(0,0,0,' + rnd() * 0.2 + ')'
      : 'rgba(255,225,190,' + rnd() * 0.12 + ')';
    x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
  }

  // large soft dark and light blotches (weathering)
  for (let i = 0; i < 40; i++) {
    const px = rnd() * w, py = rnd() * h, r = 40 + rnd() * 110;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, rnd() < 0.5 ? 'rgba(20,10,5,.22)' : 'rgba(255,235,210,.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.fillRect(px - r, py - r, 2 * r, 2 * r);
  }

  const planeSpan = size != null ? size : (radius != null ? radius * 2 : 520);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(planeSpan / Math.max(tileSize, 1e-3), planeSpan / Math.max(tileSize, 1e-3));
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;

  return new THREE.MeshStandardMaterial({ map, roughness: 1, fog });
}