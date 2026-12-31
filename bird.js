// The bird: a bald eagle, facing -Z. Everything is solid: a sculpted body covered in overlapping feathers,
// long broad wings whose outer feathers narrow into separate "fingers", and a wide rounded white tail.
Game.createBird = (scene) => {
  const { shared, smooth } = Game;
  const RUST = 0x4e3020, DEEP = 0x2a1a15, CREAM = 0xf4eee2, PALE = 0xe9e0d0, DARK = 0x17110f, TAIL = 0xe6dccb, GOLD = 0xe8a01e, AMBER = 0x75492c;
  const flex = { value: 0 }, flutter = { value: 0 }, sunlight = { value: 1 }, shade = { value: 1 }, wetness = { value: 0 }, ruffle = { value: 0 };

  // Feather detail is drawn by the material: a shaft and fine barbs. Each wing has its own copy, so that
  // its fingers can spread by their own amount.
  function plumage(kind) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.FrontSide });
    const splay = { value: 0 };
    m.userData.splay = splay;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { flex, flutter, splay, birdSun: sunlight, birdShade: shade, wetness, ruffle });
      const turning = `
        float splayBy = splay * root.w, sc = cos(splayBy), ss = sin(splayBy);
        mat2 splayTurn = mat2(sc, -ss, ss, sc);`;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float flex, flutter, splay, time, ruffle;
          ${kind === 'feather' ? 'attribute vec3 quill; attribute vec4 root;' : ''}
          varying vec3 vQuill; varying float vSeed;`)
        .replace('#include <beginnormal_vertex>', kind === 'feather' ? `#include <beginnormal_vertex>
          ${turning}
          objectNormal.xz = splayTurn * objectNormal.xz;` : '#include <beginnormal_vertex>')
        .replace('#include <begin_vertex>', kind === 'feather' ? `#include <begin_vertex>
          // root = where the feather grows from, and how far it swings when the wing spreads
          transformed.xz = root.xz + splayTurn * (transformed.xz - root.xz);
          // quill = across (-1..1), along (0..1), how freely this feather bends
          vQuill = quill; vSeed = fract(sin(dot(root.xyz, vec3(127.1, 311.7, 74.7))) * 43758.5453);
          float bendy = quill.y * quill.y * quill.z;
          transformed.y += quill.y * ruffle * (0.035 + 0.05 * abs(sin(time * 63.0 + position.x * 21.0 + position.z * 33.0)));
          transformed.y += bendy * (flex + sin(time * 31.0 + position.x * 9.0) * flutter * 0.05);`
          : `#include <begin_vertex>
          vQuill = position; vSeed = 0.5;`);
      Game.withSunlight(shader);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float birdSun, birdShade, wetness;\nvarying vec3 vQuill; varying float vSeed;')
        // a curved vane on either side of a raised shaft, with fine ridges: worked out from how the pattern lies on the screen
        .replace('#include <normal_fragment_maps>', `${kind === 'feather' ? `{
          float ax = abs(vQuill.x), stiff = smoothstep(0.08, 0.16, vQuill.z), seen = 1.0 - smoothstep(0.10, 0.45, fwidth(vQuill.y * 34.0));
          float high = 0.050 * sqrt(max(0.0, 1.0 - ax * ax * 0.96)) + 0.016 * (1.0 - smoothstep(0.02, 0.09, ax)) + 0.0016 * sin((vQuill.y * 34.0 - ax * mix(3.0, 7.0, stiff)) * 9.4248) * seen;
          vec3 at = -vViewPosition, sx = dFdx(at), sy = dFdy(at), a = cross(sy, normal), b = cross(normal, sx); float det = dot(sx, a);
          vec2 dh = clamp(vec2(dFdx(high), dFdy(high)), -0.02, 0.02) * ${(1.0).toFixed(1)};
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * a + dh.y * b) * 0.42);
        }` : ''}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          sunlight = birdSun;
          ${kind === 'feather' ? `
          float across = abs(vQuill.x), along = vQuill.y, flight = smoothstep(0.08, 0.16, vQuill.z);      // flight = the long stiff feathers, otherwise soft covering ones
          float barb = along * 34.0 - across * mix(3.0, 7.0, flight), near = 1.0 - smoothstep(0.10, 0.45, fwidth(along * 34.0));
          // the vane splits here and there, where its hooks have let go
          float cell = floor(barb * 0.42), luck = fract(sin(cell * 12.9898 + vSeed * 78.233) * 43758.5453), cut = abs(fract(barb * 0.42) - 0.5);
          if (luck > 0.80 && along > 0.22 && along < 0.94 && cut < (across - (0.42 + 0.4 * fract(luck * 17.0))) * 0.42) discard;
          float fine = sin(barb * 6.2832 * 1.5) * near;
          vec3 base = diffuseColor.rgb * (0.86 + 0.30 * vSeed);
          base *= 1.0 + fine * 0.07 + (fract(sin(floor(barb) * 7.13 + vSeed * 31.0) * 917.0) - 0.5) * 0.16 * near;      // no two barbs quite alike
          base *= 1.0 - 0.13 * flight * smoothstep(0.2, 0.8, sin(along * 21.0 + vSeed * 9.0)) * smoothstep(0.15, 0.6, across);      // faint bars
          base = mix(base, base * 1.75 + 0.035, (1.0 - smoothstep(0.015, 0.055, across)) * mix(0.35, 0.85, flight));      // the shaft
          // each feather lies under the row in front of it: dark near the root, and a pale worn rim at its end
          float rim = max(smoothstep(0.70, 0.92, across) * smoothstep(0.25, 0.6, along), smoothstep(0.86, 0.96, along));
          base *= mix(mix(0.34, 1.0, smoothstep(0.16, 0.62, along)), mix(0.62, 1.0, smoothstep(0.05, 0.40, along)), flight);
          base = mix(base, base * 1.55 + vec3(0.030, 0.022, 0.014), rim * (1.0 - flight) * 0.75);
          base *= mix(1.0, 0.66, smoothstep(0.80, 1.0, across) * flight);
          diffuseColor.rgb = base;
          ` : ''}`)
        // wet feathers are dark and glossy
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.17, wetness); diffuseColor.rgb *= 1.0 - 0.58 * wetness;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          reflectedLight.indirectDiffuse *= birdShade;
          reflectedLight.indirectSpecular += (skyLight * 0.10 + lamp * 0.05) * wetness * pow(1.0 - abs(dot(normal, geometryViewDir)), 2.0);
          {
            // a silky sheen along the barbs
            float graze = pow(1.0 - abs(dot(normal, geometryViewDir)), 3.0);
            reflectedLight.directSpecular += (skyLight * 0.10 + lamp * sunlight * 0.10) * graze * (0.4 + diffuseColor.rgb * 3.0);
            // thin feathers light up when the sun is behind them
            float through = pow(max(dot(-geometryViewDir, (viewMatrix * vec4(LIGHT, 0.0)).xyz), 0.0), 2.0);
            reflectedLight.directDiffuse += diffuseColor.rgb * lamp * sunlight * through * ${kind === 'feather' ? '0.75' : '0.15'};
          }
          ${Game.rimLight(kind === 'feather' ? 0.6 : 1.2)}`);
    };
    m.customProgramCacheKey = () => 'plumage ' + kind;
    return m;
  }
  const bodyPaint = plumage('body'), coat = plumage('feather'), tailPaint = plumage('feather');
  const hardPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22 });
  hardPaint.onBeforeCompile = (shader) => {
    shader.uniforms.birdSun = sunlight;
    Game.withSunlight(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float birdSun;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nsunlight = birdSun;');
  };

  // ---------- one feather: starts at the origin, points along +Z ----------
  // It is a real solid: a raised shaft, two vanes that slope away from it, bevelled edges and an underside.
  function feather({ length, width, root, tip, band = null, bend = 0, pointed = false, rows = 7, thick = 0.10, under = true, curl = 0.03, splay = 0, notch = 0 }) {
    const pos = [], nor = [], col = [], quill = [], index = [];
    const a = new THREE.Color(root), b = new THREE.Color(tip), m = band === null ? null : new THREE.Color(band), c = new THREE.Color();
    // across the feather: [x, height] for the top, then for the underside
    const top = [[-1, -0.80], [-0.60, 0.22], [0, 0.62], [0.60, 0.22], [1, -0.80]], low = [[1, -0.60], [0, -0.35], [-1, -0.60]];
    const N = top.length, M = under ? low.length : 0, R = N + M;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const w = Math.max(0.003, width * 0.5 * Math.min(1, 0.42 + t * 1.7) * Math.pow(Math.max(0, 1 - Math.pow(t, pointed ? 4.5 : 6)), 0.55) * (1 - notch * smooth(0.34, 0.56, t)));      // notch: an eagle's outer feathers narrow halfway
      const h = Math.max(0.0015, w * thick * 2.6 * (1 - t * 0.55));
      c.copy(a).lerp(b, smooth(0.30, 0.96, t));
      if (m) c.lerp(m, smooth(0.45, 0.62, t) * (1 - smooth(0.70, 0.86, t)) * 0.75);
      for (let k = 0; k < R; k++) {
        const below = k >= N, [x, y] = below ? low[k - N] : top[k];
        pos.push(x * w, y * h - t * t * length * curl, t * length);
        const n = below ? [x * 0.25, -1, 0] : [x * 0.75, 0.9, 0.06];
        const l = Math.hypot(...n);
        nor.push(n[0] / l, n[1] / l, n[2] / l);
        const dim = below ? 0.86 : 0.88 + 0.12 * (1 - Math.abs(x));
        col.push(c.r * dim, c.g * dim, c.b * dim);
        quill.push(x, t, bend);
      }
      if (i < rows) {
        const o = i * R;
        for (let k = 0; k < N - 1; k++) index.push(o + k, o + k + R, o + k + 1, o + k + 1, o + k + R, o + k + R + 1);
        for (let k = N; k < R - 1; k++) index.push(o + k, o + k + R, o + k + 1, o + k + 1, o + k + R, o + k + R + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('quill', new THREE.Float32BufferAttribute(quill, 3));
    g.setIndex(index);
    g.userData.splay = splay;
    // place it, remembering where it grows from
    g.at = (x, y, z) => {
      g.translate(x, y, z);
      const n = g.attributes.position.count, r = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) r.set([x, y, z, splay], i * 4);
      g.setAttribute('root', new THREE.BufferAttribute(r, 4));
      return g;
    };
    return g;
  }
  function join(list) {
    const out = new THREE.BufferGeometry(), index = [];
    let base = 0;
    for (const g of list) {
      if (!g.attributes.root) g.at(0, 0, 0);
      for (const i of g.index.array) index.push(i + base);
      base += g.attributes.position.count;
    }
    for (const [n, size] of [['position', 3], ['normal', 3], ['color', 3], ['quill', 3], ['root', 4]]) {
      const data = new Float32Array(base * size);
      let o = 0;
      for (const g of list) { data.set(g.attributes[n].array, o); o += g.attributes[n].array.length; }
      out.setAttribute(n, new THREE.BufferAttribute(data, size));
    }
    out.setIndex(index);
    return out;
  }

  const bird = new THREE.Group();
  const addMesh = (parent, geometry, material) => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    parent.add(m);
    return m;
  };

  // ---------- body, neck and head: one smooth skin through a row of cross-sections ----------
  // [z, middle height, half width, height above, height below]
  const SECTIONS = [
    [-1.445, 0.112, 0.030, 0.030, 0.026], [-1.40, 0.118, 0.066, 0.058, 0.050], [-1.33, 0.126, 0.100, 0.092, 0.078], [-1.23, 0.136, 0.130, 0.116, 0.104],
    [-1.11, 0.130, 0.137, 0.116, 0.118], [-0.98, 0.104, 0.134, 0.108, 0.128], [-0.82, 0.064, 0.166, 0.126, 0.170], [-0.60, 0.028, 0.236, 0.176, 0.246],
    [-0.32, 0.006, 0.290, 0.210, 0.312], [-0.02, 0.000, 0.296, 0.212, 0.304], [0.30, 0.012, 0.250, 0.184, 0.236], [0.62, 0.028, 0.176, 0.138, 0.152],
    [0.92, 0.038, 0.104, 0.088, 0.086], [1.16, 0.042, 0.046, 0.040, 0.036], [1.26, 0.042, 0.004, 0.004, 0.004],
  ];
  const curve = [1, 2, 3, 4].map((k) => new THREE.CatmullRomCurve3(SECTIONS.map((s) => new THREE.Vector3(s[0], s[k], 0))));
  const zCurve = (t) => curve.map((q) => q.getPoint(t));
  // A point on the skin. t = beak to tail (0..1), a = around (0 = back, PI = belly)
  function skin(t, a, out) {
    const [m, w, h, d] = zCurve(t);
    const x = Math.sin(a), y = Math.cos(a);
    // slightly squared shoulders, a keeled chest
    out.set(Math.sign(x) * Math.pow(Math.abs(x), 0.92) * w.y, m.y + (y > 0 ? y * h.y : y * d.y), m.x);
    return out;
  }
  const paint = (() => {
    const rust = new THREE.Color(RUST), deep = new THREE.Color(DEEP), pale = new THREE.Color(PALE), cream = new THREE.Color(CREAM), belly = new THREE.Color(0x5a3a26);
    return (c, z, around) => {        // around: 1 = back, -1 = belly
      c.copy(belly).lerp(rust, smooth(-0.55, 0.1, around)).lerp(deep, smooth(0.25, 0.95, around) * 0.55);
      c.lerp(new THREE.Color(AMBER), (1 - smooth(-0.95, -0.55, z)) * 0.45);
      c.lerp(pale, 1 - smooth(-0.98, -0.80, z)).lerp(cream, (1 - smooth(-1.32, -1.18, z)) * 0.6);      // pale head
      return c;
    };
  })();
  {
    const ROWS = 54, AROUND = 26, pos = [], col = [], index = [], p = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i <= ROWS; i++) for (let k = 0; k <= AROUND; k++) {
      const a = k / AROUND * 6.28319;
      skin(i / ROWS, a, p); pos.push(p.x, p.y, p.z);
      paint(c, p.z, Math.cos(a)); c.multiplyScalar(0.72); col.push(c.r, c.g, c.b);
      if (i < ROWS && k < AROUND) { const o = i * (AROUND + 1) + k; index.push(o, o + 1, o + AROUND + 1, o + 1, o + AROUND + 2, o + AROUND + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    addMesh(bird, g, bodyPaint);
  }
  // Rows of small overlapping feathers all over the body, like roof tiles: tiny on the face, bigger on the back.
  {
    const list = [], p = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3(), along = new THREE.Vector3(), side = new THREE.Vector3(), c = new THREE.Color(), d = new THREE.Color();
    const m = new THREE.Matrix4();
    let seed = 3;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let t = 0.075, row = 0; t < 0.93; row++) {
      const size = 0.040 + 0.062 * smooth(0.10, 0.50, t), radius = (zCurve(t)[1].y + zCurve(t)[2].y) / 2, count = Math.max(7, Math.round(6.283 * radius / (size * 0.62)));
      for (let k = 0; k < count; k++) {
        const a = (k + (row & 1) * 0.5) / count * 6.28319 + (random() - 0.5) * 0.05;
        skin(t, a, p); skin(Math.min(1, t + 0.012), a, q); along.subVectors(q, p).normalize();
        skin(t, a + 0.02, q); side.subVectors(q, p).normalize();
        n.crossVectors(side, along).normalize();
        if (n.y * Math.cos(a) + n.x * Math.sin(a) < 0) n.negate();
        side.crossVectors(n, along).normalize();
        // tip the feather up a little, so its end stands clear of the next row
        along.addScaledVector(n, 0.07).normalize(); n.crossVectors(along, side).normalize();
        paint(c, p.z, Math.cos(a)); c.multiplyScalar(0.84 + random() * 0.36); d.copy(c).multiplyScalar(1.45);
        const f = feather({ length: size * 2.9, width: size * 1.15, root: c, tip: d, rows: 4, pointed: true, thick: 0.07, under: false, curl: 0.10 });
        f.applyMatrix4(m.makeBasis(side, n, along)); f.at(p.x - n.x * 0.004, p.y - n.y * 0.004, p.z - n.z * 0.004);
        list.push(f);
      }
      t += size * 0.36;
    }
    addMesh(bird, join(list), coat);
  }

  // ---------- beak, eyes ----------
  // A tapered tube along a curve, painted from one colour to another
  function horn(points, radii, flat, from, to, sides = 12, rows = 14) {
    const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), size = new THREE.CatmullRomCurve3(radii.map((r, i) => new THREE.Vector3(i, r, 0)));
    const pos = [], col = [], index = [], a = new THREE.Color(from), b = new THREE.Color(to), c = new THREE.Color(), t3 = new THREE.Vector3(), up = new THREE.Vector3();
    for (let i = 0; i <= rows; i++) {
      const t = i / rows, p = path.getPoint(t), r = Math.max(0.001, size.getPoint(t).y);
      path.getTangent(t, t3); up.set(1, 0, 0).cross(t3).normalize();
      c.copy(a).lerp(b, smooth(0.25, 0.7, t));
      for (let k = 0; k <= sides; k++) {
        const w = k / sides * 6.28319;
        pos.push(p.x + Math.cos(w) * r * flat, p.y + up.y * Math.sin(w) * r, p.z + up.z * Math.sin(w) * r);
        col.push(c.r, c.g, c.b);
        if (i < rows && k < sides) { const o = i * (sides + 1) + k; index.push(o, o + 1, o + sides + 1, o + 1, o + sides + 2, o + sides + 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }
  hardPaint.side = THREE.DoubleSide;
  addMesh(bird, horn([[0, 0.120, -1.39], [0, 0.128, -1.47], [0, 0.112, -1.555], [0, 0.060, -1.612], [0, 0.005, -1.606]], [0.062, 0.058, 0.044, 0.023, 0.002], 0.72, GOLD, 0x2a2024), hardPaint);
  addMesh(bird, horn([[0, 0.078, -1.38], [0, 0.070, -1.46], [0, 0.060, -1.545]], [0.040, 0.030, 0.004], 0.85, GOLD, 0x4a3a30), hardPaint);
  {
    const hard = [], solid = (geometry, color) => hard.push({ geometry, color });
    for (const s of [1, -1]) {
      solid(new THREE.SphereGeometry(0.036, 14, 10).translate(s * 0.103, 0.158, -1.305), GOLD);
      solid(new THREE.SphereGeometry(0.025, 12, 8).translate(s * 0.119, 0.159, -1.318), 0x050404);
      solid(new THREE.SphereGeometry(0.0065, 6, 5).translate(s * 0.136, 0.172, -1.330), 0xffffff);
      // stern brow
      solid(new THREE.SphereGeometry(0.05, 10, 6).scale(0.55, 0.30, 1.35).rotateX(0.22).translate(s * 0.098, 0.197, -1.300), 0xb7a68c);
      solid(new THREE.SphereGeometry(0.008, 6, 5).scale(0.6, 0.7, 1.6).translate(s * 0.040, 0.140, -1.462), DARK);     // nostril
    }
    addMesh(bird, Game.mergeShapes(hard), hardPaint);
  }

  // ---------- legs: tucked in flight, swung down for landing ----------
  const legs = new THREE.Group();
  legs.position.set(0, -0.17, 0.30);
  {
    const list = [];
    for (const s of [1, -1]) {
      list.push({ geometry: new THREE.SphereGeometry(0.085, 12, 9).scale(0.85, 0.85, 1.9).translate(s * 0.11, -0.02, 0.10), color: 0x4a2e20 });
      list.push({ geometry: new THREE.CylinderGeometry(0.018, 0.022, 0.30, 8).rotateX(Math.PI / 2).translate(s * 0.11, -0.03, 0.36), color: GOLD });
      for (const t of [-0.5, 0, 0.5]) {
        list.push({ geometry: new THREE.CylinderGeometry(0.013, 0.016, 0.12, 6).translate(0, 0.06, 0).rotateX(1.62).rotateY(t).translate(s * 0.11, -0.03, 0.50), color: GOLD });
        list.push({ geometry: new THREE.ConeGeometry(0.012, 0.07, 6).translate(0, 0.035, 0).rotateX(1.95).rotateY(t).translate(s * 0.11 + Math.sin(t) * 0.12, -0.035, 0.50 + Math.cos(t) * 0.12), color: DARK });
      }
    }
    addMesh(legs, Game.mergeShapes(list), hardPaint);
  }
  bird.add(legs);

  // ---------- broad rounded tail: twelve long white feathers in a fan, with shorter ones over their roots ----------
  const tail = new THREE.Group();
  tail.position.set(0, 0.045, 0.80);
  {
    const list = [];
    for (let k = -5.5; k <= 5.5; k++) {
      const far = Math.abs(k) / 5.5, f = feather({ length: 1.34 - far * far * 0.20, width: 0.235, root: TAIL, tip: CREAM, bend: 0.35, thick: 0.06, rows: 10, splay: -k });
      list.push(f.rotateZ(-k * 0.02).at(k * 0.012, -far * 0.03 + (Math.floor(k) & 1) * 0.006, 0));
    }
    for (const [row, length] of [[0, 0.62], [1, 0.40]]) for (let k = -3; k <= 3; k++)
      list.push(feather({ length, width: 0.17, root: row ? RUST : PALE, tip: row ? AMBER : CREAM, thick: 0.08, rows: 6, splay: -k * 1.5 }).at(k * 0.022, 0.028 + row * 0.022, -0.05 - row * 0.05));
    for (let k = -2; k <= 2; k++) list.push(feather({ length: 0.42, width: 0.17, root: PALE, tip: CREAM, thick: 0.08, rows: 5, splay: -k * 1.6 }).rotateZ(Math.PI).at(k * 0.03, -0.040, -0.05));
    addMesh(tail, join(list), tailPaint);
  }
  bird.add(tail);

  // ---------- wings: shoulder joint + wrist joint. Built once per side ----------
  // The fleshy arm under the feathers: thick and round in front, thin behind, tapering outwards.
  function arm(length, chord, thick, from, to, taper) {
    const ROWS = 12, AROUND = 14, pos = [], col = [], index = [], a = new THREE.Color(from), b = new THREE.Color(to), c = new THREE.Color();
    for (let i = 0; i <= ROWS; i++) {
      const t = i / ROWS, round = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 6))), k1 = (1 - taper * t) * Math.max(0.02, round);
      c.copy(a).lerp(b, t);
      for (let k = 0; k <= AROUND; k++) {
        const w = k / AROUND * 6.28319, z = -Math.cos(w), y = Math.sin(w) * (0.72 - 0.42 * z);      // fat at the front (-z)
        pos.push(t * length, y * thick * k1 + 0.02 * Math.sin(t * 3.14), z * chord * 0.5 * k1);
        col.push(c.r, c.g, c.b);
        if (i < ROWS && k < AROUND) { const o = i * (AROUND + 1) + k; index.push(o, o + AROUND + 1, o + 1, o + 1, o + AROUND + 1, o + AROUND + 2); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }
  function buildWing() {
    const shoulder = new THREE.Group(), wrist = new THREE.Group(), paintBox = plumage('feather'), skinPaint = plumage('body');
    skinPaint.side = THREE.DoubleSide;
    wrist.position.set(1.05, 0, -0.10);
    addMesh(shoulder, arm(1.30, 0.36, 0.082, RUST, 0x553522, 0.25).translate(-0.14, 0, -0.10), skinPaint);
    addMesh(wrist, arm(0.84, 0.25, 0.056, 0x553522, DEEP, 0.55).translate(-0.10, 0, -0.03), skinPaint);

    const inner = [], outer = [];
    // long flight feathers of the arm
    for (let i = 0; i < 12; i++) {
      const x = i * 0.094, n = (i * 7) % 5 / 5;
      inner.push(feather({ length: 1.14 + n * 0.05 - i * 0.004, width: 0.185, root: 0x4c3122, tip: i % 2 ? 0x241814 : 0x2f1f18, bend: 0.22, thick: 0.055, rows: 10, splay: 0.05 })
        .rotateZ(0.05).rotateY(-0.05 + i * 0.012).at(x, -0.022 + (i % 2) * 0.006, -0.02));
    }
    // three layers of covering feathers on top, shorter and brighter towards the front, and one below
    for (const [row, length, root, tip] of [[0, 0.66, 0x432a1d, 0x6b4730], [1, 0.45, 0x4a2f20, 0x68482f], [2, 0.28, RUST, 0x64442d]]) {
      for (let i = 0; i < 14; i++) {
        inner.push(feather({ length, width: 0.150, root, tip, bend: 0.03, thick: 0.09, rows: 6, under: false })
          .rotateX(-0.05 - row * 0.03).rotateY(((i * 5) % 7 - 3) * 0.02).at(-0.03 + i * 0.083 + row * 0.02, 0.026 + row * 0.022, -0.05 - row * 0.045));
      }
    }
    for (let i = 0; i < 13; i++) inner.push(feather({ length: 0.56, width: 0.155, root: 0x46301f, tip: 0x7a5a3e, thick: 0.10, rows: 4, under: false }).rotateZ(Math.PI).at(-0.02 + i * 0.088, -0.044, -0.06));
    // fingers of the hand: from pointing back to pointing out along the wing. The outer ones spread the most
    for (let i = 0; i < 10; i++) {
      const t = i / 9, length = 1.12 + Math.sin(Math.min(1, t * 1.10) * 1.85) * 0.62;
      outer.push(feather({ length, width: 0.225 - t * 0.02, root: 0x4a3224, tip: DARK, bend: 0.20 + t * 0.44, pointed: true, rows: 14, thick: 0.06, notch: 0.46 * smooth(0.25, 0.6, t), splay: 0.12 + t * 0.88 })
        .rotateZ(0.04 + t * 0.10).rotateY(0.05 + Math.pow(t, 0.9) * 1.26).at(0.02 + t * 0.56, -0.016 + t * 0.020, -0.02 - t * 0.05));
    }
    for (const [row, size, root, tip] of [[0, 0.64, 0x3a261b, 0x573a28], [1, 0.42, 0x452d1f, 0x64452e], [2, 0.26, RUST, 0x6e4a30]]) {
      for (let i = 0; i < 10; i++) {
        const t = i / 9;
        outer.push(feather({ length: size * (1 + t * 0.12), width: 0.135, root, tip, bend: 0.05, thick: 0.13, rows: 5, under: false, splay: (0.12 + t * 0.88) * 0.6 })
          .rotateX(-0.05).rotateY(0.05 + t * 1.18).at(-0.02 + t * 0.56, 0.018 + row * 0.018, -0.03 - t * 0.04 - row * 0.03));
      }
    }
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      outer.push(feather({ length: 0.50, width: 0.14, root: 0x4a3224, tip: 0x6f5038, thick: 0.10, rows: 4, under: false, splay: (0.12 + t * 0.88) * 0.5 }).rotateZ(Math.PI).rotateY(0.05 + t * 1.15).at(t * 0.54, -0.034, -0.04 - t * 0.04));
    }
    // the "thumb": three small stiff feathers at the bend of the wing, that open when braking
    for (let i = 0; i < 3; i++) outer.push(feather({ length: 0.30 - i * 0.05, width: 0.075, root: 0x5a2c1a, tip: DARK, thick: 0.14, rows: 4, splay: 0.5 }).rotateY(1.36).at(0.0 - i * 0.02, 0.060 + i * 0.012, -0.125));
    addMesh(shoulder, join(inner), paintBox);
    addMesh(wrist, join(outer), paintBox);
    shoulder.add(wrist);
    return { shoulder, wrist, splay: paintBox.userData.splay };
  }
  const right = buildWing(), left = buildWing();
  for (const [w, side] of [[right, 1], [left, -1]]) {
    const mirror = new THREE.Group();
    mirror.scale.x = side;
    w.shoulder.position.set(0.17, 0.10, -0.32);
    mirror.add(w.shoulder);
    bird.add(mirror);
  }
  const SIZE = Game.config.birdSize;
  bird.scale.setScalar(SIZE);
  scene.add(bird);

  // ---------- animation: every joint hangs on its own spring, so nothing ever snaps ----------
  const { Spring, damp } = Game;
  const wing = () => ({
    lift: new Spring(0.15, 17, 0.8), sweep: new Spring(0, 11, 0.85), twist: new Spring(0, 14, 0.8),      // shoulder
    bend: new Spring(-0.1, 14, 0.62), fold: new Spring(0, 11, 0.8), cup: new Spring(0, 12, 0.7),        // wrist: a little looser, so it trails
    splay: new Spring(0, 10, 0.6),                                                                     // fingers
  });
  const wings = [[right, 1, wing()], [left, -1, wing()]];
  const tailUp = new Spring(0, 11, 0.65), tailTurn = new Spring(0, 10, 0.7), tailTilt = new Spring(0, 9, 0.65), tailFan = new Spring(0.05, 10, 0.65);
  const legsDown = new Spring(0, 7, 0.8), bob = new Spring(0, 12, 0.8);
  let spin = 0, spinning = 0; const visual = new THREE.Quaternion(), AXIS = new THREE.Vector3(0, 0, -1);
  let clock = 0, sunWait = 0, sunNow = 1, power = 0, stiff = 1;

  return {
    object: bird,
    // where a wing tip is right now, in the world: 0 = right, 1 = left
    tip(k, out) { const w = k ? left : right; w.wrist.updateWorldMatrix(true, false); return out.set(1.62 - 0.35 * Math.max(0, w.splay.value), 0.02, 0.30).applyMatrix4(w.wrist.matrixWorld); },
    update(dt, f, input) {
      clock += dt;
      const fold = f.tuck, rest = f.resting;
      // Wing beats: strong ones when you flap, and a few easy ones now and then to hold the cruise speed.
      const spell = smooth(-0.25, 0.35, Math.sin(clock * 0.9) + Math.sin(clock * 0.37 + 1) * 0.7 + (f.work - 0.3) * 3.5);
      const wantPower = Math.max(f.flap, Math.min(0.75, f.work * 1.5) * spell * (1 - f.flare)) * (1 - rest * 0.9);
      power = damp(power, wantPower, 5, dt);
      // the downstroke is quicker than the upstroke
      const phase = f.flapPhase + 0.42 * Math.cos(f.flapPhase);
      const up = Math.sin(phase), rising = Math.max(0, Math.cos(phase)), falling = Math.max(0, -Math.cos(phase));
      const slow = f.slow * (1 - rest) * (1 - fold), fast = f.fast * (1 - f.flare), snap = f.snap * f.snap, dive = f.dive;
      const spread = Math.min(1.25, Math.max(f.flare, f.stalled * 0.7, snap * 1.25) * (1 - rest) + slow * 0.22);
      const beat = 0.66 + 0.34 * slow - 0.40 * fast * (1 - f.flap * 0.6);      // deep strokes when slow, small crisp ones when fast
      const breathe = Math.sin(clock * 1.3) * 0.022 + Math.sin(clock * 2.9) * 0.011;
      const pull = THREE.MathUtils.clamp((f.load - 1) * 0.07, -0.12, 0.17);        // wings bend up when pulling hard

      for (const [w, side, s] of wings) {
        // Turning: the inner wing dips and draws in, the outer one reaches up and out.
        const hard = smooth(0.6, 1, Math.max(Math.abs(input.roll), Math.abs(input.yaw) * 0.9));
        const roll = THREE.MathUtils.clamp((f.rollRate * 0.28 + input.roll * 0.35 + input.yaw * 0.30) * (1 + 0.75 * hard), -1.7, 1.7) * side;
        const busy = fast * Math.sin(clock * 5.3 + side) * Math.sin(clock * 2.1) * 0.05;      // tiny corrections at speed
        const inner = Math.max(0, roll), outer = Math.max(0, -roll);
        const lean = THREE.MathUtils.clamp(f.bank, -1.2, 1.2) * side * smooth(0, 0.4, f.up.y);
        w.shoulder.rotation.set(
          s.twist.to(spread * 0.42 + dive * 0.10 - power * Math.cos(phase) * 0.24 - roll * 0.13, dt),
          s.sweep.to(fold * 0.55 + dive * 0.62 + fast * 0.30 + inner * 0.20 - outer * 0.06 - spread * 0.16 + power * rising * 0.10 + rest * 1.20, dt),
          s.lift.to(0.14 + breathe + pull - inner * 0.24 + outer * 0.17 - lean * 0.05 + spread * 0.24
            + power * (up * beat + 0.06) - fold * 0.10 - dive * 0.12 - rest * 0.22 + busy + slow * 0.10, dt)
        );
        // Upstroke: the hand folds in and hangs down. Downstroke: it opens flat and pushes.
        w.wrist.rotation.set(
          s.cup.to(power * falling * 0.16 - spread * 0.12, dt),
          s.fold.to(-fold * 1.50 - dive * 0.98 - fast * 0.55 - power * rising * 0.62 - inner * 0.30 + spread * 0.10 - rest * 2.75, dt),
          s.bend.to(-0.10 + breathe * 1.5 + pull * 1.3 - power * rising * (0.50 + 0.25 * slow) + power * falling * (0.22 + 0.20 * fast) - inner * 0.12 + outer * 0.10 + spread * 0.10, dt)
        );
        // fingers: spread wide to brake and on the high wing of a turn, close up in a dive
        w.splay.value = s.splay.to(spread * 0.34 + Math.min(1, Math.abs(f.bank)) * 0.10 + outer * 0.34 - inner * 0.08 - dive * 0.12 + Math.max(0, pull) * 0.6 + power * falling * 0.10 - fold * 0.42 - rest * 0.30, dt);
      }
      // the finger feathers bend with the force on them: up when they push air, down when lifted
      stiff = damp(stiff, THREE.MathUtils.clamp(0.13 * f.load + power * (falling * 0.42 - rising * 0.26) + spread * 0.12, -0.25, 0.55) * (1 - fold * 0.8) * (1 - rest), 16, dt);
      flex.value = stiff;
      flutter.value = damp(flutter.value, smooth(38, 95, f.speed) * (1 - fold * 0.5) + spread * 0.8, 8, dt);

      // tail: fans out to brake, tips up and down with pitch, twists and swings to steer
      const fan = tailFan.to(0.050 + spread * 0.115 + Math.min(1, Math.abs(f.rollRate) * 0.4 + Math.abs(input.pitch) * 0.6) * 0.030 + slow * 0.055 - fold * 0.032 - dive * 0.016 - fast * 0.014 - rest * 0.02, dt);
      tailPaint.userData.splay.value = fan;
      tail.rotation.set(
        tailUp.to(spread * 0.52 - input.pitch * 0.20 - f.pitchRate * 0.08 + power * up * 0.05, dt),
        tailTurn.to(input.yaw * 0.34 + input.roll * 0.16 * smooth(0.7, 1, Math.abs(input.roll)), dt),
        tailTilt.to(-input.yaw * 0.50 - input.roll * 0.34 - f.rollRate * 0.09, dt)
      );
      const landing = Math.max(rest, spread * (1 - smooth(6, 26, f.clearance)) * smooth(40, 20, f.speed));
      legs.rotation.x = legsDown.to(landing * 1.35, dt);

      // Steep dives turn like a corkscrew. Only the drawn bird spins; the flight itself stays steady.
      spinning = damp(spinning, smooth(0.45, 0.95, dive) * 6.4, dive > 0.4 ? 1.8 : 7, dt);
      if (spinning > 1) spin += spinning * dt; else { const home = Math.round(spin / 6.28318) * 6.28318; spin = damp(spin, home, 6, dt); if (Math.abs(spin - home) < 0.001) spin = 0; }
      const s2 = f.shake > 0 ? Math.sin(f.shake * Math.PI) : 0, shiver = s2 * Math.sin(clock * 47) * 0.62;
      ruffle.value = s2; wetness.value = damp(wetness.value, f.soaked, 9, dt);
      if (s2) { tail.rotation.z -= shiver * 1.1; tail.rotation.y += shiver * 0.4; }
      bird.quaternion.copy(f.quaternion).multiply(visual.setFromAxisAngle(AXIS, spin + shiver));
      bird.position.copy(f.position).addScaledVector(f.up, (bob.to(power * up * -0.17, dt) - rest * 0.55) * SIZE);

      // fly behind a mountain or into a cave and the bird falls into shadow
      if ((sunWait -= dt) <= 0 || dt === 0) {
        sunWait = 0.1;
        sunNow = Game.sunAt(f.position.x, f.position.z, f.position.y) * (1 - f.squeeze * 0.9);
        if (dt === 0) sunlight.value = sunNow;
      }
      sunlight.value = damp(sunlight.value, sunNow, 4, dt);
      shade.value = 1 - f.squeeze * 0.55;
      shared.gust.value.set(f.position.x, f.position.y, f.position.z, Math.min(1, f.speed / 30));
    },
  };
};
