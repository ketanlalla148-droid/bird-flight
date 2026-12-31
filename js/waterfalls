// Waterfalls: falling, foaming water over the stepped cliffs from landmarks.js, with mist where it lands.
Game.createWaterfalls = (scene, water) => {
  const { shared } = Game, SPOTS = 3;
  const live = new Set();

  const flowMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...Game.air, fogFar: shared.fogFar },
    vertexShader: `
      attribute vec4 flow;      // across (-1..1), seconds the water has been under way, how steep, layer (0, 1 = sheets, 2 = trickle)
      attribute vec2 sun;
      varying vec4 vFlow; varying vec3 vP; varying vec2 vSun;
      void main() { vFlow = flow; vP = position; vSun = sun; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec4 vFlow; varying vec3 vP; varying vec2 vSun;
      uniform float fogFar;
      ${Game.glsl.sky}
      ${Game.glsl.textures}
      void main() {
        float x = vFlow.x, s = vFlow.y - time, steep = vFlow.z, layer = vFlow.w;
        // The pattern is laid out in seconds, not metres: as the water falls faster, every strand is pulled longer by itself.
        float veil = step(2.5, layer), wide = mix(1.0, 0.30, veil), id = layer * 0.37 + vP.x * 0.0004, broken = smoothstep(0.15, 0.95, steep);
        float wander = (texture2D(tValue, vec2(x * 0.10 + id, s * 0.13)).r - 0.5) * 0.34 * steep, X = (x + wander) * wide;
        float ropes = texture2D(tValue, vec2(X * 0.42 + id, s * 0.050)).r, side = texture2D(tValue, vec2((X + 0.05) * 0.42 + id, s * 0.050)).r;      // thick folds, and which way they face
        float strands = texture2D(tValue, vec2(X * 1.25 + id * 2.1, s * 0.085)).r, hair = texture2D(tValue, vec2(X * 4.6 - id, s * 0.115)).b;
        float clumps = texture2D(tValue, vec2(X * 0.33 - id, s * 0.31)).r, spray = texture2D(tValue, vec2(X * 1.9 + id, s * 0.55)).b;      // water that has come loose in the air
        float body = ropes * 0.40 + strands * 0.30 + clumps * 0.30;
        float white = smoothstep(0.30, 0.66, body + (hair - 0.5) * 0.22 + steep * 0.05);
        // the further from the middle, the more it is torn into threads; dark rock shows through between them
        float edge = 1.0 - smoothstep(0.18, 0.92, abs(x) + (ropes - 0.5) * 0.9 + (strands - 0.5) * 0.7 + (hair - 0.5) * 0.35);
        edge *= 1.0 - smoothstep(0.72, 1.0, abs(x));
        float holes = mix(1.0, smoothstep(0.34, 0.60, body + (hair - 0.5) * 0.35 + (spray - 0.5) * 0.20 - layer * 0.02), broken * 0.92);
        float light = sunOver(vSun) * cloudShade(vP.xz);
        vec3 toEye = cameraPosition - vP;
        float glow = pow(max(dot(normalize(-toEye), LIGHT), 0.0), 4.0), fold = clamp((ropes - side) * 9.0, -1.0, 1.0), deep = smoothstep(0.62, 0.30, ropes);
        // folds that face the light are bright, the hollows between them blue-grey
        vec3 lit = skyLight * (1.05 - 0.40 * deep) + lamp * 1.75 * light * (0.52 + 0.42 * fold * sign(LIGHT.x + 0.001) + 1.3 * glow) * (1.0 - 0.45 * deep);
        vec3 col = mix(vec3(0.060, 0.140, 0.145), mix(vec3(0.60, 0.70, 0.76), vec3(0.97), smoothstep(0.30, 0.75, hair * 0.45 + white * 0.6)), white * mix(0.80, 1.0, steep)) * lit;
        float a = edge * holes * mix(mix(0.80, 0.22, steep), 0.94, white) * (layer < 0.5 ? 0.95 : layer < 1.5 ? 0.70 : layer < 2.5 ? 0.50 : 0.34) * smoothstep(0.0, 4.0, vFlow.y);
        gl_FragColor = vec4(applyAir(col, -toEye, cameraPosition.y, fogFar), a);
      }`,
  });

  // mist: soft puffs that are born where water lands, then rise, spread and fade
  const mistMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...Game.air, fogFar: shared.fogFar },
    vertexShader: `
      attribute vec4 home;      // where it is born, size
      attribute vec4 seed;
      attribute vec2 sun;
      uniform float time;
      varying vec2 vQ, vSun; varying float vFade, vSeed; varying vec3 vP;
      void main() {
        float life = fract(time * (0.085 + 0.08 * seed.x) + seed.y);
        vec3 p = home.xyz + (seed.xzw - 0.5) * vec3(home.w * 1.5, 2.0, home.w * 1.5) * (0.5 + life);
        p.y += home.w * life * (0.45 + 0.75 * seed.z);
        p.xz += (seed.xw - 0.5) * home.w * 1.6 * life * life; p.x += life * 5.0 + sin(time * 0.4 + seed.y * 6.0) * life * 2.0;
        float size = home.w * (0.30 + 1.05 * life);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vQ = position.xy; vSeed = seed.w; vSun = sun;
        p += (right * position.x + up * position.y) * size;
        vP = p;
        // no puff may fill the whole screen when you fly through
        vFade = smoothstep(0.0, 0.12, life) * pow(1.0 - life, 1.4) * smoothstep(2.0, 16.0, distance(cameraPosition, p));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vQ, vSun; varying float vFade, vSeed; varying vec3 vP;
      uniform float fogFar;
      ${Game.glsl.sky}
      ${Game.glsl.textures}
      void main() {
        float r = length(vQ);
        float puff = texture2D(tValue, vQ * 0.13 + vSeed + vec2(0.0, -time * 0.018)).r * 0.65 + texture2D(tValue, vQ * 0.37 - vSeed - vec2(0.0, time * 0.03)).r * 0.35;
        float a = (1.0 - smoothstep(0.05, 1.0, r + (puff - 0.5) * 1.15)) * (1.0 - smoothstep(0.55, 1.0, r)) * vFade * 0.27;
        if (a < 0.003) discard;
        vec3 toEye = cameraPosition - vP;
        float glow = pow(max(dot(normalize(-toEye), LIGHT), 0.0), 3.0);
        vec3 col = skyLight * 0.92 + lamp * 1.4 * sunOver(vSun) * cloudShade(vP.xz) * (0.5 + 1.4 * glow);
        gl_FragColor = vec4(applyAir(col, -toEye, cameraPosition.y, fogFar), a);
      }`,
  });

  const threadMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...Game.air, fogFar: shared.fogFar },
    vertexShader: `
      attribute vec4 from, way;      // start, chance; velocity, seconds in the air (below zero = thrown up from the pool)
      uniform float time; varying vec2 vQ; varying float vFade; varying vec3 vP;
      void main() {
        float all = abs(way.w), life = fract(time / all * (0.9 + 0.2 * from.w) + from.w * 7.0), t = life * all;
        vec3 p = from.xyz + way.xyz * t - vec3(0.0, 4.905 * t * t, 0.0), v = way.xyz - vec3(0.0, 9.81 * t, 0.0);
        vQ = position.xy; vFade = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.85, 1.0, life));
        vec4 c = viewMatrix * vec4(p, 1.0); vec2 d = (mat3(viewMatrix) * v).xy; float l = max(length(d), 0.01); d /= l;
        float thin = max(0.03 + 0.05 * from.w, -c.z * 0.0007);
        c.xy += d * position.y * (thin + l * 0.035) + vec2(-d.y, d.x) * position.x * thin; vP = p;
        vFade *= min(1.0, 90.0 / max(-c.z, 1.0));
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: `varying vec2 vQ; varying float vFade; varying vec3 vP; uniform float fogFar; ${Game.glsl.sky}
      void main() { float a = (1.0 - vQ.x * vQ.x) * (1.0 - vQ.y * vQ.y) * vFade * 0.75; gl_FragColor = vec4(applyAir(skyLight * 0.9 + lamp * 1.0, vP - cameraPosition, cameraPosition.y, fogFar), a); }`,
  });

  // clumps: torn lumps of white water that fall in front of and beside the sheet. They give it real depth.
  const clumpMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...Game.air, fogFar: shared.fogFar },
    vertexShader: `
      attribute vec4 from, way; attribute vec2 sun; uniform float time; varying vec2 vQ, vSun; varying vec3 vP; varying float vFade, vSeed;
      void main() {
        float all = way.w, life = fract(time / all * (0.94 + 0.12 * from.w) + from.w * 13.0), t = life * all, wide = 0.45 + 1.1 * fract(from.w * 57.0);
        vec3 p = from.xyz + way.xyz * t - vec3(0.0, 4.905 * t * t, 0.0), v = way.xyz - vec3(0.0, 9.81 * t, 0.0);
        vec4 c = viewMatrix * vec4(p, 1.0); vec2 d = (mat3(viewMatrix) * v).xy; float l = max(length(d), 0.01); d /= l;
        wide *= 0.6 + 0.9 * life; c.xy += d * position.y * (wide * 1.3 + l * 0.085) + vec2(-d.y, d.x) * position.x * wide;
        vQ = position.xy; vP = p; vSun = sun; vSeed = from.w; vFade = smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.90, 1.0, life)) * smoothstep(1.5, 7.0, -c.z);
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: `varying vec2 vQ, vSun; varying vec3 vP; varying float vFade, vSeed; uniform float fogFar; ${Game.glsl.sky} ${Game.glsl.textures}
      void main() {
        float n = texture2D(tValue, vec2(vQ.x * 0.16 + vSeed * 7.0, vQ.y * 0.055 + vSeed * 3.0)).r, h = texture2D(tValue, vec2(vQ.x * 0.55 + vSeed, vQ.y * 0.10 - vSeed)).b, r = length(vQ * vec2(1.0, 0.92 + 0.3 * vQ.y));
        float a = (1.0 - smoothstep(0.15, 1.0, r + (n - 0.5) * 1.3 + (h - 0.5) * 0.6)) * (1.0 - smoothstep(0.45, 0.98, length(vQ))) * vFade * 0.55; if (a < 0.01) discard;
        vec3 E = vP - cameraPosition; float glow = pow(max(dot(normalize(E), LIGHT), 0.0), 4.0);
        vec3 col = mix(vec3(0.66, 0.76, 0.82), vec3(0.98), h) * (skyLight * 0.95 + lamp * 1.6 * sunOver(vSun) * cloudShade(vP.xz) * (0.5 + 0.35 * -vQ.x * sign(LIGHT.x + 0.001) + 1.2 * glow));
        gl_FragColor = vec4(applyAir(col, E, cameraPosition.y, fogFar), a);
      }`,
  });

  // The path of the water: along the hill, over each step, down to the lake.
  function path(site) {
    const { steps, mid } = site, line = [], add = (a, y, steep, w) => line.push({ a, v: mid(a), y, steep, w });
    const top = steps[2], begin = top.a + 34;
    for (let a = begin + 130; a > begin; a -= 7) add(a, Math.max(site.ground(a, mid(a)) + 0.55, top.top - 0.6), 0, 3.6);
    const landings = [];
    for (let k = 2; k >= 0; k--) {
      const s = steps[k], floor = k ? steps[k - 1].top + 0.35 : 0.05, w = 6.2 + (2 - k) * 1.5;
      let y = line[line.length - 1].y; const begin2 = line[line.length - 1].a;
      for (let a = line[line.length - 1].a - 4; a > s.a + 1; a -= 5) { y = Math.min(y, s.top + 0.35); add(a, y, 0, w * (1 + 0.7 * Game.smooth(20, 0, begin2 - a) * (k < 2 ? 1 : 0))); }      // a wider pool where it lands
      const lip = s.a - 1.2, drop = s.top + 0.35 - floor, N = 22;
      for (let i = 0; i <= N; i++) {
        const q = i / N;                                   // falls like a thrown stone: out, then down
        add(lip - 1.6 - 5.2 * q, s.top + 0.35 - drop * q * q, Game.smooth(0, 0.3, q), w * (1.12 + 0.55 * q));
      }
      const end = line[line.length - 1];
      landings.push({ a: end.a, v: end.v, y: floor, size: 6 + drop * 0.17 });
    }
    return { line, landings };
  }

  return {
    build(site) {
      const { line, landings } = path(site), { f } = site, ACROSS = 14;
      const pos = [], flow = [], sun = [], index = [];
      for (const layer of [0, 1, 2]) {
        let along = 0, last = null, speed = 5;
        const start = pos.length / 3;
        line.forEach((p, n) => {
          // seconds under way: a stream of about 5 m/s, much faster once it falls
          if (last) { speed = p.steep > 0.02 ? Math.min(30, Math.sqrt(speed * speed + 19.6 * Math.max(0, last.y - p.y))) : 5; along += Math.hypot(p.a - last.a, p.y - last.y) / speed; }
          last = p;
          const light = Game.horizonAt(f.wx(p.a - 6, p.v), f.wz(p.a - 6, p.v), p.y + 2, [0, 0]);
          for (let i = 0; i <= ACROSS; i++) {
            const x = i / ACROSS * 2 - 1, half = p.w * [1, 0.80, 1.18][layer];
            const out = p.steep * ((1 - x * x) * 1.1 + 0.5 * Game.noise(x * 2.3 + layer * 9, site.f.x)) + layer * p.steep * 1.5;      // folded, with a second torn sheet in front
            const a = p.a - out, v = p.v + x * half;
            pos.push(f.wx(a, v), p.y + (1 - p.steep) * layer * 0.06, f.wz(a, v));
            flow.push(x, along, p.steep, layer);
            sun.push(...light);
          }
          if (n) for (let i = 0; i < ACROSS; i++) {
            const o = start + (n - 1) * (ACROSS + 1) + i, q = o + ACROSS + 1;
            index.push(o, q, o + 1, o + 1, q, q + 1);
          }
        });
      }
      // thin trickles beside the main fall, clinging to the rock wherever it is
      site.steps.forEach((s, k) => {
        const floor = k ? site.steps[k - 1].top + 0.2 : 0.02;
        [-13.5, 12.5].forEach((side, n) => {
          const roll = Game.noise(site.f.x * 0.13 + n * 3.7 + k * 9.1, 4.4); if (roll < -0.25) return;
          const v0 = site.mid(s.a) + side + roll * 3, half = 1.7 + 2.4 * Math.abs(roll), start = pos.length / 3;
          let rows = 0, t = roll * 5 + 9, lastA = null;
          for (let y = s.top + 0.5; y > floor; y -= 1.7) {
            const v = v0 + 0.6 * Math.sin(y * 0.23 + n);
            let a = s.a - 16; while (a < s.a + 9 && site.rock(f.wx(a, v), y, f.wz(a, v)) > 0.35) a += 0.4;
            if (a >= s.a + 9) { if (rows) break; continue; }
            if (lastA !== null) a = Math.min(a, lastA + 0.8);      // it falls free under an overhang
            lastA = a; t += 1.7 / (6 + rows * 0.9);
            const light = Game.horizonAt(f.wx(a - 4, v), f.wz(a - 4, v), y + 1, [0, 0]);
            for (const x of [-1, 0, 1]) { pos.push(f.wx(a - 0.2 - 0.2 * (1 - x * x), v + x * half), y, f.wz(a - 0.2 - 0.2 * (1 - x * x), v + x * half)); flow.push(x, t, 0.95, 3); sun.push(...light); }
            if (rows++) for (const i of [0, 1]) { const o = start + (rows - 2) * 3 + i; index.push(o, o + 3, o + 1, o + 1, o + 3, o + 4); }
          }
        });
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 4));
      g.setAttribute('sun', new THREE.Float32BufferAttribute(sun, 2));
      g.setIndex(index);
      const ribbon = new THREE.Mesh(g, flowMaterial);
      ribbon.renderOrder = 4;

      const m = new THREE.InstancedBufferGeometry(), home = [], seed = [], light = [];
      m.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
      m.setIndex([0, 1, 2, 2, 1, 3]);
      const low = landings[landings.length - 1];
      for (const p of landings) {
        const x = f.wx(p.a - 2, p.v), z = f.wz(p.a - 2, p.v), s = Game.horizonAt(x, z, p.y + 8, [0, 0]), n = p === low ? 46 : 16;
        for (let i = 0; i < n; i++) {
          home.push(x, p.y + 0.5, z, p.size * (p === low ? 1.5 : 1));
          seed.push(Math.random(), Math.random(), Math.random(), Math.random());
          light.push(...s);
        }
      }
      m.setAttribute('home', new THREE.InstancedBufferAttribute(new Float32Array(home), 4));
      m.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4));
      m.setAttribute('sun', new THREE.InstancedBufferAttribute(new Float32Array(light), 2));
      m.instanceCount = light.length / 2;
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(f.x, 40, f.z), 130);
      const mist = new THREE.Mesh(m, mistMaterial);
      mist.renderOrder = 6;

      // loose water: bright threads that leave the lip, fall beside the sheet and burst upwards where they land
      const b = new THREE.InstancedBufferGeometry(), from = [], way = [], EACH = 150;
      b.setAttribute('position', m.attributes.position); b.setIndex(m.index);
      site.steps.forEach((s, k) => {
        const p = landings[2 - k], lip = s.a - 2.2;
        for (let i = 0; i < EACH; i++) {
          const splash = i % 3 === 0, side = (Math.random() + Math.random() - 1) * 8, a = splash ? p.a : lip, y = splash ? p.y : s.top;
          from.push(f.wx(a, p.v + side), y, f.wz(a, p.v + side), Math.random());
          const out = splash ? (Math.random() - 0.35) * 9 : 2.2 + Math.random() * 2.2, up = splash ? 3 + Math.random() * 8 : 0, over = (Math.random() - 0.5) * (splash ? 9 : 1.2);
          way.push(f.wx(-out, over) - f.x, up, f.wz(-out, over) - f.z, splash ? -(up * 2 / 9.81) : Math.sqrt(2 * (s.top - p.y) / 9.81));
        }
      });
      b.setAttribute('from', new THREE.InstancedBufferAttribute(new Float32Array(from), 4));
      b.setAttribute('way', new THREE.InstancedBufferAttribute(new Float32Array(way), 4));
      b.instanceCount = from.length / 4;
      b.boundingSphere = m.boundingSphere.clone();
      const threads = new THREE.Mesh(b, threadMaterial);
      threads.renderOrder = 5;

      const q = new THREE.InstancedBufferGeometry(), at = [], fly = [], bright = [];
      q.setAttribute('position', m.attributes.position); q.setIndex(m.index);
      site.steps.forEach((s, k) => {
        const p = landings[2 - k], lip = s.a - 2.0, l = Game.horizonAt(f.wx(lip - 6, p.v), f.wz(lip - 6, p.v), (s.top + p.y) / 2, [0, 0]);
        for (let i = 0; i < 70; i++) {
          const across = (Math.random() + Math.random() - 1) * (4.6 + (2 - k) * 1.3), out = 1.7 + Math.random() * 2.6, over = across * 0.10 + (Math.random() - 0.5) * 1.2;
          at.push(f.wx(lip, p.v + across), s.top + 0.3, f.wz(lip, p.v + across), Math.random()); fly.push(f.wx(-out, over) - f.x, 0, f.wz(-out, over) - f.z, Math.sqrt(2 * (s.top - p.y) / 9.81)); bright.push(...l);
        }
      });
      q.setAttribute('from', new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); q.setAttribute('way', new THREE.InstancedBufferAttribute(new Float32Array(fly), 4)); q.setAttribute('sun', new THREE.InstancedBufferAttribute(new Float32Array(bright), 2));
      q.instanceCount = at.length / 4; q.boundingSphere = m.boundingSphere.clone();
      const clumps = new THREE.Mesh(q, clumpMaterial); clumps.renderOrder = 5;

      site.splash = { x: f.wx(low.a, low.v), z: f.wz(low.a, low.v), size: 24 };
      site.noisy = landings.map((p) => new THREE.Vector3(f.wx(p.a, p.v), p.y, f.wz(p.a, p.v)));
      live.add(site);
      return [ribbon, clumps, mist, threads];
    },
    forget(site) { live.delete(site); },
    // metres to the closest roaring water
    distance(p) {
      let best = Infinity;
      for (const s of live) for (const n of s.noisy) best = Math.min(best, n.distanceTo(p));
      return best;
    },
    // Flying through falling water: 0..1
    wetness(p) {
      const s = Game.siteAt(p.x, p.z);
      if (!s || s.kind !== 'waterfall') return 0;
      const a = s.f.a(p.x, p.z), v = s.f.v(p.x, p.z);
      for (let k = 0; k < 3; k++) {
        const low = k ? s.steps[k - 1].top : 0;
        if (Math.abs(v - s.mid(a)) < 8 && a < s.steps[k].a + 1 && a > s.steps[k].a - 10 && p.y < s.steps[k].top + 1.5 && p.y > low) return 1;
      }
      return 0;
    },
    update(dt, p) {
      // the lake foams under the closest falls
      const close = [...live].sort((a, b) => Math.hypot(a.splash.x - p.x, a.splash.z - p.z) - Math.hypot(b.splash.x - p.x, b.splash.z - p.z));
      for (let i = 0; i < SPOTS; i++) { const c = close[i]; water.churn(i, c ? c.splash : null); if (c) shared.fallAt.value[i].set(c.f.x, c.f.z, c.f.dx, c.f.dz); else shared.fallAt.value[i].set(1e6, 1e6, 1, 0); }      // the rock beside them is wet
    },
  };
};
