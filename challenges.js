// Optional fun: golden feather rings through the tricky gaps, and streams of wind that carry you along.
// Nothing here can go wrong for the player: missed rings just stay where they are.
Game.createChallenges = (scene, flight, trees) => {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), MOST = 220, REACH = 1300;
  const live = new Map();              // key -> course
  const hold = { gap: 99, deep: 0 };

  // ---------- routes ----------
  // Lift or lower a point until there is room around it. Returns null if there is none.
  function fit(p, need) {
    for (const up of [0, -2, 2, -4, 4, -6, 6, 9, 13, 17]) {
      const y = p.y + up;
      if (y < Math.max(0, Game.heightAt(p.x, p.z)) + 4.2 || Game.rockAt(p.x, y, p.z) < need) continue;
      return V(p.x, y, p.z);
    }
    return null;
  }
  // Of all the ways through a field of obstacles, find the smoothest one with room for the rings.
  // weave(i) = how far to the side it would like to be, for a slalom.
  // at(i, v) gives the point at step i, v metres to the side; spare(point) the metres of room left over.
  function thread(steps, half, at, spare, weave = () => 0) {
    const D = 2, n = Math.round(half / D) * 2 + 1, side = (k) => (k - (n - 1) / 2) * D, spots = [], from = [];
    let cost = new Float32Array(n * n);
    for (let i = 0; i < steps; i++) spots.push(Array.from({ length: n }, (_, k) => {
      const p = at(i, side(k)), s = spare(p);
      return { p, bad: (s < 0 ? 60 + 40 * s * s : 0) + Math.max(0, 2.5 - s) * 0.4 + Math.min(9, Math.abs(side(k) - weave(i))) * (weave(i) ? 0.9 : 0.01) };
    }));
    for (let i = 2; i < steps; i++) {
      const next = new Float32Array(n * n).fill(1e9), back = new Int16Array(n * n);
      for (let b = 0; b < n; b++) for (let c = Math.max(0, b - 5); c <= Math.min(n - 1, b + 5); c++) {
        const here = spots[i][c].bad + (i === 2 ? spots[1][b].bad : 0);
        for (let a = Math.max(0, b - 5); a <= Math.min(n - 1, b + 5); a++) {
          const bend = c - 2 * b + a, total = cost[a * n + b] + bend * bend * 3 + here + (i === 2 ? spots[0][a].bad : 0);
          if (total < next[b * n + c]) { next[b * n + c] = total; back[b * n + c] = a; }
        }
      }
      from[i] = back; cost = next;
    }
    let best = 0;
    for (let k = 1; k < n * n; k++) if (cost[k] < cost[best]) best = k;
    let b = Math.floor(best / n), c = best % n;
    const way = [c, b];
    for (let i = steps - 1; i >= 2; i--) { const a = from[i][b * n + c]; way.push(a); c = b; b = a; }
    const picked = way.reverse().map((k, i) => spots[i][k]);
    return picked.some((s) => s.bad > 55) ? null : picked.map((s) => s.p);
  }
  const rockRoom = (p) => Math.min(p.y - Math.max(0, Game.heightAt(p.x, p.z)) - 5, Game.rockAt(p.x, p.y, p.z) - 5);

  function landmarkRoute(s) {
    const { f } = s, at = (a, v, y) => V(f.wx(a, v), y, f.wz(a, v)), out = [];
    if (s.kind === 'tunnel' || s.kind === 'sea-cave') for (let a = -115, i = 0; a <= 116; a += 46, i++) out.push(at(a, s.axis(a), s.middle + 3 * Math.sin(i * 1.7)));
    else if (s.kind === 'arch') for (const a of [-60, 0, 60]) out.push(at(a, 0, s.gate.y - 4));
    else if (s.kind === 'canyon') {
      // a ring at every boulder: under it where there is room, otherwise over it. The others lie in between
      const gates = s.beams.map((b) => ({ a: b.a, y: b.y - b.r - 7 > s.floor + 7 ? b.y - b.r - 7 : b.y + b.r + 7 })), stops = [{ a: -146, y: s.floor + 14 }, ...gates, { a: 146, y: s.floor + 14 }];
      stops.forEach((p, i) => {
        out.push(at(p.a, s.axis(p.a), p.y));
        const q = stops[i + 1];
        if (q) { const a = (p.a + q.a) / 2; out.push(at(a, s.axis(a), (p.y + q.y) / 2)); }
      });
    }
    else if (s.kind === 'sea stacks') return { points: thread(29, 28, (i, v) => at(i * 10 - 140, v, 10), rockRoom, (i) => 13 * Math.sin(i * 0.5 + 0.01)) || [], every: 3, stream: true };
    else if (s.kind === 'waterfall') for (const v of [-42, 0, 42]) out.push(at(-24, v, 20));
    return { points: out, stream: s.kind === 'canyon' };
  }
  function placeRoute(p) {
    const out = [], { gate } = p;
    if (p.kind === 'rope bridge') {
      // follow the river under the bridge
      for (const t of [-66, -33, 0, 33, 66]) {
        let x = p.x + gate.dx * t, z = p.z + gate.dz * t;
        for (let i = 0; i < 4; i++) {
          const r = Game.riverAt(x, z), gx = Game.riverAt(x + 4, z) - Game.riverAt(x - 4, z), gz = Game.riverAt(x, z + 4) - Game.riverAt(x, z - 4), g = Math.hypot(gx, gz) || 1;
          x -= gx / g * r * 0.9; z -= gz / g * r * 0.9;
        }
        out.push(V(x, 5.5, z));
      }
    } else if (p.kind === 'aqueduct') for (const t of [-48, 0, 48]) out.push(V(p.x + gate.dx * t, 10, p.z + gate.dz * t));
    else if (p.kind === 'lookout tower') for (let k = 0; k < 5; k++) out.push(V(p.x + Math.cos(k * 0.55) * 40, p.h + p.H + 2 + k * 0.6, p.z + Math.sin(k * 0.55) * 40));
    return { points: out, stream: p.kind === 'rope bridge' || p.kind === 'lookout tower' };
  }
  // Two easy, dead straight ways through the city: one along the middle avenue, one across it
  function cityRoute(city, n) {
    const plan = Game.cityPlan, out = [];
    if (n === 0) for (let v = 560, i = 0; v >= -540; v -= 68, i++) out.push(V(city.x + plan.avenue(3), 21 + 5 * Math.sin(i * 0.8), city.z + v));
    else for (let u = -440, i = 0; u <= 441; u += 62, i++) out.push(V(city.x + u, 24 + 4 * Math.sin(i * 0.9), city.z + plan.street(5)));
    return { points: out, stream: true };
  }
  // A slalom between the giants: step by step, always through the widest gap
  function groveRoute(cx, cz) {
    const C = 960, x0 = (cx + 0.5) * C, z0 = (cz + 0.5) * C;
    let best = null;
    for (let i = 0; i < 25; i++) {
      const x = x0 + (i % 5 - 2) * 150, z = z0 + (Math.floor(i / 5) - 2) * 150, h = Game.heightAt(x, z);
      if (Game.groveAt(x, z) > 0.95 && h > 5 && h < 85 && Game.forestAt(x, z, h, 0) > 0.8) { best = [x, z]; break; }
    }
    if (!best) return { points: [] };
    const turn = (cx * 1.7 + cz * 2.3) % 3.1, dx = Math.cos(turn), dz = Math.sin(turn), STEPS = 37;
    const spot = (i, v) => [best[0] + dx * (i * 8 - 144) - dz * v, best[1] + dz * (i * 8 - 144) + dx * v];
    for (let i = 0; i < STEPS; i += 4) for (const v of [-24, 0, 24]) if (!trees.ready(...spot(i, v))) return null;     // not planted yet: try again later
    const points = thread(STEPS, 24, (i, v) => {
      const [x, z] = spot(i, v);
      let y = 0;                                                  // glide over small bumps in the ground
      for (const d of [-24, -12, 0, 12, 24]) y += Math.max(0, Game.heightAt(x + dx * d, z + dz * d)) / 5;
      return V(x, y + 10, z);
    }, (p) => { trees.feel(p, hold); return Math.min(rockRoom(p), hold.gap - 4.8); });
    return { points: points || [], every: 4, stream: true };
  }

  // ---------- the look of a ring: a golden hoop with feathers all around it ----------
  const RADIUS = 4.0;
  const ring = new THREE.InstancedBufferGeometry();
  {
    const parts = [{ geometry: new THREE.TorusGeometry(RADIUS, 0.13, 8, 48), color: 0xffffff }];
    for (let k = 0; k < 18; k++) {
      const g = new THREE.SphereGeometry(1, 7, 6).scale(0.25, 0.95, 0.06).translate(0, 0.90, 0).rotateZ(-0.95).rotateY(0.35).translate(0, RADIUS, 0).rotateZ(k / 18 * 6.2832);
      parts.push({ geometry: g, color: k % 2 ? 0xffffff : 0xd8b0a0 });
    }
    const g = Game.mergeShapes(parts);
    for (const n of ['position', 'normal', 'color']) ring.setAttribute(n, g.attributes[n]);
  }
  const place = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4), facing = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  ring.setAttribute('place', place);        // where, and when it was taken (0 = still there)
  ring.setAttribute('facing', facing);      // which way it faces, and is it the next one?
  ring.instanceCount = 0;
  const rings = new THREE.Mesh(ring, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...Game.air, fogFar: Game.shared.fogFar },
    vertexShader: `attribute vec4 place, facing; attribute vec3 color; uniform float time; varying vec3 vN, vC, vP; varying float vTaken, vNext;
      void main() {
        vec3 f = normalize(facing.xyz), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), u = cross(f, r);
        float a = time * 0.35, taken = place.w > 0.0 ? clamp((time - place.w) / 0.7, 0.0, 1.0) : 0.0;
        vec3 q = position; q.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xy;
        q *= 1.0 + 0.025 * sin(time * 2.4 + place.x) + taken * 0.9;
        vec3 p = place.xyz + r * q.x + u * q.y + f * q.z;
        vN = mat3(r, u, f) * normal; vC = color; vP = p; vTaken = taken; vNext = facing.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        if (taken >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `varying vec3 vN, vC, vP; varying float vTaken, vNext; uniform float fogFar, time;
      ${Game.glsl.sky}
      void main() {
        vec3 E = cameraPosition - vP; float away = length(E), edge = pow(1.0 - abs(dot(normalize(vN), E / away)), 2.0);
        vec3 gold = vC * vec3(1.0, 0.47, 0.075) * (0.75 + 0.9 * edge) * (1.5 + 0.55 * vNext * (0.5 + 0.5 * sin(time * 5.0))) + vec3(1.0, 0.72, 0.36) * edge * 0.6;
        gl_FragColor = vec4(applyAir(gold * (1.0 + vTaken * 2.0), -E, cameraPosition.y, fogFar), (1.0 - vTaken) * (1.0 - smoothstep(400.0, 540.0, away)));
      }`,
  }));
  rings.frustumCulled = false; rings.renderOrder = 7;
  scene.add(rings);

  // ---------- the look of a wind stream: glowing strands that twist around the route ----------
  const windMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: Game.air,
    vertexShader: `attribute vec4 along; attribute vec3 across; varying vec4 vAlong; varying float vAway; uniform float time;
      void main() { vAlong = along; vec3 p = position; p.y += sin(along.y * 0.11 + time * 1.4 + along.z * 2.0) * 0.35; vAway = distance(cameraPosition, p); p += across * along.x * (0.10 + vAway * 0.0016); vec4 q = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q; }`,
    fragmentShader: `varying vec4 vAlong; varying float vAway; uniform float time; uniform vec3 lamp, skyLight;
      void main() {
        float s = fract(vAlong.y * 0.018 - time * 0.42 + vAlong.z * 0.37), dash = smoothstep(0.0, 0.42, s) * (1.0 - smoothstep(0.80, 1.0, s));
        float a = dash * max(0.0, 1.0 - vAlong.x * vAlong.x) * smoothstep(0.0, 25.0, vAlong.y) * smoothstep(0.0, 25.0, vAlong.w - vAlong.y) * smoothstep(2.0, 9.0, vAway) * (1.0 - smoothstep(450.0, 800.0, vAway));
        gl_FragColor = vec4((lamp * 0.35 + skyLight * 0.30 + vec3(0.10, 0.08, 0.05)) * max(a, 0.0), 1.0);
      }`,
  });
  function strands(curve, length) {
    const N = Math.ceil(length / 2), pos = [], along = [], across = [], index = [], p = V(0, 0, 0), t = V(0, 0, 0), side = V(0, 0, 0), up = V(0, 0, 0);
    for (let k = 0; k < 7; k++) for (let i = 0; i <= N; i++) {
      const u = i / N, s = u * length, a = k * 0.898 + s * 0.028 * (k % 2 ? 1 : -1), r = 1.7 + 1.3 * Math.sin(k * 2.1 + s * 0.02);
      curve.getPoint(u, p); curve.getTangent(u, t); side.crossVectors(t, V(0, 1, 0)).normalize(); up.crossVectors(side, t);
      p.addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r);
      const wx = side.x * Math.sin(a) - up.x * Math.cos(a), wy = side.y * Math.sin(a) - up.y * Math.cos(a), wz = side.z * Math.sin(a) - up.z * Math.cos(a);
      for (const e of [-1, 1]) { pos.push(p.x, p.y, p.z); across.push(wx, wy, wz); along.push(e, s, k, length); }
      if (i < N) { const o = (k * (N + 1) + i) * 2; index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('along', new THREE.Float32BufferAttribute(along, 4));
    g.setAttribute('across', new THREE.Float32BufferAttribute(across, 3));
    g.setIndex(index);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, windMaterial);
    m.renderOrder = 9;
    return m;
  }

  // ---------- courses come and go with the land ----------
  function addCourse(key, route) {
    const need = RADIUS + 0.6, every = route.every || 1, points = every > 1 ? route.points : route.points.map((p) => fit(p, need)).filter(Boolean);
    const course = { key, rings: [], wind: null, line: null, got: 0, resetAt: 0, x: 0, z: 0 };
    live.set(key, course);
    if (points.length < 3) return;
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal'), n = points.length;
    points.forEach((p, i) => i % every === (every >> 1) && course.rings.push({ p, d: points[Math.min(n - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)]).normalize(), taken: 0 }));
    for (const p of points) { course.x += p.x / n; course.z += p.z / n; }
    if (route.stream) {
      const length = curve.getLength(), count = Math.ceil(length / 5);
      course.line = Array.from({ length: count + 1 }, (_, i) => ({ p: curve.getPoint(i / count), t: curve.getTangent(i / count) }));
      course.wind = strands(curve, length);
      scene.add(course.wind);
    }
    dirty = true;
  }
  function drop(key) { const c = live.get(key); if (c.wind) { scene.remove(c.wind); c.wind.geometry.dispose(); } live.delete(key); dirty = true; }
  let dirty = true, turn = 0;
  function refill() {
    dirty = false;
    let n = 0;
    const p = flight.position;
    for (const c of live.values()) c.rings.forEach((r) => {
      r.slot = -1; if (n >= MOST || r.p.distanceToSquared(p) > 560 * 560) return;      // only the ones you can really see
      r.slot = n;
      place.setXYZW(n, r.p.x, r.p.y, r.p.z, r.taken); facing.setXYZW(n, r.d.x, r.d.y, r.d.z, 0); n++;
    });
    ring.instanceCount = n; rings.visible = n > 0;
    place.needsUpdate = facing.needsUpdate = true;
  }
  function look(p) {
    // one square of each kind per call: cheap enough for every few frames
    const world = Game.config.world, wanted = (C, r, k) => { const s = r * 2 + 1; k %= s * s; return [p.x + (k % s - r) * C, p.z + (Math.floor(k / s) - r) * C]; };
    turn++;
    let [x, z] = wanted(world.landmarkSpacing, 1, turn);
    const s = Game.siteAt(x, z);
    if (s && !live.has('s' + s.key) && Math.hypot(s.f.x - p.x, s.f.z - p.z) < REACH) addCourse('s' + s.key, landmarkRoute(s));
    [x, z] = wanted(world.villageSpacing, 2, turn);
    const b = Game.placeAt(x, z);
    if (b && !live.has('p' + b.key) && Math.hypot(b.x - p.x, b.z - p.z) < REACH) addCourse('p' + b.key, placeRoute(b));
    const city = Game.cityAt(p.x, p.z), way = turn % 2;
    if (!live.has('c' + city.key + way) && Game.cityEdge(p.x, p.z) < 1000) addCourse('c' + city.key + way, cityRoute(city, way));
    [x, z] = wanted(960, 1, turn);
    const cx = Math.floor(x / 960), cz = Math.floor(z / 960), key = 'g' + cx + ',' + cz;
    if (!live.has(key)) { const r = groveRoute(cx, cz); if (r) addCourse(key, r); }
    for (const [k, c] of live) if (c.rings.length && Math.hypot(c.x - p.x, c.z - p.z) > REACH + 700) drop(k);
    if (live.size > 90) for (const [k, c] of live) if (!c.rings.length) live.delete(k);
  }

  const before = V(0, 0, 0), step = V(0, 0, 0), to = V(0, 0, 0), along = V(0, 0, 0), axis = V(0, 0, 0), turnBy = new THREE.Quaternion();
  let fresh = true, stream = 0, chain = 0, chainLeft = 0;
  const me = {
    total: 0,
    get stream() { return stream; },
    stats: () => ({ courses: [...live.entries()].filter(([, c]) => c.rings.length).map(([k, c]) => k + ':' + c.rings.length), total: me.total }),
    courses: live,
    restart() { fresh = true; },
    fill(p) { for (let i = 0; i < 25; i++) look(p); refill(); },
    // onRing(howManyInThisCourse, outOf, chain)
    update(dt, onRing) {
      const p = flight.position, v = flight.velocity, now = Game.shared.time.value + 0.001;
      if (dirty || turn % 24 === 0) refill();
      look(p);
      if (fresh) { before.copy(p); fresh = false; }
      step.subVectors(p, before);
      chainLeft -= dt; if (chainLeft <= 0) chain = 0;
      let push = 0;
      for (const c of live.values()) {
        if (!c.rings.length || Math.hypot(c.x - p.x, c.z - p.z) > 420) continue;
        for (const r of c.rings) {
          if (r.taken) continue;
          const a = to.subVectors(before, r.p).dot(r.d), b = a + step.dot(r.d);
          if (a * b > 0 || Math.abs(a - b) < 1e-5) continue;
          to.addScaledVector(step, a / (a - b));                   // where the path crosses the plane of the ring
          if (to.length() > RADIUS + 1.4) continue;
          r.taken = now; c.got++; me.total++; chain++; chainLeft = 7;
          if (r.slot >= 0) { place.setW(r.slot, now); place.needsUpdate = true; }
          c.resetAt = now + 45;
          v.addScaledVector(flight.forward, flight.speed < 70 ? 2.6 : 0);          // a little gust as a reward
          onRing(c.got, c.rings.length, chain);
          if (c.got === c.rings.length) c.got = 0;
        }
        // the rings grow back once you have left
        if (c.resetAt && now > c.resetAt && Math.hypot(c.x - p.x, c.z - p.z) > 200) { c.resetAt = 0; c.got = 0; for (const r of c.rings) r.taken = 0; dirty = true; }
        // carried along by the wind, whichever way you fly through it
        if (c.line) {
          let best = 100, at = null;
          for (const q of c.line) { const d = q.p.distanceToSquared(p); if (d < best) { best = d; at = q; } }
          if (at && flight.resting < 0.1) {
            const way = Math.sign(v.dot(at.t)) || 1, near = 1 - Game.smooth(5, 10, Math.sqrt(best)), straight = Math.abs(flight.forward.dot(at.t));
            push = near * Game.smooth(0.5, 0.9, straight);
            if (flight.speed < Math.max(38, flight.cruise + 6)) v.addScaledVector(at.t, way * 7 * push * dt);
            // and helped around the bends: aim for where the stream is a moment from now
            const i = c.line.indexOf(at), next = c.line[Math.max(0, Math.min(c.line.length - 1, i + way * Math.round(flight.speed * 0.09)))];
            // the whole bird is turned, not just pushed, and never so fast that you couldn't steer out
            to.subVectors(next.p, p).normalize();
            along.copy(v).normalize();
            const angle = along.angleTo(to);
            if (angle > 0.001 && angle < 1.2) {
              axis.crossVectors(along, to).normalize();
              turnBy.setFromAxisAngle(axis, Math.min(angle * 1.8, 0.75) * push * dt);
              v.applyQuaternion(turnBy); flight.quaternion.premultiply(turnBy).normalize();
            }
          }
        }
      }
      stream = Game.damp(stream, push, 5, dt);
      before.copy(p);
    },
  };
  return me;
};
