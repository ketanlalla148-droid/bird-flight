// Cars: they follow lanes, keep their distance, stop at red lights and for people, lean on their springs,
// and turn their wheels. Real sizes in metres, real accelerations.
(() => {
  const C = Game.cityPlan, { smooth } = Game, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

  // ---------- the map of lanes ----------
  // A lane runs from just after one crossing to the stop line of the next. Turns are short curves between lanes.
  function lanes() {
    const all = [], from = new Map();
    const open = (i, j, d) => d === 0 ? C.streetOpen(j, i) && j >= 0 && j <= 8 : d === 2 ? C.streetOpen(j, i - 1) : d === 1 ? i >= 0 && i <= 5 && C.avenueOpen(i, j) : C.avenueOpen(i, j - 1);
    const line = (p, q) => ({ length: Math.hypot(q[0] - p[0], q[1] - p[1]), p, q, cars: [], bend: 0, spot(s, o) { const t = s / this.length; o[0] = lerp(p[0], q[0], t); o[1] = lerp(p[1], q[1], t); o[2] = Math.atan2(q[0] - p[0], q[1] - p[1]); } });
    for (let i = 0; i <= C.NX; i++) for (let j = 0; j <= C.NZ; j++) for (let d = 0; d < 4; d++) {
      if (!open(i, j, d)) continue;
      const [dx, dz] = DIRS[d], onAvenue = d % 2 === 1, offsets = onAvenue ? [2.0, 5.7] : [1.8], back = onAvenue ? 10.4 : 13.2;
      const u = C.avenue(i), v = C.street(j), u1 = u + dx * C.PX, v1 = v + dz * C.PZ;
      offsets.forEach((o, k) => {
        const l = line([u + dx * back - dz * o, v + dz * back + dx * o], [u1 - dx * back - dz * o, v1 - dz * back + dx * o]);
        Object.assign(l, { d, k, onAvenue, i: i + dx, j: j + dz, group: (i + dx + j + dz + 40) % 2, top: onAvenue ? 13.5 : 9, turns: [] });
        all.push(l); from.set(`${i},${j},${d},${k}`, l);
      });
    }
    const curves = [];
    // straight on, right, left. Right turns start from the outer lane and left turns from the inner one,
    // except at the corners of the island, where a lane may have only one way out
    for (const l of all) for (const strict of [true, false]) for (const turn of [0, 1, 3]) {
      const d = (l.d + turn) % 4;
      if (!strict && (l.turns.length || turn === 0)) continue;
      if (strict && (turn === 1 && l.onAvenue && l.k === 0 || turn === 3 && l.onAvenue && l.k === 1)) continue;
      const k = d % 2 === 0 ? 0 : turn === 0 ? l.k : turn === 1 ? 1 : 0, next = from.get(`${l.i},${l.j},${d},${k}`);
      if (!next) continue;
      let c;
      if (turn === 0) c = line(l.q, next.p);
      else {
        const [ax, az] = DIRS[l.d], [bx, bz] = DIRS[d], reach = Math.abs(l.q[0] - next.p[0] + l.q[1] - next.p[1]) * 0 + Math.hypot(l.q[0] - next.p[0], l.q[1] - next.p[1]) * 0.39;
        const P = [l.q, [l.q[0] + ax * reach, l.q[1] + az * reach], [next.p[0] - bx * reach, next.p[1] - bz * reach], next.p], N = 14, pts = [], sums = [0];
        for (let n = 0; n <= N; n++) { const t = n / N, m = 1 - t, w = [m * m * m, 3 * m * m * t, 3 * m * t * t, t * t * t]; pts.push([0, 1].map((e) => P.reduce((s, p, q) => s + p[e] * w[q], 0))); if (n) sums.push(sums[n - 1] + Math.hypot(pts[n][0] - pts[n - 1][0], pts[n][1] - pts[n - 1][1])); }
        c = { length: sums[N], cars: [], bend: (turn === 1 ? 1 : -1) * 1.5708 / sums[N], spot(s, o) {
          let n = 1; while (n < N && sums[n] < s) n++;
          const t = (s - sums[n - 1]) / (sums[n] - sums[n - 1]), a = pts[n - 1], b = pts[n]; o[0] = lerp(a[0], b[0], t); o[1] = lerp(a[1], b[1], t);
          const h = (m) => { const p = pts[Math.max(0, m - 1)], q = pts[Math.min(N, m + 1)]; return Math.atan2(q[0] - p[0], q[1] - p[1]); };
          let x = h(n - 1), y = h(n); if (y - x > 3.14) y -= 6.2832; else if (x - y > 3.14) y += 6.2832; o[2] = lerp(x, y, t);
        } };
      }
      Object.assign(c, { turn, next, group: l.group, curve: true, top: turn === 0 ? next.top : turn === 1 ? 4.6 : 6.2, from: l });
      l.turns.push(c); curves.push(c);
    }
    for (const c of curves) c.rivals = curves.filter((o) => o !== c && o.from.onAvenue === c.from.onAvenue && (o.next === c.next || o.turn === 3 && c.turn === 3 && o.from.i === c.from.i && o.from.j === c.from.j));
    // the lanes that come from the other side: drivers turning left let them pass first
    for (const l of all) { l.facing = all.filter((o) => o.i === l.i && o.j === l.j && o.d === (l.d + 2) % 4); l.across = all.filter((o) => o.i === l.i && o.j === l.j && o.onAvenue !== l.onAvenue); }
    return all;
  }

  // ---------- car bodies, shaped from cross-sections like a boat's hull ----------
  // part: 0 paint, 1 glass, 2 dark trim, 3 tyre, 4 rim, 5 headlight, 6 tail light, 7 roof sign, 8 chrome
  const TYPES = {
    // a boxy little Japanese city car
    kei: { w: 0.74, l: 3.4, wheel: 0.28, axles: [-1.18, 1.20], body: [[-1.70, .40, .92, .66], [-1.66, .28, 1.02, .72], [-0.9, .22, 1.02, .74], [0.3, .22, 1.0, .74], [1.1, .24, .96, .73], [1.55, .28, .88, .69], [1.70, .40, .74, .60]],
      cabin: [[-1.68, 1.0, 1.04, .71, .69], [-1.60, 1.0, 1.70, .72, .64], [-0.5, 1.0, 1.76, .73, .65], [0.55, .98, 1.72, .73, .64], [1.18, .95, 1.0, .71, .67]] },
    //            half width, length, and [z, sill, belt, half width] of the lower body from tail to nose
    sedan: { w: 0.91, l: 4.75, wheel: 0.33, axles: [-1.42, 1.42], body: [[-2.36, .42, .78, .74], [-2.28, .30, .92, .84], [-1.7, .22, .97, .90], [-0.6, .20, .94, .91], [0.8, .20, .93, .91], [1.5, .21, .86, .89], [2.15, .26, .76, .83], [2.37, .40, .62, .70]],
      cabin: [[-1.75, .95, .97, .74, .72], [-1.05, .94, 1.40, .76, .60], [-0.2, .93, 1.46, .77, .61], [0.42, .92, 1.42, .77, .60], [1.28, .88, .90, .74, .70]] },
    suv: { w: 0.97, l: 4.85, wheel: 0.38, axles: [-1.42, 1.46], body: [[-2.42, .48, .98, .82], [-2.34, .36, 1.12, .91], [-1.6, .28, 1.13, .96], [0, .27, 1.10, .97], [1.1, .28, 1.08, .96], [1.7, .30, 1.02, .93], [2.25, .34, .92, .87], [2.42, .48, .76, .76]],
      cabin: [[-2.28, 1.10, 1.14, .84, .80], [-1.95, 1.11, 1.70, .85, .72], [-0.6, 1.10, 1.78, .86, .73], [0.4, 1.08, 1.72, .85, .71], [1.22, 1.05, 1.08, .82, .78]] },
    van: { w: 1.02, l: 5.9, wheel: 0.37, axles: [-1.75, 1.85], body: [[-2.94, .50, 1.05, .98], [-2.9, .38, 1.15, 1.02], [-1, .32, 1.15, 1.02], [1.2, .32, 1.15, 1.02], [2.2, .34, 1.12, .98], [2.8, .38, .98, .92], [2.95, .52, .80, .82]],
      cabin: [[-2.92, 1.14, 1.16, 1.0, .98], [-2.86, 1.14, 2.42, 1.0, .94], [0.6, 1.14, 2.48, 1.0, .94], [1.35, 1.12, 2.30, .98, .88], [2.35, 1.08, 1.12, .92, .88]], closed: true },
    bus: { w: 1.27, l: 11.8, wheel: 0.48, axles: [-3.1, 3.3], body: [[-5.9, .45, 1.15, 1.22], [-5.86, .34, 1.2, 1.27], [0, .32, 1.2, 1.27], [5.6, .32, 1.2, 1.27], [5.88, .42, 1.2, 1.20]],
      cabin: [[-5.88, 1.18, 1.22, 1.24, 1.23], [-5.84, 1.18, 3.0, 1.26, 1.18], [0, 1.18, 3.08, 1.26, 1.18], [5.6, 1.18, 3.0, 1.25, 1.17], [5.86, 1.18, 1.22, 1.2, 1.19]] },
  };
  { const k = Game.config.carSize; for (const T of Object.values(TYPES)) { T.w *= k; T.l *= k; T.wheel *= k; T.axles = T.axles.map((v) => v * k); T.body = T.body.map((r) => r.map((v) => v * k)); T.cabin = T.cabin.map((r) => r.map((v) => v * k)); } }
  // simple = the same car with few triangles, for further away
  function shape(name, simple = false) {
    const T = TYPES[name], pos = [], nor = [], part = [], hub = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
    const tri = (P, N, kind, pivot = [0, 0, 0]) => { for (let k = 0; k < 3; k++) { pos.push(...P[k]); nor.push(...N[k]); part.push(kind); hub.push(...pivot); } };
    const flat = (P, kind) => { for (let k = 1; k < P.length - 1; k++) { const q = [P[0], P[k], P[k + 1]]; n.crossVectors(a.set(...q[1]).sub(b.set(...q[0])), new THREE.Vector3(...q[2]).sub(b)).normalize(); tri(q, [n.toArray(), n.toArray(), n.toArray()], kind); } };
    const loft = (rings, kindOf) => {      // rings of points, joined with smooth normals
      const R = rings.length, M = rings[0].length, N = rings.map((r, i) => r.map((p, k) => {
        const u = rings[Math.min(R - 1, i + 1)][k], d = rings[Math.max(0, i - 1)][k], l = r[(k + M - 1) % M], q = r[(k + 1) % M];
        n.crossVectors(a.set(q[0] - l[0], q[1] - l[1], q[2] - l[2]), b.set(u[0] - d[0], u[1] - d[1], u[2] - d[2])).normalize(); return n.toArray(); }));
      for (let i = 0; i < R - 1; i++) for (let k = 0; k < M; k++) {
        const q = (k + 1) % M, kind = kindOf(i, k);
        tri([rings[i][k], rings[i][q], rings[i + 1][q]], [N[i][k], N[i][q], N[i + 1][q]], kind); tri([rings[i][k], rings[i + 1][q], rings[i + 1][k]], [N[i][k], N[i + 1][q], N[i + 1][k]], kind);
      }
      return N;
    };
    // more sections in between make the hull smooth
    const fine = (list, times) => { const out = []; for (let i = 0; i < list.length - 1; i++) for (let s = 0; s < times; s++) { const t = s / times; out.push(list[i].map((v, k) => { const p = list[Math.max(0, i - 1)][k], q = list[i + 1][k], r = list[Math.min(list.length - 1, i + 2)][k]; return k ? 0.5 * (2 * v + (q - p) * t + (2 * p - 5 * v + 4 * q - r) * t * t + (3 * v - p - 3 * q + r) * t * t * t) : lerp(v, q, t); })); } out.push(list[list.length - 1]); return out; };
    const long = simple ? 1 : name === 'bus' || name === 'van' ? 2 : 3;
    const hull = fine(T.body, long).map(([z, lo, hi, w]) => { const h = hi - lo; return [[w * .80, lo], [w * .97, lo + h * .16], [w, lo + h * .45], [w * .985, lo + h * .72], [w * .93, hi - .015], [w * .5, hi + .025], [0, hi + .035], [-w * .5, hi + .025], [-w * .93, hi - .015], [-w * .985, lo + h * .72], [-w, lo + h * .45], [-w * .97, lo + h * .16], [-w * .80, lo]].map(([x, y]) => [x, y, z]); });
    loft(hull, (i, k) => (k === 12 || k === 0 || k === 11 ? 2 : 0));
    flat(hull[0].slice().reverse().map((p) => p).reverse(), 0); flat(hull[hull.length - 1].slice().reverse(), 0);
    // cabin: glass all round, painted roof and posts
    const rings = T.cabin.map(([z, lo, hi, w, r]) => [[w, lo, z], [lerp(w, r, .93), lerp(lo, hi, .93), z], [r * .82, hi, z], [0, hi + .035, z], [-r * .82, hi, z], [-lerp(w, r, .93), lerp(lo, hi, .93), z], [-w, lo, z]]), last = T.cabin.length - 2;
    loft(rings, (i, k) => (k === 6 ? 2 : k >= 1 && k <= 4 ? (i === 0 && !T.closed && name !== 'suv' || i === last ? 1 : i === 0 ? (name === 'van' ? 0 : 1) : 0) : T.closed && i < 2 ? 0 : 1));
    const bar = (p, q, t, kind) => { if (simple) return; a.set(...q).sub(b.set(...p)); const L = a.length(), m = new THREE.Matrix4().lookAt(new THREE.Vector3(), a, new THREE.Vector3(0, 1, 0)), g = new THREE.BoxGeometry(t, t * .7, L).applyMatrix4(m).translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2).toNonIndexed(), P = g.attributes.position, Q = g.attributes.normal; for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(Q.getX(i), Q.getY(i), Q.getZ(i)); part.push(kind); hub.push(0, 0, 0); } };
    const box = (x, y, z, w, h, d, kind) => { const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed(), P = g.attributes.position, Q = g.attributes.normal; for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(Q.getX(i), Q.getY(i), Q.getZ(i)); part.push(kind); hub.push(0, 0, 0); } };
    for (const s of [1, 5]) { for (let i = 0; i < rings.length - 1; i++) bar(rings[i][s], rings[i + 1][s], .07, 0); if (!T.closed) for (let i = 1; i < rings.length - 1; i++) bar(rings[i][s === 1 ? 0 : 6], rings[i][s], .075, i === 2 ? 2 : 0); }
    if (name === 'bus') for (const s of [0, 6]) for (let z = -5; z < 5.4; z += 1.3) { const x = Math.sign(rings[1][s][0]); bar([x * 1.265, 1.2, z], [x * 1.20, 2.9, z], .09, 2); }
    const [tail, , , ] = T.body, nose = T.body[T.body.length - 1], [z0, , hi0, w0] = tail, [z1, , hi1, w1] = nose, big = name === 'bus' ? 1.2 : 1;
    for (const s of [1, -1]) {
      const y0 = hi0 - .10, y1 = hi1 + (name === 'bus' ? -.35 : .02);
      box(s * w0 * .80, y0 - .03, z0 + .07, .26, .12 * big, .16, 6); box(s * w1 * .80, y1 - .07, z1 - .09, .26, .085 * big, .20, 5);
      const mirror = T.cabin[last]; box(s * (mirror[3] + .16), mirror[1] + .10, mirror[0] + .05, .20, .13, .10, 0);
      if (!simple && !T.closed && name !== 'bus') for (const z of [-0.55, 0.45]) box(s * (T.w + .005), T.body[3][2] - .13, z, .02, .03, .16, 8);      // door handles
    }
    // thin bars of light right across the front and the back
    if (name !== 'bus') { box(0, hi1 - .05, z1 - .05, w1 * 1.5, .025, .12, 5); box(0, hi0 - .13, z0 + .03, w0 * 1.6, .03, .08, 6); }
    box(0, nose[1] + .10, z1 - .02, w1 * 1.15, .16, .10, 2); box(0, hi0 - .30, z0 + .01, .5, .12, .03, 8); box(0, tail[1] + .05, z0 + .05, w0 * 1.7, .10, .14, 2);
    if (name === 'bus') { box(0, 2.82, 5.72, 1.7, .26, .12, 7); }
    // wheels: tyre, rim with spokes, and the dark arch around each
    for (const z of T.axles) for (const s of [1, -1]) {
      const r = T.wheel, x = s * (T.w - .115), hubs = [x, r, z], N = simple ? 8 : 16, wide = .11;
      for (let k = 0; k < N; k++) {
        const t0 = k / N * 6.2832, t1 = (k + 1) / N * 6.2832, P = (t, q, o) => [x + o, r + Math.cos(t) * q, z + Math.sin(t) * q], D = (t) => [0, Math.cos(t), Math.sin(t)], S = [s, 0, 0];
        for (const [q, w, e, f] of [[P(t0, r, -wide), P(t1, r, -wide), P(t1, r, wide), P(t0, r, wide)]]) { tri(s > 0 ? [q, w, e] : [q, w, e], [D(t0), D(t1), D(t1)], 3, hubs); tri([q, e, f], [D(t0), D(t1), D(t0)], 3, hubs); }
        const o = s * wide, ring = (r0, r1, kind, o0, o1) => { const q = [P(t0, r0, o0), P(t0, r1, o1), P(t1, r1, o1), P(t1, r0, o0)]; tri([q[0], q[1], q[2]], [S, S, S], kind, hubs); tri([q[0], q[2], q[3]], [S, S, S], kind, hubs); };
        if (simple) { ring(r, r * .62, 3, o, o * 1.05); ring(r * .62, 0, 8, o * 1.05, o * .9); continue; }
        ring(r, r * .66, 3, o, o * 1.05); ring(r * .66, r * .60, 8, o * 1.05, o * .75); ring(r * .60, 0, k % 4 < 2 ? 4 : 2, o * .75, o * .98);
        ring(r * 1.20, r * 1.0, 2, s * (.122), s * (.122));
      }
    }
    // the arches must not turn with the wheels
    for (let i = 0; i < part.length; i++) if (part[i] === 2) hub[i * 3 + 1] = 0;
    const g = new THREE.BufferGeometry(), f = (l, k) => new THREE.Float32BufferAttribute(l, k);
    g.setAttribute('position', f(pos, 3)); g.setAttribute('normal', f(nor, 3)); g.setAttribute('part', f(part, 1)); g.setAttribute('hub', f(hub, 3));
    return Game.lean(g);
  }

  function carMaterial() {
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      Game.withSunlight(shader);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float part; attribute vec3 hub; attribute vec4 state;\nvarying float vPart; varying vec4 vState; varying vec3 vAt, vOut, vIn;')
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          float turning = hub.y > 0.0 && part > 2.5 ? 1.0 : 0.0, sa = sin(state.x * turning), ca = cos(state.x * turning), ss = sin(state.y * step(0.0, hub.z) * turning), cs = cos(state.y * step(0.0, hub.z) * turning);
          objectNormal.yz = mat2(ca, sa, -sa, ca) * objectNormal.yz; objectNormal.xz = mat2(cs, -ss, ss, cs) * objectNormal.xz;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if (turning > 0.5) { vec3 q = position - hub; q.yz = mat2(ca, sa, -sa, ca) * q.yz; q.xz = mat2(cs, -ss, ss, cs) * q.xz; transformed = q + hub; }
          vPart = part; vState = state; vIn = position; vOut = mat3(instanceMatrix) * objectNormal; vAt = (instanceMatrix * vec4(transformed, 1.0)).xyz + (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <fog_pars_fragment>', '')
        .replace('#include <common>', `#include <common>\nvarying float vPart; varying vec4 vState; varying vec3 vAt, vOut, vIn; uniform float night;\n#include <fog_pars_fragment>\n${Game.glsl.textures}\n${Game.glsl.city}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float part = floor(vPart + 0.5); vec3 N = normalize(vOut), E = normalize(cameraPosition - vAt); if (dot(N, E) < 0.0) N = -N;
          vec3 R = reflect(-E, N); float edge = pow(1.0 - max(dot(N, E), 0.0), 5.0), gloss = 0.0;
          vec3 neon = neonAt(vAt.xz + R.xz * 9.0);
          if (part < 0.5) gloss = 0.09 + 0.80 * edge; else if (part < 1.5) { diffuseColor.rgb = vec3(0.012, 0.015, 0.02); gloss = 0.12 + 0.8 * edge; }
          else if (part < 2.5) { diffuseColor.rgb = vec3(0.022); gloss = 0.03; } else if (part < 3.5) diffuseColor.rgb = vec3(0.016);
          else if (part < 4.5) { diffuseColor.rgb = vec3(0.34); gloss = 0.25; } else if (part < 5.5) { diffuseColor.rgb = vec3(0.55); gloss = 0.3; }
          else if (part < 6.5) diffuseColor.rgb = vec3(0.30, 0.01, 0.01); else if (part < 7.5) diffuseColor.rgb = vec3(0.3); else { diffuseColor.rgb = vec3(0.45); gloss = 0.35; }
          // some have a line of light under the doors; the paint sparkles a little
          float who = cityHash(floor(diffuseColor.rg * 61.0) + 3.0); vec3 hue = who < 0.33 ? vec3(0.1, 0.9, 1.0) : who < 0.66 ? vec3(1.0, 0.15, 0.7) : vec3(0.5, 0.3, 1.0);
          if (part < 2.5 && vIn.y < 0.30 && vIn.y > 0.22 && fract(who * 7.0) < 0.55) totalEmissiveRadiance += hue * night * 2.2;
          if (part < 0.5) diffuseColor.rgb *= 0.94 + 0.12 * texture2D(tValue, vIn.zy * 9.0 + vIn.x * 5.0).b;
          // thin gaps around the doors
          if (part < 0.5 && abs(N.y) < 0.6 && vIn.y < 1.0) { float g = min(min(abs(vIn.z - 0.95), abs(vIn.z + 0.10)), abs(vIn.z + 1.08)); diffuseColor.rgb *= 0.35 + 0.65 * smoothstep(0.006, 0.02, g); }
          // what the paint mirrors: sky above, dark street with neon below
          vec3 around = mix((neon * night * 0.9 + skyLight * 0.10), skyBase(vec3(R.x, max(R.y, 0.0), R.z)), smoothstep(0.0, 0.35, R.y));
          totalEmissiveRadiance += around * gloss + lamp * pow(max(dot(R, LIGHT), 0.0), 400.0) * (gloss + 0.1) * 5.0;
          if (part > 4.5 && part < 5.5) totalEmissiveRadiance += vec3(1.0, 0.90, 0.72) * (0.15 + 4.5 * smoothstep(0.1, 0.4, night));
          if (part > 5.5 && part < 6.5) totalEmissiveRadiance += vec3(1.0, 0.03, 0.02) * (0.7 * smoothstep(0.1, 0.4, night) + 3.2 * vState.z);
          if (part > 6.5 && part < 7.5) totalEmissiveRadiance += vec3(1.0, 0.66, 0.18) * (0.3 + 1.5 * night);
          totalEmissiveRadiance += diffuseColor.rgb * (neonAt(vAt.xz) * 0.9 + vec3(1.0, 0.62, 0.3) * 0.8) * night;
          sunlight = cloudShade(vAt.xz);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${Game.rimLight(0.5)}`);
    };
    return m;
  }

  Game.carParts = { shape, material: carMaterial };      // roads.js drives the same cars out in the country

  // Soft darkness right under cars and people, so they stand on the street instead of floating over it
  Game.softShadows = (most, strength, power) => {
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -20,
      vertexShader: 'varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 at; void main() { vec2 q = pow(abs(at), vec2(${power.toFixed(1)})); gl_FragColor = vec4(0.0, 0.0, 0.0, ${strength.toFixed(2)} * smoothstep(1.0, 0.15, q.x + q.y)); }` }), most);
    const m = mesh.instanceMatrix.array; mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.count = 0;
    return { mesh, start() { mesh.count = 0; mesh.instanceMatrix.needsUpdate = true; }, add(x, y, z, wide, long, heading) { const i = mesh.count++ * 16, s = Math.sin(heading), c = Math.cos(heading); m[i] = c * wide; m[i + 1] = 0; m[i + 2] = -s * wide; m[i + 3] = 0; m[i + 4] = 0; m[i + 5] = 1; m[i + 6] = 0; m[i + 7] = 0; m[i + 8] = s * long; m[i + 9] = 0; m[i + 10] = c * long; m[i + 11] = 0; m[i + 12] = x; m[i + 13] = y; m[i + 14] = z; m[i + 15] = 1; } };
  };

  Game.createTraffic = (scene, city) => {
    const map = lanes(), COUNT = { kei: 52, sedan: 54, taxi: 44, suv: 24, van: 14, bus: 10 }, PARKED = 130, material = carMaterial();
    const PAINT = [0x101116, 0x101116, 0xf0f0ec, 0xf0f0ec, 0xc4c8cc, 0x8a1f2c, 0x23407a, 0x8fc0c4, 0xe8d8b0, 0x6a3f8a, 0x12646a, 0xe07a9a];
    const cars = [], sets = {}, group = new THREE.Group(), random = Math.random;
    group.visible = false; scene.add(group);
    for (const name of Object.keys(TYPES)) for (const far of [false, true]) {
      const n = (COUNT[name] || 0) + (name === 'sedan' ? COUNT.taxi + PARKED : 0), g = shape(name, far), state = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      if (name === 'sedan' && !far) { const t = new THREE.BoxGeometry(.62, .16, .24).translate(0, 1.60, -.25).toNonIndexed(); sets.sign = { geometry: t }; }
      g.setAttribute('state', state);
      const mesh = new THREE.InstancedMesh(g, material, n); mesh.frustumCulled = false; mesh.castShadow = !far; mesh.receiveShadow = true; mesh.count = 0; mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      group.add(mesh); sets[far ? name + ' far' : name] = { mesh, state, used: 0 };
    }
    { const t = sets.sign.geometry, n = t.attributes.position.count; t.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(n).fill(7), 1)); t.setAttribute('hub', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3)); const state = new THREE.InstancedBufferAttribute(new Float32Array(COUNT.taxi * 4), 4); t.setAttribute('state', state); const mesh = new THREE.InstancedMesh(t, material, COUNT.taxi); mesh.frustumCulled = false; group.add(mesh); sets.sign = { mesh, state, used: 0 }; }
    // light thrown on the road by the headlights
    const beamGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), beams = new THREE.InstancedMesh(beamGeometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: Game.air, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -30,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float night; void main() { float z = vUv.y, x = (vUv.x - 0.5) * 2.0;
        float a = z * z * smoothstep(1.0, 0.86, z) * exp(-pow(x / (1.05 - 0.75 * z), 2.0) * 3.0), red = smoothstep(0.90, 0.96, z) * 0.0;
        gl_FragColor = vec4(vec3(1.0, 0.80, 0.52) * a * smoothstep(0.15, 0.5, night) * 0.42 + red, 1.0); }` }), 240);
    const under = Game.softShadows(400, 0.80, 3.4); group.add(under.mesh);
    beams.frustumCulled = false; beams.renderOrder = 5; group.add(beams);

    const at = [0, 0, 0], lane = () => map[Math.floor(random() * map.length)];
    const pick = (l) => { let sum = 0; const w = l.turns.map((t) => { const k = t.turn === 0 ? 4 : t.turn === 1 ? 1.2 : 0.8; sum += k; return k; }); let r = random() * sum; for (let k = 0; k < w.length; k++) if ((r -= w[k]) <= 0) return l.turns[k]; return l.turns[0]; };
    function put(car, l, s) { car.lane = l; car.s = s; l.cars.push(car); l.cars.sort((a, b) => b.s - a.s); car.turn = pick(l); }
    for (const kind in COUNT) for (let n = 0; n < COUNT[kind]; n++) {
      const type = kind === 'taxi' ? 'sedan' : kind, T = TYPES[type], car = { type, taxi: kind === 'taxi', long: T.l, wide: T.w * 2, wheel: T.wheel, high: (type === 'bus' ? 3.1 : type === 'van' ? 2.5 : 1.6) * Game.config.carSize,
        v: 5, a: 0, rolled: 0, steer: 0, brake: 0, x: 0, z: 0, heading: 0, pitch: 0, pitchV: 0, lean: 0, leanV: 0, heave: 0, heaveV: 0, push: 0, pushV: 0, horn: 0, wait: 0, keen: 0.85 + random() * 0.35,
        color: new THREE.Color(kind === 'taxi' ? [0x14203c, 0x1f7a5a, 0xf0a020][Math.floor(random() * 3)] : kind === 'bus' ? 0xc9d3dc : kind === 'van' ? (random() < 0.6 ? 0xdedcd6 : 0x5a3a28) : PAINT[Math.floor(random() * PAINT.length)]) };
      for (let tries = 0; tries < 60; tries++) {
        const l = lane(), s = 4 + random() * (l.length - 8);
        if (type === 'bus' && !(l.onAvenue && l.k === 1)) continue;
        if (l.cars.every((c) => Math.abs(c.s - s) > (c.long + car.long) / 2 + 4)) { put(car, l, s); break; }
      }
      if (car.lane) cars.push(car);
    }
    // parked cars along the streets
    const parked = [];
    for (let n = 0; n < 900 && parked.length < PARKED; n++) {
      const j = Math.floor(random() * 9), i = Math.floor(random() * 5), s = random() < 0.5 ? 1 : -1, slot = Math.floor(random() * 15);
      if (!C.streetOpen(j, i)) continue;
      const x = C.avenue(i) + 24 + slot * 6.6, z = C.street(j) + s * 4.55; if (x > C.avenue(i + 1) - 22 || parked.some((p) => p.x === x && p.z === z)) continue;
      parked.push({ type: 'sedan', parked: true, long: 4.75, wide: 1.82, high: 1.5, wheel: .33, x, z, heading: s > 0 ? Math.PI / 2 : -Math.PI / 2, v: 0, a: 0, rolled: random() * 6, steer: 0, brake: 0, pitch: 0, pitchV: 0, lean: 0, leanV: 0, heave: 0, heaveV: 0, push: 0, pushV: 0, horn: 0, color: new THREE.Color(PAINT[Math.floor(random() * PAINT.length)]) });
    }

    let clock = 0, near = [], near2 = [];
    const CYCLE = 38, sig = Game.citySignals;
    // 0 red, 1 yellow, 2 green
    const light = (onAvenue, g) => { const t = (clock + g * CYCLE / 2) % CYCLE; return onAvenue ? (t < 17 ? 2 : t < 20 ? 1 : 0) : t < 21.5 ? 0 : t < 34 ? 2 : t < 36.8 ? 1 : 0; };
    // seconds of green left, for people who want to cross
    const greenLeft = (onAvenue, g) => { const t = (clock + g * CYCLE / 2) % CYCLE; return onAvenue ? 18.5 - t : t < 21.5 ? 0 : 35.5 - t; };

    const sinceGreen = (onAvenue, g) => { const t = (clock + g * CYCLE / 2) % CYCLE; return onAvenue ? t : t - 21.5; };

    function drive(car, dt, people, bird) {
      const l = car.lane, list = l.cars, k = list.indexOf(car);
      let v0 = l.top * car.keen, gap = 1e3, ahead = 0;
      const see = (g, v) => { if (g < gap) { gap = g; ahead = v; } };
      const toEnd = l.length - car.s - car.long / 2;
      if (k > 0) { const c = list[k - 1]; see(c.s - car.s - (c.long + car.long) / 2, c.v); }
      if (!l.curve) {
        const t = car.turn, go = light(l.onAvenue, l.group);
        if (t.turn !== 0) v0 = Math.min(v0, Math.sqrt(t.top * t.top + 2 * 1.9 * Math.max(0, toEnd)));
        const canStop = car.v * car.v / (2 * 3.2) < toEnd;
        let stop = go === 0 || go === 1 && canStop;
        // turning left: wait for a gap, or for the yellow light, when the others stop
        const passing = () => l.facing.some((o) => o.turns.some((q) => q.turn !== 3 && q.cars.length));
        if (t.turn === 3) {
          if (!stop) stop = go === 2 && l.facing.some((o) => o.cars.some((c) => c.turn && c.turn.turn !== 3 && o.length - c.s < 34 && (c.v > 1 || sinceGreen(l.onAvenue, l.group) < 5))) || passing();
          else if (toEnd < 2.5 && (go === 1 || go === 0 && sinceGreen(l.onAvenue, l.group) - (l.onAvenue ? 20 : 15.3) < 1.5 && sinceGreen(l.onAvenue, l.group) > 0)) stop = passing();
        }
        // two paths that touch each other (both turning left, or both joining one lane): one car after the other
        if (!stop && canStop) for (const q of t.rivals) {
          const first = q.from.cars[0], soon = first && first.turn === q && q.from.length - first.s < 9 && (q.from.d < l.d || q.from.d === l.d && q.from.k < l.k);
          if (q.cars.length || soon) { stop = true; break; }
        }
        // someone from the side is still on the crossing
        if (!stop && l.across.some((o) => o.turns.some((q) => q.cars.length))) stop = canStop || car.v < 1;
        // never enter a crossing you can't leave
        const last = t.next.cars[t.next.cars.length - 1];
        if (last && last.s - last.long / 2 < car.long + 3 + t.cars.reduce((s, c) => s + c.long + 3, 0) && last.v < 3) stop = true;
        if (stop && toEnd > -1.0) see(toEnd + 0.4, 0);
        else { const c = t.cars[t.cars.length - 1]; if (c) see(toEnd + c.s - c.long / 2, c.v); else if (last) see(toEnd + t.length + last.s - last.long / 2, last.v); }
        for (const q of l.turns) if (q !== t) for (const c of q.cars) if (c.s < c.long / 2 + 3) see(toEnd + c.s - c.long / 2, c.v);      // the car in front, turning off
      } else { const last = l.next.cars[l.next.cars.length - 1]; if (k === 0 && last) see(toEnd + last.s - last.long / 2, last.v); }
      // people and big birds on the road
      if (people) { const g = people(car, 4 + car.v * 1.6); if (g < gap) { see(g - 0.8, 0); if (g < 7 && car.v > 3 && car.horn <= 0) { car.horn = 3 + random() * 4; me.onHorn(car); } } }
      if (bird && bird.y < car.high + 1.2 && bird.v < 8) { const dx = bird.x - car.x, dz = bird.z - car.z, f = dx * Math.sin(car.heading) + dz * Math.cos(car.heading), o = Math.abs(dx * Math.cos(car.heading) - dz * Math.sin(car.heading)); if (f > 0 && o < 2) see(f - car.long / 2 - 1.5, 0); }
      // the "intelligent driver" rule: push on when the road is free, ease off in time when it isn't
      const A = car.type === 'bus' ? 1.1 : 1.9, B = 2.6, wish = 2.2 + Math.max(0, car.v * 1.25 + car.v * (car.v - ahead) / (2 * Math.sqrt(A * B)));
      car.gap = gap; let a = A * (1 - (car.v / Math.max(0.5, v0)) ** 4 - (wish / Math.max(0.3, gap)) ** 2);
      a = clamp(a, -7.5, A); if (gap < 0.5) a = -7.5;
      car.a += (a - car.a) * Math.min(1, dt * 7);
      car.v = Math.max(0, car.v + car.a * dt); if (car.v === 0 && a < 0) car.a = 0;
      car.s += car.v * dt; car.rolled += car.v * dt / car.wheel; car.horn -= dt;
      car.wait = car.v < 0.3 ? car.wait + dt : 0;
      car.brake += ((a < -0.6 || car.v < 0.4 ? 1 : 0) - car.brake) * Math.min(1, dt * 12);
      if (car.s >= l.length) {
        list.splice(list.indexOf(car), 1); car.s -= l.length;
        car.lane = l.curve ? l.next : car.turn; car.lane.cars.push(car); if (l.curve) car.turn = pick(l.next); if (car.type === 'bus' && l.curve) car.turn = l.next.turns.find((t) => t.turn === 0) || car.turn;
      }
      car.lane.spot(car.s, at); car.x = at[0]; car.z = at[1]; car.heading = at[2];
      car.steer += (Math.atan(-(car.lane.bend || 0) * 2.8) - car.steer) * Math.min(1, dt * 5);
    }
    // the body rides on springs: it dips when braking and leans out of corners
    function springs(car, dt) {
      const bend = car.lane ? (car.lane.bend || 0) : 0, side = clamp(car.v * car.v * bend, -5, 5);
      car.pitchV += (-(car.pitch + car.a * 0.0085) * 70 - car.pitchV * 7) * dt; car.pitch += car.pitchV * dt;
      car.leanV += (-(car.lean + side * 0.012) * 60 - car.leanV * 6) * dt; car.lean += car.leanV * dt;
      car.heaveV += (-car.heave * 90 - car.heaveV * 7) * dt; car.heave += car.heaveV * dt;
      car.pushV += (-car.push * 6 - car.pushV * 5) * dt; car.push += car.pushV * dt;
    }

    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), BEAM = new THREE.Vector3(6.5, 1, 15);
    function draw(car) {
      // nothing behind the camera or very far away, and simple shapes beyond 65 m
      const ex = car.x - eyeX, ez = car.z - eyeZ, away = ex * ex + ez * ez; if (away > 810000 || away > 3600 && ex * lookX + ez * lookZ < -0.25 * Math.sqrt(away)) return;
      const set = sets[away + eyeY * eyeY < 4225 ? car.type : car.type + ' far'], i = set.used++;
      E.set(car.pitch, car.heading, car.lean); Q.setFromEuler(E);
      P.set(car.x + Math.cos(car.heading) * car.push, C.Y + 0.03 + car.heave, car.z - Math.sin(car.heading) * car.push);
      set.mesh.setMatrixAt(i, M.compose(P, Q, ONE)); set.mesh.setColorAt(i, car.color); set.state.setXYZW(i, car.rolled % 6.2832, car.steer, car.brake, 0);
      under.add(car.x, C.Y + 0.035, car.z, car.wide + 0.7, car.long + 0.7, car.heading);
      if (car.taxi) { const s = sets.sign, k = s.used++; s.mesh.setMatrixAt(k, M); s.state.setXYZW(k, 0, 0, 0, 0); }
      if (!car.parked) { const h = car.heading, z = car.long / 2 + 7.2; E.set(0, h + Math.PI, 0); Q.setFromEuler(E); P.set(car.x + Math.sin(h) * z, C.Y + 0.06, car.z + Math.cos(h) * z); beams.setMatrixAt(lit++, M.compose(P, Q, BEAM)); }
    }
    let lit = 0, eyeX = 0, eyeY = 0, eyeZ = 0, lookX = 0, lookZ = 0;

    // cars are solid for the bird
    const gapTo = (car, x, y, z) => { const dx = x - car.x, dz = z - car.z, s = Math.sin(car.heading), c = Math.cos(car.heading), a = Math.abs(dx * s + dz * c) - car.long / 2, b = Math.abs(dx * c - dz * s) - car.wide / 2, h = y - C.Y - car.high; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(h, 0)) + Math.min(Math.max(a, b, h), 0); };
    Game.carsAt = (x, y, z) => { let best = 99; if (y > C.Y + 14 || !city.here) return best; const u = x - city.here.x, v = z - city.here.z; for (const c of near) { const d = gapTo(c, u, y, v); if (d < best) best = d; } return best; };

    const me = {
      group, cars, parked,
      // a flying person against a car: bounces off, and the car rocks and honks
      shove(x, old, i, size, H) {
        for (const c of near2) { const d = gapTo(c, x[i], x[i + 1], x[i + 2]) - size; if (d >= 0 || d < -1.5) continue;
          const e = 0.06, gx = gapTo(c, x[i] + e, x[i + 1], x[i + 2]) - d - size, gy = gapTo(c, x[i], x[i + 1] + e, x[i + 2]) - d - size, gz = gapTo(c, x[i], x[i + 1], x[i + 2] + e) - d - size, l = Math.hypot(gx, gy, gz) || 1;
          const vx = (x[i] - old[i]) / H, vz = (x[i + 2] - old[i + 2]) / H, vy = (x[i + 1] - old[i + 1]) / H, into = -(vx * gx + vy * gy + vz * gz) / l;
          x[i] -= gx / l * d; x[i + 1] -= gy / l * d; x[i + 2] -= gz / l * d;
          if (into > 0) { old[i] -= gx / l * into * 1.35 * H; old[i + 1] -= gy / l * into * 1.35 * H; old[i + 2] -= gz / l * into * 1.35 * H; }
          if (into > 4) { const s = Math.sin(c.heading), k = Math.cos(c.heading); c.leanV -= clamp((vx * k - vz * s) * 0.022, -1, 1); c.pushV += clamp((vx * k - vz * s) * 0.03, -1, 1); c.heaveV -= Math.min(0.5, into * 0.02); if (c.horn <= 0) { c.horn = 4; me.onHorn(c); } }
        }
      }, greenLeft, light, onHorn() {}, gapTo,
      get near() { return near; },
      stats: () => ({ cars: cars.length, moving: cars.filter((c) => c.v > 1).length, longestWait: +Math.max(...cars.map((c) => c.wait)).toFixed(0), average: +(cars.reduce((s, c) => s + c.v, 0) / cars.length).toFixed(1) }),
      update(dt, f, people) {
        group.visible = !!city.here && Game.cityEdge(f.position.x, f.position.z) < 1300;
        if (!group.visible) { near.length = 0; return; }
        group.position.set(city.here.x, 0, city.here.z); clock += dt;
        sig.set(light(true, 0), light(false, 0), light(true, 1), light(false, 1));
        const bx = f.position.x - city.here.x, bz = f.position.z - city.here.z, by = f.position.y - C.Y, bird = { x: bx, z: bz, y: by, v: f.speed };
        near = []; near2 = [];
        for (const car of cars) {
          const d2 = (car.x - bx) ** 2 + (car.z - bz) ** 2;
          if (dt > 0) { drive(car, Math.min(dt, 0.05), d2 < 26000 ? people : null, d2 < 1600 ? bird : null); springs(car, Math.min(dt, 0.033)); }
          if (d2 < 260) near.push(car); if (d2 < 9000) near2.push(car);
        }
        for (const car of parked) { if ((car.x - bx) ** 2 + (car.z - bz) ** 2 < 260) near.push(car); if ((car.x - bx) ** 2 + (car.z - bz) ** 2 < 9000) near2.push(car); if (car.pitchV || car.leanV || car.heaveV) springs(car, Math.min(dt, 0.033)); }
        // a bird landing on a car rocks it on its springs
        for (const car of near) {
          const d = gapTo(car, bx, f.position.y, bz);
          if (d < 0.95 && car.bumped !== true && f.speed > 4) {
            car.bumped = true; const hit = Math.min(1, f.speed / 40), s = Math.sin(car.heading), c = Math.cos(car.heading), side = f.velocity.x * c - f.velocity.z * s;
            car.leanV -= clamp(side * 0.05, -1.5, 1.5); car.pushV += clamp(side * 0.05, -2, 2); car.pitchV += clamp((f.velocity.x * s + f.velocity.z * c) * 0.03, -0.9, 0.9); car.heaveV -= 0.8 * hit; car.horn = 4; me.onHorn(car);
            if (car.lane) car.v *= 0.4;
          } else if (d > 2) car.bumped = false;
        }
        for (const k in sets) sets[k].used = 0; lit = 0; under.start();
        { const c = Game.camera, e = c ? c.matrixWorld.elements : null; eyeX = c ? c.position.x - city.here.x : bx; eyeZ = c ? c.position.z - city.here.z : bz; eyeY = c ? c.position.y - C.Y : by; lookX = e ? -e[8] : 0; lookZ = e ? -e[10] : 0; }
        for (const car of cars) draw(car); for (const car of parked) draw(car);
        for (const k in sets) { const s = sets[k]; s.mesh.count = s.used; s.mesh.instanceMatrix.needsUpdate = true; if (s.mesh.instanceColor) s.mesh.instanceColor.needsUpdate = true; s.state.needsUpdate = true; }
        beams.count = lit; beams.instanceMatrix.needsUpdate = true; beams.visible = Game.air.night.value > 0.15;
      },
    };
    return me;
  };
})();
