// Living rivers: which way the water runs, where it races through gorges as white water, and the boulders in it.
// The colour and foam are painted by water.js, which gets the current from Game.currentAt (one value per ground point).
(() => {
  const { noise, smooth } = Game, CELL = 11;
  // 0 = calm water, 1 = wild rapids. Rapids lie where the valley is narrow (the same noise shapes it in terrain.js)
  Game.rapidAt = (x, z) => smooth(0.16, -0.14, Game.riverOpen(x, z)) * smooth(-0.30, 0.02, noise(x * 0.0031 + 200, z * 0.0031 - 90));
  // out = [direction x, direction z, wildness]; the direction is zero away from rivers
  Game.currentAt = (x, z, out) => {
    out[0] = out[1] = out[2] = 0;
    const d = Game.riverAt(x, z), w = Game.riverWidth(x, z);
    if (Math.abs(d) > w + 9 || Game.cityEdge(x, z) < 300) return out;
    let gx = Game.riverAt(x + 4, z) - d, gz = Game.riverAt(x, z + 4) - d;
    const l = Math.hypot(gx, gz) || 1; gx /= l; gz /= l;
    // a lake also hides old river lines: only count water with a bank on both sides
    const a = Game.baseHeight(x + gx * (w + 12 - d), z + gz * (w + 12 - d)), b = Game.baseHeight(x - gx * (w + 12 + d), z - gz * (w + 12 + d));
    if (a < 0.2 || b < 0.2) return out;
    const inside = 1 - smooth(w * 0.75, w + 8, Math.abs(d));
    out[0] = -gz * (0.35 + 0.65 * inside); out[1] = gx * (0.35 + 0.65 * inside); out[2] = Game.rapidAt(x, z);
    return out;
  };

  // One possible boulder per little square, always the same one. Solid for the bird too.
  const stones = new Map(), flow = [0, 0, 0];
  function stoneAt(i, j) {
    const key = i * 1048576 + j;
    let s = stones.get(key);
    if (s !== undefined) return s;
    if (stones.size > 9000) stones.clear();
    let h = (Math.imul(i, 374761393) ^ Math.imul(j, 668265263)) >>> 0;
    const random = () => { h = (h + 0x6d2b79f5) >>> 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    random(); s = null;
    const x = (i + 0.2 + random() * 0.6) * CELL, z = (j + 0.2 + random() * 0.6) * CELL, much = random();
    const d = Math.abs(Game.riverAt(x, z));
    if (d < 34 && much < 0.62) {
      const w = Game.riverWidth(x, z);
      if (d < w + 3) {
        Game.currentAt(x, z, flow);
        if (flow[2] > 0.35) {
          const side = smooth(w * 0.25, w, d), r = (0.7 + random() * 1.5) * (0.75 + 0.7 * side);      // the biggest lie near the banks
          s = { x, z, y: Math.max(-0.35, Game.baseHeight(x, z)) + r * 0.12, r, turn: random() * 6.28, tall: 0.62 + random() * 0.3, long: 1 + random() * 0.5, dx: flow[0], dz: flow[1] };
        }
      }
    }
    stones.set(key, s);
    return s;
  }
  Game.boulderAt = (x, y, z) => {
    if (y > 9 || Math.abs(Game.riverAt(x, z)) > 46) return 1000;
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    let best = 1000;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const s = stoneAt(i + a, j + b);
      if (s) best = Math.min(best, Math.hypot(x - s.x, (y - s.y) / s.tall, z - s.z) * Math.min(1, s.tall + 0.1) - s.r);
    }
    return best;
  };

  Game.createRivers = (scene) => {
    const MOST = 420, REACH = 420, shape = new THREE.IcosahedronGeometry(1, 3), p = shape.attributes.position;
    // knock flat faces and dents into a ball
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k), m = 0.93 + 0.16 * noise(x * 1.7 + 4, y * 1.7 + z * 1.3) + 0.07 * noise(x * 4.1 + z * 3, y * 4.3);
      p.setXYZ(k, x * m, Math.min(y * m, 0.86), z * m);
    }
    shape.computeVertexNormals();
    const rock = new THREE.MeshLambertMaterial({ color: 0xffffff });
    rock.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vS;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
      Game.withSunlight(s);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vS;\n${Game.glsl.textures}`)
        .replace('#include <color_fragment>', `
          vec4 a = texture2D(tValue, vS.xz * 0.11 + vS.y * 0.09), b = texture2D(tValue, vS.zy * 0.33 + vS.x * 0.21);
          vec3 stone = mix(vec3(0.13, 0.125, 0.12), vec3(0.36, 0.33, 0.29), a.r * 0.6 + b.r * 0.4) * (1.0 - 0.4 * smoothstep(0.7, 0.95, b.g));
          stone = mix(stone, vec3(0.07, 0.10, 0.03), smoothstep(0.55, 0.75, a.b) * smoothstep(0.7, 1.6, vS.y) * 0.7);      // moss on top
          stone *= mix(0.34, 1.0, smoothstep(0.15, 0.95, vS.y + (a.r - 0.5) * 0.7));                                       // wet below
          diffuseColor.rgb = stone; sunlight = cloudShade(vS.xz);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${Game.rimLight(0.7)}`);
    };
    const mesh = new THREE.InstancedMesh(shape, rock, MOST);
    // white collar and tail of foam round every stone
    const ringShape = new THREE.PlaneGeometry(2, 2, 1, 1).rotateX(-Math.PI / 2);
    const foam = new THREE.InstancedMesh(ringShape, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, uniforms: { ...Game.air, fogFar: Game.shared.fogFar },
      vertexShader: 'varying vec2 vQ; varying vec3 vP; void main() { vQ = position.xz; vec4 p = instanceMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec2 vQ; varying vec3 vP; uniform float fogFar; ${Game.glsl.sky} ${Game.glsl.textures}
        void main() {
          vec2 q = vec2(vQ.x, vQ.y * 2.6 + 1.5);                       // z = downstream; the stone sits near the upstream end
          float r = length(vec2(q.x * 2.0, q.y)), tail = smoothstep(0.2, 0.9, q.y) * (1.0 - smoothstep(1.4, 4.0, q.y)) * (1.0 - smoothstep(0.25, 0.75, abs(q.x)));
          float n = texture2D(tValue, vec2(vQ.x * 0.35, vQ.y * 0.22 - time * 0.28) + vP.xz * 0.002).r * 0.55 + texture2D(tValue, vec2(vQ.x * 0.8, vQ.y * 0.5 - time * 0.55)).b * 0.45;
          float a = max(1.0 - smoothstep(0.9, 1.5, r), tail * 0.85);
          a = smoothstep(0.62, 0.95, n + a * 0.52) * min(1.0, a * 2.0);
          if (a < 0.01) discard;
          gl_FragColor = vec4(applyAir(skyLight * 0.62 + lamp * 0.78 * cloudShade(vP.xz), vP - cameraPosition, cameraPosition.y, fogFar), a * 0.92);
        }`,
    }), MOST);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = foam.frustumCulled = false; foam.renderOrder = 5;
    mesh.count = foam.count = 0;
    scene.add(mesh, foam);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
    let work = null, near = 1e9; const shown = [];
    // look over the squares around the bird a few rows at a time
    function* scan(fx, fz) {
      const list = [], R = Math.ceil(REACH / CELL), ci = Math.floor(fx / CELL), cj = Math.floor(fz / CELL);
      for (let j = -R; j <= R; j++) {
        for (let i = -R; i <= R; i++) {
          if (i * i + j * j > R * R) continue;
          const s = stoneAt(ci + i, cj + j);
          if (s && list.length < MOST) list.push(s);
        }
        if (j % 2) yield;
      }
      shown.length = 0;
      list.forEach((s, n) => {
        shown.push(s);
        q.setFromAxisAngle(UP, s.turn);
        mesh.setMatrixAt(n, m.compose(at.set(s.x, s.y, s.z), q, size.set(s.r * s.long, s.r * s.tall * 1.12, s.r)));
        q.setFromAxisAngle(UP, Math.atan2(s.dx, s.dz));
        foam.setMatrixAt(n, m.compose(at.set(s.x + s.dx * s.r * 1.7, 0.06, s.z + s.dz * s.r * 1.7), q, size.set(s.r * 2.4, 1, s.r * 3.6)));
      });
      mesh.count = foam.count = list.length;
      mesh.instanceMatrix.needsUpdate = foam.instanceMatrix.needsUpdate = true;
    }
    return {
      mesh, foam,
      get count() { return mesh.count; },
      // metres to the closest rushing water, for the sound (rapids are quieter than a waterfall)
      distance(v) { near = 1e9; for (const s of shown) near = Math.min(near, (s.x - v.x) ** 2 + (s.z - v.z) ** 2); return Math.hypot(Math.sqrt(near), v.y) * 1.7 + 22; },
      update(focus, everything) {
        if (!work) work = scan(focus.x, focus.z);
        if (everything) { while (!work.next().done); work = null; return; }
        if (work.next().done) work = null;
      },
    };
  };
})();
