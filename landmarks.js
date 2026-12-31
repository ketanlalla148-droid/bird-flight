// Special places: tunnels and sea-caves through rock walls, stone arches, slot canyons, sea stacks,
// and cliffs for waterfalls.
//
// The ground (heightAt) can't have overhangs, so these are solid 3D rock on top of it. Each place has
// a distance function: rock(x, y, z) = metres to the nearest rock, negative inside. The same function
// builds the visible shape and stops the bird, so what you see is exactly what you can touch.
(() => {
  const { noise, smooth } = Game;
  const CELL = Game.config.world.landmarkSpacing, MARGIN = 420;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // rounded "and" / "or" of two solids
  const both = (a, b, k) => Math.max(a, b) + Math.max(k - Math.abs(a - b), 0) ** 2 / (4 * k);
  const either = (a, b, k) => Math.min(a, b) - Math.max(k - Math.abs(a - b), 0) ** 2 / (4 * k);
  // lumpy 3D variation out of three slices of the 2D noise
  const lumps = (x, y, z, s) => (noise(x * s + 11, y * s) + noise(y * s + 37, z * s) + noise(z * s + 71, x * s)) * 0.55;

  const sites = new Map();
  let lastKey = null, lastSite = null;
  // Each big square of land has at most one special place, well inside it, so neighbours never overlap.
  Game.siteAt = (x, z) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), key = cx * 1048576 + cz;
    if (key === lastKey) return lastSite;
    let site = sites.get(key);
    if (site === undefined) {
      if (sites.size > 4000) sites.clear();
      sites.set(key, site = choose(cx, cz));
    }
    lastKey = key; lastSite = site;
    return site;
  };

  function choose(cx, cz) {
    let s = (Math.imul(cx, 83492791) ^ Math.imul(cz, 29986577) ^ 0x5bd1e995) >>> 0;
    const random = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 4; i++) random();
    const kinds = [fall, canyon, cave, stacks, arch], first = Math.floor(random() * 5);
    for (let k = 0; k < 5; k++) {
      const make = kinds[(first + k * 2) % 5];
      let best = null;
      for (let i = 0; i < 46; i++) {
        const x = (cx + (MARGIN + random() * (CELL - 2 * MARGIN)) / CELL) * CELL;
        const z = (cz + (MARGIN + random() * (CELL - 2 * MARGIN)) / CELL) * CELL;
        if (Game.cityEdge(x, z) < 900) continue;
        const idea = make.judge(x, z, random);
        if (idea && (!best || idea.score > best.score)) best = idea;
      }
      if (best) return finish(make.build(best, random), cx, cz);
    }
    return null;
  }

  // Local directions: a = along (through the tunnel, or inland), v = across.
  function frame(x, z, dx, dz) {
    return {
      x, z, dx, dz,
      a: (px, pz) => (px - x) * dx + (pz - z) * dz,
      v: (px, pz) => (px - x) * -dz + (pz - z) * dx,
      wx: (a, v) => x + a * dx - v * dz,
      wz: (a, v) => z + a * dz + v * dx,
    };
  }
  function finish(site, cx, cz) {
    site.key = cx + ',' + cz;
    const { f, box } = site;
    // metres to rock; far away it only needs to be roughly right
    site.rock = (x, y, z) => {
      const a = f.a(x, z), v = f.v(x, z);
      const out = Math.max(box[0] - a, a - box[1], box[2] - v, v - box[3], y - box[5]);
      if (out > 0) return out + 2;
      return site.solid(a, v, y, x, z);
    };
    return site;
  }
  // Metres to the nearest 3D rock (not the ground). 1000 = nothing here.
  Game.rockAt = (x, y, z) => {
    const site = Game.siteAt(x, z), rock = site ? site.rock(x, y, z) : 1000;
    return Math.min(rock, Game.builtAt(x, y, z), Game.boulderAt(x, y, z), Game.roadSolid(x, y, z));       // houses, bridges and towers: villages.js; river stones: rivers.js
  };

  // ---------- a high rock wall with a tunnel straight through; in a lake it is a sea-cave ----------
  const cave = {
    judge(x, z, random) {
      const base = Game.baseHeight(x, z);
      const turn = random() * Math.PI, dx = Math.sin(turn), dz = Math.cos(turn);
      let low = base, high = base;
      for (const d of [-190, -120, -60, 60, 120, 190]) {
        const h = Game.baseHeight(x + dx * d, z + dz * d);
        low = Math.min(low, h); high = Math.max(high, h);
      }
      const sea = base < -4 && high < -1.5;
      if (!sea && (base < 4 || base > 90 || high - low > 13 || low < 2 || Math.abs(Game.riverAt(x, z)) < 230)) return null;
      return { x, z, dx, dz, sea, floor: sea ? -5 : low + 0.5, score: (sea ? 9 : 0) - (high - low) + random() * 6 };
    },
    build({ x, z, dx, dz, sea, floor }, random) {
      const f = frame(x, z, dx, dz), seed = random() * 90;
      const R = 18 + random() * 3, W = R + 34, swing = 6 + random() * 6, tall = 74 + random() * 24, thick = 50 + random() * 10;
      const axis = (a) => swing * Math.sin(a / 70 + seed);
      const middle = (sea ? 0 : floor) + R * (sea ? 0.55 : 0.70);
      const wall = (a, v) => {
        const b = a + 13 * noise(v * 0.018 + seed, seed), t = Math.abs(b) / thick;
        return tall * (1 + 0.22 * noise(v * 0.021, seed + 5) + 0.10 * noise(v * 0.07, a * 0.05 + seed))
          / (1 + t ** 4) * (1 - smooth(55, 185, Math.abs(v + 12 * noise(a * 0.02, seed))));
      };
      // two holes in the roof, for daylight
      const holes = [-26, 24].map((a, i) => ({ a: a + random() * 6, v: axis(a) + (i ? 4 : -4), r: 5.5 + random() * 2 }));
      let ca = NaN, cv = NaN, top = 0;
      const site = {
        kind: sea ? 'sea-cave' : 'tunnel', f, R, W, axis, middle, floor, holes, length: 130,
        reach: 215, box: [-150, 150, -W - swing - 2, W + swing + 2, floor - 8, middle + tall + 60],
        gate: { x: f.wx(-150, axis(-150)), y: middle + 2, z: f.wz(-150, axis(-150)), dx, dz },
        sculpt(px, pz, h, carve) {
          const a = f.a(px, pz), v = f.v(px, pz);
          if (Math.abs(a) > 215 || Math.abs(v) > 215) return h;
          const up = Math.max(h, sea ? -8 : h) + wall(a, v);
          // clear the way for the tunnel (only on nearby, detailed ground: see terrain.js)
          if (carve && up > floor && Math.abs(v - axis(a)) < R + 12 && Math.abs(a) < 150) return lerp(floor, up, smooth(100, 150, Math.abs(a)));      // slopes back up to the meadow
          return up;
        },
        solid(a, v, y, px, pz) {
          if (a !== ca || v !== cv) { ca = a; cv = v; top = site.sculpt(px, pz, Game.baseHeight(px, pz), false); }
          const off = v - axis(a), rough = lumps(px, y, pz, 0.075) * 2.6 + lumps(px, y, pz, 0.021) * 3.5;
          // slightly proud of the ground in the middle, dipping under it at the sides: no visible seam
          const lid = (y - top - 0.9 + 5 * smooth(W - 9, W - 1, Math.abs(off)) + 6 * smooth(122, 144, Math.abs(a))) * 0.62;
          const tube = Math.hypot(off * 0.94, y - middle) - R - rough;
          let hollow = tube;
          for (const o of holes) if (y > middle) hollow = Math.min(hollow, Math.hypot(a - o.a, v - o.v) - o.r - rough * 0.5);
          let d = Math.max(both(lid, -hollow, 4), Math.abs(off) - W);
          if (!sea) d = Math.min(d, Math.max(y - lerp(floor, top, smooth(100, 150, Math.abs(a))) - 0.5 - rough * 0.12 + 2 * smooth(105, 135, Math.abs(a)), Math.abs(off) - R + 1, Math.abs(a) - 148, (floor - top) * 0.5));
          return d;
        },
      };
      return site;
    },
  };

  // ---------- a free-standing natural stone arch ----------
  const arch = {
    judge(x, z, random) {
      const h = Game.baseHeight(x, z);
      if (h < -9 || h > 60) return null;
      const turn = (random() - 0.5) * 2.2, dx = Math.sin(turn), dz = -Math.cos(turn);
      let uneven = 0;
      for (const d of [-60, 60]) uneven += Math.abs(Game.baseHeight(x - dz * d, z + dx * d) - h) + Math.abs(Game.baseHeight(x + dx * d, z + dz * d) - h);
      if (uneven > 60) return null;
      const river = Math.abs(Game.riverAt(x, z));      // best of all: an arch right over a river
      return { x, z, dx, dz, h, score: (river < 12 ? 14 : 0) - uneven * 0.3 - Math.abs(h) * 0.12 + random() * 8 };
    },
    build({ x, z, dx, dz, h }, random) {
      const f = frame(x, z, dx, dz), base = Math.max(h, -3);
      const A = 33 + random() * 9, B = 42 + random() * 12, thick = 8.5 + random() * 2.5, lean = (random() - 0.5) * 0.25;
      const site = {
        kind: 'arch', f, reach: 85, box: [-26, 26, -A - 34, A + 34, base - 22, base + B + 24],
        gate: { x, y: base + B * 0.45, z, dx, dz },
        solid(a, v, y, px, pz) {
          const h1 = y - base, across = v + h1 * lean;
          const e = Math.hypot(across / A, h1 / B);
          const ring = (e - 1) * lerp(A, B, clamp(h1 / B, 0, 1)) * 0.92;
          const t = thick * (1 + 0.55 * smooth(B * 0.6, -6, h1) + 0.15 * Math.sin(v * 0.07));
          const rough = lumps(px, y * 0.6, pz, 0.055) * 4.2 + lumps(px, y, pz, 0.17) * 1.3;
          // weathered layers stick out as ledges
          const ledges = Math.sin(y * 0.42 + v * 0.03) * 0.7;
          let d = Math.hypot(ring, a * 0.86) - t - rough - ledges;
          // one foot grows out of a bigger rock
          d = either(d, Math.hypot(a * 0.95, (v - A - 9), (h1 + 4) * 0.75) - 17 - rough * 1.4, 7);
          return d * 0.8;
        },
      };
      return site;
    },
  };

  // ---------- a narrow winding gorge between high walls, usually with a river in it ----------
  const canyon = {
    judge(x, z, random) {
      const base = Game.baseHeight(x, z), LONG = 170;
      let river = Game.riverAt(x, z), dx, dz, bends = null, floor;
      if (Math.abs(river) < 260 && base < 60) {
        // slide onto the river, then follow it both ways
        for (let i = 0; i < 6; i++) {
          const gx = Game.riverAt(x + 4, z) - Game.riverAt(x - 4, z), gz = Game.riverAt(x, z + 4) - Game.riverAt(x, z - 4), g = Math.hypot(gx, gz) || 1;
          x -= gx / g * river * 0.9; z -= gz / g * river * 0.9; dx = -gz / g; dz = gx / g;
          river = Game.riverAt(x, z);
        }
        if (Math.abs(river) > 3) return null;
        const f = frame(x, z, dx, dz), side = Math.sign(Game.riverAt(f.wx(0, 8), f.wz(0, 8)));
        bends = new Float32Array(41);
        for (const way of [1, -1]) {
          let v = 0;
          for (let k = 1; k <= 20; k++) {
            const a = way * k * 10;
            for (let i = 0; i < 4; i++) v -= clamp(Game.riverAt(f.wx(a, v), f.wz(a, v)) * side, -10, 10) * 0.8;
            bends[20 + way * k] = v;
            if (Math.abs(v) > 62 || Math.abs(Game.riverAt(f.wx(a, v), f.wz(a, v))) > 5) return null;
          }
        }
        // solid land on both banks, no lake
        for (const a of [-140, 0, 140]) for (const v of [-75, 75]) {
          const h = Game.baseHeight(f.wx(a, v + bends[20 + a / 10]), f.wz(a, v + bends[20 + a / 10]));
          if (h < 1 || h > 120) return null;
        }
        floor = 0;
      } else {
        const turn = random() * Math.PI;
        dx = Math.sin(turn); dz = Math.cos(turn);
        let low = base, high = base;
        for (const d of [-210, -140, -70, 70, 140, 210]) { const h = Game.baseHeight(x + dx * d, z + dz * d); low = Math.min(low, h); high = Math.max(high, h); }
        if (base < 5 || base > 90 || high - low > 14 || low < 3 || Math.abs(river) < 260) return null;
        floor = low + 0.4;
      }
      return { x, z, dx, dz, bends, floor, LONG, score: (bends ? 25 : 0) + random() * 6 };
    },
    build({ x, z, dx, dz, bends, floor, LONG }, random) {
      const f = frame(x, z, dx, dz), seed = random() * 90, tall = 56 + random() * 26, half = 11.5 + random() * 2.5, swing = 12 + random() * 8;
      const axis = bends
        ? (a) => { const t = clamp(a / 10 + 20, 0, 39.999), i = Math.floor(t), u = t - i; return bends[i] * (1 - u) + bends[i + 1] * u; }
        : (a) => swing * Math.sin(a / 48 + seed);
      const gap = (a, y) => half + 2.6 * noise(a * 0.021, seed) + clamp(y - floor, 0, 90) * 0.075;       // a little wider at the top
      const wall = (a, off) => tall * (1 + 0.20 * noise(off * 0.02, a * 0.012 + seed) + 0.09 * noise(a * 0.06, off * 0.05 + seed))
        / (1 + (Math.abs(a + 16 * noise(off * 0.02 + seed, seed)) / 128) ** 6) * (1 - smooth(112, 158, Math.abs(a))) * (1 - smooth(34, 175, Math.abs(off)));
      // boulders jammed across the slot: fly over or under them
      const beams = [-78, -8, 66].map((a, i) => ({ a: a + random() * 16, y: floor + [21, 34, 17][i] + random() * 6, r: 3.4 + random() * 1.4, tilt: (random() - 0.5) * 0.35 }));
      const ending = (a) => smooth(116, 152, Math.abs(a));
      let ca = NaN, cv = NaN, top = 0;
      const site = {
        kind: 'canyon', f, axis, middle: floor + 14, floor, beams, gap, length: LONG, reach: 330,
        bare: (px, pz) => { const a = f.a(px, pz); return Math.abs(a) < LONG + 40 && Math.abs(f.v(px, pz) - axis(a)) < half + 20; },
        box: [-LONG - 8, LONG + 8, -118, 118, floor - 8, floor + tall * 1.35 + 14],
        gate: { x: f.wx(-LONG, axis(-LONG)), y: floor + 16, z: f.wz(-LONG, axis(-LONG)), dx, dz },
        sculpt(px, pz, h, carve) {
          const a = f.a(px, pz), v = f.v(px, pz);
          if (Math.abs(a) > 240 || Math.abs(v) > 250) return h;
          const off = v - axis(a), rise = wall(a, off), up = h + Math.max(0, floor - h) * smooth(1, 9, rise) + rise;
          if (carve === false) return up;
          // a clean cut hidden inside the rock slab; towards the ends it opens into an ordinary little valley
          const t = ending(a), bank = smooth(lerp(half + 11.5, half - 1, t), lerp(half + 12, half + 38, t), Math.abs(off));
          return lerp(bends ? h : lerp(floor, up, smooth(LONG - 10, LONG + 45, Math.abs(a))), up, bank);
        },
        solid(a, v, y, px, pz) {
          if (a !== ca || v !== cv) {
            const h = Game.baseHeight(px, pz), t = ending(a);
            ca = a; cv = v; top = site.sculpt(px, pz, h, false);
            if (t > 0) top = lerp(top, site.sculpt(px, pz, h, true) - 5, t);      // the slab sinks into the ground
          }
          const off = Math.abs(v - axis(a)), rough = lumps(px, y * 0.7, pz, 0.075) * 2.0 + lumps(px, y, pz, 0.021) * 2.6 + Math.sin(y * 0.55 + a * 0.02) * 0.55;
          const lid = (y - top - 0.9 + 6 * smooth(half + 24, half + 33, off)) * 0.62;
          let d = Math.max(both(lid, gap(a, y) + rough - off, 3), off - half - 34, Math.abs(a) - LONG);
          for (const b of beams) if (Math.abs(a - b.a) < 14) {
            const s = v - axis(a), bar = Math.hypot(a - b.a, (y - b.y - s * b.tilt) * 1.05) - b.r * (1 + 0.0035 * s * s) - rough * 0.5;
            d = either(d, Math.max(bar, off - half - 10), 5);
          }
          return d * 0.85;
        },
      };
      return site;
    },
  };

  // ---------- rock pillars standing in a lake, in a zigzag to slalom through ----------
  const stacks = {
    judge(x, z, random) {
      if (Game.baseHeight(x, z) > -7) return null;
      const turn = random() * Math.PI, dx = Math.sin(turn), dz = Math.cos(turn);
      let deep = -99;
      for (const a of [-140, -70, 0, 70, 140]) for (const v of [-40, 40]) deep = Math.max(deep, Game.baseHeight(x + dx * a - dz * v, z + dz * a + dx * v));
      if (deep > -2.5) return null;
      return { x, z, dx, dz, score: -deep + random() * 8 };
    },
    build({ x, z, dx, dz }, random) {
      const f = frame(x, z, dx, dz), list = [], seed = random() * 90;
      for (let i = 0; i < 9; i++) {
        const side = i % 2 ? 1 : -1;
        list.push({ a: -124 + i * 31 + (random() - 0.5) * 8, v: side * (9 + random() * 6), r: 6.5 + random() * 3.5, top: 26 + random() * 34, lean: (random() - 0.5) * 0.10 });
        // outer ones, for looks and for longer routes
        if (random() < 0.7) list.push({ a: -124 + i * 31 + (random() - 0.5) * 12, v: side * (43 + random() * 10), r: 5 + random() * 4, top: 12 + random() * 26, lean: (random() - 0.5) * 0.12 });
      }
      const main = list.filter((p) => Math.abs(p.v) < 20), j = 3 + Math.floor(random() * 2), p = main[j], q = main[j + 1];
      const spanY = Math.min(p.top, q.top) - 7;      // two of them are joined by a bridge of rock
      return {
        kind: 'sea stacks', f, main, reach: 180, solidReach: 150, box: [-150, 150, -70, 70, -12, 72],
        gate: { x: f.wx(-150, 0), y: 14, z: f.wz(-150, 0), dx, dz },
        solid(a, v, y, px, pz) {
          let d = 1e3;
          const rough = lumps(px, y * 0.45, pz, 0.075) * 3.4 + lumps(px, y, pz, 0.18) * 1.2 + Math.sin(y * 0.5 + seed) * 0.5;
          for (const s of list) {
            const da = a - s.a - y * s.lean, dv = v - s.v + y * s.lean * 0.6, far = Math.hypot(da, dv);
            if (far - s.r > d + 9) continue;
            const r = s.r * (1.06 - 0.32 * clamp(y / s.top, 0, 1) + 0.55 * Math.exp(-(y + 3) / 5));
            d = Math.min(d, both(far - r - rough, (y - s.top) * 0.8 - rough * 0.8, 4));
          }
          const t = clamp(((a - p.a) * (q.a - p.a) + (v - p.v) * (q.v - p.v)) / ((q.a - p.a) ** 2 + (q.v - p.v) ** 2), 0, 1);
          const bar = Math.hypot(a - lerp(p.a, q.a, t), v - lerp(p.v, q.v, t), (y - spanY - 5 * Math.sin(t * 3.14)) * 0.9) - 3.6 - rough * 0.6;
          return either(d, bar, 5) * 0.8;
        },
      };
    },
  };

  // ---------- stepped cliffs above a lake, for a waterfall ----------

  const fall = {
    judge(x, z, random) {
      const h = Game.baseHeight(x, z);
      if (h < -3 || h > 4) return null;
      let gx = Game.baseHeight(x + 35, z) - Game.baseHeight(x - 35, z), gz = Game.baseHeight(x, z + 35) - Game.baseHeight(x, z - 35);
      const g = Math.hypot(gx, gz);
      if (g < 1.5) return null;
      gx /= g; gz /= g;
      // walk back to the exact waterline
      let px = x, pz = z;
      for (let i = 0; i < 14; i++) {
        const now = Game.baseHeight(px, pz);
        px -= gx * clamp(now * 2.5, -8, 8); pz -= gz * clamp(now * 2.5, -8, 8);
      }
      if (Math.abs(Game.baseHeight(px, pz)) > 1.2 || Math.hypot(px - x, pz - z) > 60) return null;
      if (Game.baseHeight(px - gx * 45, pz - gz * 45) > -2 || Game.baseHeight(px - gx * 110, pz - gz * 110) > -2) return null;
      if (Game.baseHeight(px + gx * 70, pz + gz * 70) > 60) return null;
      const behind = Game.baseHeight(px + gx * 260, pz + gz * 260);
      if (behind < 8) return null;
      return { x: px, z: pz, dx: gx, dz: gz, score: Math.min(behind, 220) * 0.1 + random() * 6 };
    },
    build({ x, z, dx, dz }, random) {
      const f = frame(x, z, dx, dz), T = 92 + random() * 38, seed = random() * 90;
      const sculpt = (px, pz, h) => {
        const a = f.a(px, pz), v = f.v(px, pz);
        if (a < -30 || a > 400 || Math.abs(v) > 260) return h;
        const w = Math.abs(v + 26 * noise(a * 0.012 + seed, seed));
        const cliff = T * (1 + 0.16 * noise(v * 0.013, a * 0.013 + seed)) * smooth(6 + 14 * noise(v * 0.025, seed), 122, a)
          * (1 + 0.13 * noise(v * 0.055 + seed, a * 0.012) * smooth(10, 24, Math.abs(v)) + 0.06 * noise(v * 0.13, a * 0.03 + seed) * smooth(10, 24, Math.abs(v)))
          * (1 - smooth(70, 235, w)) * (1 - smooth(210, 390, a) * 0.9);
        // take the higher of hill and cliff, rounded where they meet
        const k = 14, d = h - cliff;
        return cliff < 0.5 ? h : Math.max(h, cliff) + Math.max(k - Math.abs(d), 0) ** 2 / (4 * k) * smooth(0.5, 14, cliff);
      };
      const ground = (a, v) => { const px = f.wx(a, v), pz = f.wz(a, v); return sculpt(px, pz, Game.baseHeight(px, pz)); };
      const steps = [];
      for (let k = 0, a = -2; k < 3; k++, a += 36) {
        steps.push({ a, top: Math.max(ground(a + 34, 0) + 2, (steps[k - 1] ? steps[k - 1].top : 0) + 12), w: 50 - k * 6, bend: (random() - 0.5) * 10 });
      }
      const last = steps[2], mid = (a) => 3 * Math.sin(a * 0.04 + seed);
      const site = {
        kind: 'waterfall', f, sculpt, ground, steps, mid, reach: 400, solidReach: 130,
        box: [-14, last.a + 62, -66, 66, -12, last.top + 9],
        gate: { x: f.wx(-60, 0), y: 30, z: f.wz(-60, 0), dx, dz },
        solid(a, v, y, px, pz) {
          const near = v - mid(a), calm = smooth(5, 14, Math.abs(near));       // smooth rock behind the water
          const ribs = lumps(px * 1.6, y * 0.35, pz * 1.6, 0.06) * 10 * calm + lumps(px, y, pz, 0.16) * 1.3 * (0.3 + 0.7 * calm);
          let d = 1e3;
          for (const s of steps) {
            const front = s.a - a + 0.010 * near * near - ribs + (y - s.top) * -0.05;
            const block = both(both(front, Math.abs(v - s.bend * 0.3) - s.w - ribs * 1.6, 4), (y - s.top) - 2.2 * calm - ribs * 0.45 + 6 * noise(v * 0.05 + seed, s.a) * calm, 2.2);
            d = Math.min(d, Math.max(block, a - s.a - 58));
          }
          // the stream bed, cut into every step
          return d * 0.8;
        },
      };
      return site;
    },
  };

  // ---------- turn a distance function into a mesh ("surface nets") ----------
  function* carveMesh(site) {
    const { f, box } = site, C = site.kind === 'arch' ? 2.0 : 2.8;
    const nx = Math.ceil((box[1] - box[0]) / C) + 1, nz = Math.ceil((box[3] - box[2]) / C) + 1, ny = Math.ceil((box[5] - box[4]) / C) + 1;
    const D = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * nx + i) * ny + j;
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const a = box[0] + i * C, v = box[2] + k * C, x = f.wx(a, v), z = f.wz(a, v);
      const edge = i === 0 || k === 0 || i === nx - 1 || k === nz - 1;
      for (let j = 0; j < ny; j++) D[at(i, j, k)] = edge ? 1 : site.solid(a, v, box[4] + j * C, x, z);
      if (i % 6 === 5) yield;
    }
    const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], nor = [], index = [];
    const mx = f.x, mz = f.z;
    for (let k = 0; k < nz - 1; k++) {
      for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) {
        let count = 0, sx = 0, sy = 0, sz = 0;
        const d = (p) => D[at(i + (p & 1), j + ((p >> 1) & 1), k + (p >> 2))];
        let mask = 0;
        for (let p = 0; p < 8; p++) if (d(p) < 0) mask |= 1 << p;
        if (mask === 0 || mask === 255) continue;
        for (let p = 0; p < 8; p++) for (const bit of [1, 2, 4]) {
          if (p & bit) continue;
          const q = p | bit;
          if (((mask >> p) & 1) === ((mask >> q) & 1)) continue;
          const t = d(p) / (d(p) - d(q));
          sx += (p & 1) + (bit === 1 ? t : 0); sy += ((p >> 1) & 1) + (bit === 2 ? t : 0); sz += (p >> 2) + (bit === 4 ? t : 0);
          count++;
        }
        const a = box[0] + (i + sx / count) * C, y = box[4] + (j + sy / count) * C, v = box[2] + (k + sz / count) * C;
        id[at(i, j, k)] = pos.length / 3;
        pos.push(f.wx(a, v) - mx, y, f.wz(a, v) - mz);
      }
      if (k % 3 === 2) yield;
    }
    // smooth outward direction from the slope of the distance function, and how much sky and sun each point sees
    const count = pos.length / 3, light = new Float32Array(count * 4), e = 0.9, pair = [0, 0];
    const rays = [[0, 1, 0], [0.8, 0.6, 0], [-0.8, 0.6, 0], [0, 0.6, 0.8], [0, 0.6, -0.8]];
    // is the way to the setting (1) or rising (-1) sun blocked by the rock itself?
    const open = (x, y, z, side) => {
      let free = 1;
      for (let s = 3; s < 70 && free > 0; s *= 1.5) free = Math.min(free, clamp(site.rock(x + Game.west.x * side * s * 0.95, y + s * 0.31, z + Game.west.z * side * s * 0.95) * 0.6 + 0.8, 0, 1));
      return free;
    };
    for (let n = 0; n < count; n++) {
      const x = pos[n * 3] + mx, y = pos[n * 3 + 1], z = pos[n * 3 + 2] + mz, r = site.rock;
      let gx = r(x + e, y, z) - r(x - e, y, z), gy = r(x, y + e, z) - r(x, y - e, z), gz = r(x, y, z + e) - r(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1;
      gx /= l; gy /= l; gz /= l;
      nor.push(gx, gy, gz);
      const px = x + gx * 1.5, py = y + gy * 1.5, pz = z + gz * 1.5;
      let sky = 0;
      for (const q of rays) {
        let open = 1;
        for (const s of [5, 13, 28]) open = Math.min(open, clamp(r(px + q[0] * s, py + q[1] * s, pz + q[2] * s) / (s * 0.45) + 0.55, 0, 1));
        sky += open / rays.length;
      }
      Game.horizonAt(x, z, Math.max(y, 0), pair);
      const west = open(px, py, pz, 1) * (1 - smooth(0.12, 0.30, pair[0])), east = open(px, py, pz, -1) * (1 - smooth(0.12, 0.30, pair[1]));
      let glow = 0;
      if (site.holes && y < site.middle + 6) for (const o of site.holes) {
        const a = f.a(x, z), v = f.v(x, z);
        glow += Math.exp(-((a - o.a) ** 2 + (v - o.v) ** 2) / (o.r * o.r * 2.2));
      }
      light.set([west, sky, Math.min(1, glow), east], n * 4);
      if (n % 60 === 59) yield;
    }
    const face = (a, b, c) => {
      const o = a * 3, p = b * 3, q = c * 3;
      const ux = pos[p] - pos[o], uy = pos[p + 1] - pos[o + 1], uz = pos[p + 2] - pos[o + 2];
      const wx = pos[q] - pos[o], wy = pos[q + 1] - pos[o + 1], wz = pos[q + 2] - pos[o + 2];
      const facing = (uy * wz - uz * wy) * nor[o] + (uz * wx - ux * wz) * nor[o + 1] + (ux * wy - uy * wx) * nor[o + 2];
      if (facing >= 0) index.push(a, b, c); else index.push(a, c, b);
    };
    for (let k = 1; k < nz - 1; k++) {
      for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) {
        const here = D[at(i, j, k)] < 0;
        const quad = (a, b, c, d) => { if (a >= 0 && b >= 0 && c >= 0 && d >= 0) { face(a, b, c); face(a, c, d); } };
        if (here !== D[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)]);
        if (here !== D[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i - 1, j, k)]);
        if (here !== D[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)]);
      }
      if (k % 4 === 3) yield;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('light', new THREE.BufferAttribute(light, 4));
    g.setIndex(index);
    g.computeBoundingSphere();
    return g;
  }

  // ---------- rock material: same stone as the cliffs in terrain.js ----------
  function rockMaterial() {
    const m = new THREE.MeshLambertMaterial();
    m.onBeforeCompile = (shader) => {
      shader.uniforms.fallAt = Game.shared.fallAt;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 light;\nvarying vec3 vRock, vOut; varying vec4 vLight;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vRock = (modelMatrix * vec4(position, 1.0)).xyz; vOut = normal; vLight = light;`);
      Game.withSunlight(shader);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vRock, vOut; varying vec4 vLight;\n${Game.glsl.textures}\nuniform vec4 fallAt[3];\nvec3 rockNormal; float soaked = 0.0;`)
        .replace('#include <color_fragment>', `
          vec3 P = vRock, up = normalize(vOut);
          float away = length(P - cameraPosition), close = 1.0 - smoothstep(60.0, 320.0, away);
          mat2 turn = mat2(0.80, 0.60, -0.60, 0.80);
          vec3 side = pow(abs(up), vec3(3.0)); side /= side.x + side.y + side.z;
          vec4 vBig = texture2D(tValue, turn * P.xz * 0.0047);
          vec2 pX = P.zy * vec2(1.7, 0.6) + vBig.r * 14.0, pZ = P.xy * vec2(1.7, 0.6) + vBig.r * 14.0;
          vec4 big = texture2D(tValue, pX * 0.0127) * side.x + texture2D(tValue, pZ * 0.0127) * side.z + texture2D(tValue, P.xz * 0.029) * side.y;
          vec4 small = texture2D(tValue, P.zy * 0.083) * side.x + texture2D(tValue, P.xy * 0.083) * side.z + texture2D(tValue, turn * P.xz * 0.11) * side.y;
          small = mix(vec4(0.5), small, close);
          float band = texture2D(tValue, vec2((P.x + P.z) * 0.0006 + 0.37, P.y * 0.0060 + vBig.r * 0.2)).a;
          vec3 rock = mix(vec3(0.115, 0.104, 0.094), vec3(0.36, 0.30, 0.235), smoothstep(0.22, 0.78, big.r * 0.32 + small.r * 0.30 + band * 0.38));
          rock *= 1.0 - 0.5 * smoothstep(0.70, 0.95, big.g) - 0.35 * smoothstep(0.72, 0.96, small.g);
          // moss and grass on open ledges, dark wet stone by the water
          float green = smoothstep(0.66, 0.77, up.y + (big.r - 0.5) * 0.17) * smoothstep(0.35, 0.75, vLight.y);
          vec3 grass = mix(vec3(0.062, 0.100, 0.022), vec3(0.265, 0.200, 0.062), smoothstep(0.30, 0.72, texture2D(tValue, P.xz * 0.00061).r * 0.5 + vBig.r * 0.5 + P.y * 0.0006)) * (0.62 + 0.76 * small.b);
          rock = mix(rock, grass, green);
          rock *= mix(0.45, 1.0, smoothstep(0.2, 2.6, P.y + (small.r - 0.5) * 1.5));
          // spray keeps the rock beside a waterfall black and shiny
          for (int i = 0; i < 3; i++) { vec2 d = P.xz - fallAt[i].xy; float a = dot(d, fallAt[i].zw), v = abs(dot(d, vec2(-fallAt[i].w, fallAt[i].z)));
            soaked = max(soaked, smoothstep(27.0, 10.0, v + (big.r - 0.5) * 16.0 + (small.r - 0.5) * 6.0) * smoothstep(-40.0, -20.0, a) * smoothstep(120.0, 100.0, a)); }
          rock *= mix(vec3(1.0), vec3(0.40, 0.43, 0.46), soaked * (1.0 - green * 0.5));
          diffuseColor.rgb = rock;
          vec4 sX = texture2D(tSlope, pX * 0.0127) - 0.5, sZ = texture2D(tSlope, pZ * 0.0127) - 0.5;
          vec4 tX = texture2D(tSlope, P.zy * 0.083) - 0.5, tZ = texture2D(tSlope, P.xy * 0.083) - 0.5, tY = texture2D(tSlope, turn * P.xz * 0.11) - 0.5;
          vec3 rough = side.x * vec3(0.0, sX.a + sX.g, sX.b + sX.r) + side.z * vec3(sZ.b + sZ.r, sZ.a + sZ.g, 0.0)
            + (side.x * vec3(0.0, tX.a, tX.b) + side.z * vec3(tZ.b, tZ.a, 0.0) + side.y * vec3(tY.b, 0.0, tY.a)) * 0.9 * close;
          rockNormal = normalize(up + rough * 1.9 * (1.0 - green * 0.7));
          // low sun: what was measured towards that side. High sun: whatever sees the sky
          sunlight = mix(mix(vLight.x, vLight.w, sunPath.y), smoothstep(0.35, 0.8, vLight.y), smoothstep(0.45, 1.3, sunPath.x)) * cloudShade(P.xz);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          if (soaked > 0.01) {
            vec3 toEye = normalize(cameraPosition - P); float graze = pow(1.0 - max(dot(rockNormal, toEye), 0.0), 4.0), shine = pow(max(dot(rockNormal, normalize(toEye + LIGHT)), 0.0), 60.0);
            reflectedLight.directDiffuse += soaked * (skyLight * (0.03 + 0.42 * graze) * vLight.y + lamp * sunlight * shine * 1.1);
          }
          ${Game.rimLight(0.9)}`)
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(rockNormal, 0.0)).xyz);')
        .replace('#include <aomap_fragment>', `
          reflectedLight.indirectDiffuse *= 0.27 + 0.73 * vLight.y;
          // patches of moving daylight under the holes in a cave roof
          float dapple = smoothstep(0.38, 0.62, texture2D(tValue, P.xz * 0.045 + time * 0.012).r);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * (lamp * 1.45 + skyLight * 0.12) * vLight.z * (0.35 + 0.9 * dapple) * max(up.y * 0.8 + 0.35, 0.0);`);
    };
    return m;
  }

  // ---------- build places ahead, forget them behind ----------
  Game.createLandmarks = (scene, water) => {
    const { landmarkDistance, buildTime } = Game.config.world;
    const material = rockMaterial(), live = new Map();
    const falls = Game.createWaterfalls(scene, water);
    let job = null, clock = 0;

    // beams of daylight falling through the holes in cave roofs
    const beamMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: Game.air,
      vertexShader: 'varying vec2 vUv; varying vec3 vN, vP; void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec2 vUv; varying vec3 vN, vP; uniform vec3 lamp, skyLight;
        ${Game.glsl.textures}
        void main() {
          vec3 V = cameraPosition - vP; float d = length(V);
          float soft = pow(abs(dot(normalize(vN), V / d)), 2.0);
          float dust = 0.6 + 0.8 * texture2D(tValue, vec2(vUv.x * 2.0, vUv.y * 0.35 + time * 0.01)).r;
          gl_FragColor = vec4((lamp + skyLight * 0.12) * 0.17 * soft * dust * smoothstep(0.0, 0.35, vUv.y) * smoothstep(3.0, 14.0, d), 1.0);
        }`,
    });

    function show(site, geometry) {
      const mesh = new THREE.Mesh(geometry, material), parts = [mesh];
      mesh.position.set(site.f.x, 0, site.f.z);
      mesh.castShadow = mesh.receiveShadow = true;
      if (site.holes) for (const o of site.holes) {
        const roof = site.middle + site.R, foot = Math.max(site.floor, 0), tall = roof + 10 - foot;
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 0.8, o.r * 1.15, tall, 20, 1, true), beamMaterial);
        beam.position.set(site.f.wx(o.a, o.v), foot + tall / 2, site.f.wz(o.a, o.v));
        parts.push(beam);
      }
      if (site.kind === 'waterfall') parts.push(...falls.build(site));
      parts.forEach((p) => scene.add(p));
      return parts;
    }
    function forget(key, entry) {
      if (entry.parts) for (const p of entry.parts) { scene.remove(p); p.geometry.dispose(); }
      if (entry.site.kind === 'waterfall') falls.forget(entry.site);
      live.delete(key);
    }
    const distance = (site, p) => Math.hypot(site.f.x - p.x, site.f.z - p.z);

    return {
      falls,
      stats: () => [...live.values()].map((e) => ({ kind: e.site.kind, triangles: e.parts ? e.parts[0].geometry.index.count / 3 : 0, x: Math.round(e.site.f.x), z: Math.round(e.site.f.z) })),
      // the closest special place, for sounds
      nearest(p) {
        let best = null, d = Infinity;
        for (const e of live.values()) { const q = distance(e.site, p); if (q < d) { d = q; best = e.site; } }
        return best;
      },
      update(dt, focus, everything) {
        falls.update(dt, focus);
        let sea = null;
        for (const e of live.values()) if (e.site.kind === 'sea-cave' && (!sea || distance(e.site, focus) < distance(sea, focus))) sea = e.site;
        water.darken(sea);
        if (clock++ % 20 === 0 || everything) {
          for (const [key, e] of live) if (distance(e.site, focus) > landmarkDistance + 500) { if (job && job.entry === e) job = null; forget(key, e); }
          const r = Math.ceil(landmarkDistance / CELL);
          for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
            const site = Game.siteAt(focus.x + i * CELL, focus.z + j * CELL);
            if (site && !live.has(site.key) && distance(site, focus) < landmarkDistance) live.set(site.key, { site, parts: null });
          }
        }
        const end = performance.now() + (everything ? Infinity : buildTime * 0.45);
        while (performance.now() < end) {
          if (!job) {
            let next = null, d = everything ? 1300 : Infinity;      // at the start only the close ones; the rest follow in flight
            for (const e of live.values()) if (!e.parts && distance(e.site, focus) < d) { d = distance(e.site, focus); next = e; }
            if (!next) break;
            job = { entry: next, work: carveMesh(next.site) };
          }
          const r = job.work.next();
          if (r.done) { job.entry.parts = show(job.entry.site, r.value); job = null; }
        }
      },
    };
  };
})();
