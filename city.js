// The city: a neo-Japanese harbour town. Tiled and concrete blocks stacked with signs, glass towers with lines of light,
// a glowing pagoda tower, cherry trees, lanterns and vending machines.
// This file decides where it lies, what stands where, and how it looks. traffic.js and people.js fill it.
//
// Everything inside uses local metres: u = east-west from the middle, v = north-south.
// Avenues run along v, streets along u, on a regular grid, so drawing, cars and people share one map.
(() => {
  const { smooth } = Game, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const C = {
    HX: 360, HZ: 480, Y: 3,               // half size of the island, and street level
    NX: 5, NZ: 8, PX: 138, PZ: 115.5,      // blocks, and the distance from one avenue (street) to the next
    AR: 8.2, SR: 5.6,                     // half width of the road: avenue, street
    AW: 19, SW: 16,                      // the same with sidewalks
    CURB: 0.15,
    avenue: (i) => -345 + 138 * i, street: (j) => -462 + 115.5 * j,
    // the park replaces these blocks, and the roads between them
    isPark: (i, j) => i >= 2 && i < 4 && j >= 1 && j < 4,
    avenueOpen: (i, j) => j >= 0 && j < 8 && !(i === 3 && j >= 1 && j < 4),        // avenue i, from street j to j + 1
    streetOpen: (j, i) => i >= 0 && i < 5 && !(j >= 2 && j < 4 && i >= 2 && i < 4),  // street j, from avenue i to i + 1
  };
  Game.cityPlan = C;

  const randomFrom = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

  // ---------- where: one city in every very big square of land, on the calmest ground ----------
  const CELL = Game.config.world.citySpacing, cities = new Map();
  let lastKey = null, last = null;
  Game.cityAt = (x, z) => {
    const cx = Math.floor(x / CELL + 0.5), cz = Math.floor(z / CELL + 0.5), key = cx * 1048576 + cz;
    if (key === lastKey) return last;
    let c = cities.get(key);
    if (!c) {
      const random = randomFrom(Math.imul(cx, 7349981) ^ Math.imul(cz, 9176263) ^ 0x51ab);
      let best = null, top = -1e9;
      for (let n = 0; n < 60; n++) {
        const px = Math.round((cx * CELL + (random() - 0.5) * (CELL - 3000)) / 60) * 60, pz = Math.round((cz * CELL + (random() - 0.5) * (CELL - 3000)) / 60) * 60;
        let score = -Math.hypot(px - cx * CELL, pz - cz * CELL) * 0.012;
        for (let k = 0; k < 16; k++) { const a = k * 0.3927, r = k % 2 ? 620 : 950; score -= Math.max(0, Game.wildHeight(px + Math.cos(a) * r, pz + Math.sin(a) * r) - 25); }
        if (score > top) { top = score; best = { x: px, z: pz }; }
      }
      cities.set(key, c = { ...best, key: cx + ',' + cz, seed: random() * 1e9, plan: null });
    }
    lastKey = key; last = c;
    return c;
  };
  // Metres outside the edge of the island (negative = inside)
  Game.cityEdge = (x, z) => { const c = Game.cityAt(x, z); return Math.max(Math.abs(x - c.x) - C.HX, Math.abs(z - c.z) - C.HZ); };
  // Level ground for the city, deep water around it, and then the wild land again
  // In the north the city simply runs on over firm land (its suburbs); on the other sides lies the bay.
  Game.cityGround = (x, z, wild) => {
    const c = Game.cityAt(x, z), side = Math.abs(x - c.x) - C.HX, n = c.z - z - C.HZ, d = Math.max(side, Math.abs(z - c.z) - C.HZ);
    if (d > 640) return wild;
    if (d <= 0) return lerp(C.Y, -7, clamp((Math.max(side, z - c.z - C.HZ) + 7.5) / 7.5, 0, 1));
    const out = Math.max(side, 0), shore = n + (42 * Game.noise(x * 0.006, z * 0.006 + 31) + 14 * Game.noise(x * 0.023, z * 0.023)) * smooth(0, 80, out) - out * 0.10;
    const land = Math.max(smooth(-25, 45, shore), n > 0 ? smooth(9, 0, side) : 0);
    return lerp(lerp(-7, C.Y - 0.02, land), wild, smooth(110 + 150 * land, 520 + 110 * land, Math.hypot(out, Math.max(d === side ? 0 : d, n, 0))));
  };
  // the built-up land north of the city
  Game.suburbAt = (x, z) => { const c = Game.cityAt(x, z), n = c.z - z - C.HZ; return n > 0 && n < 236 && Math.abs(x - c.x) < 292; };
  Game.inPark = (x, z) => {
    const c = Game.cityAt(x, z), u = x - c.x, v = z - c.z;
    // only small clumps of trees, with wide open lawns between them to fly over
    return u > C.avenue(2) + 18 && u < C.avenue(4) - 18 && v > C.street(1) + 16 && v < C.street(4) - 16
      && Math.abs(u - C.avenue(3)) > 16 && [2, 3].every((j) => Math.abs(v - C.street(j)) > 14) && Game.noise(u * 0.02, v * 0.02 + 7) > -0.05;
  };

  // ---------- what stands where ----------
  const BRICK = 0, STONE = 1, GLASS = 2, FLATS = 3;
  function plan(city) {
    if (city.plan) return city.plan;
    const random = randomFrom(city.seed), buildings = [], G = 24, grid = new Map();
    // boxes for collisions, sorted into small squares
    const solid = (u, v, y0, y1, hu, hv) => {
      const b = [u, v, (y0 + y1) / 2, hu, hv, (y1 - y0) / 2], m = 12;
      for (let i = Math.floor((u - hu - m) / G); i <= Math.floor((u + hu + m) / G); i++) for (let j = Math.floor((v - hv - m) / G); j <= Math.floor((v + hv + m) / G); j++) {
        const k = i * 4096 + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(b);
      }
    };
    // how tall the city wants to be here: a high middle and a high southern tip, like Manhattan
    const wish = (u, v) => 20 + 185 * Math.exp(-((u / 215) ** 2) - ((v - 110) / 120) ** 2) + 165 * Math.exp(-(((u - 30) / 225) ** 2) - ((v - 400) / 70) ** 2);
    const STONES = [0xb9b8b6, 0x9fa3a8, 0xd2cfc8, 0x868a92, 0xc3bcb0], BRICKS = [0xd4cec2, 0xb3b2ae, 0x8d9298, 0xc9b9a4, 0x9a7f6e, 0x6e747c, 0xe0dcd2, 0x7b5a4e], FLAT = [0xc9c6be, 0xd9d2c4, 0xa7abb0, 0xb7a896, 0x8f8a92];
    const add = (b) => {
      b.seed = Math.floor(random() * 997); b.tiers = b.tiers || [];
      if (!b.tiers.length) {
        if (b.style === STONE && b.h > 60) {
          let y = 0, w = b.w, d = b.d;
          for (const part of b.h > 110 ? [0.34, 0.60, 0.82, 0.94, 1] : [0.55, 0.82, 1]) { b.tiers.push({ y0: y, y1: b.h * part, w, d }); y = b.h * part; w *= 0.80; d *= 0.80; }
        } else if (b.style === GLASS && b.h > 90 && random() < 0.6) {
          b.tiers.push({ y0: 0, y1: 16 + random() * 8, w: b.w, d: b.d }, { y0: 0, y1: b.h, w: b.w * 0.76, d: b.d * 0.80 });
        } else b.tiers.push({ y0: 0, y1: b.h, w: b.w, d: b.d });
      }
      for (const t of b.tiers) solid(b.u, b.v, C.Y - 1, C.Y + t.y1, t.w / 2, t.d / 2);
      if (b.gable) solid(b.u, b.v, C.Y + b.h, C.Y + b.h + Math.min(b.w, b.d) * 0.17, b.w * 0.45, b.d * 0.36);
      if (b.spire) solid(b.u, b.v, C.Y + b.h, C.Y + b.h + b.spire, 0.8, 0.8);
      buildings.push(b);
    };
    for (let i = 0; i < C.NX; i++) for (let j = 0; j < C.NZ; j++) {
      if (C.isPark(i, j)) continue;
      const u0 = C.avenue(i) + C.AW, u1 = C.avenue(i + 1) - C.AW, v0 = C.street(j) + C.SW, v1 = C.street(j + 1) - C.SW, um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
      const want = wish(um, vm) * (0.68 + random() * 0.7);
      if (i === 2 && j === 5) {          // the light tower: dark glass, narrowing upwards, with a red and white mast
        add({ u: um, v: vm, w: 84, d: 54, h: 268, style: GLASS, color: 0x26303e, spire: 58, neo: 0x2fe6d0, block: [i, j], tiers: [{ y0: 0, y1: 22, w: 84, d: 54 }, { y0: 22, y1: 96, w: 54, d: 44 }, { y0: 96, y1: 176, w: 44, d: 37 }, { y0: 176, y1: 236, w: 34, d: 30 }, { y0: 236, y1: 268, w: 24, d: 22 }] });
        continue;
      }
      if (i === 3 && j === 4) {          // the pagoda tower: seven glass storeys-of-storeys under wide curved eaves
        const tiers = []; for (let k = 0, y = 0; k < 7; k++) { const w = 44 - k * 4.1, y1 = y + (k ? 25 : 32) - k * 0.8; tiers.push({ y0: y, y1, w, d: w }); y = y1; }
        const high = tiers[6].y1; add({ u: um + 18, v: vm, w: 44, d: 44, h: high, style: GLASS, color: 0x3a2430, spire: 34, pagoda: true, block: [i, j], tiers });
        for (const t of tiers) solid(um + 18, vm, C.Y + t.y1 - 0.8, C.Y + t.y1 + 1.6, t.w / 2 + 3.2, t.d / 2 + 3.2);
        add({ u: u0 + 22, v: vm, w: 36, d: 80, h: 46, style: FLATS, color: FLAT[0], block: [i, j] });
        continue;
      }
      const tall = want > 88, mid = want > 46, cols = tall ? (random() < 0.45 ? 1 : 2) : mid ? 3 : 5, rows = tall ? 1 : 2;
      let u = u0;
      const cuts = Array.from({ length: cols }, () => 0.8 + random() * 0.4), sum = cuts.reduce((a, b) => a + b, 0);
      for (const cut of cuts) {
        const w = cut / sum * (u1 - u0);
        for (let r = 0; r < rows; r++) {
          const deep = rows === 1 ? v1 - v0 - 3 : (v1 - v0) / 2 - (mid ? 3 : 5), v = rows === 1 ? vm : r ? v1 - deep / 2 : v0 + deep / 2;
          const h = tall ? want * (0.8 + random() * 0.45) : mid ? want * (0.55 + random() * 0.8) : 13.9 + Math.floor(random() * random() * 11) * 3.2;
          const dice = random(), style = tall ? (dice < 0.62 ? GLASS : STONE) : mid ? (dice < 0.28 ? GLASS : dice < 0.55 ? STONE : FLATS) : BRICK;
          const set = style === STONE ? STONES : style === FLATS ? FLAT : BRICKS;
          add({ u: u + w / 2, v, w: w - (tall ? 5 : mid ? 1.2 : 0.05), d: deep, h, style, front: rows === 1 ? 0 : r ? 1 : -1, block: [i, j],
            color: style === GLASS ? [0x3d5a72, 0x2f4f66, 0x51647a, 0x3a6670, 0x4a4a68][Math.floor(random() * 5)] : set[Math.floor(random() * set.length)] });
        }
        u += w;
      }
    }
    const lamps = [], greens = [];
    // the suburbs: flats next to the city, then lower and lower, ending in tiled houses with gardens
    const TILES = [0x2f3f52, 0x39434a, 0x5a3a34, 0x33504c, 0x4a4650], WALLS = [0xe6ddcc, 0xd8cbb4, 0xcfd3d0, 0xe9e2d6, 0xc7b8a0, 0xb9c3c4];
    for (const [a, b] of [[C.avenue(1) - 80, C.avenue(1) - 12], [C.avenue(1) + 12, C.avenue(2) - 12], [C.avenue(2) + 13, C.avenue(3) - 12], [C.avenue(3) + 12, C.avenue(4) - 12], [C.avenue(4) + 12, C.avenue(4) + 80]]) for (const [n, deep, front, row] of [[31, 30, -1, 0], [79, 13, 1, 1], [106, 13, -1, 1], [143, 10, 1, 2], [169, 10, -1, 2], [206, 10, 1, 3]]) {
      for (let u = a; u < b - 9;) {
        const w = Math.min(b - u, row === 0 ? 22 + random() * 14 : row === 1 ? 12 + random() * 7 : 10 + random() * 3.5), gap = row === 0 ? 5 : row === 1 ? 2.2 : 4 + random() * 5, house = row > 1 || row === 1 && random() < 0.35;
        if (w > 9 && !(row === 3 && random() < 0.3)) add({ u: u + w / 2, v: -C.HZ - n + (house ? (random() - 0.5) * 2 : 0), w, d: deep, style: house ? BRICK : FLATS, front, block: [-1, -1], suburb: true, gable: house,
          h: house ? 7.5 : row === 0 ? 16.7 + Math.floor(random() * 5) * 3.1 : 10.5 + Math.floor(random() * 3) * 3.1, color: WALLS[Math.floor(random() * 6)], roof: TILES[Math.floor(random() * 5)] });
        if (random() < 0.5) greens.push([u + w + gap / 2, -C.HZ - n - front * (deep / 2 + 1.5), 3.6 + random() * 2.6]);
        u += w + gap;
      }
    }
    // lamp posts and street trees: thin solids
    for (let i = 0; i <= C.NX; i++) for (let k = 0; k < 24; k++) for (const s of [1, -1]) {
      const v = C.street(0) + 19.25 + 38.5 * k; if (!C.avenueOpen(i, Math.floor(k / 3))) continue;
      lamps.push([C.avenue(i) + s * (C.AR + 0.7), v, -s, 0]);
      const tu = C.avenue(i) + s * (C.AR + 2.2), tv = v + 11, block = [s > 0 ? i : i - 1, Math.floor(k / 3)];
      if (k % 3 !== 2 && random() < 0.62 && block[0] >= 0 && block[0] < C.NX) greens.push([tu, tv, 5.5 + random() * 2.6]);
    }
    for (let j = 0; j <= C.NZ; j++) for (let k = 0; k < 20; k++) for (const s of [1, -1]) {
      const u = C.avenue(0) + 17.25 + 34.5 * k; if (!C.streetOpen(j, Math.floor(k / 4))) continue;
      lamps.push([u, C.street(j) + s * (C.SR + 0.6), 0, -s]);
      if (k % 4 !== 3 && random() < 0.55) greens.push([u + 11, C.street(j) + s * (C.SR + 2), 4.6 + random() * 2.2]);
    }
    // Lamp posts and street trees are thin and stand close to the walls. The bird passes through them on purpose:
    // snagging on a post you hardly saw is no fun.
    // the big red gate at the foot of the park (its posts are solid, the way through is 15 m wide)
    const gate = { u: C.avenue(3), v: C.street(4) - 22 };
    for (const k of [1, -1]) solid(gate.u + k * 8.6, gate.v, C.Y, C.Y + 17, 0.9, 0.9);
    solid(gate.u, gate.v, C.Y + 16.4, C.Y + 19.4, 12.5, 1.1); solid(gate.u, gate.v, C.Y + 12.6, C.Y + 13.6, 9.6, 0.6);
    return city.plan = { buildings, lamps, greens, grid, G, gate };
  }

  // Metres to the nearest building, at most 12
  function distance(city, x, y, z) {
    const { grid, G } = plan(city), u = x - city.x, v = z - city.z;
    let best = 12;
    const edge = Math.max(Math.abs(u) - C.HX, Math.abs(v) - C.HZ);
    if (edge > -9) best = Math.min(best, y > C.Y ? Math.hypot(Math.max(edge, 0), y - C.Y) : edge > 0 ? edge : Math.max(edge, y - C.Y));        // the sea wall
    const list = grid.get(Math.floor(u / G) * 4096 + Math.floor(v / G));
    if (list) for (const b of list) {
      const a = Math.abs(u - b[0]) - b[3], c = Math.abs(v - b[1]) - b[4], h = Math.abs(y - b[2]) - b[5];
      if (a > best || c > best || h > best) continue;
      const d = Math.hypot(Math.max(a, 0), Math.max(c, 0), Math.max(h, 0)) + Math.min(Math.max(a, c, h), 0);
      if (d < best) best = d;
    }
    return best;
  }
  Game.cityDistance = (x, y, z) => {
    const edge = Game.cityEdge(x, z);
    if (edge > 12) return Game.suburbAt(x, z) && y < 60 ? Math.min(edge, distance(Game.cityAt(x, z), x, y, z)) : edge;
    if (y > 345) return y - 333;
    return distance(Game.cityAt(x, z), x, y, z);
  };

  // ---------- shapes ----------
  // surfaces above 9 are not walls: see the shader
  const ROAD = 10, PAVING = 11, PARK = 12, PLAIN = 13, SIGN = 14, SCREEN = 15, LIT = 16, ROOF = 17, SIGNAL = 18, LEAVES = 19, GLOW = 20;
  function shaper() {
    const pos = [], nor = [], col = [], a = [], b = [], c = new THREE.Color();
    let R = 1, Gc = 1, B = 1, kind = PLAIN, seed = 0, turn = 0, ox = 0, oy = 0, oz = 0, ca = 1, sa = 0;
    const s = {
      paint(color, k = PLAIN, n = 0) { c.set(color); R = c.r; Gc = c.g; B = c.b; kind = k; seed = n; return s; },
      at(x, y, z, t = 0) { ox = x; oy = y; oz = z; ca = Math.cos(t); sa = Math.sin(t); return s; },
      point(x, y, z, nx, ny, nz, p, q, bay = 1, high = 1) {
        pos.push(ox + x * ca + z * sa, oy + y, oz - x * sa + z * ca); nor.push(nx * ca + nz * sa, ny, -nx * sa + nz * ca);
        col.push(R, Gc, B); a.push(p, q, kind, seed); b.push(bay, high);
      },
      quad(P, uv, bay, high) {      // four corners, counter-clockwise
        const [p, q, r] = P, ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], wx = r[0] - p[0], wy = r[1] - p[1], wz = r[2] - p[2];
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        for (const k of [0, 1, 2, 0, 2, 3]) s.point(...P[k], nx, ny, nz, uv ? uv[k][0] : 0, uv ? uv[k][1] : 0, bay, high);
      },
      box(x, y, z, w, h, d, bottom = false) {
        const X = w / 2, Y = h / 2, Z = d / 2, f = (i, j, k) => [x + i * X, y + j * Y, z + k * Z];
        s.quad([f(-1, -1, 1), f(1, -1, 1), f(1, 1, 1), f(-1, 1, 1)]); s.quad([f(1, -1, -1), f(-1, -1, -1), f(-1, 1, -1), f(1, 1, -1)]);
        s.quad([f(1, -1, 1), f(1, -1, -1), f(1, 1, -1), f(1, 1, 1)]); s.quad([f(-1, -1, -1), f(-1, -1, 1), f(-1, 1, 1), f(-1, 1, -1)]);
        s.quad([f(-1, 1, 1), f(1, 1, 1), f(1, 1, -1), f(-1, 1, -1)]);
        if (bottom) s.quad([f(-1, -1, -1), f(1, -1, -1), f(1, -1, 1), f(-1, -1, 1)]);
      },
      // round things: a list of [height, radius]
      round(x, z, rings, n = 10) {
        for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) {
          const [y0, r0] = rings[k], [y1, r1] = rings[k + 1], A = i / n * 6.2832, D = (i + 1) / n * 6.2832, slope = (r0 - r1) / Math.max(0.01, Math.hypot(y1 - y0, r1 - r0)), out = Math.sqrt(1 - Math.min(1, slope * slope));
          const P = [[A, y0, r0], [A, y1, r1], [D, y1, r1], [D, y0, r0]];
          for (const m of [0, 1, 2, 0, 2, 3]) { const [t, y, r] = P[m]; s.point(x + Math.sin(-t) * r, y, z + Math.cos(-t) * r, Math.sin(-t) * out, slope, Math.cos(-t) * out, t, y); }
        }
      },
      geometry() {
        const g = new THREE.BufferGeometry(), f = (l, n) => new THREE.Float32BufferAttribute(l, n);
        g.setAttribute('position', f(pos, 3)); g.setAttribute('normal', f(nor, 3)); g.setAttribute('color', f(col, 3)); g.setAttribute('wall', f(a, 4)); g.setAttribute('size', f(b, 2));
        return Game.lean(g);
      },
    };
    return s;
  }

  function* build(city) {
    const { buildings, lamps, greens, gate } = plan(city), random = randomFrom(city.seed + 7), Y = C.Y;
    const big = shaper(), glows = [], details = Array.from({ length: 12 }, shaper);
    const near = (u, v) => details[clamp(Math.floor((u + C.HX) / 240), 0, 2) * 4 + clamp(Math.floor((v + C.HZ) / 240), 0, 3)];
    const glow = (u, y, v, size, color) => { const k = new THREE.Color(color); glows.push(u, y, v, size, k.r, k.g, k.b); };
    // the ground: one sheet of road, raised blocks on it, and the sea wall
    const { HX, HZ } = C, flat = (u0, v0, u1, v1, y) => big.quad([[u0, y, v1], [u1, y, v1], [u1, y, v0], [u0, y, v0]], [[u0, v1], [u1, v1], [u1, v0], [u0, v0]]);
    big.paint(0xffffff, ROAD); flat(-HX, -HZ, HX, HZ, Y + 0.02);
    big.paint(0x8d8378, PLAIN);
    // (open to the north, where the land goes on, and in the west where the bridge begins)
    for (const [x, z, w, d] of [[0, HZ + 0.4, HX * 2 + 1.6, 0.8], [HX + 0.4, 0, 0.8, HZ * 2], [-HX - 0.4, HZ / 2 + 5, 0.8, HZ - 10], [-HX - 0.4, -HZ / 2 - 5, 0.8, HZ - 10]]) big.box(x, Y - 4.4, z, w, 10.8, d);
    const slab = (u0, v0, u1, v1, kind) => {
      const top = Y + C.CURB, q = (P) => big.quad(P, P.map((p) => [p[0], p[2]]));
      big.paint(0xffffff, kind); flat(u0, v0, u1, v1, top);
      big.paint(0x9a958e, PLAIN);
      q([[u0, Y - 0.1, v1], [u1, Y - 0.1, v1], [u1, top, v1], [u0, top, v1]]); q([[u1, Y - 0.1, v0], [u0, Y - 0.1, v0], [u0, top, v0], [u1, top, v0]]);
      q([[u1, Y - 0.1, v1], [u1, Y - 0.1, v0], [u1, top, v0], [u1, top, v1]]); q([[u0, Y - 0.1, v0], [u0, Y - 0.1, v1], [u0, top, v1], [u0, top, v0]]);
    };
    for (let i = 0; i < C.NX; i++) for (let j = 0; j < C.NZ; j++) if (!C.isPark(i, j)) slab(C.avenue(i) + C.AR, C.street(j) + C.SR, C.avenue(i + 1) - C.AR, C.street(j + 1) - C.SR, PAVING);
    slab(C.avenue(2) + C.AR, C.street(1) + C.SR, C.avenue(4) - C.AR, C.street(4) - C.SR, PARK);
    yield;

    // walls: the shader draws windows from "columns across" and "metres up"
    const BAY = [2.7, 2.6, 1.6, 3.1];
    const NEON = [0xff3f9f, 0x2fe6d0, 0xffd23f, 0x8f6bff, 0xff5a3c, 0x4fb4ff];
    const wall = (b, t, y0, y1) => {
      const X = t.w / 2, Z = t.d / 2, bay = BAY[b.style];
      for (const [p, q, w] of [[[-X, Z], [X, Z], t.w], [[X, -Z], [-X, -Z], t.w], [[X, Z], [X, -Z], t.d], [[-X, -Z], [-X, Z], t.d]]) {
        const n = Math.max(1, Math.round(w / bay));
        big.quad([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [[0, y0], [n, y0], [n, y1], [0, y1]], w / n, b.h);
      }
    };
    let count = 0;
    for (const b of buildings) {
      const d = near(b.u, b.v);
      big.at(b.u, Y + C.CURB, b.v); d.at(b.u, Y + C.CURB, b.v);
      for (const t of b.tiers) {
        big.paint(b.color, b.style, b.seed); wall(b, t, t.y0, t.y1);
        if (b.gable) {      // a tiled roof with wide eaves
          const along = t.w >= t.d, L = (along ? t.w : t.d) / 2 + 0.7, S = (along ? t.d : t.w) / 2 + 0.9, y = t.y1 - 0.25, up = S * 0.56, P = (l, s, h) => (along ? [l, h, s] : [s, h, -l]);
          for (const s of [1, -1]) {
            d.paint(b.roof); d.quad([P(-L * s, S * s, y), P(L * s, S * s, y), P(L * s, 0, y + up), P(-L * s, 0, y + up)]);
            d.paint(0xb8ac98); d.quad([P(L * s, S * s, y - 0.05), P(-L * s, S * s, y - 0.05), P(-L * s, 0, y + up - 0.05), P(L * s, 0, y + up - 0.05)]);
            d.paint(b.color); d.quad([P(s * (L - 0.7), -s * -(S - 0.9), y), P(s * (L - 0.7), s * -(S - 0.9), y), P(s * (L - 0.7), 0, y + up - 0.3), P(s * (L - 0.7), 0, y + up - 0.3)]);
          }
          d.paint(new THREE.Color(b.roof).multiplyScalar(0.6)); if (along) d.box(0, y + up, 0, L * 2, 0.22, 0.4); else d.box(0, y + up, 0, 0.4, 0.22, L * 2);
          continue;
        }
        big.paint(0x5d5a60, ROOF); const X = t.w / 2, Z = t.d / 2, y = t.y1;
        big.quad([[-X, y, Z], [X, y, Z], [X, y, -Z], [-X, y, -Z]], [[-X, Z], [X, Z], [X, -Z], [-X, -Z]]);
        // a low wall around the roof, or a stone ledge
        const e = b.style === GLASS ? 0.25 : 0.55, up = b.style === GLASS ? 0.9 : 1.1;
        big.paint(b.style === GLASS ? 0x394452 : new THREE.Color(b.color).multiplyScalar(b.style === BRICK ? 0.62 : 0.9), PLAIN);
        for (const s of [1, -1]) { big.box(0, y + up / 2 - 0.3, s * Z, t.w + e, up, e); big.box(s * X, y + up / 2 - 0.3, 0, e, up, t.d + e); }
      }
      if (b.pagoda) {
        for (const [k, t] of b.tiers.entries()) {      // eaves: a sloping tiled skirt with corners that turn up, glowing underneath
          const a = t.w / 2 - 0.6, o = t.w / 2 + 3.6, y = t.y1, up = 1.5;
          for (let q = 0; q < 4; q++) {
            const c = Math.round(Math.cos(q * 1.5708)), n = Math.round(Math.sin(q * 1.5708)), P = (x, h, z) => [x * c + z * n, h, -x * n + z * c], SEG = 8;
            for (let g = 0; g < SEG; g++) {
              const x0 = g / SEG * 2 - 1, x1 = (g + 1) / SEG * 2 - 1, lift = (x) => Math.pow(Math.abs(x), 5) * up;
              big.paint(0x27323c); big.quad([P(x0 * o, y - 0.5 + lift(x0), o), P(x1 * o, y - 0.5 + lift(x1), o), P(x1 * a, y + 2.3, a), P(x0 * a, y + 2.3, a)]);
              big.paint(0x7a2a24); big.quad([P(x1 * o, y - 0.62 + lift(x1), o), P(x0 * o, y - 0.62 + lift(x0), o), P(x0 * a, y - 0.4, a), P(x1 * a, y - 0.4, a)]);
              big.paint(k % 2 ? 0xff5a3c : 0xffa040, GLOW); big.quad([P(x0 * o, y - 0.78 + lift(x0), o + 0.02), P(x1 * o, y - 0.78 + lift(x1), o + 0.02), P(x1 * o, y - 0.48 + lift(x1), o + 0.02), P(x0 * o, y - 0.48 + lift(x0), o + 0.02)]);
            }
            glow(b.u + (c || n) * 0 + [1, 1, -1, -1][q] * o, Y + y - 1.4, b.v + [1, -1, -1, 1][q] * o, 9, 0xff7a3c);
          }
        }
        big.paint(0xc9a24a); big.round(0, 0, [[b.h + 2, 2.4], [b.h + 4, 1.0], [b.h + 8, 0.7], [b.h + b.spire, 0.08]], 10);
        for (let k = 0; k < 7; k++) big.round(0, 0, [[b.h + 9 + k * 2.6, 0.5], [b.h + 9.3 + k * 2.6, 1.9 - k * 0.17], [b.h + 9.6 + k * 2.6, 0.5]], 12);
        glow(b.u, Y + b.h + b.spire, b.v, 9, 0xff4a5c);
      } else if (b.spire) {
        for (let k = 0; k < 6; k++) { big.paint(k % 2 ? 0xf0ede6 : 0xd8402c, PLAIN); big.round(0, 0, [[b.h + k * b.spire / 6, 2.4 * (1 - k / 6.4)], [b.h + (k + 1) * b.spire / 6, 2.4 * (1 - (k + 1) / 6.4)]], 8); }
        glow(b.u, Y + b.h + b.spire, b.v, 9, 0xff4a5c);
        for (const s of [1, -1]) for (const o of [1, -1]) glow(b.u + s * 14, Y + 250, b.v + o * 11, 16, 0x9a6bff);
      } else if (b.h > 95) glow(b.u, Y + b.h + 3, b.v, 6, 0xff4a5c);
      const roof = b.tiers[b.tiers.length - 1], X = roof.w / 2, Z = roof.d / 2, top = roof.y1;
      if (b.gable) {      // garden wall, and a cooler on the side
        const s = b.front; d.paint(0xb4aa9a); d.box(-b.w * 0.2, 0.5, s * (b.d / 2 + 2.2), b.w * 0.6, 1.0, 0.18); d.paint(0xdfe0dc); d.box(b.w / 2 + 0.3, 0.6, 0, 0.45, 0.8, 0.9);
        if (count++ % 12 === 11) yield; continue;
      }
      // lines of light up the corners and round the crowns of the towers, and fins that break up the glass
      if (b.style === GLASS && b.h > 50 && !b.pagoda) {
        const hue = b.neo || NEON[b.seed % 6];
        for (const t of b.tiers) {
          const TX = t.w / 2, TZ = t.d / 2, y0 = Math.max(t.y0, 5);
          if (t.y1 - y0 < 8) continue;
          if (b.neo || b.seed % 3 !== 0) { big.paint(hue, GLOW); for (const p of [1, -1]) for (const q of [1, -1]) if (b.neo || p * q > 0) big.box(p * (TX + 0.05), (y0 + t.y1) / 2, q * (TZ + 0.05), 0.36, t.y1 - y0, 0.36); }
          if (b.neo || b.seed % 4 === 1) { big.paint(hue, GLOW); for (const s of [1, -1]) { big.box(0, t.y1 + 0.75, s * (TZ + 0.2), t.w + 0.5, 0.3, 0.2); big.box(s * (TX + 0.2), t.y1 + 0.75, 0, 0.2, 0.3, t.d + 0.5); } }
          big.paint(0x3d444e, PLAIN); const every = b.seed % 2 ? 4.8 : 7.2;
          for (const s of [1, -1]) { for (let x = -TX + every; x < TX - 1; x += every) big.box(x, (t.y0 + t.y1) / 2, s * (TZ + 0.22), 0.22, t.y1 - t.y0, 0.44); for (let z = -TZ + every; z < TZ - 1; z += every) big.box(s * (TX + 0.22), (t.y0 + t.y1) / 2, z, 0.44, t.y1 - t.y0, 0.22); }
        }
      }
      // homes: a balcony on every floor, with glass or rails, laundry and coolers
      if (b.style === FLATS && b.front) {
        const z = b.front * b.d / 2, s = b.front, bays = Math.max(1, Math.round(b.w / 6.2)), bw = b.w / bays;
        for (let y = 4.3; y < b.h - 2; y += 3.1) for (let k = 0; k < bays; k++) {
          const x = -b.w / 2 + (k + 0.5) * bw; d.paint(new THREE.Color(b.color).multiplyScalar(0.92)); d.box(x, y + 0.05, z + s * 0.6, bw - 0.25, 0.16, 1.2, true);
          d.paint((b.seed + k) % 3 ? 0xb9c6cc : new THREE.Color(b.color).multiplyScalar(0.8)); d.box(x, y + 0.6, z + s * 1.17, bw - 0.25, 0.95, 0.06);
          if (random() < 0.3) { d.paint(0xe6e6e2); d.box(x + bw * 0.3, y + 0.5, z + s * 0.5, 0.8, 0.65, 0.35); }
          if (random() < 0.16) { d.paint([0xe9e4da, 0x6f93b0, 0xc9868a][Math.floor(random() * 3)]); d.box(x - bw * 0.15, y + 1.55, z + s * 0.95, 1.3, 0.9, 0.04); }
        }
      }
      // big lit boards on the roofs
      if (!b.suburb && b.h > 16 && b.h < 75 && b.front && random() < 0.42) {
        const w = Math.min(b.w * 0.8, 15), h = w * 0.36, y = b.h + 2.2, z = b.front * (b.d / 2 - 1.2), s = b.front;
        d.paint(0x2c2f36); for (let x = -w / 2 + 0.5; x <= w / 2; x += 2.6) { d.box(x, b.h + (h + 2.2) / 2, z - s * 0.35, 0.14, h + 2.2, 0.14); d.box(x, b.h + 1, z - s * 1.1, 0.1, 2, 0.1); } d.box(0, y + h / 2, z - s * 0.12, w + 0.4, h + 0.4, 0.2);
        const wide = random() < 0.6, f = Math.floor(random() * 8), a0 = (f % 2) / 2, v0 = 0.375 - Math.floor(f / 2) * 0.125;
        if (wide) d.paint(0xffffff, SIGN); else d.paint(0xffffff, SCREEN, Math.floor(random() * 90));
        d.quad([[-s * w / 2, y, z], [s * w / 2, y, z], [s * w / 2, y + h, z], [-s * w / 2, y + h, z]], wide ? [[a0, v0], [a0 + 0.5, v0], [a0 + 0.5, v0 + 0.125], [a0, v0 + 0.125]] : [[0, 0], [2.7, 0], [2.7, 1], [0, 1]]);
        d.quad([[s * w / 2, y, z - s * 0.26], [-s * w / 2, y, z - s * 0.26], [-s * w / 2, y + h, z - s * 0.26], [s * w / 2, y + h, z - s * 0.26]], wide ? [[a0, v0], [a0 + 0.5, v0], [a0 + 0.5, v0 + 0.125], [a0, v0 + 0.125]] : [[0, 0], [2.7, 0], [2.7, 1], [0, 1]]);      // lit on both sides
        glow(b.u, Y + y + h / 2, b.v + z + s, 22, NEON[(f + 1) % 6]);
      }
      if (!b.pagoda && !b.spire) {
        // machines and stair houses on the roof
        d.paint(0x8a8680); d.box((random() - 0.5) * X, top + 1.4, (random() - 0.5) * Z, Math.min(5, X), 2.8, Math.min(4, Z));
        for (let k = 0; k < 3; k++) { d.paint(0xa9a9ac); d.box((random() - 0.5) * X * 1.4, top + 0.6, (random() - 0.5) * Z * 1.4, 1.8, 1.2, 1.4); }
        if (b.style !== GLASS && b.h > 14 && b.h < 150 && random() < 0.6) {        // round water tank on legs
          const x = (random() - 0.5) * X, z = (random() - 0.5) * Z;
          d.paint(0x4a4448); for (const i of [1, -1]) for (const k of [1, -1]) d.box(x + i, top + 1.5, z + k, 0.18, 3, 0.18);
          d.paint(0xd6dcdc); d.round(x, z, [[top + 2.8, 1.2], [top + 3.2, 1.6], [top + 5.4, 1.6], [top + 6.0, 1.1], [top + 6.2, 0.05]], 12);
        }
      }
      // fronts on the street
      const sides = b.front ? [[0, b.front]] : [[0, 1], [0, -1]];
      const base = b.tiers[0], street = d, light = glow;
      // walls along the avenues get the same treatment: the same drawing, turned a quarter
      const turned = { paint: (...a) => street.paint(...a), box: (x, y, z, w, h, l, under) => street.box(z, y, -x, l, h, w, under), round: (x, z, ...a) => street.round(z, -x, ...a), quad: (P, ...a) => street.quad(P.map((p) => [p[2], p[1], -p[0]]), ...a) };
      if (!b.suburb) for (const s of [1, -1]) { const uu = b.u + s * base.w / 2; if (Math.abs(Math.abs(uu - C.avenue(Math.round((uu + 345) / 138))) - C.AW) < 3.5) sides.push([1, s]); }
      for (const [turn, s] of sides) {
        const base = turn ? { w: b.tiers[0].d, d: b.tiers[0].w } : b.tiers[0], d = turn ? turned : street, glow = turn ? (u, y, v, ...a) => light(b.u + v - b.v, y, b.v - (u - b.u), ...a) : light;
        const z = s * base.d / 2;
        if (b.style === BRICK) {
          // concrete edges between the floors, coolers and pipes on the wall
          d.paint(new THREE.Color(b.color).multiplyScalar(0.8)); d.box(0, b.h - 0.2, z + s * 0.12, base.w, 0.4, 0.3, true); d.box(0, 4.0, z + s * 0.35, base.w, 0.28, 0.75, true);
          if (b.seed % 3 === 0) for (let y = 7.4; y < b.h - 2; y += 3.2) d.box(0, y, z + s * 0.08, base.w, 0.22, 0.2, true);
          for (let k = 0; k < b.h / 7; k++) { const x = (random() - 0.5) * (base.w - 2), y = 5.2 + Math.floor(random() * (b.h - 7) / 3.2) * 3.2; d.paint(0xdedfdb); d.box(x, y, z + s * 0.3, 0.85, 0.62, 0.42, true); }
          // long walls are several narrow houses side by side: a dark gap and a raised, differently tinted parapet each
          const parts = Math.max(1, Math.round(base.w / 13));
          for (let k = 0; k < parts && parts > 1; k++) {
            const w = base.w / parts, x = -base.w / 2 + (k + 0.5) * w, up = 0.6 + ((b.seed * 7 + k * 5) % 4) * 0.7, tone = [0xe4dfd4, 0x6a7078, 0xb98a72, 0x9fb0b4, 0x3d424c][(b.seed + k * 3) % 5];
            if (k) { d.paint(0x24262c); d.box(x - w / 2, b.h / 2, z + s * 0.12, 0.34, b.h, 0.26); }
            d.paint(tone); d.box(x, b.h + up / 2 - 0.5, z + s * 0.2, w - 0.5, up + 1.0, 0.5, true); d.box(x - w / 2 + 0.55, b.h / 2 + 2, z + s * 0.14, 0.7, b.h - 4, 0.32); d.box(x, 4.0, z + s * 0.4, w - 0.5, 0.5, 0.9, true);
          }
          d.paint(0x8b8f92); d.box(base.w / 2 - 0.4, b.h / 2 + 2, z + s * 0.1, 0.12, b.h - 4.5, 0.12);
        }
        if (!b.suburb && b.h < 130) {
          // drink machines that light up the sidewalk, and a row of paper lanterns
          if (random() < 0.5) { const x = (random() - 0.5) * (base.w - 4); for (let k = 0; k < 2; k++) { const c = [0xe8edf0, 0xd8392e, 0x2f6fb8][Math.floor(random() * 3)]; d.paint(c); d.box(x + k * 1.12, 0.95, z + s * 0.5, 1.05, 1.9, 0.75); d.paint(0xdff2ff, GLOW); d.box(x + k * 1.12, 1.32, z + s * 0.89, 0.86, 0.85, 0.03); d.paint(0xffa860, GLOW); d.box(x + k * 1.12, 0.52, z + s * 0.89, 0.6, 0.14, 0.03); } glow(b.u + x + 0.5, Y + 1.3, b.v + z + s * 1.2, 5, 0xcfeaff); }
          if (random() < 0.45) { const n = 3 + Math.floor(random() * 4), x0 = (random() - 0.5) * base.w * 0.4; for (let k = 0; k < n; k++) { d.paint(b.seed % 2 ? 0xff4a30 : 0xffb060, GLOW); const X = x0 + (k - n / 2) * 0.95; d.round(X, z + s * 0.75, [[2.62, 0.08], [2.70, 0.22], [2.92, 0.29], [3.14, 0.22], [3.22, 0.08]], 8); } glow(b.u + x0, Y + 2.9, b.v + z + s, 7, 0xff7a40); }
        }
        // awnings over the shops
        if (b.style === BRICK || b.style === FLATS) {
          const n = Math.max(1, Math.round(base.w / 9));
          for (let k = 0; k < n; k++) if (random() < 0.6) {
            const w = base.w / n * 0.72, x = (k + 0.5) / n * base.w - base.w / 2, P = [[x - w / 2, 2.7, z + s * 1.5], [x + w / 2, 2.7, z + s * 1.5], [x + w / 2, 3.6, z + s * 0.1], [x - w / 2, 3.6, z + s * 0.1]];
            d.paint([0x9b2f3f, 0x2f6b68, 0x3b3f7a, 0xc98a26, 0x5a2f6b][Math.floor(random() * 5)]); d.quad(s > 0 ? P : P.slice().reverse()); d.quad(s > 0 ? P.slice().reverse() : P);
          }
        }
        // neon: upright signs that stick out, and flat ones over the doors
        const stacks = b.suburb ? (random() < 0.12 ? 1 : 0) : b.h > 120 ? 0 : 1 + Math.floor(random() * 2.6 + base.w / 13), slots = Math.max(3, stacks);
        for (let q = 0; q < stacks; q++) {      // one column of signs, sometimes two or three above each other
          const x = ((q + b.seed) % slots / (slots - 1) - 0.5) * base.w * 0.88, pile = Math.min(3, 1 + Math.floor(random() * (b.h - 8) / 9)); let y = 4.9 + random() * 1.5;
          for (let e = 0; e < pile; e++) {
            const up = Math.floor(random() * 8), w = 1.25 + random() * 0.6, h = w * 4, zz = z + s * (w / 2 + 0.35), u0 = up / 8, r = [[0, 0.5], [1, 0.5], [1, 1], [0, 1]].map(([i, j]) => [u0 + i / 8, j]);
            if (y + h > b.h + 1) break;
            d.paint(0xffffff, SIGN);
            d.quad([[x + 0.15, y, zz + w / 2], [x + 0.15, y, zz - w / 2], [x + 0.15, y + h, zz - w / 2], [x + 0.15, y + h, zz + w / 2]], r);
            d.quad([[x - 0.15, y, zz - w / 2], [x - 0.15, y, zz + w / 2], [x - 0.15, y + h, zz + w / 2], [x - 0.15, y + h, zz - w / 2]], r);
            d.paint(0x20202a); d.box(x, y + h / 2, zz, 0.28, h + 0.16, w + 0.16); d.box(x, y + h * 0.8, z + s * 0.2, 0.1, 0.1, 0.5);
            for (const t of [0.25, 0.75]) glow(b.u + x, Y + y + h * t, b.v + zz, 9, NEON[up % 6]);
            y += h + 0.5;
          }
        }
        if (random() < 0.6) {
          const f = Math.floor(random() * 8), w = 5.2, h = 1.3, x = (random() - 0.5) * (base.w - 7), zz = z + s * 0.22, u0 = (f % 2) / 2, v0 = 0.375 - Math.floor(f / 2) * 0.125;
          d.paint(0xffffff, SIGN); d.quad([[x - s * w / 2, 3.65, zz], [x + s * w / 2, 3.65, zz], [x + s * w / 2, 3.65 + h, zz], [x - s * w / 2, 3.65 + h, zz]], [[u0, v0], [u0 + 0.5, v0], [u0 + 0.5, v0 + 0.125], [u0, v0 + 0.125]]);
          glow(b.u + x, Y + 4.3, b.v + zz + s * 0.4, 8, NEON[(f + 2) % 6]);
        }
      }
      // giant screens where the two busiest avenues are
      const [bi, bj] = b.block;
      if ((bi === 2 || bi === 3) && bj >= 5 && bj <= 6 && b.h > 25) for (const s of [1, -1]) {
        const x = s * base.w / 2, uu = b.u + x, h = Math.min(18, b.h * 0.6), w = Math.min(14, base.d * 0.7);
        if (Math.abs(Math.abs(uu - C.avenue(Math.round((uu + 345) / 138))) - C.AW) > 3.5) continue;
        d.paint(0xffffff, SCREEN, Math.floor(random() * 90)); const xx = x + s * 0.5;
        d.quad([[xx, 7, s * w / 2], [xx, 7, -s * w / 2], [xx, 7 + h, -s * w / 2], [xx, 7 + h, s * w / 2]], [[0, 0], [w / h, 0], [w / h, 1], [0, 1]]);
        d.paint(0x1c1c24); d.box(x + s * 0.2, 7 + h / 2, 0, 0.5, h + 0.6, w + 0.6);
        glow(uu + s * 2, Y + 7 + h / 2, b.v, 34, NEON[Math.floor(random() * 6)]);
      }
      if (count++ % 12 === 11) yield;
    }
    // lamp posts, traffic lights, trees
    for (const [u, v, du, dv] of lamps) {
      const d = near(u, v).at(u, Y, v), w = 1.9;
      d.paint(0x2c3a3a); d.round(0, 0, [[0, 0.16], [0.9, 0.09], [7.6, 0.06]], 5); d.box(du * w / 2, 7.55, dv * w / 2, 0.07 + Math.abs(du) * w, 0.07, 0.07 + Math.abs(dv) * w);
      d.box(du * w, 7.5, dv * w, 0.55, 0.14, 0.3 + Math.abs(dv) * 0.3); d.paint(0xffd9a0, LIT); d.box(du * w, 7.40, dv * w, 0.42, 0.07, 0.34, true);
      glow(u + du * w, Y + 7.3, v + dv * w, 5, 0xffc27a);
    }
    yield;
    for (let i = 0; i <= C.NX; i++) for (let j = 0; j <= C.NZ; j++) {
      if (i === 3 && j > 1 && j < 4) continue;
      const u = C.avenue(i), v = C.street(j), d = near(u, v).at(u, Y, v), group = (i + j) % 2;
      // one post on every corner, with a light for each way of driving
      for (const [su, sv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const x = su * (C.AR + 0.7), z = sv * (C.SR + 0.7); d.paint(0x3c3f38); d.round(x, z, [[0, 0.11], [5.4, 0.07]], 5);
        const forAvenue = su * sv < 0;      // hangs over the road the drivers come from
        const hx = forAvenue ? su * 5.4 : x, hz = forAvenue ? z : sv * 3.2;
        if (forAvenue) d.box((x + hx) / 2, 5.3, z, Math.abs(x - hx), 0.08, 0.08); else d.box(x, 5.3, (z + hz) / 2, 0.08, 0.08, Math.abs(z - hz));
        d.paint(0xc99a1f); d.box(hx, 4.75, hz, 0.34, 1.05, 0.34, true);
        for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
          d.paint([0xff2a2a, 0xffb020, 0x24ff9a][k], SIGNAL, k + 3 * (group * 2 + (forAvenue ? 0 : 1)));
          const y = 5.07 - k * 0.32, r = 0.11, o = s * 0.18;
          if (forAvenue) d.quad([[hx - s * r, y - r, hz + o], [hx + s * r, y - r, hz + o], [hx + s * r, y + r, hz + o], [hx - s * r, y + r, hz + o]], [[-1, -1], [1, -1], [1, 1], [-1, 1]]);
          else d.quad([[hx + o, y - r, hz + s * r], [hx + o, y - r, hz - s * r], [hx + o, y + r, hz - s * r], [hx + o, y + r, hz + s * r]], [[-1, -1], [1, -1], [1, 1], [-1, 1]]);
        }
      }
    }
    yield;
    {      // the red gate
      const d = near(gate.u, gate.v).at(gate.u, Y + C.CURB, gate.v);
      d.paint(0xd2361f); for (const k of [1, -1]) d.round(k * 8.6, 0, [[0, 0.95], [16.4, 0.78]], 14); d.box(0, 12.9, 0, 20.4, 1.0, 0.8, true); d.box(0, 14.9, 0, 1.1, 3.0, 0.6);
      for (let k = -6; k < 6; k++) { const x0 = k / 6 * 13, x1 = (k + 1) / 6 * 13, h = (x) => 16.4 + Math.pow(Math.abs(x / 13), 2.4) * 1.5; for (const [lo, hi, w, c] of [[0, 1.1, 1.3, 0xd2361f], [1.1, 1.7, 1.9, 0x1d2026]]) { d.paint(c); for (const s of [1, -1]) { const q = [[x0, h(x0) + lo, s * w / 2], [x1, h(x1) + lo, s * w / 2], [x1, h(x1) + hi, s * w / 2], [x0, h(x0) + hi, s * w / 2]]; d.quad(s > 0 ? q : q.reverse()); } d.quad([[x0, h(x0) + hi, w / 2], [x1, h(x1) + hi, w / 2], [x1, h(x1) + hi, -w / 2], [x0, h(x0) + hi, -w / 2]]); d.quad([[x0, h(x0) + lo, -w / 2], [x1, h(x1) + lo, -w / 2], [x1, h(x1) + lo, w / 2], [x0, h(x0) + lo, w / 2]]); } }
      d.paint(0x1d2026); for (const k of [1, -1]) d.round(k * 8.6, 0, [[0, 1.25], [1.1, 1.2], [1.15, 0.9]], 14);
      for (const k of [1, -1]) glow(gate.u + k * 8.6, Y + 4, gate.v, 16, 0xff5a30);
    }
    // strings of lanterns and bundles of cables over the streets (thin: the bird flies through)
    for (let j = 0; j <= C.NZ; j++) for (let i = 0; i < C.NX; i++) {
      if (!C.streetOpen(j, i)) continue;
      for (let k = 0; k < 5; k++) {
        const u = C.avenue(i) + 24 + k * 22, v = C.street(j), d = near(u, v).at(u, Y, v), W = C.SW - 0.4, sag = (t) => 4 * t * (1 - t), lit = (i + j + k) % 2 === 0, h = lit ? 7.6 : 9.4;
        d.paint(0x1b1b20); for (const o of lit ? [0] : [0, 0.35, 0.8]) for (let q = 0; q < 6; q++) { const a = q / 6, b = (q + 1) / 6, P = (t, e) => [o, h + o * 0.7 - sag(t) * 0.9 + e, lerp(-W, W, t)]; d.quad([P(a, -0.025), P(b, -0.025), P(b, 0.025), P(a, 0.025)]); d.quad([P(b, -0.025), P(a, -0.025), P(a, 0.025), P(b, 0.025)]); }
        if (lit) { for (let q = 1; q < 10; q++) { const t = q / 10, y = h - sag(t) * 0.9; d.paint(q % 3 ? 0xff4526 : 0xffc070, GLOW); d.round(0, lerp(-W, W, t), [[y - 0.62, 0.08], [y - 0.52, 0.25], [y - 0.30, 0.32], [y - 0.10, 0.25], [y, 0.08]], 7); } glow(u, Y + h - 1, v, 12, 0xff6a38); }
      }
    }
    yield;
    const ball = new THREE.IcosahedronGeometry(1, 2), bp = ball.attributes.position;
    let planted = 0;
    for (const [u, v, h] of greens) {
      const d = near(u, v).at(u, Y + C.CURB, v, random() * 6), gold = random();
      d.paint(0x4a3a30); d.round(0, 0, [[0, 0.15], [h * 0.5, 0.09]], 6);
      d.paint(gold < 0.55 ? 0xf0a8bc : gold < 0.68 ? 0xf6cdd6 : gold < 0.82 ? 0xb5452a : 0x5b7030, LEAVES);      // mostly cherry blossom
      for (const [x, y, z, r] of [[0, 0.70, 0, 0.27], [0.16, 0.60, 0.05, 0.19], [-0.13, 0.62, 0.12, 0.18], [0.02, 0.58, -0.16, 0.18]]) for (let k = 0; k < bp.count; k++) {
        const nx = bp.getX(k), ny = bp.getY(k), nz = bp.getZ(k), rr = r * h * (0.86 + 0.24 * Math.sin(nx * 7 + u) * Math.sin(ny * 6 + v) + 0.1 * Math.sin(nz * 11));
        d.point(x * h + nx * rr, y * h + ny * rr * 0.9, z * h + nz * rr, nx, ny, nz, nx, ny);
      }
      if (planted++ % 40 === 39) yield;
    }
    const out = { big: big.geometry(), details: [], glows };
    yield;
    for (const d of details) { out.details.push(d.geometry()); yield; }
    return out;
  }

  // ---------- neon lettering, drawn once onto a picture ----------
  function signPicture() {
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const g = c.getContext('2d'), INK = ['#ff4fa8', '#3ff2dc', '#ffd84a', '#a07bff', '#ff6a48', '#62c0ff'];
    g.fillStyle = '#0c0a18'; g.fillRect(0, 0, 1024, 1024);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const neon = (text, x, y, font, color, width) => {
      g.font = font; g.strokeStyle = color; g.shadowColor = color;
      for (const [blur, w, a] of [[26, 7, 0.5], [12, 5, 0.8]]) { g.shadowBlur = blur; g.lineWidth = w; g.globalAlpha = a; g.strokeText(text, x, y, width); }
      g.shadowBlur = 0; g.globalAlpha = 1; g.lineWidth = 2.2; g.strokeStyle = '#fff6ec'; g.strokeText(text, x, y, width);
    };
    // Upright signs, then wide ones. Half are neon tubes, half are lit boxes with dark or white writing.
    const FONT = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", "Noto Sans CJK JP", "Noto Sans JP", sans-serif';
    const board = (x, y, w, h, back, ink, draw) => { g.shadowBlur = 0; g.globalAlpha = 1; g.fillStyle = back; g.fillRect(x, y, w, h); g.strokeStyle = ink; g.lineWidth = 5; g.strokeRect(x + 7, y + 7, w - 14, h - 14); g.fillStyle = ink; draw(); };
    ['居酒屋', 'ラーメン', '喫茶店', 'カラオケ', '薬局', '寿司', '音楽喫茶', '本屋'].forEach((word, k) => {      // pub, ramen, cafe, karaoke, chemist, sushi, music cafe, books
      const step = 470 / word.length, size = Math.min(104, step * 0.92), X = k * 128;
      if (k % 2) { board(X + 4, 4, 120, 504, ['#fff4e0', '#e8362e', '#1f9f8f', '#ffd23f'][(k - 1) / 2], ['#c4241c', '#ffffff', '#ffffff', '#1a1a2a'][(k - 1) / 2], () => { g.font = `800 ${size}px ${FONT}`; [...word].forEach((l, i) => { if (l === 'ー') { g.save(); g.translate(X + 64, 21 + step * (i + 0.5)); g.rotate(Math.PI / 2); g.fillText(l, 0, 0); g.restore(); } else g.fillText(l, X + 64, 21 + step * (i + 0.5)); }); }); return; }
      g.strokeStyle = INK[(k + 3) % 6]; g.lineWidth = 4; g.strokeRect(X + 9, 9, 110, 494);
      [...word].forEach((l, i) => neon(l, X + 64, 21 + step * (i + 0.5), `800 ${size}px ${FONT}`, INK[k % 6], 100));
    });
    ['二十四時間営業', 'コーヒー', 'カラオケ館', '星空ホテル', 'ゲームセンター', 'らーめん', '電気街', '夜のとり'].forEach((word, k) => {      // open 24 hours, coffee, karaoke, starry sky hotel, arcade, ramen, electric town, night bird
      const x = (k % 2) * 512, y = 512 + 128 + Math.floor(k / 2) * 128 - 128, size = Math.min(88, 450 / word.length);
      if (k % 4 === 1 || k % 4 === 2) { board(x + 4, y + 6, 504, 116, ['#ffffff', '#ff4f9a', '#ffe04a', '#2456d8'][(k * 3) % 4], ['#d2281e', '#ffffff', '#c22020', '#ffffff'][(k * 3) % 4], () => { g.font = `900 ${size}px ${FONT}`; g.fillText(word, x + 256, y + 66, 470); }); return; }
      g.strokeStyle = INK[(k + 1) % 6]; g.lineWidth = 3; g.strokeRect(x + 8, y + 8, 496, 112); neon(word, x + 256, y + 66, `800 ${size}px ${FONT}`, INK[(k + 2) % 6], 460);
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }

  // ---------- one material for the whole city ----------
  const signals = { value: new THREE.Vector4(2, 0, 0, 2) };        // 0 red, 1 yellow, 2 green: avenue and street lights of the two groups
  Game.citySignals = signals.value;
  // coloured light in the streets at night: teal, magenta and amber, changing from place to place
  Game.glsl.city = `
    float cityHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13 + p.y); }
    vec3 neonAt(vec2 p) {
      float a = texture2D(tValue, p * 0.0041).a, b = texture2D(tValue, p * 0.0063 + 0.37).a;
      vec3 c = mix(vec3(1.0, 0.50, 0.17), vec3(0.95, 0.12, 0.62), smoothstep(0.40, 0.62, a));
      return mix(c, vec3(0.05, 0.72, 0.78), smoothstep(0.50, 0.66, b));
    }`;
  function cityMaterial() {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -8 });
    m.onBeforeCompile = (shader) => {
      Game.withSunlight(shader);
      shader.uniforms.signals = signals; shader.uniforms.tSigns = { value: signPicture() }; shader.uniforms.middle = m.userData.middle;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 wall; attribute vec2 size;\nvarying vec4 vWall; varying vec2 vSize; varying vec3 vAt, vOut;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = wall; vSize = size; vOut = normal; vAt = (modelMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec4 vWall; varying vec2 vSize; varying vec3 vAt, vOut; uniform float night; uniform vec4 signals; uniform sampler2D tSigns; uniform vec2 middle;\n${Game.glsl.textures}\n${Game.glsl.city}
          float band(float v, float a, float b) { float e = max(fwidth(v), 0.0001); return clamp((v - a) / e + 0.5, 0.0, 1.0) * clamp((b - v) / e + 0.5, 0.0, 1.0); }
          float edgeOf(vec3 n, vec3 e) { return pow(1.0 - max(dot(n, e), 0.0), 3.0); }
          float cityGlass;`)
        // the sky helper functions come with the fog
        .replace('#include <color_fragment>', `#include <color_fragment>
          float kind = floor(vWall.z + 0.5), seed = vWall.w;
          vec3 toEye = cameraPosition - vAt; float away = length(toEye); toEye /= away;
          vec3 N = normalize(vOut), shine = vec3(0.0);
          float up = vAt.y - ${C.Y.toFixed(1)};
          vec4 grain = texture2D(tValue, vAt.xz * 0.09 + vAt.y * 0.11);
          vec3 neon = neonAt(vAt.xz);
          if (kind < 9.5) {
            // ---------- a wall full of windows ----------
            float ground = 4.3, high = kind < 0.5 ? 3.2 : kind < 1.5 ? 3.7 : kind < 2.5 ? 3.9 : 3.1;
            float shop = up < ground + ${C.CURB} ? 1.0 : 0.0;
            vec2 cell = shop > 0.5 ? vec2(vWall.x * vSize.x / 4.6, vWall.y / ground) : vec2(vWall.x, (vWall.y - ground) / high);
            vec2 id = floor(cell), f = fract(cell), fw = fwidth(cell); float blur = smoothstep(0.35, 1.1, max(fw.x, fw.y));
            vec4 hole = kind < 0.5 ? vec4(0.27, 0.73, 0.22, 0.80) : kind < 1.5 ? vec4(0.24, 0.76, 0.16, 0.84) : kind < 2.5 ? vec4(0.035, 0.965, 0.03, 0.97) : vec4(0.14, 0.86, 0.26, 0.82);
            if (shop > 0.5) hole = vec4(0.05, 0.95, 0.10, 0.74);
            float glass = band(f.x, hole.x, hole.y) * band(f.y, hole.z, hole.w), area = (hole.y - hole.x) * (hole.w - hole.z);
            glass = mix(glass, area, blur);
            // window bars
            float bars = kind < 1.5 || shop > 0.5 ? band(f.x, 0.485, 0.515) + (shop > 0.5 ? 0.0 : band(f.y, 0.49, 0.525)) : 0.0;
            glass *= 1.0 - min(1.0, bars) * (1.0 - blur) * 0.9;
            float room = cityHash(id + seed * 1.7), more = cityHash(id * 1.31 + seed + 9.0);
            float late = kind > 1.5 && kind < 2.5 ? 0.34 : 0.36;
            // whole floors of offices stay lit
            float lit = step(room, mix(0.02, late, night)) * (kind > 1.5 && kind < 2.5 ? step(0.30, cityHash(vec2(id.y, seed + floor(id.x / 7.0)))) * 1.5 : 1.0);
            if (shop > 0.5) lit = step(room, 0.40 + 0.35 * night);
            vec3 tone = more < 0.62 ? vec3(1.0, 0.50, 0.13) : more < 0.80 ? vec3(1.0, 0.72, 0.30) : more < 0.90 ? vec3(0.16, 0.74, 0.80) : more < 0.96 ? vec3(0.48, 0.20, 0.95) : vec3(1.0, 0.16, 0.44);
            // look into the room: walls, ceiling and a back wall behind the glass
            vec3 inside = vec3(0.62);
            if (away < 260.0 && glass > 0.01) {
              vec3 side = vec3(-N.z, 0.0, N.x) * -1.0, ray = vec3(dot(-toEye, side), -toEye.y, dot(-toEye, -N));
              vec3 box = vec3(shop > 0.5 ? 4.6 : vSize.x, shop > 0.5 ? ground : high, shop > 0.5 ? 6.0 : 3.6), p = vec3(f * box.xy, 0.0);
              vec3 t = (step(0.0, ray) * box - p) / (ray + sign(ray) * 0.0001 + 0.00001); float n = min(min(t.x, t.y), t.z);
              vec3 hit = (p + ray * n) / box;
              float shade = n == t.y ? (ray.y > 0.0 ? 1.25 : 0.30) : n == t.x ? 0.62 : 0.85;
              // furniture and shelves as dark shapes against the back wall, and curtains in some windows
              float things = step(hit.y, 0.22 + 0.42 * cityHash(floor(vec2(hit.x * 5.0, seed) + id * 3.1))) * step(0.9, hit.z);
              shade *= 1.0 - 0.62 * things; shade *= 0.55 + 0.75 * smoothstep(1.4, 0.1, length(hit - vec3(0.5, 1.0, 0.45)));
              float curtain = step(0.62, more) * step(abs(f.x - 0.5), 0.5) * step(0.36, abs(f.x - 0.5) + 0.12 * more) * step(shop, 0.5);
              inside = vec3(mix(shade, 0.75, curtain));
            }
            // the reflection: sky above, and the buildings across the street with their own lights
            vec2 wobble = (vec2(cityHash(id + 3.0), cityHash(id + 5.0)) - 0.5) * (kind > 1.5 && kind < 2.5 ? 0.035 : 0.02) * (1.0 - blur);
            vec3 R = reflect(-toEye, normalize(N + vec3(wobble.x, wobble.y, -wobble.x)));
            float far = 24.0 + 16.0 * cityHash(floor(vAt.xz / 60.0)); vec3 there = vAt + R * far;
            vec2 plot = floor(there.xz / 19.0); float tall = 14.0 + 62.0 * cityHash(plot) * smoothstep(620.0, 120.0, length(there.xz - middle));
            float block = 1.0 - smoothstep(-1.5, 1.5, there.y - ${C.Y.toFixed(1)} - tall);
            vec2 theirs = vec2((there.x + there.z) * 0.42, there.y * 0.30); float on = step(cityHash(floor(theirs) + plot), 0.30) * band(fract(theirs.x), 0.25, 0.75) * band(fract(theirs.y), 0.25, 0.75);
            vec3 mirrored = mix(vec3(0.16, 0.12, 0.13), vec3(0.32, 0.24, 0.20), cityHash(plot + 3.0)) * (skyLight * 0.55 + lamp * 0.35) + vec3(1.0, 0.62, 0.30) * on * night * 1.1 + neonAt(there.xz) * night * exp(-max(there.y - 3.0, 0.0) / 9.0) * 0.6;
            vec3 above = skyBase(vec3(R.x, max(R.y, 0.02), R.z));
            // drifting clouds in the glass
            vec2 cq = R.xz / (max(R.y, 0.0) + 0.22); float puffs = smoothstep(0.44, 0.62, texture2D(tValue, cq * 0.06 + time * 0.0008 + 0.2).a * 0.6 + texture2D(tValue, cq * 0.21).r * 0.4);
            above = mix(above * 0.72, skyLowSun * 0.32 + skyLight * 0.35 + lamp * 0.25, puffs * 0.75);
            vec3 reflection = mix(above, mirrored, block) * (kind > 1.5 && kind < 2.5 ? mix(vec3(0.72, 0.90, 1.05), vec3(1.0), edgeOf(N, toEye)) : vec3(0.9));
            // a hard flash of low sun in the panes
            reflection += lamp * pow(max(dot(R, LIGHT), 0.0), 900.0) * 26.0 * (1.0 - block);
            float edge = pow(1.0 - max(dot(N, toEye), 0.0), 4.0), mirror = (kind > 1.5 && kind < 2.5 ? 0.42 : 0.16) + 0.58 * edge;
            vec3 behind = tone * inside * lit * mix(0.30, 0.95, night) * (0.55 + 0.75 * cityHash(id * 2.3 + seed)) * (shop > 0.5 ? 0.95 : 1.0);
            // far away single windows blur together: keep a sparkle of groups
            vec3 crowd = vec3(1.0, 0.54, 0.20) * mix(0.02, late, night) * (0.35 + 1.3 * step(0.45, cityHash(floor(cell / vec2(2.0, 1.0)) + seed))) * 0.75;
            shine = (reflection * mirror + mix(behind, crowd, blur) * (1.0 - mirror * 0.8)) * glass;
            // the wall itself
            vec2 q = vec2(vWall.x * vSize.x, vWall.y);
            if (kind < 0.5) { vec2 tl = q * vec2(4.0, 7.0); diffuseColor.rgb *= 0.84 + 0.16 * cityHash(floor(tl)) * smoothstep(90.0, 15.0, away) + 0.12 * grain.r; diffuseColor.rgb *= 1.0 - 0.28 * max(band(fract(tl.x), 0.0, 0.07), band(fract(tl.y), 0.0, 0.10)) * smoothstep(45.0, 12.0, away); }
            else diffuseColor.rgb *= (0.82 + 0.30 * grain.r) * (1.0 - 0.10 * band(fract(q.y / high), 0.0, 0.04));
            if (shop > 0.5) diffuseColor.rgb *= mix(vec3(0.45, 0.42, 0.48), vec3(0.9, 0.7, 0.6), more);
            if (kind > 1.5 && kind < 2.5 && shop < 0.5) diffuseColor.rgb *= 0.55;
            // rain streaks, and sills that catch the light
            diffuseColor.rgb *= 1.0 - 0.25 * smoothstep(0.55, 0.8, texture2D(tValue, vec2(q.x * 0.21, q.y * 0.012) + seed * 0.13).r);
            diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + 0.5 * band(f.y, hole.z - 0.07, hole.z) * band(f.x, hole.x - 0.04, hole.y + 0.04) * (1.0 - blur)), vec3(0.012, 0.016, 0.022), glass);
          } else if (kind < 12.5) {
            // ---------- roads, sidewalks and the park ----------
            vec2 p = vWall.xy; float a = abs(mod(p.x + 345.0 + 69.0, 138.0) - 69.0), s = abs(mod(p.y + 462.0 + 57.75, 115.5) - 57.75);
            float fine = texture2D(tValue, vAt.xz * 0.43).b, wide = texture2D(tValue, vAt.xz * 0.021).r, wet = 0.0;
            if (kind < 10.5) {
              diffuseColor.rgb = vec3(0.062, 0.060, 0.070) * (0.72 + 0.40 * fine + 0.45 * wide);
              // patches and tyre tracks
              diffuseColor.rgb *= 1.0 - 0.22 * step(0.80, cityHash(floor(vAt.xz / vec2(3.1, 5.3)))) ;
              bool onAvenue = a < 8.2 && abs(p.y) < 470.0, onStreet = s < 5.6 && abs(p.x) < 352.0, cross = onAvenue && onStreet;
              float white = 0.0, yellow = 0.0;
              if (onAvenue && s > 5.6) {
                yellow = band(a, 0.10, 0.22) * step(10.0, s);
                white = band(a, 3.74, 3.86) * band(fract(p.y / 9.0), 0.0, 0.34) * step(10.4, s);
                white = max(white, band(s, 6.0, 8.8) * band(fract(p.x / 1.2 + 0.25), 0.0, 0.5));
                white = max(white, band(s, 9.6, 10.0) * step(0.3, a));
              } else if (onStreet && a > 8.2) {
                yellow = band(s, 0.0, 0.07) * step(12.8, a);
                white = max(band(a, 8.7, 11.7) * band(fract(p.y / 1.2 + 0.25), 0.0, 0.5), band(a, 12.4, 12.8) * step(0.2, s));
                white = max(white, band(s, 3.45, 3.53) * step(17.0, a) * 0.7);
              } else if (!cross) diffuseColor.rgb = vec3(0.24, 0.225, 0.21) * (0.7 + 0.5 * fine);      // promenade by the water
              float worn = 0.55 + 0.45 * smoothstep(0.35, 0.6, fine * 0.5 + wide * 0.5);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.60, 0.58), white * worn * 0.85);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.42, 0.05), yellow * worn * 0.9);
              wet = 0.35 + 0.65 * smoothstep(0.46, 0.66, wide);
            } else if (kind < 11.5 || p.x < -54.0 || p.x > 192.0 || p.y < -334.5 || p.y > -12.0) {
              diffuseColor.rgb = vec3(0.27, 0.255, 0.245) * (0.74 + 0.36 * fine + 0.22 * wide);
              diffuseColor.rgb *= 1.0 - 0.30 * max(band(fract(p.x / 1.5), 0.0, 0.025), band(fract(p.y / 1.5), 0.0, 0.025)) * smoothstep(90.0, 20.0, away);
              diffuseColor.rgb *= 1.0 - 0.35 * step(0.988, cityHash(floor(vAt.xz * 11.0)));           // old chewing gum
              wet = 0.12;
            } else {
              float path = max(1.0 - smoothstep(3.0, 3.6, a), 1.0 - smoothstep(2.4, 3.0, s));
              diffuseColor.rgb = mix(mix(vec3(0.075, 0.115, 0.026), vec3(0.20, 0.17, 0.05), smoothstep(0.35, 0.7, wide)), vec3(0.30, 0.24, 0.17), path) * (0.7 + 0.5 * fine);
            }
            // pools of lamplight
            vec2 la = vec2(a - 7.0, mod(p.y + 462.0, 38.5) - 19.25), ls = vec2(mod(p.x + 345.0, 34.5) - 17.25, s - 4.3);
            float pool = exp(-dot(la, la) / 48.0) + exp(-dot(ls, ls) / 40.0) + 0.10;
            shine = diffuseColor.rgb * night * (vec3(1.0, 0.60, 0.27) * pool * 2.6 + neon * 0.75);
            // damp asphalt mirrors the sky, and smears the neon towards you
            vec3 R = reflect(-toEye, vec3(0.0, 1.0, 0.0)); float f0 = 0.03 + 0.75 * pow(1.0 - max(toEye.y, 0.0), 4.0);
            vec2 q = vAt.xz + R.xz * 14.0; float smear = texture2D(tValue, vAt.xz * 0.037).r;
            shine += (skyBase(R) * 0.25 + neonAt(q) * night * (0.35 + 0.65 * smoothstep(0.35, 0.70, smear)) * 0.95) * f0 * wet * smoothstep(400.0, 120.0, away);
          } else if (kind < 13.5) {
            diffuseColor.rgb *= 0.80 + 0.35 * grain.r;
            shine = diffuseColor.rgb * neon * night * exp(-up / 9.0) * 1.6;
          } else if (kind < 14.5) {
            vec3 ink = texture2D(tSigns, vWall.xy).rgb; float buzz = 0.92 + 0.08 * sin(time * 31.0 + vAt.x) * sin(time * 7.3 + vAt.z);
            diffuseColor.rgb = ink * 0.5; shine = ink * (0.30 + 3.4 * night) * buzz;
          } else if (kind < 15.5) {
            // giant screens: slow, bright, made-up pictures, one after the other
            vec2 q = vWall.xy; float t = time * 0.12 + seed * 0.37, scene = floor(t), h = fract(t);
            vec3 A = mix(vec3(0.30, 0.05, 0.62), vec3(0.95, 0.10, 0.45), cityHash(vec2(scene, seed))), B = mix(vec3(0.05, 0.75, 0.80), vec3(1.0, 0.72, 0.18), cityHash(vec2(seed, scene)));
            float wave = 0.5 + 0.5 * sin(q.y * 6.0 + sin(q.x * 5.0 + time * 0.8) * 1.3 + time * 0.5), moon = smoothstep(0.02, 0.0, length(q - vec2(0.45, 0.62)) - 0.2);
            vec3 pic = mix(A, B, scene * 0.5 == floor(scene * 0.5) ? smoothstep(0.35, 0.65, wave) : q.y * 0.6 + 0.4 * wave);
            pic = mix(pic, vec3(1.0, 0.92, 0.62), moon * step(0.4, cityHash(vec2(scene + 4.0, seed))));
            float towers = step(q.y, 0.10 + 0.22 * cityHash(vec2(floor(q.x * 11.0), seed))); pic *= 1.0 - 0.85 * towers;
            pic *= smoothstep(0.0, 0.06, h) * smoothstep(1.0, 0.94, h) * (0.85 + 0.15 * band(fract(q.y * 60.0), 0.0, 0.7));
            diffuseColor.rgb = pic * 0.3; shine = pic * (0.55 + 1.5 * night);
          } else if (kind < 16.5) { shine = vec3(1.0, 0.70, 0.36) * night * 7.0; }
          else if (kind < 17.5) { diffuseColor.rgb *= 0.55 + 0.5 * grain.r; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.15, 0.17), 0.4); }
          else if (kind < 18.5) {
            float which = floor(seed / 3.0), now = which < 0.5 ? signals.x : which < 1.5 ? signals.y : which < 2.5 ? signals.z : signals.w;
            float on = abs(now - mod(seed, 3.0)) < 0.5 ? 1.0 : 0.0, disc = 1.0 - smoothstep(0.8, 1.0, length(vWall.xy));
            shine = diffuseColor.rgb * on * disc * 3.4; diffuseColor.rgb *= 0.12;
          } else if (kind > 19.5) { shine = diffuseColor.rgb * (0.25 + 3.6 * night) * (0.94 + 0.06 * sin(time * 2.1 + vAt.x * 0.2)); diffuseColor.rgb *= 0.6; }
          else {
            float leaf = texture2D(tValue, vAt.xz * 0.9 + vAt.y * 0.7).b; if (leaf < 0.36) discard;
            diffuseColor.rgb *= 0.55 + 0.9 * leaf; shine = diffuseColor.rgb * night * (vec3(1.0, 0.62, 0.3) * 0.7 + neon * 0.5);
          }
          // daylight hardly reaches the bottom of the street canyons; at night the neon does
          float deep = kind < 9.5 ? smoothstep(-6.0, 46.0, up) : 0.55; diffuseColor.rgb *= mix(0.55, 1.0, deep);
          if (kind < 9.5) shine += diffuseColor.rgb * neon * night * exp(-up / 8.0) * 1.25;
          sunlight = cloudShade(vAt.xz) * mix(1.0, smoothstep(4.0, 60.0, up), smoothstep(170.0, 250.0, away));
          totalEmissiveRadiance += shine;`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${Game.rimLight(0.35)}`);
      // the sky functions must exist before the city code uses them
      shader.fragmentShader = shader.fragmentShader.replace('#include <fog_pars_fragment>', '').replace('float cityGlass;', '#include <fog_pars_fragment>');
    };
    return m;
  }

  Game.createCity = (scene) => {
    const material = cityMaterial(), middle = { value: new THREE.Vector2() };
    material.userData.middle = middle;
    const glowMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...Game.air, scale: { value: 800 } },
      vertexShader: `attribute float big; attribute vec3 tint; uniform float scale, night; varying vec3 vTint;
        void main() { vec4 p = viewMatrix * modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; float d = max(-p.z, 1.0);
          float g = night * (1.0 - smoothstep(2600.0, 5200.0, d)) * smoothstep(0.0, 5.0, d); vTint = tint * g; gl_PointSize = clamp(big * scale / d, 1.6, 260.0); if (g < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: 'varying vec3 vTint; void main() { float a = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0); gl_FragColor = vec4(vTint * (a * a * 0.20 + pow(a, 7.0) * 0.45), 1.0); }',
    });
    let shown = null, work = null, parts = [];
    function clear() { for (const p of parts) { scene.remove(p); p.geometry.dispose(); } parts = []; shown = null; }
    function show(city, made) {
      clear();
      shown = city;
      middle.value.set(city.x, city.z);
      const put = (o) => { o.position.set(city.x, 0, city.z); o.updateMatrixWorld(); o.matrixAutoUpdate = false; scene.add(o); parts.push(o); return o; };
      const big = put(new THREE.Mesh(made.big, material)); big.castShadow = big.receiveShadow = true;
      for (const g of made.details) { const m = put(new THREE.Mesh(g, material)); m.castShadow = m.receiveShadow = true; m.userData.detail = true; }
      const g = new THREE.BufferGeometry(), n = made.glows.length / 7, at = new Float32Array(n * 3), size = new Float32Array(n), tint = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { const o = made.glows.slice(k * 7, k * 7 + 7); at.set(o.slice(0, 3), k * 3); size[k] = o[3]; tint.set(o.slice(4), k * 3); }
      g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('big', new THREE.BufferAttribute(size, 1)); g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
      put(new THREE.Points(g, glowMaterial)).renderOrder = 8;
    }
    const me = {
      get here() { return shown; }, get details() { return parts.filter((p) => p.userData.detail); },
      stats: () => ({ shown: shown && shown.key, parts: parts.length, triangles: parts.reduce((n, p) => n + (p.isMesh ? p.geometry.index.count / 3 : 0), 0) }),
      update(focus, everything) {
        glowMaterial.uniforms.scale.value = innerHeight * 0.85;
        const city = Game.cityAt(focus.x, focus.z), away = Game.cityEdge(focus.x, focus.z);
        Game.cityMood = 1 - smooth(350, 1700, away);
        if (shown && (shown !== city || away > 7000)) clear();
        if (!shown && away < 6200) {
          if (!work || work.city !== city) work = { city, steps: build(city) };
          const until = performance.now() + 3;
          do { const { done, value } = work.steps.next(); if (done) { show(city, value); work = null; break; } } while (everything || performance.now() < until);
        }
        for (const p of parts) if (p.userData.detail) { const d = p.geometry.boundingSphere.center.distanceTo(tmp.set(focus.x - city.x, focus.y, focus.z - city.z)); p.visible = d < 900; p.castShadow = d < 300; }
      },
    };
    const tmp = new THREE.Vector3();
    return me;
  };
})();
