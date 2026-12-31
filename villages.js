// Things people built: villages by the water, lookout towers on high ridges, stone aqueducts,
// and rope bridges over rivers. Windows and lanterns glow at night.
//
// Every place is made of simple solids. The same solids stop the bird, so what you see is what you hit.
(() => {
  const { noise, smooth } = Game, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const CELL = Game.config.world.villageSpacing, MARGIN = 150;
  const WOOD = 0, STONE = 1, SHINGLE = 2, WINDOW = 3, PLASTER = 4;      // surfaces the material knows

  const places = new Map();
  let lastKey = null, lastPlace = null;
  Game.placeAt = (x, z) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), key = cx * 1048576 + cz;
    if (key === lastKey) return lastPlace;
    let p = places.get(key);
    if (p === undefined) {
      if (places.size > 4000) places.clear();
      places.set(key, p = choose(cx, cz));
    }
    lastKey = key; lastPlace = p;
    return p;
  };
  // Metres to the nearest building. 1000 = nothing here.
  Game.builtAt = (x, y, z) => {
    if (Game.cityEdge(x, z) < 500) return Math.min(Game.cityDistance(x, y, z), Game.carsAt ? Game.carsAt(x, y, z) : 99);
    const p = Game.placeAt(x, z);
    if (!p) return 1000;
    const out = Math.max(Math.hypot(x - p.x, z - p.z) - p.reach, y - p.top);
    return out > 0 ? out + 2 : p.solid(x, y, z);
  };
  // Keep trees away from here?
  Game.isBuilt = (x, z) => {
    if (Game.cityEdge(x, z) < 4) return !Game.inPark(x, z);
    if (Game.suburbAt(x, z)) return true;
    const p = Game.placeAt(x, z);
    return !!p && Math.hypot(x - p.x, z - p.z) < p.reach + 12 && p.clear(x, z);
  };

  function choose(cx, cz) {
    let s = (Math.imul(cx, 49979687) ^ Math.imul(cz, 86028121) ^ 0x2f6e2b1) >>> 0;
    const random = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 4; i++) random();
    const kinds = [bridge, village, tower, aqueduct], first = Math.floor(random() * 4);
    for (let k = 0; k < 4; k++) {
      const kind = kinds[(first + k) % 4];
      let best = null;
      for (let i = 0; i < 26; i++) {
        const x = cx * CELL + MARGIN + random() * (CELL - 2 * MARGIN), z = cz * CELL + MARGIN + random() * (CELL - 2 * MARGIN);
        const idea = kind.judge(x, z, random);
        if (!idea || Game.cityEdge(idea.x, idea.z) < 640 || Math.floor((idea.x - 95) / CELL) !== cx || Math.floor((idea.x + 95) / CELL) !== cx
          || Math.floor((idea.z - 95) / CELL) !== cz || Math.floor((idea.z + 95) / CELL) !== cz) continue;
        const site = Game.siteAt(idea.x, idea.z);
        if (site && Math.hypot(site.f.x - idea.x, site.f.z - idea.z) < site.reach * 0.8 + 100) continue;
        if (!best || idea.score > best.score) best = idea;
      }
      if (best) {
        const place = kind.plan(best, random);
        if (place) { place.key = cx + ',' + cz; return place; }
      }
    }
    return null;
  }

  // ---------- solids for collisions, in metres ----------
  // A set of boxes and posts. Each: middle, half sizes, turn. Returns a distance function.
  function solids() {
    const list = [];
    return {
      box(x, y, z, hx, hy, hz, turn = 0) { list.push({ x, y, z, hx, hy, hz, c: Math.cos(turn), s: Math.sin(turn), far: Math.hypot(hx, hy, hz) }); },
      distance(x, y, z) {
        let best = 60;
        for (const b of list) {
          const dx = x - b.x, dy = y - b.y, dz = z - b.z;
          if (dx * dx + dy * dy + dz * dz > (best + b.far) ** 2) continue;
          const a = Math.abs(dx * b.c - dz * b.s) - b.hx, v = Math.abs(dx * b.s + dz * b.c) - b.hz, h = Math.abs(dy) - b.hy;
          const d = Math.hypot(Math.max(a, 0), Math.max(h, 0), Math.max(v, 0)) + Math.min(Math.max(a, h, v), 0);
          if (d < best) best = d;
        }
        return best;
      },
    };
  }

  // ---------- shapes for the eye ----------
  function builder() {
    const pos = [], nor = [], col = [], skin = [], lamps = [];
    const c = new THREE.Color(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Matrix4();
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const make = {
      V, m, lamps,
      // where the next shapes go
      at(x, y, z, turn = 0) { m.makeRotationY(turn).setPosition(x, y, z); return make; },
      lamp(x, y, z, size) { const p = V(x, y, z).applyMatrix4(m); lamps.push(p.x, p.y, p.z, size); },
      face(points, color, kind, uv) {
        const p = points.map((q) => q.clone().applyMatrix4(m));
        n.crossVectors(a.subVectors(p[1], p[0]), b.subVectors(p[p.length - 1], p[0])).normalize();
        c.set(color);
        const u = a.subVectors(points[1], points[0]).normalize().clone(), w = b.subVectors(points[points.length - 1], points[0]), v = w.addScaledVector(u, -w.dot(u)).normalize().clone();
        const at = (k) => (uv ? uv[k] : [points[k].clone().sub(points[0]).dot(u), points[k].clone().sub(points[0]).dot(v)]);
        for (let k = 1; k < p.length - 1; k++) for (const i of [0, k, k + 1]) {
          pos.push(p[i].x, p[i].y, p[i].z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); skin.push(...at(i), kind);
        }
      },
      // A box by its middle and full sizes
      box(x, y, z, w, h, d, color, kind = WOOD, tilt = null) {
        const X = w / 2, Y = h / 2, Z = d / 2, P = (i, j, k) => { const q = V(i * X, j * Y, k * Z); if (tilt) q.applyQuaternion(tilt); return q.add(V(x, y, z)); };
        make.face([P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], color, kind);
        make.face([P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1)], color, kind);
        make.face([P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1)], color, kind);
        make.face([P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)], color, kind);
        make.face([P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)], color, kind);
        make.face([P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)], color, kind);
      },
      // A beam from one point to another
      beam(from, to, thick, color, kind = WOOD) {
        const d = to.clone().sub(from), length = d.length(), mid = from.clone().add(to).multiplyScalar(0.5);
        make.box(mid.x, mid.y, mid.z, length, thick, thick, color, kind, new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), d.normalize()));
      },
      done(skyline) {
        const g = new THREE.BufferGeometry(), count = pos.length / 3, sky = new Float32Array(count * 2);
        for (let i = 0; i < count; i++) sky.set(skyline, i * 2);
        const middle = pos.slice(0, 3);
        for (let i = 0; i < pos.length; i++) pos[i] -= middle[i % 3];
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setAttribute('skin', new THREE.Float32BufferAttribute(skin, 3));
        g.setAttribute('skyline', new THREE.BufferAttribute(sky, 2));
        return { geometry: Game.lean(g), middle, lamps };
      },
    };
    return make;
  }

  // A house: stone foot, plaster or timber walls with beams, steep overhanging roof, chimney, glowing windows.
  function house(b, x, y, z, turn, w, d, h, colors, steep = 0.95) {
    b.at(x, y, z, turn);
    const { V } = b, rise = d / 2 * steep, wall = colors.wall, kind = colors.timber ? WOOD : PLASTER, DARK = 0x4a2c20;
    b.box(0, -2.7, 0, w + 0.5, 6.8, d + 0.5, 0x8b8078, STONE);
    const floors = Math.max(1, Math.round(h / 2.8)), high = h / floors;      // real storeys, 2.8 m each
    b.box(0, 0.6 + h / 2, 0, w, h, d, wall, kind);
    const top = 0.6 + h;
    for (const s of [1, -1]) b.face(s > 0 ? [V(w / 2, top, d / 2), V(w / 2, top, -d / 2), V(w / 2, top + rise, 0)] : [V(-w / 2, top, -d / 2), V(-w / 2, top, d / 2), V(-w / 2, top + rise, 0)], wall, kind);
    // roof: two thick slabs
    const slope = Math.atan2(rise, d / 2), long = Math.hypot(rise, d / 2) + 0.95;
    for (const s of [1, -1]) {
      const q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), s * slope);
      const off = V(0, 0.20, s * (long / 2 - 0.10)).applyQuaternion(q);
      b.box(0, top + rise + off.y - 0.02, off.z, w + 1.5, 0.34, long, colors.roof, SHINGLE, q);
    }
    b.box(0, top + rise + 0.30, 0, w + 1.6, 0.26, 0.42, 0x5a3428, WOOD);
    // corner posts and beams
    for (const i of [1, -1]) for (const k of [1, -1]) b.box(i * w / 2, 0.6 + h / 2, k * d / 2, 0.34, h, 0.34, DARK);
    for (const k of [1, -1]) { b.box(0, 0.75, k * (d / 2 + 0.03), w, 0.26, 0.16, DARK); b.box(0, top - 0.12, k * (d / 2 + 0.03), w, 0.26, 0.16, DARK); }
    for (const i of [1, -1]) b.beam(V(i * (w / 2 + 0.05), top, -d / 2), V(i * (w / 2 + 0.05), top, d / 2), 0.24, DARK);
    for (let f = 1; f < floors; f++) for (const k of [1, -1]) b.box(0, 0.6 + f * high, k * (d / 2 + 0.03), w, 0.22, 0.14, DARK);
    // windows with frames and shutters
    const window = (px, py, pz, ww, hh, side) => {
      const out = side === 'z' ? [0, 0, Math.sign(pz) * 0.07] : [Math.sign(px) * 0.07, 0, 0], sz = side === 'z' ? [ww, hh, 0.1] : [0.1, hh, ww], big = side === 'z' ? [ww + 0.35, hh + 0.35, 0.08] : [0.08, hh + 0.35, ww + 0.35];
      b.box(px + out[0] * 0.4, py, pz + out[2] * 0.4, ...big, 0xe8d8bc);
      b.box(px + out[0], py, pz + out[2], ...sz, 0xffc46a, WINDOW);
      const bar = side === 'z' ? [[0.08, hh, 0.14], [ww, 0.08, 0.14]] : [[0.14, hh, 0.08], [0.14, 0.08, ww]];
      for (const q of bar) b.box(px + out[0], py, pz + out[2], ...q, DARK);
      for (const s of [1, -1]) {
        const o = s * (ww / 2 + 0.36);
        b.box(px + (side === 'z' ? o : out[0] * 1.2), py, pz + (side === 'z' ? out[2] * 1.2 : o), side === 'z' ? 0.5 : 0.08, hh + 0.2, side === 'z' ? 0.08 : 0.5, colors.trim);
      }
      b.lamp(px + out[0] * 5, py, pz + out[2] * 5, 2.4);
    };
    const row = Math.max(2, Math.round(w / 2.9));
    for (const k of [1, -1]) for (let i = 0; i < row; i++) {
      const px = (i + 0.5 - row / 2) * (w / row);
      if (k > 0 && i === Math.floor(row / 2)) {
        b.box(px, 1.75, d / 2 + 0.08, 1.35, 2.3, 0.16, colors.trim); b.box(px, 2.98, d / 2 + 0.35, 1.9, 0.14, 0.9, colors.roof, SHINGLE);       // door
        b.box(px, -0.9, d / 2 + 0.7, 2.1, 3.0, 1.1, 0x8b8078, STONE);
        for (let n = 1; n < 12; n++) b.box(px, -0.95 - n * 0.2, d / 2 + 1.1 + n * 0.3, 1.9, 3.1, 0.34, 0x9a8f86, STONE);       // steps down to the grass
      } else window(px, 0.6 + high * 0.56, k * d / 2, 1.05, 1.3, 'z');
      for (let f = 1; f < floors; f++) window(px, 0.6 + (f + 0.54) * high, k * d / 2, 1.05, 1.25, 'z');
    }
    for (const s of [1, -1]) { window(s * w / 2, top + rise * 0.28, 0, 1.1, 1.2, 'x'); for (let f = 0; f < floors; f++) for (const z of [-0.24, 0.24]) window(s * w / 2, 0.6 + (f + 0.55) * high, z * d, 1.0, 1.25, 'x'); }
    b.box(w * 0.28, top + rise * 0.75, -d * 0.18, 0.95, rise * 1.3 + 0.6, 0.95, 0x8f7f74, STONE);
    b.box(w * 0.28, top + rise * 1.40 + 0.34, -d * 0.18, 1.2, 0.22, 1.2, 0x5d5148, STONE);
    return top + rise;
  }
  const WALLS = [0xe6cfa6, 0xd9b48a, 0xe9dcc4, 0xb9785a, 0xcfa27c], ROOFS = [0xa8432c, 0x8f3a34, 0xb8562e, 0x5b4a5e, 0x9c4b2c], TRIMS = [0x2f6b68, 0xb5532f, 0x3f5a86, 0x5d7a3e, 0x7a3b45];

  // ---------- village: cottages on a slope near the water, a chapel, and a landing stage ----------
  const village = {
    judge(x, z, random) {
      const h = Game.heightAt(x, z);
      if (h < 5 || h > 46) return null;
      const gx = Game.heightAt(x + 24, z) - Game.heightAt(x - 24, z), gz = Game.heightAt(x, z + 24) - Game.heightAt(x, z - 24), g = Math.hypot(gx, gz);
      if (g / 48 > 0.42 || g / 48 < 0.03) return null;
      let shore = 99;      // how far down to the water
      for (let d = 20; d <= 120; d += 10) if (Game.heightAt(x - gx / g * d, z - gz / g * d) < -0.5) { shore = d; break; }
      if (shore > 90) return null;
      return { x, z, down: Math.atan2(-gx, -gz), dx: -gx / g, dz: -gz / g, shore, score: g / 48 * 26 + random() * 8 };      // steeper = more "cliffside"
    },
    plan({ x, z, down, dx, dz }, random) {
      const homes = [], body = solids();
      let top = 0;
      for (let i = 0; i < 220 && homes.length < 13; i++) {
        const a = random() * 6.283, r = homes.length ? 18 + random() * 54 : 0, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, y = Game.heightAt(px, pz);
        if (y < 2.6 || homes.some((q) => Math.hypot(q.x - px, q.z - pz) < 21)) continue;
        const sx = Game.heightAt(px + 5, pz) - Game.heightAt(px - 5, pz), sz = Game.heightAt(px, pz + 5) - Game.heightAt(px, pz - 5);
        if (Math.hypot(sx, sz) / 10 > 0.62) continue;
        const w = 10.5 + random() * 4.5, d = 8.2 + random() * 1.6, h = random() < 0.4 ? 8.4 : 5.6, turn = Math.hypot(sx, sz) > 0.6 ? Math.atan2(-sx, -sz) : down;
        const color = Math.floor(random() * 5);
        homes.push({ x: px, y, z: pz, w, d, h, turn, colors: { wall: WALLS[color], roof: ROOFS[Math.floor(random() * 5)], trim: TRIMS[Math.floor(random() * 5)], timber: color === 3 } });
      }
      if (homes.length < 6) return null;
      Object.assign(homes[0], { chapel: true, w: 16, d: 9, h: 7 });
      homes[0].colors = { wall: 0xe9dcc4, roof: 0x8f3a34, trim: 0x7a3b45, timber: false };
      for (const q of homes) {
        const high = q.h + 0.6 + q.d / 2 * 0.95;
        body.box(q.x, q.y + (q.h + 0.6) / 2 - 2, q.z, q.w / 2 + 0.3, (q.h + 0.6) / 2 + 2, q.d / 2 + 0.3, q.turn);
        for (const t of [0.25, 0.6, 0.9]) body.box(q.x, q.y + q.h + 0.6 + (high - q.h - 0.6) * t, q.z, q.w / 2 + 0.7, (high - q.h) * 0.2, q.d / 2 * (1.12 - t), q.turn);
        q.high = high; top = Math.max(top, q.y + high + (q.chapel ? 14 : 3));
      }
      const c = homes[0], ex = Math.cos(c.turn) * (c.w / 2 + 1.6), ez = -Math.sin(c.turn) * (c.w / 2 + 1.6);
      body.box(c.x + ex, c.y + 8.5, c.z + ez, 2, 11, 2, c.turn);
      // landing stage
      let dock = null;
      for (let d = 20; d < 100 && !dock; d += 3) if (Game.heightAt(x + dx * d, z + dz * d) < 0.6) dock = { x: x + dx * (d + 9), z: z + dz * (d + 9) };
      if (dock && Math.hypot(dock.x - x, dock.z - z) > 84) dock = null;
      if (dock) body.box(dock.x, 0.9, dock.z, 1.5, 0.3, 12, down);
      return {
        kind: 'village', x, z, reach: 92, top: top + 2, solid: body.distance, clear: () => true,
        gate: { x: x + dx * 100, y: Game.heightAt(x, z) + 20, z: z + dz * 100, dx: -dx, dz: -dz },
        build() {
          const b = builder();
          for (const q of homes) {
            const high = house(b, q.x, q.y, q.z, q.turn, q.w, q.d, q.h, q.colors);
            if (!q.chapel) continue;
            b.at(q.x, q.y + 4.5, q.z, q.turn);                 // bell tower with a pointed roof
            const X = q.w / 2 + 1.6, V = b.V;
            b.box(X, 5.2, 0, 3.6, 14.4, 3.6, 0xe9dcc4, PLASTER); b.box(X, -3.6, 0, 4, 8, 4, 0x8b8078, STONE); b.box(X, 12.5, 0, 4.1, 0.4, 4.1, 0x4a2c20);
            for (const s of [1, -1]) { b.box(X, 10.4, s * 1.82, 1.2, 2.2, 0.1, 0xffc46a, WINDOW); b.box(X + s * 1.82, 10.4, 0, 0.1, 2.2, 1.2, 0xffc46a, WINDOW); }
            b.lamp(X, 10.4, 0, 6);
            const P = [V(X - 2.3, 12.6, 2.3), V(X + 2.3, 12.6, 2.3), V(X + 2.3, 12.6, -2.3), V(X - 2.3, 12.6, -2.3)], tip = V(X, 19.5, 0);
            for (let k = 0; k < 4; k++) b.face([P[k], P[(k + 1) % 4], tip], 0x8f3a34, SHINGLE);
            b.box(X, 20, 0, 0.12, 1.6, 0.12, 0xe5a02c); b.box(X, 20.2, 0, 0.8, 0.12, 0.12, 0xe5a02c);
          }
          if (dock) {
            b.at(dock.x, 0, dock.z, down);
            for (let k = -12; k <= 12; k += 0.62) b.box(0, 1.05, k, 2.9 + 0.3 * Math.sin(k * 9), 0.14, 0.52, 0x8a6447);
            for (let k = -11; k <= 11.5; k += 5.6) for (const s of [1, -1]) b.box(s * 1.45, 0, k, 0.30, 5.2, 0.30, 0x5a3b2a);
            b.box(0, 2.9, 11.6, 0.2, 3.4, 0.2, 0x4a2c20); b.box(0, 4.5, 11.6, 0.45, 0.6, 0.45, 0xffc46a, WINDOW); b.lamp(0, 4.5, 11.6, 4.5);
          }
          return b.done(Game.horizonAt(x, z, Game.heightAt(x, z) + 6, [0, 0]));
        },
      };
    },
  };

  // ---------- lookout tower: a cabin with windows all round, high on four timber legs ----------
  const tower = {
    judge(x, z, random) {
      // climb to the top of the hill
      for (let i = 0, step = 26; i < 22; i++) {
        let best = Game.heightAt(x, z), bx = x, bz = z;
        for (let k = 0; k < 8; k++) { const px = x + Math.cos(k * 0.785) * step, pz = z + Math.sin(k * 0.785) * step, h = Game.heightAt(px, pz); if (h > best) { best = h; bx = px; bz = pz; } }
        if (bx === x && bz === z) { step *= 0.5; if (step < 3) break; } else { x = bx; z = bz; }
      }
      const h = Game.heightAt(x, z);
      if (h < 28 || h > 330) return null;
      let uneven = 0;
      for (const [i, k] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) uneven = Math.max(uneven, h - Game.heightAt(x + i, z + k));
      if (uneven > 6.5) return null;
      return { x, z, h, score: Math.min(h, 220) * 0.05 - uneven * 0.4 + random() * 4 };
    },
    plan({ x, z, h }, random) {
      const turn = random() * 1.57, H = 15 + random() * 5, body = solids(), W = 4.6;
      const put = (a, v) => [x + a * Math.cos(turn) + v * Math.sin(turn), z - a * Math.sin(turn) + v * Math.cos(turn)];
      for (const i of [1, -1]) for (const k of [1, -1]) for (let t = 0; t < 1; t += 0.25) {      // slanting legs, in short pieces
        const s = lerp(5.4, 3.7, t + 0.12), [px, pz] = put(i * s, k * s);
        body.box(px, h - 1 + (H + 1) * (t + 0.125), pz, 0.4, (H + 1) * 0.125, 0.4, turn);
      }
      body.box(x, h + H + 2.6, z, W + 1.2, 2.9, W + 1.2, turn);
      body.box(x, h + H + 6.4, z, W * 0.65, 1.4, W * 0.65, turn);
      return {
        kind: 'lookout tower', x, z, reach: 14, top: h + H + 14, solid: body.distance, clear: () => true, H, turn, h,
        gate: { x: x + Math.sin(turn) * 40, y: h + H + 4, z: z + Math.cos(turn) * 40, dx: -Math.sin(turn), dz: -Math.cos(turn) },
        build() {
          const b = builder().at(x, h, z, turn), { V } = b, OLD = 0x7a5238, LIGHT = 0xa8774e, leg = (i, k, t) => V(i * lerp(5.6, 3.6, t), lerp(-5, H, t), k * lerp(5.6, 3.6, t));
          for (const i of [1, -1]) for (const k of [1, -1]) { b.beam(leg(i, k, 0), leg(i, k, 1), 0.55, OLD); b.box(i * 5.0, -3.2, k * 5.0, 1.7, 7.4, 1.7, 0x8b8078, STONE); }
          const L = [0.28, 0.64, 0.98];
          for (let n = 0; n < 3; n++) for (const [p, q] of [[[1, 1], [1, -1]], [[1, -1], [-1, -1]], [[-1, -1], [-1, 1]], [[-1, 1], [1, 1]]]) {
            b.beam(leg(...p, L[n]), leg(...q, L[n]), 0.30, LIGHT);
            if (n) { b.beam(leg(...p, L[n - 1]), leg(...q, L[n]), 0.22, LIGHT); b.beam(leg(...q, L[n - 1]), leg(...p, L[n]), 0.22, LIGHT); }
          }
          // stairs in a zigzag
          for (let n = 0; n < 4; n++) {
            const y0 = H * n / 4, s = n % 2 ? 1 : -1;
            b.beam(V(-s * 2.6, y0, 1.1), V(s * 2.6, y0 + H / 4, 1.1), 0.18, OLD); b.beam(V(-s * 2.6, y0, 2.3), V(s * 2.6, y0 + H / 4, 2.3), 0.18, OLD);
            for (let i = 0; i < 8; i++) b.box(-s * 2.6 + s * 5.2 * (i + 0.5) / 8, y0 + H / 4 * (i + 0.6) / 8, 1.7, 0.6, 0.08, 1.4, LIGHT);
          }
          // floor, balcony, cabin
          b.box(0, H + 0.15, 0, 11.4, 0.4, 11.4, OLD);
          for (const s of [1, -1]) {
            for (const y of [0.75, 1.35]) { b.box(0, H + y, s * 5.55, 11.2, 0.13, 0.13, LIGHT); b.box(s * 5.55, H + y, 0, 0.13, 0.13, 11.2, LIGHT); }
            for (let k = -5.5; k <= 5.6; k += 2.2) { b.box(k, H + 0.85, s * 5.55, 0.18, 1.2, 0.18, OLD); b.box(s * 5.55, H + 0.85, k, 0.18, 1.2, 0.18, OLD); }
          }
          b.box(0, H + 1.05, 0, 7.6, 1.5, 7.6, 0xb5532f);
          b.box(0, H + 2.85, 0, 7.4, 2.1, 7.4, 0xffc46a, WINDOW);
          b.box(0, H + 4.1, 0, 7.8, 0.5, 7.8, OLD);
          for (const s of [1, -1]) for (let k = -3.75; k <= 3.8; k += 1.5) { b.box(k, H + 2.85, s * 3.74, 0.2, 2.3, 0.2, OLD); b.box(s * 3.74, H + 2.85, k, 0.2, 2.3, 0.2, OLD); }
          for (const s of [1, -1]) { b.box(0, H + 2.85, s * 3.74, 7.5, 0.12, 0.16, OLD); b.box(s * 3.74, H + 2.85, 0, 0.16, 0.12, 7.5, OLD); b.lamp(s * 4.4, H + 2.9, 0, 7); b.lamp(0, H + 2.9, s * 4.4, 7); }
          const R = 5.9, P = [V(-R, H + 4.2, R), V(R, H + 4.2, R), V(R, H + 4.2, -R), V(-R, H + 4.2, -R)], tip = V(0, H + 8.0, 0);
          for (let k = 0; k < 4; k++) { b.face([P[k], P[(k + 1) % 4], tip], 0x6f3a34, SHINGLE); b.face([P[(k + 1) % 4], P[k], V(0, H + 4.5, 0)], 0x4a2c20, WOOD); }
          b.box(2.2, H + 7.4, 1.0, 0.7, 2.4, 0.7, 0x6b6660, STONE);
          b.box(0, H + 9.6, 0, 0.09, 4.2, 0.09, 0x55525a); b.box(0.75, H + 11, 0, 1.4, 0.8, 0.05, 0xd8622c);      // flag
          return b.done(Game.horizonAt(x, z, h + H, [0, 0]));
        },
      };
    },
  };

  // Slide onto the closest river. Returns the place and the direction of the river, or null.
  function ontoRiver(x, z) {
    let r = Game.riverAt(x, z), gx = 0, gz = 0;
    if (Math.abs(r) > 330) return null;
    for (let i = 0; i < 6; i++) {
      gx = Game.riverAt(x + 4, z) - Game.riverAt(x - 4, z); gz = Game.riverAt(x, z + 4) - Game.riverAt(x, z - 4);
      const g = Math.hypot(gx, gz) || 1; gx /= g; gz /= g;
      x -= gx * r * 0.9; z -= gz * r * 0.9; r = Game.riverAt(x, z);
    }
    return Math.abs(r) < 3 ? { x, z, gx, gz } : null;
  }
  // From the middle of a river, how far to ground at least this high? (one side)
  function bank(p, side, height, most) {
    for (let d = 16; d <= most; d += 2) if (Game.heightAt(p.x + p.gx * side * d, p.z + p.gz * side * d) >= height) return d;
    return 0;
  }

  // ---------- rope bridge over a river gorge ----------
  const bridge = {
    judge(x, z, random) {
      const p = ontoRiver(x, z);
      if (!p || Game.heightAt(p.x, p.z) > -1) return null;
      let best = null;
      for (const y of [22, 18, 15, 12.5]) {
        const a = bank(p, 1, y, 78), b = bank(p, -1, y, 78);
        if (a && b) { best = { ...p, y, a, b, score: y * 1.2 - (a + b) * 0.08 + random() * 6 }; break; }
      }
      return best;
    },
    plan(p, random) {
      const { x, z, gx, gz, y, a, b } = p, turn = Math.atan2(-gz, gx), sag = 1.2 + (a + b) * 0.012, body = solids(), HIGH = 8.5;
      const deck = (s) => y + 0.8 - sag * Math.sin(Math.PI * clamp((s + b) / (a + b), 0, 1));      // s = metres along, from -b to a
      const at = (s) => [x + gx * s, z + gz * s];
      for (let k = 0; k < 10; k++) { const s = -b + (a + b) * (k + 0.5) / 10, [px, pz] = at(s); body.box(px, deck(s), pz, (a + b) / 20 + 0.1, 0.35, 1.8, turn); }
      for (const s of [-b, a]) for (const v of [1.9, -1.9]) { const [px, pz] = at(s); body.box(px - gz * v, y + 3, pz + gx * v, 0.45, 7, 0.45, turn); }
      return {
        kind: 'rope bridge', x, z, reach: Math.max(a, b) + 8, top: y + 14, solid: body.distance, river: true, deck,
        clear: (px, pz) => Math.abs((px - x) * -gz + (pz - z) * gx) < 13,
        gate: { x: x - gz * 90, y: 8, z: z + gx * 90, dx: gz, dz: -gx },
        build() {
          const m = builder().at(x, 0, z, turn), { V } = m, ROPE = 0x9a7a52, POST = 0x5a3b2a;
          for (let s = -b - 2.5, n = 0; s < a + 2.6; s += 0.78, n++) m.box(s, deck(s), 0, 0.62, 0.16, 3.0 + 0.35 * Math.sin(n * 12.9), n % 7 === 3 ? 0x7b5a40 : 0x9a6f4c);
          for (const v of [1.45, -1.45]) {
            const line = (h, thick, color) => { for (let k = 0; k < 18; k++) { const s0 = -b + (a + b) * k / 18, s1 = -b + (a + b) * (k + 1) / 18; m.beam(V(s0, h(s0), v), V(s1, h(s1), v), thick, color); } };
            const main = (s) => { const t = (s + b) / (a + b) * 2 - 1; return lerp(deck(s) + 1.5, y + HIGH, t * t); };
            line(main, 0.20, ROPE); line((s) => deck(s) + 1.15, 0.10, ROPE); line((s) => deck(s) - 0.15, 0.22, 0x5a3b2a);
            for (let s = -b + 2.5; s < a - 1; s += 2.6) m.box(s, (deck(s) + main(s)) / 2, v, 0.08, main(s) - deck(s), 0.08, ROPE);
            for (const e of [-b, a]) {
              const out = e > 0 ? 1 : -1;
              m.box(e, y + 1.5, v * 1.32, 0.7, 15, 0.7, POST);
              m.beam(V(e, y + HIGH, v * 1.32), V(e + out * 11, y - 1.5, v * 1.7), 0.18, ROPE);
              m.box(e - out * 0.55, y + 4.4, v * 1.32, 0.42, 0.6, 0.42, 0xffc46a, WINDOW); m.lamp(e - out * 0.7, y + 4.4, v * 1.32, 5);
            }
          }
          for (const e of [-b, a]) { m.box(e, y + 8.2, 0, 0.55, 0.55, 5.2, POST); m.box(e, y + 6.9, 0, 0.35, 0.35, 4.2, POST); m.box(e + Math.sign(e) * 3, y - 2.2, 0, 5, 5.6, 4.6, 0x8b8078, STONE); }
          return m.done(Game.horizonAt(x, z, y, [0, 0]));
        },
      };
    },
  };

  // ---------- stone aqueduct: a long row of high arches across a valley ----------
  const BAY = 20, OPEN = 7.6;            // metres from pier to pier, and half the width of an opening
  const aqueduct = {
    judge(x, z, random) {
      const p = ontoRiver(x, z);
      if (!p) return null;
      let low = 0;
      for (const d of [-78, -52, -26, 0, 26, 52, 78]) { const h = Game.heightAt(p.x + p.gx * d, p.z + p.gz * d); if (Math.abs(d) < 60 && h > 17) return null; low = Math.max(low, h); }
      return { ...p, score: 6 + random() * 8 - Math.max(0, low - 40) * 0.2 };
    },
    plan({ x, z, gx, gz }, random) {
      const N = 8, L = N * BAY / 2 - OPEN, spring = 17 + random() * 5, top = spring + OPEN + 2.4, thick = 2.5, turn = Math.atan2(-gz, gx);
      const roof = top + 6.2;
      return {
        kind: 'aqueduct', x, z, reach: L + 4, top: roof + 4,
        clear: (px, pz) => Math.abs((px - x) * -gz + (pz - z) * gx) < 24, opens: [-1, 0, 1].map((k) => (k + 0.5) * BAY - BAY / 2), spring,
        gate: { x: x - gz * 100, y: 12, z: z + gx * 100, dx: gz, dz: -gx },
        solid(px, y, pz) {
          const a = (px - x) * gx + (pz - z) * gz, v = Math.abs((px - x) * -gz + (pz - z) * gx) - thick;
          const u = a - Math.round(a / BAY) * BAY;                                       // an opening is centred on every multiple of BAY
          const hole = y < spring ? Math.abs(u) - OPEN : Math.hypot(u, y - spring) - OPEN;
          const wall = Math.max(-hole, y - roof, Math.abs(a) - L);
          return v > 0 && wall > 0 ? Math.hypot(v, wall) : Math.max(v, wall);
        },
        build() {
          const m = builder().at(x, 0, z, turn), { V } = m, S = [0xc9ab86, 0xbd9d7a, 0xd2b793];
          const arch = (cx, r, from, to, depth, color, half) => {       // the wall above one round opening
            const n = 12;
            for (let k = 0; k < n; k++) {
              const t0 = Math.PI * k / n, t1 = Math.PI * (k + 1) / n, x0 = cx + Math.cos(t0) * r, x1 = cx + Math.cos(t1) * r, y0 = from + Math.sin(t0) * r, y1 = from + Math.sin(t1) * r;
              for (const s of [1, -1]) {
                const q = [V(x1, y1, s * depth), V(x0, y0, s * depth), V(x0, to, s * depth), V(x1, to, s * depth)], uv = q.map((w) => [w.x, w.y]);
                if (s < 0) { q.reverse(); uv.reverse(); }
                m.face(q, color, STONE, uv);
              }
              m.face([V(x0, y0, depth), V(x1, y1, depth), V(x1, y1, -depth), V(x0, y0, -depth)], color, STONE);        // the underside
            }
          };
          for (let k = -N / 2; k <= N / 2; k++) {
            const c = S[(k + 8) % 3];
            if (Math.abs(k) < N / 2) arch(k * BAY, OPEN, spring, top, thick, c, BAY / 2);
            if (k < N / 2) {
              const px = (k + 0.5) * BAY, w = BAY - 2 * OPEN;
              m.box(px, (top - 12) / 2, 0, w, top + 12, thick * 2, c, STONE);
              m.box(px, spring - 0.3, 0, w + 0.9, 0.7, thick * 2 + 0.9, S[2], STONE);
              m.box(px, 1.0, 0, w + 2.2, 7, thick * 2 + 2.2, S[1], STONE);
            } else continue;
          }
          m.box(0, top + 0.25, 0, L * 2, 0.6, thick * 2 + 0.8, S[2], STONE);
          for (let a = -L + 2.5; a < L - 2; a += 5) {                                                        // small upper arches
            arch(a, 1.7, top + 2.3, top + 4.9, 1.7, S[0], 2.5);
            m.box(a + 2.5, top + 2.7, 0, 1.6, 4.4, 3.4, S[Math.abs(Math.round(a)) % 3], STONE);
          }
          m.box(0, top + 5.2, 0, L * 2, 0.6, 4.2, S[2], STONE);
          for (const s of [1, -1]) m.box(0, top + 5.8, s * 1.7, L * 2, 0.7, 0.5, S[1], STONE);
          return m.done(Game.horizonAt(x, z, top, [0, 0]));
        },
      };
    },
  };

  // ---------- one material for all of it: planks, stones, shingles, plaster and windows ----------
  function buildingMaterial() {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (shader) => {
      Game.withSunlight(shader);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 skin; attribute vec2 skyline;\nvarying vec3 vSkin, vSpot; varying vec2 vSkyline;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = skin; vSkyline = skyline; vSpot = (modelMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vSkin, vSpot; varying vec2 vSkyline; uniform float night;\n${Game.glsl.textures}
          float line(float v, float w) { float e = fwidth(v) + 0.0001; float d = abs(fract(v - 0.5) - 0.5); return (1.0 - smoothstep(w, w + e, d)) * clamp(w / e, 0.0, 1.0); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 q = vSkin.xy; float kind = floor(vSkin.z + 0.5), glow = 0.0;
          float grain = texture2D(tValue, q * vec2(0.05, 0.31) + vSpot.xz * 0.01).r, spots = texture2D(tValue, vSpot.xz * 0.13 + vSpot.y * 0.17).r;
          if (kind < 0.5) {            // planks along the longer side
            diffuseColor.rgb *= (0.72 + 0.55 * grain) * (1.0 - 0.45 * line(q.y * 2.6, 0.045));
          } else if (kind < 1.5) {     // stones, every row shifted
            float row = floor(q.y * 1.35), shift = fract(row * 0.37) + row * 0.5;
            float stone = texture2D(tValue, vec2(floor(q.x * 0.72 + shift) * 0.173, row * 0.291)).b;
            diffuseColor.rgb *= (0.66 + 0.60 * stone) * (0.78 + 0.42 * spots) * (1.0 - 0.42 * max(line(q.y * 1.35, 0.05), line(q.x * 0.72 + shift, 0.03)));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.13, 0.05), smoothstep(0.62, 0.80, spots) * 0.45);      // moss
          } else if (kind < 2.5) {     // shingles
            float row = floor(q.y * 2.1), tile = texture2D(tValue, vec2(floor(q.x * 1.9 + row * 0.5) * 0.137, row * 0.219)).b;
            diffuseColor.rgb *= (0.62 + 0.66 * tile) * (0.70 + 0.35 * fract(q.y * 2.1)) * (1.0 - 0.35 * line(q.x * 1.9 + row * 0.5, 0.05));
          } else if (kind < 3.5) {     // glass: dark by day, lamplight in the evening
            float flicker = 0.90 + 0.10 * sin(time * 2.3 + floor(vSpot.x) * 1.7) * sin(time * 3.7 + floor(vSpot.z));
            glow = night * flicker * (0.75 + 0.4 * spots);
            diffuseColor.rgb = mix(vec3(0.10, 0.13, 0.18), vec3(0.35, 0.18, 0.06), night);
          } else diffuseColor.rgb *= 0.80 + 0.35 * spots;
          sunlight = sunOver(vSkyline) * cloudShade(vSpot.xz);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          ${Game.rimLight(0.7)}
          reflectedLight.indirectDiffuse += vec3(3.4, 1.65, 0.50) * glow;`);
    };
    return m;
  }

  // ---------- build places ahead, forget them behind ----------
  Game.createVillages = (scene) => {
    const far = Game.config.world.landmarkDistance, material = buildingMaterial(), live = new Map();
    const lampMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...Game.air, scale: { value: 800 } },
      vertexShader: `attribute float size; uniform float scale, night; varying float vGlow;
        void main() { vec4 p = viewMatrix * modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; float d = -p.z;
          vGlow = night * (1.0 - smoothstep(1500.0, 2700.0, d)); gl_PointSize = clamp(size * scale / max(d, 1.0), 2.0, 420.0); if (vGlow < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: 'varying float vGlow; void main() { float r = length(gl_PointCoord - 0.5) * 2.0, a = max(0.0, 1.0 - r); gl_FragColor = vec4(vec3(1.0, 0.50, 0.16) * (a * a * 0.34 + pow(a, 8.0) * 0.6) * vGlow, 1.0); }',
    });
    let clock = 0;
    function show(entry) {
      const { geometry, middle, lamps } = entry.place.build(), mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...middle);
      mesh.castShadow = mesh.receiveShadow = true;
      const g = new THREE.BufferGeometry(), at = [], size = [];
      for (let i = 0; i < lamps.length; i += 4) { at.push(lamps[i], lamps[i + 1], lamps[i + 2]); size.push(lamps[i + 3]); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      g.setAttribute('size', new THREE.Float32BufferAttribute(size, 1));
      const glow = new THREE.Points(g, lampMaterial);
      glow.renderOrder = 8;
      entry.parts = [mesh, glow];
      scene.add(mesh, glow);
    }
    return {
      stats: () => [...live.values()].map((e) => e.place.kind + (e.parts ? '' : ' (waiting)')),
      update(focus, everything) {
        lampMaterial.uniforms.scale.value = innerHeight * 0.85;
        if (clock++ % 24 === 0 || everything) {
          for (const [key, e] of live) if (Math.hypot(e.place.x - focus.x, e.place.z - focus.z) > far + 400) {
            if (e.parts) for (const p of e.parts) { scene.remove(p); p.geometry.dispose(); }
            live.delete(key);
          }
        }
        // look at one square of land per frame, so choosing places never causes a hitch
        const r = Math.ceil(far / CELL), side = r * 2 + 1;
        for (let n = 0; n < (everything ? side * side : 1); n++) {
          const k = (clock + n) % (side * side), p = Game.placeAt(focus.x + (k % side - r) * CELL, focus.z + (Math.floor(k / side) - r) * CELL);
          if (p && !live.has(p.key) && Math.hypot(p.x - focus.x, p.z - focus.z) < far) live.set(p.key, { place: p, parts: null });
        }
        let left = everything ? 99 : 1;
        const waiting = [...live.values()].filter((e) => !e.parts).sort((a, b) => Math.hypot(a.place.x - focus.x, a.place.z - focus.z) - Math.hypot(b.place.x - focus.x, b.place.z - focus.z));
        for (const e of waiting) { if (left-- <= 0) break; show(e); }
      },
    };
  };
})();
