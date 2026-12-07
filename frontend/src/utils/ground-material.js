/**
 * createGroundMaterial — Photorealistic 1024px PBR Newari Courtyard + Live Rain Wetness
 * ------------------------------------------------------------------------------------
 * Used by BOTH WebAR (`ARController`) and Virtual Tour (`TourEnvironment`) so
 * the Patan Durbar Square courtyard looks weathered, tactile, and responsive to live weather:
 *   • Albedo: hand-fired Patan telia/terracotta bricks with running-bond variation,
 *     beveled wear, kiln scorch blotches, lime-sand mortar joints, and stone pitting.
 *   • NormalMap + RoughnessMap (mid/high tiers): raking sunlight highlights brick bevels,
 *     recessed mortar grooves, foot-worn sheen, and puddle basins.
 *   • Rain Wetness & Ripple Shader (`mat.userData.wetUniforms`, mid/high tiers):
 *     smoothly darkens wet stone, turns puddle basins mirror-glossy, and animates
 *     concentric expanding raindrop ripples when live rain/thunderstorms fall.
 */
export function createGroundMaterial(
  THREE,
  {
    tileSize = 2.4,
    radius,
    size,
    seed = 11,
    fog = true,
    lowTier = false,
  } = {},
) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;

  const w = lowTier ? 512 : 1024;
  const h = w;
  const scale = w / 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const x = albedoCanvas.getContext('2d', { willReadFrequently: !lowTier });

  // Mortar base: dusty warm lime-sandstone
  x.fillStyle = '#73584b';
  x.fillRect(0, 0, w, h);

  // Heightmap canvas synced with bricks & bevels for exact Sobel normal & roughness
  let hCtx = null;
  if (!lowTier) {
    const hCanvas = document.createElement('canvas');
    hCanvas.width = w;
    hCanvas.height = h;
    hCtx = hCanvas.getContext('2d', { willReadFrequently: true });
    hCtx.fillStyle = '#282828'; // deeply recessed mortar
    hCtx.fillRect(0, 0, w, h);
  }

  const rows = 16;
  const cols = 8;
  const rowH = h / rows;
  const colW = w / cols;
  const gap = 3 * scale;

  for (let r = 0; r < rows; r++) {
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + (r % 2) * (colW * 0.5) + gap * 0.5;
      const by = r * rowH + gap * 0.5;
      const bw = colW - gap;
      const bh = rowH - gap;

      const hue = 9 + rnd() * 14;
      const sat = 24 + rnd() * 26;
      const lit = 33 + rnd() * 17;
      x.fillStyle = `hsl(${hue},${sat}%,${lit}%)`;
      x.fillRect(bx, by, bw, bh);

      // Subtle worn sunlit bevel top/left + darker bottom/right rim inside each brick
      x.fillStyle = `rgba(255,222,192,${0.05 + rnd() * 0.08})`;
      x.fillRect(bx, by, bw, Math.max(1.5, 2.2 * scale));
      x.fillStyle = `rgba(25,14,10,${0.10 + rnd() * 0.12})`;
      x.fillRect(bx, by + bh - Math.max(1.5, 2.2 * scale), bw, Math.max(1.5, 2.2 * scale));

      if (hCtx) {
        const brickH = Math.round(170 + rnd() * 55);
        hCtx.fillStyle = `rgb(${brickH},${brickH},${brickH})`;
        hCtx.fillRect(bx, by, bw, bh);
        // Slightly rounded brick edge depression
        hCtx.strokeStyle = 'rgba(70,70,70,0.65)';
        hCtx.lineWidth = 2 * scale;
        hCtx.strokeRect(bx + scale * 0.5, by + scale * 0.5, bw - scale, bh - scale);
      }
    }
  }

  // Kiln soot, mineral grit, & foot-traffic stone pitting
  const speckCount = lowTier ? 5500 : 18000;
  for (let i = 0; i < speckCount; i++) {
    const px = rnd() * w;
    const py = rnd() * h;
    const sw = (1 + rnd() * 2.5) * scale;
    const dark = rnd() < 0.55;
    x.fillStyle = dark
      ? `rgba(18,10,6,${0.06 + rnd() * 0.18})`
      : `rgba(245,212,180,${0.04 + rnd() * 0.11})`;
    x.fillRect(px, py, sw, sw);

    if (hCtx && rnd() < 0.45) {
      hCtx.fillStyle = dark ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.12)';
      hCtx.fillRect(px, py, sw, sw);
    }
  }

  // Large organic weathering & mossy damp patches across courtyard tiles
  const blotches = lowTier ? 32 : 64;
  for (let i = 0; i < blotches; i++) {
    const px = rnd() * w;
    const py = rnd() * h;
    const rad = (35 + rnd() * 105) * scale;
    const g = x.createRadialGradient(px, py, 0, px, py, rad);
    const rChoice = rnd();
    if (rChoice < 0.45) {
      g.addColorStop(0, 'rgba(22,12,8,0.22)');
    } else if (rChoice < 0.85) {
      g.addColorStop(0, 'rgba(248,224,195,0.13)');
    } else {
      // Subtle courtyard moss tint near damp joints
      g.addColorStop(0, 'rgba(54,68,40,0.12)');
    }
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.fillRect(px - rad, py - rad, 2 * rad, 2 * rad);
  }

  const planeSpan = size != null ? size : (radius != null ? radius * 2 : 520);
  const repeatCount = planeSpan / Math.max(tileSize, 1e-3);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatCount, repeatCount);
  map.anisotropy = lowTier ? 1 : 8;
  map.colorSpace = THREE.SRGBColorSpace;

  if (lowTier || !hCtx) {
    return new THREE.MeshLambertMaterial({ map, fog });
  }

  // Build crisp 1024x1024 Normal + Roughness maps from height canvas
  const hData = hCtx.getImageData(0, 0, w, h).data;
  const normCanvas = document.createElement('canvas');
  normCanvas.width = w;
  normCanvas.height = h;
  const nCtx = normCanvas.getContext('2d');
  const nImg = nCtx.createImageData(w, h);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(w, h);

  const strength = 2.45;
  for (let py = 0; py < h; py++) {
    const ym = (py - 1 + h) % h;
    const yp = (py + 1) % h;
    for (let px = 0; px < w; px++) {
      const xm = (px - 1 + w) % w;
      const xp = (px + 1) % w;

      const tl = hData[(ym * w + xm) * 4] / 255;
      const tc = hData[(ym * w + px) * 4] / 255;
      const tr = hData[(ym * w + xp) * 4] / 255;
      const ml = hData[(py * w + xm) * 4] / 255;
      const mr = hData[(py * w + xp) * 4] / 255;
      const bl = hData[(yp * w + xm) * 4] / 255;
      const bc = hData[(yp * w + px) * 4] / 255;
      const br = hData[(yp * w + xp) * 4] / 255;

      const dX = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dY = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen; ny *= invLen; nz *= invLen;

      const idx = (py * w + px) * 4;
      nImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;

      const centerH = hData[idx] / 255;
      // Mortar recesses stay matte (0.96); worn brick tops catch warm sheen (~0.62)
      const rByte = Math.round((0.96 - centerH * 0.34) * 255);
      rImg.data[idx] = rByte;
      rImg.data[idx + 1] = rByte;
      rImg.data[idx + 2] = rByte;
      rImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  for (const t of [normalMap, roughnessMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatCount, repeatCount);
    t.anisotropy = 8;
  }

  const wetUniforms = {
    uWetness: { value: 0.0 },
    uTime: { value: 0.0 },
    uRainStrength: { value: 0.0 },
  };

  const mat = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap,
    roughness: 0.92,
    metalness: 0.04,
    envMapIntensity: 0.95,
    fog,
  });
  mat.userData.wetUniforms = wetUniforms;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWetness = wetUniforms.uWetness;
    shader.uniforms.uTime = wetUniforms.uTime;
    shader.uniforms.uRainStrength = wetUniforms.uRainStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vWorldGround;',
      )
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvWorldGround = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldGround;
        uniform float uWetness;
        uniform float uTime;
        uniform float uRainStrength;

        float hlHash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float hlNoise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hlHash21(i), hlHash21(i + vec2(1.0, 0.0)), f.x),
            mix(hlHash21(i + vec2(0.0, 1.0)), hlHash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float hlPuddleMask(vec2 wp) {
          float n = hlNoise2(wp * 0.17) * 0.65 + hlNoise2(wp * 0.43 + 7.1) * 0.35;
          return smoothstep(0.37, 0.56, n);
        }
        vec2 hlRippleSlope(vec2 wp, float t) {
          vec2 acc = vec2(0.0);
          for (int k = 0; k < 2; k++) {
            vec2 g = wp * (1.8 + float(k) * 1.1) + float(k) * 13.7;
            vec2 id = floor(g);
            vec2 uv = fract(g) - 0.5;
            float seed = hlHash21(id + float(k) * 31.0);
            float phase = fract(t * (1.25 + seed * 0.5) + seed);
            vec2 center = (vec2(hlHash21(id + 3.1), hlHash21(id + 8.7)) - 0.5) * 0.65;
            vec2 d = uv - center;
            float r = length(d) + 1e-4;
            float ring = sin((r - phase * 0.48) * 34.0) * exp(-abs(r - phase * 0.48) * 16.0);
            float env = (1.0 - phase) * smoothstep(0.0, 0.12, phase);
            acc += (d / r) * ring * env;
          }
          return acc;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float hlWet = clamp(uWetness, 0.0, 1.0);
        float hlPuddle = hlWet * hlPuddleMask(vWorldGround.xz);
        // Wet terracotta deepens in value; shallow standing puddles reflect cool sky tint
        diffuseColor.rgb *= mix(1.0, mix(0.64, 0.42, hlPuddle), hlWet);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.54, 0.68), hlPuddle * 0.34);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, mix(0.24, 0.04, hlPuddle), hlWet);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (hlWet > 0.05) {
          vec3 upView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          vec2 rSlope = uRainStrength > 0.02
            ? hlRippleSlope(vWorldGround.xz, uTime) * (0.46 * hlPuddle * uRainStrength)
            : vec2(0.0);
          vec3 slopeView = (viewMatrix * vec4(rSlope.x, 0.0, rSlope.y, 0.0)).xyz;
          // Standing puddles flatten brick bump toward calm water surface + animated ripples
          normal = normalize(mix(normal, upView, hlPuddle * 0.78) + slopeView);
        }`,
      );
  };

  return mat;
}
