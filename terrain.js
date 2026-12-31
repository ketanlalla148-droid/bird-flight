// The endless landscape: hills, mountains and lakes. Lake level is y = 0.
(() => {
  // ---------- noise: smooth random hills, always the same for the same x, z ----------
  const perm = new Uint8Array(512);
  {
    let seed = 20261;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  }
  const GX = [1, -1, 0, 0, 0.707, -0.707, 0.707, -0.707];
  const GY = [0, 0, 1, -1, 0.707, 0.707, -0.707, -0.707];

  // Perlin noise, roughly -1..1
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = perm[perm[X] + Y] & 7, b = perm[perm[X + 1] + Y] & 7;
    const c = perm[perm[X] + Y + 1] & 7, d = perm[perm[X + 1] + Y + 1] & 7;
    const n00 = GX[a] * xf + GY[a] * yf;
    const n10 = GX[b] * (xf - 1) + GY[b] * yf;
    const n01 = GX[c] * xf + GY[c] * (yf - 1);
    const n11 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
    const top = n00 + u * (n10 - n00);
    return 1.5 * (top + v * (n01 + u * (n11 - n01) - top));
  }

  function fbm(x, y, octaves) {
    let sum = 0, amp = 0.5;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise(x, y);
      x = x * 2.03 + 17.1; y = y * 2.03 - 9.7;
      amp *= 0.5;
    }
    return sum;
  }

  // Mountain ridges. Each finer layer is held back where the slope is already steep, which leaves
  // sharp crests, smooth gullies and calmer valley floors, much like real erosion does.
  function ridges(x, y, octaves) {
    let sum = 0, amp = 0.5, sx = 0, sy = 0;
    const e = 0.02;
    for (let i = 0; i < octaves; i++) {
      const n = noise(x, y);
      const gx = (noise(x + e, y) - n) / e, gy = (noise(x, y + e) - n) / e;
      const round = Math.sqrt(n * n + 0.004), r = 1 - round;
      const s = -n / round;
      sum += amp * r * r / (1 + (sx * sx + sy * sy) * 0.35);
      sx += gx * s * amp; sy += gy * s * amp;
      const t = x * 1.62 - y * 1.24 + 5.3;       // turn each layer, so no grid shows
      y = x * 1.24 + y * 1.62 - 11.9; x = t;
      amp *= 0.44;
    }
    return sum;
  }

  const smooth = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  Game.noise = noise;
  Game.smooth = smooth;

  // ---------- the shape of the world ----------
  // Rivers wind along the zero-lines of a slow noise. Returns metres to the middle of the closest river,
  // negative on one side of it and positive on the other. All rivers lie at lake level, so they join the lakes.
  const riverNoise = (x, z) => noise(x * 0.00046 + 31.7, z * 0.00046 - 18.2) + 0.16 * noise(x * 0.0021 - 4.1, z * 0.0021 + 9.3);
  Game.riverAt = (x, z) => {
    const n = riverNoise(x, z);
    if (n > 0.35 || n < -0.35) return n * 1500;
    const gx = (riverNoise(x + 9, z) - n) / 9, gz = (riverNoise(x, z + 9) - n) / 9;
    return n / Math.max(0.00022, Math.hypot(gx, gz));
  };
  // half the width of the water, and how open the valley is (0 = tight gorge, about 1 = wide meadows)
  Game.riverWidth = (x, z) => Math.max(11, 16 + 6 * noise(x * 0.004, z * 0.004 + 50) + 4.5 * noise(x * 0.021, z * 0.021 - 9));
  Game.riverOpen = (x, z) => noise(x * 0.0011 - 70, z * 0.0011 + 8);
  function carveRiver(x, z, h) {
    const d = Math.abs(Game.riverAt(x, z));
    if (d > 520) return h;
    const w = Game.riverWidth(x, z);
    if (d < w) return Math.min(h, -3.4 * (1 - (d / w) ** 2));
    // open meadows along some stretches, tight gorges along others; high land needs a wider valley
    const open = smooth(-0.35, 0.35, Game.riverOpen(x, z)), wide = 26 + 190 * open * open + Math.max(0, h) * (0.32 + 0.35 * open);
    const bank = 0.7 * smooth(0, 5, d - w) + (d - w) * 0.05;
    return h < bank ? h : bank + (h - bank) * smooth(3, wide, d - w);
  }

  // The bare hills. heightAt adds the cliffs and rock walls of special places (landmarks.js).
  Game.baseHeight = (x, z) => Game.cityGround(x, z, Game.wildHeight(x, z));
  Game.wildHeight = (x, z) => {
    // bend the map a little, so nothing runs in straight lines
    const wx = x + 110 * noise(x * 0.0015 + 9.2, z * 0.0015), wz = z + 110 * noise(x * 0.0015, z * 0.0015 - 4.4);
    const broad = fbm(wx * 0.00062 + 3.7, wz * 0.00062 - 8.1, 3);
    const mountain = smooth(0.0, 0.46, noise(x * 0.00036 - 21.3, z * 0.00036 + 5.9) + broad * 0.35);
    let h = 17 + broad * 105 + fbm(wx * 0.0036, wz * 0.0036, 5) * 40;
    if (h < 0) h = Math.max(h * 0.8, -40);                  // lake beds
    else h = h * (0.35 + 0.65 * smooth(0, 26, h)) + 1.1 * smooth(0, 1.6, h);     // a small bank, then gentle shores
    // knolls, dips and little terraces, so open land never looks like a smooth sheet
    const inland = smooth(2.5, 16, h);
    if (inland > 0) {
      const rib = 1 - Math.abs(noise(wx * 0.0125 + 31, wz * 0.0125 - 12)) * 2;
      h += inland * (5.0 * noise(x * 0.0165 - 3, z * 0.0165 + 14) + 2.0 * noise(x * 0.043 + 8, z * 0.043) + 4.5 * Math.max(0, rib) ** 3 * smooth(-0.1, 0.35, noise(x * 0.0024 + 15, z * 0.0024)));
    }
    if (mountain > 0) {
      const r = ridges(wx * 0.00092 + 1.3, wz * 0.00092 + 7.7, 7);
      // some ranges are much taller and more jagged than others
      const wild = smooth(-0.1, 0.45, noise(x * 0.00052 + 77, z * 0.00052 - 3));
      h += mountain * (12 + (700 + 330 * wild) * Math.pow(r, 1.9 + 0.35 * wild));
    }
    return carveRiver(x, z, h);
  };
  // carve = false leaves tunnels filled in, for distant ground too coarse to show them
  Game.heightAt = (x, z, carve = true) => {
    const h = Game.baseHeight(x, z), site = Game.siteAt(x, z);
    return Game.roadGround(x, z, site && site.sculpt ? site.sculpt(x, z, h, carve) : h);      // roads.js levels the ground for its roads
  };

  // How steeply the skyline rises as seen from a spot, towards sunset [0] and towards sunrise [1].
  // The sun travels between those two sides, so mountain shadows can be worked out for any hour.
  const WEST = Game.west;
  Game.horizonAt = (x, z, height, out) => {
    let west = 0, east = 0;
    for (let d = 45; d < 3000; d *= 1.42) {
      west = Math.max(west, (Game.heightAt(x + WEST.x * d, z + WEST.z * d) - height - 3) / d);
      east = Math.max(east, (Game.heightAt(x - WEST.x * d, z - WEST.z * d) - height - 3) / d);
    }
    out[0] = Math.min(1, west / 1.5); out[1] = Math.min(1, east / 1.5);
    return out;
  };
  // How much of the sun or moon reaches a spot right now: 1 = all, 0 = mountain shadow.
  Game.sunAt = (x, z, height) => {
    const s = Game.sunDirection, flat = Math.max(0.02, Math.hypot(s.x, s.z)), dx = s.x / flat, dz = s.z / flat, rise = s.y / flat;
    let light = 1;
    for (let d = 45; d < 3000 && light > 0; d *= 1.42) {
      const gap = height + 3 + d * rise - Game.heightAt(x + dx * d, z + dz * d);
      light = Math.min(light, smooth(-0.02, 0.06, gap / d));
    }
    return light;
  };

  // ---------- ground material: colours chosen per pixel from height, steepness and shelter ----------
  const MORPH_GLSL = `
    attribute vec4 info;        // height on the coarser grid, forest, road (metres from its middle), hollow
    attribute vec2 skyline;     // how high the hills stand towards sunset and sunrise
    attribute vec3 coarseNormal;
    uniform vec3 eye;
    uniform float range;
    // Far from the bird, slide smoothly onto the coarser grid, so detail never pops.
    float morphAmount(vec2 xz) { return smoothstep(range * 0.72, range * 0.96, distance(xz, eye.xz)); }`;
  Game.glsl.morph = MORPH_GLSL;

  function createGroundMaterial(range) {
    const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { eye: Game.shared.eye, range: { value: range } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          ${MORPH_GLSL}
          varying vec3 vGround, vUpNormal, vInfo; varying vec2 vSkyline;`)
        .replace('#include <beginnormal_vertex>', `
          vec3 tilePoint = (modelMatrix * vec4(position, 1.0)).xyz;
          float morph = morphAmount(tilePoint.xz);
          vec3 objectNormal = normalize(mix(normal, coarseNormal, morph));`)
        .replace('#include <begin_vertex>', `
          vec3 transformed = vec3(position.x, mix(position.y, info.x, morph), position.z);
          vGround = vec3(tilePoint.x, transformed.y, tilePoint.z);
          vUpNormal = objectNormal;
          vInfo = info.yzw; vSkyline = skyline;`);
      Game.withSunlight(shader);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vGround, vUpNormal, vInfo; varying vec2 vSkyline;
          ${Game.glsl.textures}
          vec3 groundNormal;`)
        .replace('#include <color_fragment>', `
          vec3 up = normalize(vUpNormal);
          vec3 P = vGround;
          float h = P.y, away = length(P - cameraPosition);
          float slope = 1.0 - up.y;
          float hollow = vInfo.z;                              // + in gullies, - on ridges

          // several sizes of variation; two turned copies hide the repeats
          mat2 turn = mat2(0.80, 0.60, -0.60, 0.80);
          vec4 vHuge = texture2D(tValue, P.xz * 0.00061);
          vec4 vBig = texture2D(tValue, turn * P.xz * 0.0047);
          vec4 vMid = texture2D(tValue, P.xz * 0.029);
          vec4 vNear = texture2D(tValue, turn * P.xz * 0.21);
          float mixed = vBig.r * 0.45 + vMid.r * 0.35 + vNear.r * 0.20;

          // --- what grows or lies here ---
          float dry = smoothstep(0.30, 0.72, vHuge.r * 0.5 + vBig.r * 0.5 - hollow * 0.22 + h * 0.0006);
          vec3 grass = mix(vec3(0.062, 0.100, 0.022), vec3(0.265, 0.200, 0.062), dry);
          grass *= 0.62 + 0.76 * (vNear.b * 0.5 + vMid.b * 0.5);
          // darker lush hollows, paler wind-swept knolls, drifts of flowers and heather
          grass *= 1.0 - 0.34 * clamp(hollow * 1.6, -0.75, 1.0);
          grass = mix(grass, vec3(0.040, 0.085, 0.022), smoothstep(0.52, 0.72, vBig.b * 0.4 + vMid.r * 0.6) * 0.55);
          grass = mix(grass, vec3(0.205, 0.090, 0.115), smoothstep(0.60, 0.74, vHuge.b * 0.35 + vBig.r * 0.65) * smoothstep(0.42, 0.66, vMid.b) * 0.50);
          grass = mix(grass, vec3(0.105, 0.075, 0.042), smoothstep(0.60, 0.80, vMid.r + (vNear.r - 0.5) * 0.5) * 0.55);   // bare earth
          vec3 floorColor = mix(vec3(0.074, 0.084, 0.034), vec3(0.200, 0.128, 0.056), vNear.r * 0.6 + vMid.r * 0.4);
          // beyond the last drawn tree, forests are a dark rough carpet
          vec3 canopy = mix(vec3(0.012, 0.024, 0.012), vec3(0.045, 0.064, 0.026), vMid.b * 0.5 + vBig.b * 0.5);
          floorColor = mix(floorColor, canopy, smoothstep(700.0, 2400.0, away));

          // rock, seen from the side on cliffs so it never smears
          vec3 side = pow(abs(up), vec3(3.0)); side /= side.x + side.y + side.z;
          vec2 pX = P.zy * vec2(1.9, 0.55) + vBig.r * 14.0, pZ = P.xy * vec2(1.9, 0.55) + vBig.r * 14.0;      // weathered downwards
          vec4 rX = mix(texture2D(tValue, pX * 0.0127), texture2D(tValue, turn * pX * 0.0041), 0.5), rZ = mix(texture2D(tValue, pZ * 0.0127), texture2D(tValue, turn * pZ * 0.0041), 0.5);
          vec4 rX2 = texture2D(tValue, P.zy * 0.083), rZ2 = texture2D(tValue, P.xy * 0.083);
          vec4 rockBig = rX * side.x + rZ * side.z + vMid * side.y;
          vec4 rockSmall = rX2 * side.x + rZ2 * side.z + vNear * side.y;
          rockSmall = mix(rockSmall, vec4(0.5), smoothstep(90.0, 420.0, away));      // its repeats would show from afar
          float layersY = P.y * 0.055 + vBig.r * 5.0 + dot(P.xz, vec2(0.006, -0.004));
          float strata = texture2D(tValue, vec2(P.x + P.z, 0.0) * 0.0006 + vec2(0.37, layersY * 0.045)).a;
          float rockTone = rockBig.r * 0.34 + rockSmall.r * 0.30 + strata * 0.36;
          vec3 rock = mix(vec3(0.115, 0.104, 0.094), vec3(0.345, 0.295, 0.240), smoothstep(0.22, 0.78, rockTone));
          rock *= 1.0 - 0.55 * smoothstep(0.72, 0.97, rockBig.g) - 0.35 * smoothstep(0.75, 0.97, rockSmall.g);   // cracks
          rock = mix(rock, rock * vec3(0.80, 0.90, 0.62), smoothstep(0.5, 0.8, rockSmall.b) * 0.5 * (1.0 - smoothstep(180.0, 320.0, h)));   // lichen
          // long dark gullies running down the face
          float gully = texture2D(tValue, P.zy * vec2(0.0083, 0.0016) + vBig.r * 0.05).g * side.x + texture2D(tValue, P.xy * vec2(0.0083, 0.0016) + vBig.r * 0.05).g * side.z;
          rock *= 1.0 - 0.50 * smoothstep(0.62, 0.86, gully) + 0.22 * (1.0 - smoothstep(0.25, 0.5, gully));
          // broken stones that collect under cliffs
          vec3 scree = mix(vec3(0.15, 0.138, 0.128), vec3(0.34, 0.31, 0.275), vNear.b * 0.6 + vMid.b * 0.4) * (0.82 + 0.3 * vBig.r);

          float forest = smoothstep(0.15, 0.75, vInfo.x + (vMid.r - 0.5) * 0.4);
          vec3 ground = mix(grass, floorColor, forest);
          float alpine = smoothstep(190.0, 330.0, h + (mixed - 0.5) * 190.0);       // plants give up here
          float screeAmount = max(alpine * 0.85, smoothstep(0.19, 0.27, slope + (mixed - 0.5) * 0.16 + hollow * 0.05) * 0.9);
          ground = mix(ground, scree, screeAmount * (1.0 - forest * 0.7));
          float rockAmount = smoothstep(0.25, 0.35, slope + (rockBig.r - 0.5) * 0.17 - hollow * 0.04);
          ground = mix(ground, rock, rockAmount);

          // --- shore: damp dark edge, then a narrow pebble beach ---
          float shore = h + (vMid.r - 0.5) * 1.5 + (vNear.r - 0.5) * 0.5;
          vec3 pebbles = mix(vec3(0.19, 0.155, 0.115), vec3(0.47, 0.39, 0.285), vNear.b * 0.65 + vNear.r * 0.35);
          ground = mix(pebbles, ground, smoothstep(0.45, 1.15, shore + slope * 6.0));
          ground *= mix(0.42, 1.0, smoothstep(0.05, 0.55, h + (vNear.r - 0.5) * 0.3));

          // --- snow: lies in hollows and on ledges; wind and steepness keep ridges and cliffs bare ---
          float snowHeight = smoothstep(225.0, 340.0, h + (mixed - 0.5) * 170.0 + hollow * 75.0);
          float ledges = 1.0 - smoothstep(0.34, 0.52, slope + (rockSmall.r - 0.5) * 0.20 + (rockBig.g - 0.5) * 0.16 - hollow * 0.06);
          float snow = snowHeight * ledges;
          snow = smoothstep(0.30, 0.62, snow + (vNear.r - 0.5) * 0.18);
          ground = mix(ground, vec3(0.80, 0.84, 0.92) * (0.93 + 0.1 * vMid.b), snow);
          // --- roads: worn asphalt, white edge lines, a yellow line in the middle, gravel at the sides ---
          float rd = vInfo.y, onRoad = 0.0;
          if (abs(rd) < 9.0) {
            // the number must rise about 1 per metre; between two different roads it jumps, and that is not a road
            vec2 da = dFdx(P.xz), db = dFdy(P.xz), dr = vec2(dFdx(rd), dFdy(rd)); float det = da.x * db.y - da.y * db.x;
            vec2 rise = abs(det) > 1e-9 ? vec2(dr.x * db.y - dr.y * da.y, dr.y * da.x - dr.x * db.x) / det : vec2(9.0);
            float real = 1.0 - smoothstep(1.7, 2.1, length(rise)), e = abs(rd), w = max(fwidth(rd), 0.02), thin = min(1.0, 0.16 / w);
            onRoad = real * (1.0 - smoothstep(4.2 - w * 0.5, 4.3 + w * 0.5, e + (vNear.r - 0.5) * 0.35));
            vec3 gravel = mix(vec3(0.20, 0.175, 0.14), vec3(0.36, 0.325, 0.27), vNear.b);
            ground = mix(ground, gravel, real * (1.0 - smoothstep(4.9, 6.2, e + (vNear.r - 0.5) * 1.6)) * 0.85);
            vec3 tar = vec3(0.080, 0.078, 0.082) * (0.72 + 0.35 * vNear.b + 0.35 * vMid.r) * (1.0 + 0.16 * smoothstep(0.5, 0.0, abs(e - 1.25)) + 0.16 * smoothstep(0.5, 0.0, abs(e - 2.85)));
            float worn = 0.6 + 0.4 * smoothstep(0.35, 0.6, vNear.r);
            tar = mix(tar, vec3(0.62, 0.61, 0.58), (1.0 - smoothstep(0.07, 0.07 + w, abs(e - 3.78))) * worn * thin);
            tar = mix(tar, vec3(0.66, 0.40, 0.06), (1.0 - smoothstep(0.08, 0.08 + w, e)) * worn * thin);
            ground = mix(ground, tar, onRoad);
          }
          diffuseColor.rgb = ground;

          // --- bumps ---
          float close = 1.0 - smoothstep(120.0, 900.0, away);
          vec4 nMid = texture2D(tSlope, P.xz * 0.029) - 0.5, nNear = texture2D(tSlope, turn * P.xz * 0.21) - 0.5;
          vec4 nBig = texture2D(tSlope, turn * P.xz * 0.0047) - 0.5;
          vec2 b = nBig.rg * 1.0 + nMid.rg * 1.05 + (nNear.rg * turn) * 0.75 * close;
          vec3 bump = vec3(b.x, 0.0, b.y) * mix(1.0, 0.35, snow);
          // carpet of far treetops
          bump += vec3(nMid.b, 0.0, nMid.a) * 2.4 * forest * smoothstep(900.0, 2600.0, away);
          vec4 sX = texture2D(tSlope, pX * 0.0127) - 0.5, sZ = texture2D(tSlope, pZ * 0.0127) - 0.5;
          vec4 sX2 = texture2D(tSlope, P.zy * 0.083) - 0.5, sZ2 = texture2D(tSlope, P.xy * 0.083) - 0.5;
          vec3 rough = side.x * vec3(0.0, sX.a + sX.g, sX.b + sX.r) + side.z * vec3(sZ.b + sZ.r, sZ.a + sZ.g, 0.0)
                     + (side.x * vec3(0.0, sX2.a, sX2.b) + side.z * vec3(sZ2.b, sZ2.a, 0.0)) * 0.8 * (1.0 - smoothstep(90.0, 420.0, away));
          bump += rough * 2.1 * max(rockAmount, screeAmount * 0.4) * (1.0 - snow * 0.75);
          bump *= 1.0 - 0.9 * onRoad;
          groundNormal = normalize(up + bump);

          sunlight = sunOver(vSkyline) * cloudShade(P.xz);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          // crests catch the low light
          ${Game.rimLight(0.55)}`)
        .replace('#include <normal_fragment_maps>', `
          normal = normalize((viewMatrix * vec4(groundNormal, 0.0)).xyz);`)
        .replace('#include <aomap_fragment>', `
          // hollows and forest floors see less of the sky
          reflectedLight.indirectDiffuse *= (1.0 - 0.45 * clamp(hollow, 0.0, 1.0)) * (1.0 - 0.25 * forest * (1.0 - smoothstep(600.0, 1800.0, away)));`);
    };
    return material;
  }

  // ---------- endless tiles: small detailed ones nearby, bigger ones further away ----------
  Game.createTerrain = (scene) => {
    const { tileSize, tileCells: CELLS, detailRange, viewDistance, buildTime } = Game.config.world;
    const ROW = CELLS + 1, LEVELS = 4, HALF = CELLS / 2;
    const levels = Array.from({ length: LEVELS }, (_, i) => ({
      size: tileSize * 2 ** i,
      range: detailRange * 2 ** i,          // tiles of this level are used up to about this far
      material: createGroundMaterial(i === LEVELS - 1 ? 1e9 : detailRange * 2 ** i),
    }));
    const water = Game.createWater(scene, levels);
    const tiles = new Map();
    let queue = [], job = null, frameNumber = 0;

    const index = [];
    for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
      const a = j * ROW + i, b = a + 1, c = a + ROW, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
    const sharedIndex = new THREE.BufferAttribute(new Uint16Array(index), 1);

    // Written as a generator: it stops at every "yield", so one tile can be spread over several frames.
    function* build(level, tx, tz) {
      const { size, material } = levels[level];
      const cell = size / CELLS, x0 = tx * size, z0 = tz * size;
      const EDGE = 2, P = ROW + EDGE * 2;       // extra rings, so slopes match across tile edges
      const H = new Float32Array(P * P);
      // Tunnels are cut out of the two sharpest sizes only. K = the same heights as the next size sees them.
      const K = level === 1 ? new Float32Array(P * P) : H;
      yield* Game.prepareRoads(x0, z0, size);
      let low = Infinity, high = -Infinity;
      for (let j = 0; j < P; j++) {
        for (let i = 0; i < P; i++) {
          const h = H[j * P + i] = Game.heightAt(x0 + (i - EDGE) * cell, z0 + (j - EDGE) * cell, level < 2);
          if (level === 1) K[j * P + i] = Game.heightAt(x0 + (i - EDGE) * cell, z0 + (j - EDGE) * cell, false);
          if (h < low) low = h;
          if (h > high) high = h;
        }
        if (j % 8 === 7) yield;
      }
      // sunlight past the mountains is soft, so every second point is enough
      const R = HALF + 1, sun = new Float32Array(R * R), rise = new Float32Array(R * R), pair = [0, 0];
      for (let j = 0; j < R; j++) {
        for (let i = 0; i < R; i++) {
          Game.horizonAt(x0 + i * 2 * cell, z0 + j * 2 * cell, H[(j * 2 + EDGE) * P + i * 2 + EDGE], pair);
          sun[j * R + i] = pair[0]; rise[j * R + i] = pair[1];
        }
        if (j % 4 === 3) yield;
      }

      const count = ROW * ROW;
      const pos = new Float32Array(count * 3), info = new Float32Array(count * 4), skyline = new Uint8Array(count * 2);
      const nor = new Int16Array(count * 3), nor2 = new Int16Array(count * 3);
      const current = low < 0.5 && level < 3 ? new Float32Array(count * 3) : null, run = [0, 0, 0];      // rivers: which way the water runs
      const n = [0, 0, 0];
      const slopeAt = (c, s, M = H) => {
        const nx = M[c - s] - M[c + s], nz = M[c - P * s] - M[c + P * s], ny = 2 * cell * s;
        const l = 32767 / Math.hypot(nx, ny, nz);
        n[0] = nx * l; n[1] = ny * l; n[2] = nz * l;
      };
      for (let j = 0, k = 0; j < ROW; j++) {
        for (let i = 0; i < ROW; i++, k++) {
          const c = (j + EDGE) * P + i + EDGE, h = H[c];
          pos[k * 3] = i * cell; pos[k * 3 + 1] = h; pos[k * 3 + 2] = j * cell;
          slopeAt(c, 1);
          nor.set(n, k * 3);
          if (current && h < 1.5 && h > -4) current.set(Game.currentAt(x0 + i * cell, z0 + j * cell, run), k * 3);
          const steep = 1 - n[1] / 32767;
          // where this point sits on the next coarser grid: halfway between two of its points
          const oi = i & 1, oj = j & 1;
          const c1 = c - (oi ? 1 : 0) + (oj ? P : 0), c2 = c + (oi ? 1 : 0) - (oj ? P : 0);
          slopeAt(c1, 2, K);
          const ax = n[0], ay = n[1], az = n[2];
          slopeAt(c2, 2, K);
          nor2[k * 3] = (ax + n[0]) / 2; nor2[k * 3 + 1] = (ay + n[1]) / 2; nor2[k * 3 + 2] = (az + n[2]) / 2;
          const si = i >> 1, sj = j >> 1, s1 = (sj + oj) * R + si, s2 = sj * R + si + oi;
          const o = k * 4;
          info[o] = (K[c1] + K[c2]) / 2;
          info[o + 1] = Game.forestAt(x0 + i * cell, z0 + j * cell, h, steep);
          info[o + 2] = Game.roadPaint(x0 + i * cell, z0 + j * cell);
          skyline[k * 2] = (sun[s1] + sun[s2]) * 127.5; skyline[k * 2 + 1] = (rise[s1] + rise[s2]) * 127.5;
          info[o + 3] = Math.max(-1, Math.min(1, ((H[c - 2] + H[c + 2] + H[c - 2 * P] + H[c + 2 * P]) / 4 - h) / (cell * 0.7)));
        }
        if (j % 8 === 7) yield;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
      geometry.setAttribute('coarseNormal', new THREE.BufferAttribute(nor2, 3, true));
      geometry.setAttribute('info', new THREE.BufferAttribute(info, 4));
      geometry.setAttribute('skyline', new THREE.BufferAttribute(skyline, 2, true));
      if (current) geometry.setAttribute('current', new THREE.BufferAttribute(current, 3));
      geometry.setIndex(sharedIndex);
      geometry.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(size / 2, (low + high) / 2, size / 2), Math.hypot(size * 0.71, (high - low) / 2 + 4));

      const ground = new THREE.Mesh(geometry, material);
      ground.receiveShadow = true;
      ground.position.set(x0, 0, z0);
      ground.updateMatrixWorld();
      ground.matrixAutoUpdate = false;
      ground.renderOrder = 1;        // after trees and rocks: hidden ground is then never painted
      const lake = low < 0.5 ? water.addTile(geometry, ground.position, level) : null;
      return { ground, lake, geometry };
    }

    const keyOf = (level, tx, tz) => level + ',' + tx + ',' + tz;
    // distance from the bird to the nearest point of a tile
    function nearest(size, tx, tz, p) {
      const dx = Math.max(tx * size - p.x, 0, p.x - (tx + 1) * size);
      const dz = Math.max(tz * size - p.z, 0, p.z - (tz + 1) * size);
      return Math.hypot(dx, dz);
    }
    function want(level, tx, tz, distance) {
      const key = keyOf(level, tx, tz), tile = tiles.get(key);
      if (tile) { tile.used = frameNumber; return tile.ground ? tile : null; }
      queue.push({ key, level, tx, tz, distance: distance / levels[level].size });
      return null;
    }
    // Show this tile, or its four smaller ones if it is close and they are all ready.
    function visit(level, tx, tz, p) {
      const { size } = levels[level], d = nearest(size, tx, tz, p);
      if (d > viewDistance) return;
      const tile = want(level, tx, tz, d);
      if (level > 0 && d < levels[level - 1].range) {
        const half = size / 2;
        let ready = true;
        for (let k = 0; k < 4; k++) {
          const cx = tx * 2 + (k & 1), cz = tz * 2 + (k >> 1);
          if (!want(level - 1, cx, cz, nearest(half, cx, cz, p))) ready = false;
        }
        if (ready) {
          for (let k = 0; k < 4; k++) visit(level - 1, tx * 2 + (k & 1), tz * 2 + (k >> 1), p);
          return;
        }
      }
      if (tile) tile.shown = frameNumber;
    }
    function finish(item, made) {
      tiles.set(item.key, { ...made, used: frameNumber, shown: 0 });
      made.ground.visible = false;
      scene.add(made.ground);
    }
    function refresh(p) {
      frameNumber++;
      queue.length = 0;
      const top = LEVELS - 1, S = levels[top].size, reach = Math.ceil(viewDistance / S);
      const cx = Math.floor(p.x / S), cz = Math.floor(p.z / S);
      for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) visit(top, cx + i, cz + j, p);
      for (const [key, t] of tiles) {
        const show = t.shown === frameNumber;
        t.ground.visible = show;
        if (t.lake) t.lake.visible = show;
        if (frameNumber - t.used > 240) {
          scene.remove(t.ground);
          if (t.lake) water.removeTile(t.lake);
          t.geometry.dispose();
          tiles.delete(key);
        }
      }
      queue.sort((a, b) => a.distance - b.distance || b.level - a.level);
    }

    return {
      water,
      stats: () => ({ tiles: tiles.size, waiting: queue.length }),
      // everything = true: build all the land at once (when starting somewhere new)
      update(focus, everything) {
        refresh(focus);
        if (everything) {
          job = null;
          while (queue.length) {
            for (const item of queue) {
              const work = build(item.level, item.tx, item.tz);
              let r;
              do r = work.next(); while (!r.done);
              finish(item, r.value);
            }
            refresh(focus);
          }
          return;
        }
        const end = performance.now() + buildTime;
        while (performance.now() < end) {
          if (!job) {
            if (!queue.length) break;
            const item = queue.shift();
            job = { item, work: build(item.level, item.tx, item.tz) };
          }
          const r = job.work.next();
          if (r.done) {
            if (!tiles.has(job.item.key)) finish(job.item, r.value);
            job = null;
          }
        }
      },
    };
  };
})();
