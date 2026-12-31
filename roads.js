// Country roads. Every city has its own network: a main road north through the suburbs, a big bridge to the west, and
// roads that look for an easy way through the valleys to the nearest villages. The ground is shaped to carry them
// (Game.roadGround, used by heightAt), terrain.js paints the asphalt, and this file adds bridges, rails, power lines and cars.
(() => {
  const { smooth, noise } = Game, C = Game.cityPlan, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const REACH = 3500, GRID = 48, SQ = 64, MARGIN = 58, STEP = 10;      // how far roads go; route grid; lookup squares; how far a road is felt
  let busy = false;

  // ---------- planning ----------
  // A road: points [x, height, z, bridge 0..1] every 10 m, and half its width
  function finish(raw, wide, y0, y1, level = null) {
    let p = raw;
    for (let k = 0; k < (level === null ? 4 : 0); k++) { const q = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1]; q.push([lerp(a[0], b[0], 0.25), lerp(a[1], b[1], 0.25)], [lerp(a[0], b[0], 0.75), lerp(a[1], b[1], 0.75)]); } q.push(p[p.length - 1]); p = q; }
    const pts = [p[0]]; let left = STEP;
    for (let i = 0; i < p.length - 1; i++) {
      let a = p[i]; const b = p[i + 1]; let l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      while (l >= left && l > 0) { a = [lerp(a[0], b[0], left / l), lerp(a[1], b[1], left / l)]; pts.push(a); l = Math.hypot(b[0] - a[0], b[1] - a[1]); left = STEP; }
      left -= l;
    }
    pts.push(p[p.length - 1]);
    const n = pts.length, ground = pts.map((q) => Game.baseHeight(q[0], q[1]));
    if (level !== null) return { wide, pts: pts.map((q, i) => [q[0], level(i / (n - 1)), q[1], ground[i] < level(i / (n - 1)) - 0.9 ? 1 : 0]) };
    let y = ground.map((h) => Math.max(h, h < 0.7 ? 4.6 : 1.9));
    if (y0 !== null) y[0] = y0; if (y1 !== null) y[n - 1] = y1;
    for (let k = 0; k < 14; k++) y = y.map((v, i) => (i === 0 || i === n - 1 ? v : lerp(v, (y[i - 1] + y[i + 1]) / 2, 0.8)));
    for (let k = 0; k < 3; k++) {      // never steeper than about 11 in 100, and dry
      for (let i = 1; i < n - 1; i++) y[i] = clamp(Math.max(y[i], ground[i] < 0.7 ? 4.2 : 1.8), y[i - 1] - 1.1, y[i - 1] + 1.1);
      for (let i = n - 2; i > 0; i--) y[i] = clamp(y[i], y[i + 1] - 1.1, y[i + 1] + 1.1);
    }
    return { wide, pts: pts.map((q, i) => [q[0], y[i], q[1], ground[i] < y[i] - 3.4 || ground[i] < 0.3 ? 1 : 0]) };
  }

  function* plan(city) {
    const net = { roads: [], grid: new Map(), towers: [], city }, H = new Map(), N = Math.ceil(REACH / GRID), taken = new Map();
    const spot = (k) => [city.x + (Math.floor(k / 1000) - 500) * GRID, city.z + (k % 1000 - 500) * GRID], keyOf = (x, z) => (Math.round((x - city.x) / GRID) + 500) * 1000 + Math.round((z - city.z) / GRID) + 500;
    const height = (k) => { let h = H.get(k); if (h === undefined) { const [x, z] = spot(k); H.set(k, h = Game.baseHeight(x, z)); } return h; };
    const mark = (road) => { for (const q of road.pts) { const k = keyOf(q[0], q[2]); if (!taken.has(k) && !q[3]) taken.set(k, q); } };
    const straight = (u0, v0, u1, v1, wide) => net.roads.push(finish([[city.x + u0, city.z + v0], [city.x + u1, city.z + v1]], wide, 0, 0, () => C.Y));
    // suburbs: the avenues run on over the land, with side streets between them
    const top = -C.HZ;
    for (const i of [1, 2, 3, 4]) straight(C.avenue(i), top + 2, C.avenue(i), top - (i === 2 ? 236 : 188), i === 2 ? 4.6 : 3.6);
    for (const n of [62, 125, 188]) straight(C.avenue(1), top - n, C.avenue(4), top - n, 3.2);
    const start = [city.x + C.avenue(2), city.z + top - 236];
    taken.set(keyOf(...start), [start[0], C.Y, start[1], 0]);
    yield;
    // the big bridge from street 4 over the bay to the first firm land in the west
    let far = 0;
    for (let d = 300; d < 1100 && !far; d += 20) if (Game.baseHeight(city.x - C.HX - d, city.z) > 2.5 && Game.baseHeight(city.x - C.HX - d - 40, city.z) > 2.5) far = d + 30;
    if (far) {
      const end = clamp(Game.baseHeight(city.x - C.HX - far, city.z), 3, 22), rise = 17;
      const bridge = finish([[city.x - C.HX - 1, city.z], [city.x - C.HX - far, city.z]], 5.0, 0, 0, (t) => lerp(C.Y, end, smooth(0.3, 1, t)) + rise * Math.pow(Math.sin(Math.PI * t), 1.35));
      bridge.bay = true; net.roads.push(bridge); net.land = [city.x - C.HX - far, city.z, end];
      for (const t of [0.30, 0.70]) { const q = bridge.pts[Math.round(t * (bridge.pts.length - 1))]; net.towers.push({ x: q[0], y: q[1], z: q[2] }); }
      yield;
    }
    // where to go
    const goals = [], cell = Game.config.world.villageSpacing;
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
      const p = Game.placeAt(city.x + i * cell, city.z + j * cell); yield;
      if (p && p.kind === 'village' && Math.hypot(p.x - city.x, p.z - city.z) < REACH - 250) goals.push({ x: p.x, z: p.z, reach: p.reach, place: p });
    }
    goals.sort((a, b) => Math.hypot(a.x - start[0], a.z - start[1]) - Math.hypot(b.x - start[0], b.z - start[1]));
    if (net.land) goals.unshift({ x: net.land[0], z: net.land[1], y: net.land[2], reach: 0 });
    const around = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [1, 2], [-2, 1], [-1, 2], [2, -1], [1, -2], [-2, -1], [-1, -2]];
    for (const g of goals.slice(0, 9)) {
      // spread out from the village until a road is found: the cheapest way over gentle, dry ground
      const first = keyOf(g.x, g.z), cost = new Map([[first, 0]]), from = new Map(), done = new Set(), heap = [[0, first]];
      const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return r; };
      let hit = null, steps = 0;
      while (heap.length && steps < 9000) {
        const [w, k] = pop(); if (done.has(k)) continue; done.add(k);
        if (taken.has(k) && k !== first) { hit = k; break; }
        if (w > 21000) break;
        const [x, z] = spot(k), h = height(k);
        if (steps++ % 40 === 39) yield;
        for (const [i, j] of around) {
          const m = k + i * 1000 + j; if (done.has(m)) continue;
          const [mx, mz] = spot(m); if (Math.abs(mx - city.x) > REACH - 60 || Math.abs(mz - city.z) > REACH - 60) continue;
          const edge = Game.cityEdge(mx, mz); if (edge < 30 && !taken.has(m) || edge < 256 && mz < city.z + top && Math.abs(mx - city.x) < 318 && !taken.has(m)) continue;
          const mh = height(m), long = Math.hypot(i, j) * GRID, slope = Math.abs(mh - Math.max(h, 0)) / long;
          let much = 1 + 90 * Math.max(0, slope - 0.05) ** 1.5 + (mh < 0.8 ? 5 : 0) + (mh < -5 ? 10 : 0) + Math.max(0, mh - 90) * 0.03;
          const site = Game.siteAt(mx, mz); if (site && Math.hypot(site.f.x - mx, site.f.z - mz) < Math.min(260, site.reach * 0.8)) much += 25;
          const p = Game.placeAt(mx, mz); if (p && p !== g.place && Math.hypot(p.x - mx, p.z - mz) < p.reach + 16) much += 25;
          const w2 = w + long * much; if (w2 < (cost.get(m) ?? 1e9)) { cost.set(m, w2); from.set(m, k); push([w2, m]); }
        }
      }
      if (!hit) continue;
      const way = [], meet = taken.get(hit); for (let k = hit; k !== undefined; k = from.get(k)) way.push(spot(k));
      way[0] = [meet[0], meet[2]]; way[way.length - 1] = [g.x, g.z];
      if (g.reach) while (way.length > 2 && Math.hypot(way[way.length - 1][0] - g.x, way[way.length - 1][1] - g.z) < g.reach - 8) way.pop();      // stop at the first houses
      if (way.length < 3) continue;
      const road = finish(way, 4.0, meet[1], g.y ?? null); net.roads.push(road); mark(road);
      yield;
    }
    // sort all pieces into squares, to find the closest one quickly
    for (const road of net.roads) for (let i = 0; i < road.pts.length - 1; i++) {
      const a = road.pts[i], b = road.pts[i + 1], piece = [a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3], road.wide];
      for (let u = Math.floor((Math.min(a[0], b[0]) - MARGIN) / SQ); u <= Math.floor((Math.max(a[0], b[0]) + MARGIN) / SQ); u++) for (let v = Math.floor((Math.min(a[2], b[2]) - MARGIN) / SQ); v <= Math.floor((Math.max(a[2], b[2]) + MARGIN) / SQ); v++) {
        const k = u * 1048576 + v; let l = net.grid.get(k); if (!l) net.grid.set(k, l = []); l.push(piece);
      }
    }
    return net;
  }
  function step(city) {      // a little more of the plan; true when finished
    if (city.roads) return true;
    if (!city.roadWork) city.roadWork = plan(city);
    busy = true; let r; try { r = city.roadWork.next(); } finally { busy = false; }
    if (r.done) { city.roads = r.value; city.roadWork = null; }
    return r.done;
  }
  // terrain.js calls this before it builds a tile, so planning is spread over many frames
  Game.prepareRoads = function* (x0, z0, size) {
    for (const [a, b] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]]) {
      const c = Game.cityAt(x0 + a * size, z0 + b * size);
      if (!c.roads && Math.abs(c.x - x0 - size / 2) < REACH + size / 2 + 60 && Math.abs(c.z - z0 - size / 2) < REACH + size / 2 + 60) while (!step(c)) yield;
    }
  };

  // ---------- questions about roads ----------
  const R = { side: 0, d: 0, y: 0, bridge: 0, wide: 4 };      // side = metres from the middle, + right, - left
  function near(x, z) {
    if (busy) return null;
    const c = Game.cityAt(x, z); if (Math.abs(x - c.x) > REACH + 60 || Math.abs(z - c.z) > REACH + 60) return null;
    if (!c.roads) while (!step(c));
    const list = c.roads.grid.get(Math.floor(x / SQ) * 1048576 + Math.floor(z / SQ)); if (!list) return null;
    let best = MARGIN * MARGIN, hit = null, at = 0;
    for (const p of list) {
      const dx = p[4] - p[0], dz = p[6] - p[2], t = clamp(((x - p[0]) * dx + (z - p[2]) * dz) / (dx * dx + dz * dz), 0, 1), a = x - p[0] - dx * t, b = z - p[2] - dz * t, d = a * a + b * b;
      if (d < best) { best = d; hit = p; at = t; }
    }
    if (!hit) return null;
    R.d = Math.sqrt(best); R.side = ((hit[4] - hit[0]) * (z - hit[2]) - (hit[6] - hit[2]) * (x - hit[0]) >= 0 ? 1 : -1) * R.d; R.y = lerp(hit[1], hit[5], at); R.bridge = lerp(hit[3], hit[7], at); R.wide = hit[8];
    return R;
  }
  Game.roadNear = near;
  Game.roadAt = (x, z) => { const r = near(x, z); return r ? r.d : 1000; };
  // for the paint: metres from the middle as if every road were 4.2 m to each side; 99 = no road, or a bridge
  Game.roadPaint = (x, z) => { const r = near(x, z); return r ? r.side * 4.2 / r.wide + (r.bridge > 0.5 ? 200 : 0) : 99; };
  // cuttings and banks: level across the road, then a slope back to the wild ground
  Game.roadGround = (x, z, h) => {
    const r = near(x, z); if (!r || r.bridge >= 1) return h;
    const flat = r.wide + 1.7, gap = Math.abs(h - r.y), g = lerp(r.y - 0.05, h, smooth(flat, flat + 5 + Math.min(42, gap * 1.7), r.d));
    return lerp(g, h, r.bridge);
  };
  // solid parts: bridge decks and the towers of the big bridge
  Game.roadSolid = (x, y, z) => {
    if (y > 125) return 1000;
    const r = near(x, z); let best = 1000;
    if (r && r.bridge > 0.3) best = Math.hypot(Math.max(0, r.d - r.wide - 1.2), Math.max(0, Math.abs(y - r.y + 0.45) - 0.5));
    if (busy) return best;
    const c = Game.cityAt(x, z); if (c.roads) for (const t of c.roads.towers) if (Math.abs(x - t.x) < 30) for (const s of [1, -1]) best = Math.min(best, Math.hypot(Math.max(0, Math.abs(x - t.x) - 1.6), Math.max(0, Math.abs(z - t.z - s * 7.6) - 1.3), Math.max(0, y - t.y - 58)));
    return best;
  };

  // ---------- what you see ----------
  Game.createRoads = (scene) => {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    material.onBeforeCompile = (s) => {
      Game.withSunlight(s);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow; varying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow; vAt = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vGlow; varying vec3 vAt; uniform float night;\n${Game.glsl.textures}`)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.82 + 0.36 * texture2D(tValue, vAt.xz * 0.21 + vAt.y * 0.17).b; totalEmissiveRadiance += vColor * vGlow * (0.06 + night); sunlight = cloudShade(vAt.xz);');
    };
    function builder(ox, oz) {
      const pos = [], nor = [], col = [], glow = [], c = new THREE.Color(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
      let g = 0;
      const me = {
        paint(hex, shine = 0) { c.set(hex); g = shine; return me; },
        quad(p, q, r, s) { n.crossVectors(a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]), b.set(r[0] - p[0], r[1] - p[1], r[2] - p[2])).normalize(); for (const v of [p, q, r, p, r, s]) { pos.push(v[0] - ox, v[1], v[2] - oz); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); glow.push(g); } },
        // a square bar from one point to another
        bar(p, q, w, h = w) {
          const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], l = Math.hypot(dx, dz), sx = l > 0.01 ? -dz / l * w / 2 : w / 2, sz = l > 0.01 ? dx / l * w / 2 : 0, up = l > 0.01 ? [0, h / 2, 0] : [0, 0, h / 2];
          const k = (v, i, j) => [v[0] + sx * i + up[0] * j, v[1] + up[1] * j, v[2] + sz * i + up[2] * j];
          me.quad(k(p, -1, 1), k(p, 1, 1), k(q, 1, 1), k(q, -1, 1)); me.quad(k(p, 1, -1), k(p, -1, -1), k(q, -1, -1), k(q, 1, -1));
          me.quad(k(p, 1, 1), k(p, 1, -1), k(q, 1, -1), k(q, 1, 1)); me.quad(k(p, -1, -1), k(p, -1, 1), k(q, -1, 1), k(q, -1, -1));
        },
        box(x, y, z, w, h, d) { me.bar([x, y, z - d / 2], [x, y, z + d / 2], w, h); const X = w / 2, Y = h / 2; for (const s of [-1, 1]) me.quad([x - X * s, y - Y, z + d / 2 * s], [x + X * s, y - Y, z + d / 2 * s], [x + X * s, y + Y, z + d / 2 * s], [x - X * s, y + Y, z + d / 2 * s]); },
        mesh() {
          if (!pos.length) return null;
          const f = new THREE.BufferGeometry(), put = (k, l, s) => f.setAttribute(k, new THREE.Float32BufferAttribute(l, s)); put('position', pos, 3); put('normal', nor, 3); put('color', col, 3); put('glow', glow, 1); Game.lean(f);
          const m = new THREE.Mesh(f, material); m.position.set(ox, 0, oz); m.castShadow = m.receiveShadow = true; m.updateMatrixWorld(); m.matrixAutoUpdate = false; return m;
        },
      };
      return me;
    }
    const LONG = 24, chunks = new Map();
    function make(road, from) {
      const P = road.pts, to = Math.min(P.length - 1, from + LONG), big = builder(P[from][0], P[from][2]), small = builder(P[from][0], P[from][2]), w = road.wide;
      const side = (i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [-(b[2] - a[2]) / l, (b[0] - a[0]) / l]; };
      const S = []; for (let i = from; i <= to; i++) S[i] = side(i);
      const at = (i, s, y = 0) => [P[i][0] + S[i][0] * s, P[i][1] + y, P[i][2] + S[i][1] * s];
      const pole = (i) => { const s = at(i, -(w + 2.3)); return [s[0], Math.max(Game.heightAt(s[0], s[2]), 0), s[2]]; };
      for (let i = from; i < to; i++) {
        const bridge = P[i][3] + P[i + 1][3] > 0, j = i + 1;
        if (bridge) {
          const W = w + 1.1;
          big.paint(0x5a5856); big.quad(at(i, -W), at(i, W), at(j, W), at(j, -W));
          big.paint(0xd9d6cc); for (const s of [1, -1]) big.quad(at(i, s * (w - 0.30), .03), at(i, s * (w - 0.45), .03), at(j, s * (w - 0.45), .03), at(j, s * (w - 0.30), .03));
          big.paint(0xd49a22); big.quad(at(i, -.08, .03), at(i, .08, .03), at(j, .08, .03), at(j, -.08, .03));
          big.paint(road.bay ? 0xc9ccd2 : 0x9a968e); big.quad(at(i, W, -.95), at(i, -W, -.95), at(j, -W, -.95), at(j, W, -.95));
          for (const s of [1, -1]) { big.quad(at(i, s * W, .0), at(i, s * W, -.95), at(j, s * W, -.95), at(j, s * W, .0)); big.bar(at(i, s * W, .95), at(j, s * W, .95), .12, .12); big.bar(at(i, s * W, .5), at(j, s * W, .5), .07, .07); big.bar(at(i, s * W, 0), at(i, s * W, .95), .1); }
          if (i % 3 === 0 && !road.bay || road.bay && i % 6 === 0 && !Game.cityAt(P[i][0], P[i][2]).roads.towers.some((t) => Math.abs(t.x - P[i][0]) < 45)) { const g = Math.max(-9, Game.baseHeight(P[i][0], P[i][2])); if (P[i][1] - g > 2) for (const s of [1, -1]) big.bar(at(i, s * w * .55, -.9), [at(i, s * w * .55)[0], g - 1, at(i, s * w * .55)[2]], road.bay ? 1.5 : .8); }
          if (road.bay) for (const s of [1, -1]) { big.paint(0x64d8ff, 2.6); big.bar(at(i, s * (W + .06), -.5), at(j, s * (W + .06), -.5), .10, .14); if (i % 3 === 0) { small.paint(0x9aa0a8); small.bar(at(i, s * W, 0), at(i, s * W, 7), .14); small.bar(at(i, s * W, 7), at(i, s * (W - 1.6), 7.2), .1); small.paint(0xffd9a0, 5); small.box(...at(i, s * (W - 1.7), 7.1), .5, .12, .5); } }
          continue;
        }
        if (P[i][1] === C.Y && P[j][1] === C.Y && w < 5 && Game.cityEdge(P[i][0], P[i][2]) < 250) {      // suburb: kerb lamps
          if (i % 4 === 1) { small.paint(0x4a5054); const s = w + 1.2; small.bar(at(i, s), at(i, s, 5.6), .12); small.bar(at(i, s, 5.6), at(i, s - 1.3, 5.8), .08); small.paint(0xffcf96, 6); small.box(...at(i, s - 1.3, 5.72), .4, .1, .4); }
        } else for (const s of [1, -1]) {      // white guard rail where the ground falls away
          const q = at(i, s * (w + 9)), k = at(j, s * (w + 9)); if (Game.heightAt(q[0], q[2]) > P[i][1] - 1.5 || Game.heightAt(k[0], k[2]) > P[j][1] - 1.2) continue;
          small.paint(0xe4e4de); small.bar(at(i, s * (w + 1), .68), at(j, s * (w + 1), .68), .06, .30); for (const t of [0, .5]) { const a = at(i, s * (w + 1)), b = at(j, s * (w + 1)), v = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; small.bar([v[0], v[1] - .3, v[2]], [v[0], v[1] + .8, v[2]], .11); }
          if (i % 2) { small.paint(0xff7a2a, .9); small.box(...at(i, s * (w + .95), .92), .1, .1, .1); }
        }
        // concrete power poles with crossbars, a transformer now and then, and hanging wires
        if (i % 4 === 0 && !road.bay && w !== 3.2) {
          const p = pole(i), tall = 9.2, y = p[1] + tall, [sx, sz] = S[i];
          if (p[1] < 0.3) continue;
          small.paint(0x9c968c); small.bar([p[0], p[1] - .5, p[2]], [p[0], y, p[2]], .26); small.paint(0x6b6a68);
          for (const [h, l] of [[-.3, 1.1], [-1.2, .9]]) small.bar([p[0] - sx * l, y + h, p[2] - sz * l], [p[0] + sx * l, y + h, p[2] + sz * l], .1);
          if (i % 12 === 0) { small.paint(0x8f9498); small.bar([p[0] + sx * .45, y - 2.9, p[2] + sz * .45], [p[0] + sx * .45, y - 1.9, p[2] + sz * .45], .55); }
          if (i + 4 <= to && P[i + 4][3] === 0) {
            const q = pole(i + 4), [tx, tz] = S[i + 4]; if (q[1] < 0.3) continue;
            small.paint(0x17171a);
            for (const [o, h] of [[-1, -.2], [0, .05], [1, -.2], [-.8, -1.1], [.8, -1.1]]) { let last = null; for (let k = 0; k <= 5; k++) { const t = k / 5, v = [lerp(p[0] + sx * o, q[0] + tx * o, t), lerp(y + h, q[1] + tall + h, t) - 3.2 * t * (1 - t), lerp(p[2] + sz * o, q[2] + tz * o, t)]; if (last) small.quad([last[0], last[1] - .02, last[2]], [v[0], v[1] - .02, v[2]], [v[0], v[1] + .02, v[2]], [last[0], last[1] + .02, last[2]]); last = v; } }
          }
        }
      }
      // the towers of the bay bridge: white, with a red light on top and fans of cables
      if (road.bay && from === 0) for (const t of Game.cityAt(P[0][0], P[0][2]).roads.towers) {
        for (const s of [1, -1]) {
          big.paint(0xe8e9ec); big.bar([t.x, -8, t.z + s * 7.6], [t.x, t.y + 58, t.z + s * 7.6], 2.6, 3.2); big.paint(0xff3048, 7); big.box(t.x, t.y + 58.6, t.z + s * 7.6, 1, 1, 1);
          big.paint(0x8f5cff, 2.4); for (const o of [1, -1]) big.bar([t.x + o * 1.7, t.y + 2, t.z + s * 7.6], [t.x + o * 1.7, t.y + 56, t.z + s * 7.6], .2);
          for (let k = 1; k <= 9; k++) for (const o of [1, -1]) { const x = t.x + o * k * (P.length * STEP * .022), i = clamp(Math.round((P[0][0] - x) / STEP), 0, P.length - 1); big.paint(0xdfe3ea, .22); big.bar([t.x, t.y + 57 - k * 1.1, t.z + s * 7.4], [P[i][0], P[i][1] + .4, P[i][2] + s * (w + 1)], .13); }
        }
        big.paint(0xe8e9ec); for (const h of [-3, 30, 53]) big.bar([t.x, t.y + h, t.z - 7.6], [t.x, t.y + h, t.z + 7.6], 2, 2.2);
      }
      const parts = [big.mesh(), small.mesh()]; for (const p of parts) if (p) scene.add(p);
      return parts;
    }

    // ---------- cars out in the country ----------
    const MOST = 30, group = new THREE.Group(), kinds = ['sedan', 'suv', 'kei', 'sedan', 'suv', 'kei'].map((name, i) => {      // the last three: simple shapes for far away
      const g = Game.carParts.shape(name, i > 2), state = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); g.setAttribute('state', state);
      const m = new THREE.InstancedMesh(g, Game.carParts.material(), MOST); m.frustumCulled = false; m.castShadow = i < 3; m.count = 0; m.setColorAt(0, new THREE.Color(1, 1, 1)); group.add(m); return { m, state };
    });
    scene.add(group);
    const PAINT = [0xe6e4de, 0x15161a, 0xb9bcc0, 0x7c1d22, 0x1f3557, 0x2f6f6a, 0xd8b23a], cars = Array.from({ length: MOST }, () => ({ road: null, s: 0, dir: 1, v: 15, kind: 0, color: new THREE.Color(), roll: 0 }));
    const m4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), O = new THREE.Vector3();
    function traffic(dt, p, net) {
      for (const k of kinds) k.m.count = 0;
      for (const c of cars) {
        if (c.road && c.net !== net) c.road = null;
        if (!c.road) {
          const road = net.roads[Math.floor(Math.random() * net.roads.length)], i = Math.floor(Math.random() * (road.pts.length - 1)), q = road.pts[i], d = Math.hypot(q[0] - p.x, q[2] - p.z);
          if (road.pts.length < 30 || road.wide < 3.9 || d > 950 || d < 160) continue;
          Object.assign(c, { road, net, s: i * STEP, dir: Math.random() < 0.5 ? 1 : -1, v: 13 + Math.random() * 7, kind: Math.floor(Math.random() * 3) }); c.color.set(PAINT[Math.floor(Math.random() * PAINT.length)]);
        }
        const P = c.road.pts, end = (P.length - 1) * STEP - 6; let v = c.v;
        for (const o of cars) if (o !== c && o.road === c.road && o.dir === c.dir) { const gap = (o.s - c.s) * c.dir; if (gap > 0 && gap < 22) v = Math.min(v, o.v * clamp((gap - 7) / 12, 0, 1)); }
        c.s += c.dir * v * dt; c.roll += v * dt / 0.34;
        if (c.s < 4 || c.s > end) { c.road = null; continue; }
        const i = Math.floor(c.s / STEP), t = c.s / STEP - i, a = P[i], b = P[i + 1], e = P[Math.min(P.length - 1, i + 2)], x = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t), z = lerp(a[2], b[2], t);
        if (Math.hypot(x - p.x, z - p.z) > 1100) { c.road = null; continue; }
        Z.set(lerp(b[0] - a[0], e[0] - b[0], t), lerp(b[1] - a[1], e[1] - b[1], t), lerp(b[2] - a[2], e[2] - b[2], t)); if (Z.lengthSq() < 0.01) Z.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        Z.multiplyScalar(c.dir).normalize(); X.crossVectors(Y.set(0, 1, 0), Z).normalize(); Y.crossVectors(Z, X);
        const k = kinds[c.kind + (Math.hypot(x - p.x, y - p.y, z - p.z) > 75 ? 3 : 0)], n = k.m.count++, o = -c.road.wide * 0.46;      // keep to the right
        m4.makeBasis(X, Y, Z).setPosition(O.set(x + X.x * o, y + 0.03, z + X.z * o)); k.m.setMatrixAt(n, m4); k.m.setColorAt(n, c.color); k.state.setXYZW(n, c.roll, 0, 0, 0);
      }
      for (const k of kinds) { k.m.instanceMatrix.needsUpdate = k.m.instanceColor.needsUpdate = k.state.needsUpdate = true; }
    }
    let tick = 0;
    return {
      group, chunks, cars, get net() { return Game.cityAt(0, 0).roads; },
      update(dt, f, everything) {
        const p = f.position, city = Game.cityAt(p.x, p.z), net = city.roads;
        group.visible = !!net; if (!net) return;
        if (dt) traffic(dt, p, net);
        if (tick++ % 12 && !everything) return;
        let made = 0;
        net.roads.forEach((road, r) => {
          for (let i = 0; i < road.pts.length - 1; i += LONG) {
            const q = road.pts[Math.min(road.pts.length - 1, i + LONG / 2)], d = Math.hypot(q[0] - p.x, q[2] - p.z), key = city.key + ':' + r + ':' + i, have = chunks.get(key), range = road.bay ? 4200 : 1700;
            if (d < range && !have && (made < 1 || everything)) { chunks.set(key, { parts: make(road, i), q, range }); made++; }
          }
        });
        for (const [key, c] of chunks) { const d = Math.hypot(c.q[0] - p.x, c.q[2] - p.z); if (d > c.range + 300) { for (const o of c.parts) if (o) { scene.remove(o); o.geometry.dispose(); } chunks.delete(key); } else if (c.parts[1]) c.parts[1].visible = d < 750; }
      },
    };
  };
})();
