// Ground cover: grass, wild flowers, bushes and stones around the bird, so the land has real depth when you fly low.
// It is soft: the bird brushes through it. Every plant has a fixed spot. Each belongs to a square of a grid that wraps
// around, so when the bird moves only the squares that come into range are planted anew.
Game.createMeadow = (scene) => {
  const { smooth, noise } = Game, focusU = { value: new THREE.Vector2() };
  const hash = (i, j, k) => { let h = (Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  // ---------- shapes ----------
  function tuft() {      // a clump of bent blades about 2.4 m wide
    const pos = [], up = [], index = [];
    for (let b = 0; b < 64; b++) {
      const a = b * 2.4, r = 1.45 * Math.sqrt((b + 0.5) / 64) + 0.25 * hash(b, 2, 1), x = Math.cos(a) * r, z = Math.sin(a) * r, turn = hash(b, 3, 1) * 6.28, wide = 0.018 + 0.020 * hash(b, 5, 1), tall = 0.24 + 0.62 * Math.pow(hash(b, 7, 1), 1.8), lean = 0.10 + 0.40 * hash(b, 9, 1), o = pos.length / 3;
      const cx = Math.cos(turn), cz = Math.sin(turn), tone = hash(b, 11, 1);
      pos.push(x - cx * wide, 0, z - cz * wide, x + cx * wide, 0, z + cz * wide, x - cz * lean, tall, z + cx * lean); up.push(0, tone, 0, tone, 1, tone);
      index.push(o, o + 1, o + 2);
    }
    return { pos, up, index };
  }
  function bush() {      // many small leaves on the surface of a few round lumps
    const pos = [], up = [], index = [];
    for (let n = 0; n < 150; n++) {
      const lump = n % 4, cx = [0, 0.55, -0.5, 0.1][lump], cz = [0, 0.2, 0.3, -0.6][lump], R = [0.75, 0.5, 0.55, 0.5][lump], y = hash(n, 1, 2) * 1.15 - 0.15, a = n * 2.39996, q = Math.sqrt(Math.max(0, 1 - y * y));
      const px = cx + Math.cos(a) * q * R, py = 0.32 + y * R, pz = cz + Math.sin(a) * q * R, s = 0.13 + 0.10 * hash(n, 2, 2), t = hash(n, 4, 2) * 6.28, o = pos.length / 3;
      const ux = Math.cos(t) * s, uz = Math.sin(t) * s, vy = s * 0.8;
      pos.push(px - ux, py - vy * 0.3, pz - uz, px + uz * 0.6, py, pz - ux * 0.6, px + ux, py + vy, pz + uz, px - uz * 0.6, py + vy * 0.3, pz + ux * 0.6);
      for (let k = 0; k < 4; k++) up.push(smooth(0.0, 1.15, py), hash(n, 6, 2));
      index.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    return { pos, up, index };
  }
  function stone() {
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, pos = [], up = [], index = [];
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k), m = 0.85 + 0.35 * noise(x * 1.3 + 7, y * 1.6 + z * 1.2);
      pos.push(x * m, Math.min(0.6, y * m * 0.75) + 0.12, z * m); up.push(y * 0.5 + 0.5, 0.5); index.push(k);
    }
    return { pos, up, index };
  }

  // ---------- one kind of ground cover ----------
  function layer({ shape, N, cell, place, kind }) {
    const g = new THREE.InstancedBufferGeometry(), list = () => new THREE.InstancedBufferAttribute(new Float32Array(N * N * 4), 4), spot = list(), look = list(), tint = list(), sent = [list(), list(), list()];      // everything planted, and the part that is in view
    g.setAttribute('position', new THREE.Float32BufferAttribute(shape.pos, 3)); g.setAttribute('up', new THREE.Float32BufferAttribute(shape.up, 2)); g.setIndex(shape.index);
    g.setAttribute('spot', sent[0]); g.setAttribute('look', sent[1]); g.setAttribute('tint', sent[2]);
    for (const a of sent) a.setUsage(THREE.DynamicDrawUsage); g.instanceCount = 0;
    const reach = N * cell / 2, mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...Game.air, gust: Game.shared.gust, fogFar: Game.shared.fogFar, focus: focusU },
      vertexShader: `
        attribute vec2 up; attribute vec4 spot, look, tint;      // spot: place, size (0 = nothing here). look: slope of the ground, turn, sun. tint: colour, flowers
        uniform sampler2D tValue; uniform float time; uniform vec4 gust; uniform vec2 focus;
        varying vec3 vC, vP; varying float vUp, vSun;
        void main() {
          float away = max(max(abs(spot.x - focus.x), abs(spot.z - focus.y)), (cameraPosition.y - spot.y) * 0.9);
          float size = spot.w * (1.0 - smoothstep(${(reach * 0.62).toFixed(1)}, ${(reach * 0.96).toFixed(1)}, away));
          if (size < 0.03) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float c = cos(look.z), s = sin(look.z);
          vec3 q = position * size; q.xz = mat2(c, s, -s, c) * q.xz;
          vec3 p = spot.xyz + q; p.y += dot(look.xy, q.xz);
          ${kind === 'stone' ? '' : `
          float bend = up.x * up.x * size;
          p.xz += bend * ${kind === 'bush' ? '0.05' : '0.20'} * vec2(sin(time * 1.7 + spot.x * 0.13 + spot.z * 0.09) + 0.5 * sin(time * 4.1 + spot.x), cos(time * 1.4 + spot.z * 0.15));
          vec3 d = p - gust.xyz; float near = exp(-dot(d, d) * 0.06) * gust.w;      // pressed down as the bird rushes over
          p.xz += normalize(d.xz + 0.001) * near * bend * 0.8; p.y -= near * bend * 0.35;`}
          vUp = up.x; vSun = look.w; vP = p;
          vC = tint.rgb * (0.80 + 0.40 * up.y);
          ${kind === 'stone' ? '' : `
          // the colour of the ground right here (the same recipe as in terrain.js), so plants belong to their meadow
          float dry = smoothstep(0.30, 0.72, textureLod(tValue, spot.xz * 0.00061, 0.0).r * 0.5 + textureLod(tValue, mat2(0.80, 0.60, -0.60, 0.80) * spot.xz * 0.0047, 0.0).r * 0.5 + spot.y * 0.0006);
          vec3 here = mix(vec3(0.062, 0.100, 0.022), vec3(0.265, 0.200, 0.062), dry);
          vC = mix(vC, here * (0.85 + 0.35 * up.y), ${kind === 'grass' ? '0.85' : 'tint.r > tint.g * 1.5 ? 0.0 : 0.45'});`}
          ${kind === 'grass' ? `vC *= mix(0.80, 1.22, up.x);
          if (up.y > 0.80 && tint.a > 0.0) vC = mix(vC, tint.a < 1.5 ? vec3(0.85, 0.82, 0.74) : tint.a < 2.5 ? vec3(0.86, 0.52, 0.07) : vec3(0.38, 0.20, 0.62), smoothstep(0.55, 0.9, up.x));` : kind === 'bush' ? 'vC *= 0.35 + 0.95 * up.x;' : 'vC *= 0.55 + 0.6 * up.x;'}
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        varying vec3 vC, vP; varying float vUp, vSun; uniform float fogFar;
        ${Game.glsl.sky} ${Game.glsl.textures}
        void main() {
          vec3 ray = vP - cameraPosition, V = normalize(ray);
          ${kind === 'stone' ? 'vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (dot(n, V) > 0.0) n = -n; float sun = max(dot(n, LIGHT), 0.0); vec3 c = vC * (0.75 + 0.5 * texture2D(tValue, vP.xz * 0.4 + vP.y * 0.3).r);'
            : 'float sun = 0.30 + 0.45 * max(LIGHT.y, 0.0) + 0.75 * pow(max(dot(V, LIGHT), 0.0), 3.0) * vUp; vec3 c = vC;'}
          c *= skyLight * (0.40 + 0.35 * vUp) + lamp * 3.0 * sun * vSun * cloudShade(vP.xz);
          gl_FragColor = vec4(applyAir(c, ray, cameraPosition.y, fogFar), 1.0);
        }`,
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 0; scene.add(mesh);
    const have = new Int32Array(N * N * 2).fill(0x7fffffff), out = { size: 0 };
    let row = 0;
    return {
      mesh,
      // plant what is missing, a number of rows per frame
      update(x, z, rows, sunNow) {
        const ci = Math.floor(x / cell), cj = Math.floor(z / cell), H = N >> 1; let changed = false, planted = 0;
        for (let n = 0; n < rows; n++) {
          const j = cj - H + row; row = (row + 1) % N;
          for (let i = ci - H; i < ci - H + N; i++) {
            const k = (((j % N) + N) % N) * N + ((i % N) + N) % N;
            if (have[k * 2] === i && have[k * 2 + 1] === j) continue;
            have[k * 2] = i; have[k * 2 + 1] = j; changed = true; planted++;
            const px = (i + hash(i, j, 1)) * cell, pz = (j + hash(i, j, 2)) * cell, h = Game.heightAt(px, pz);
            out.size = 0;
            if (h > 0.7 && h < 330 && Game.cityEdge(px, pz) > 6 && !(Game.roadAt && Game.roadAt(px, pz) < 6)) {
              const gx = (Game.heightAt(px + 1.5, pz) - h) / 1.5, gz = (Game.heightAt(px, pz + 1.5) - h) / 1.5, slope = 1 - 1 / Math.hypot(gx, 1, gz);
              place(out, px, pz, h, slope, i, j);
              if (out.size) { spot.setXYZW(k, px, h - 0.04, pz, out.size); look.setXYZW(k, gx, gz, hash(i, j, 3) * 6.28, sunNow); tint.setXYZW(k, out.r, out.g, out.b, out.flower || 0); }
            }
            if (!out.size) spot.setW(k, 0);
          }
          if (planted > 260 && rows < N) break;
        }
        return changed;
      },
      // pick out the plants in front of the camera
      pack(camera, x, z) {
        const S = spot.array, from = [S, look.array, tint.array], to = sent.map((a) => a.array), far = reach * 0.96; let n = 0;
        const e = camera ? camera.matrixWorld.elements : null, px = e ? e[12] : x, py = e ? e[13] : 0, pz = e ? e[14] : z, dx = e ? -e[8] : 0, dy = e ? -e[9] : 0, dz = e ? -e[10] : 0;
        const spread = camera ? Math.cos(Math.min(1.45, Math.atan(Math.tan(camera.fov * 0.00873) * Math.hypot(1, camera.aspect)) + 0.05)) : 0;
        for (let o = 0; o < S.length; o += 4) {
          if (S[o + 3] === 0 || Math.abs(S[o] - x) > far || Math.abs(S[o + 2] - z) > far) continue;
          if (e) { const a = S[o] - px, b = S[o + 1] - py, c = S[o + 2] - pz; if (a * dx + b * dy + c * dz < Math.sqrt(a * a + b * b + c * c) * spread - 4) continue; }
          for (let k = 0; k < 3; k++) { const A = from[k], B = to[k]; B[n] = A[o]; B[n + 1] = A[o + 1]; B[n + 2] = A[o + 2]; B[n + 3] = A[o + 3]; }
          n += 4;
        }
        g.instanceCount = n / 4; mesh.visible = n > 0;
        if (n) for (const a of sent) { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; }
      },
      N, reach,
    };
  }

  const bare = (x, z) => Game.isBuilt(x, z) || (Game.rockAt(x, Game.heightAt(x, z) + 0.5, z) < 0.6);
  // the same dry / fresh pattern as the ground itself, more or less
  const dryness = (x, z, h) => smooth(0.25, 0.8, 0.5 + 0.55 * noise(x * 0.0021 + 5, z * 0.0021) + 0.25 * noise(x * 0.011, z * 0.011 + 9) + h * 0.0006);
  const layers = [
    layer({ kind: 'grass', shape: tuft(), N: 80, cell: 2.2, place(o, x, z, h, slope, i, j) {
      if (slope > 0.20 || h > 250 || h < 1.0) return;
      const forest = Game.forestAt(x, z, h, slope), patch = noise(x * 0.019 + 3, z * 0.019 - 8) * 0.6 + noise(x * 0.07, z * 0.07) * 0.4;
      if (hash(i, j, 4) > 0.95 + patch - forest * 0.55 || bare(x, z)) return;
      const d = dryness(x, z, h), v = 0.8 + 0.4 * hash(i, j, 5);
      o.size = (0.42 + 0.42 * hash(i, j, 6) + 0.30 * patch) * (1 - 0.35 * forest);
      o.r = (0.075 + 0.205 * d) * v; o.g = (0.130 + 0.075 * d) * v; o.b = (0.026 + 0.034 * d) * v;
      const bloom = noise(x * 0.012 - 40, z * 0.012 + 12); o.flower = bloom > 0.10 && forest < 0.3 && hash(i, j, 7) < 0.75 ? 1 + Math.floor((noise(x * 0.006, z * 0.006 + 80) * 0.9 + 0.5) * 2.99) : 0;
      o.flower = Math.max(0, Math.min(3, o.flower));
    } }),
    layer({ kind: 'bush', shape: bush(), N: 44, cell: 9, place(o, x, z, h, slope, i, j) {
      if (slope > 0.26 || h > 270) return;
      const forest = Game.forestAt(x, z, h, slope), edge = 1 - Math.abs(forest - 0.35) * 1.6, patch = noise(x * 0.013 + 60, z * 0.013);
      if (hash(i, j, 14) > 0.13 + 0.38 * Math.max(0, edge) * (patch + 0.6) + 0.35 * smooth(6, 1.5, h) || bare(x, z)) return;
      const autumn = hash(i, j, 15), v = 0.75 + 0.5 * hash(i, j, 16);
      o.size = 0.8 + 1.3 * hash(i, j, 17) ** 2; o.flower = 0;
      if (autumn > 0.86) { o.r = 0.30 * v; o.g = 0.105 * v; o.b = 0.03 * v; } else { const d = dryness(x, z, h); o.r = (0.055 + 0.10 * d) * v; o.g = (0.095 + 0.045 * d) * v; o.b = 0.028 * v; }
    } }),
    layer({ kind: 'stone', shape: stone(), N: 40, cell: 10.5, place(o, x, z, h, slope, i, j) {
      const rocky = smooth(0.08, 0.26, slope) + smooth(150, 260, h) + smooth(3.2, 1.0, h) * 0.8 + smooth(0.15, 0.4, noise(x * 0.009 - 21, z * 0.009 + 6)) * 0.5;
      if (slope > 0.38 || hash(i, j, 24) > 0.05 + 0.42 * rocky || bare(x, z)) return;
      const v = 0.8 + 0.5 * hash(i, j, 25);
      o.size = 0.22 + 1.0 * hash(i, j, 26) ** 3; o.flower = 0; o.r = 0.235 * v; o.g = 0.210 * v; o.b = 0.180 * v;
    } }),
  ];
  return {
    layers, meshes: layers.map((l) => l.mesh),
    update(f, everything) {
      const p = f.position; focusU.value.set(p.x, p.z);
      const low = f.clearance < 190;      // from high up nobody can see it
      if (!low && !everything) { for (const l of layers) l.mesh.visible = false; return; }
      const sunNow = Game.sunAt(p.x, p.z, p.y);
      layers.forEach((l, n) => { l.update(p.x, p.z, everything ? l.N : n ? 3 : 7, sunNow); if (f.clearance > l.reach && !everything) l.mesh.visible = false; else l.pack(Game.camera, p.x, p.z); });
    },
  };
};
