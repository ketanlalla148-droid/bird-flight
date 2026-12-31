// The finishing touches on every picture: 3D clouds, glow, sunbeams, and film-like colour.
Game.createPost = (renderer, scene, camera, water) => {
  const { shared } = Game;
  const cfg = Game.config.graphics;

  // ---------- a full-screen painter ----------
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)));
  quad.frustumCulled = false;
  const pass = (uniforms, fragmentShader, extra) => new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, ...extra,
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'varying vec2 vUv;\n' + fragmentShader,
  });
  function draw(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quad, flat);
  }
  const target = (extra) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...extra });

  const main = target({ depthBuffer: true, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
  const cloudTarget = target(), cloudRaw = target(), rayTargets = [target(), target()];
  const glow = Array.from({ length: 6 }, () => target());
  const texel = () => ({ value: new THREE.Vector2() });

  // ---------- clouds: real volumes you can fly through ----------
  function puffTexture() {
    const N = 48, data = new Uint16Array(N * N * N);
    let seed = 99;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // distance to scattered points gives round, cauliflower-like lumps
    const lumps = (n) => {
      const pts = Array.from({ length: n * n * n }, () => [random(), random(), random()]);
      return (x, y, z) => {
        x *= n; y *= n; z *= n;
        const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
        let best = 9;
        for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
          const p = pts[((k + c + n) % n) * n * n + ((j + b + n) % n) * n + (i + a + n) % n];
          const dx = i + a + p[0] - x, dy = j + b + p[1] - y, dz = k + c + p[2] - z;
          best = Math.min(best, dx * dx + dy * dy + dz * dz);
        }
        return 1 - Math.min(1, Math.sqrt(best));
      };
    };
    const a = lumps(4), b = lumps(9), c = lumps(17);
    for (let k = 0, o = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++, o++) {
      const x = i / N, y = j / N, z = k / N;
      data[o] = THREE.DataUtils.toHalfFloat(a(x, y, z) * 0.58 + b(x, y, z) * 0.28 + c(x, y, z) * 0.14);
    }
    const t = new THREE.Data3DTexture(data, N, N, N);
    t.format = THREE.RedFormat;
    t.type = THREE.HalfFloatType;
    t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.unpackAlignment = 2;
    t.needsUpdate = true;
    return t;
  }
  const { cloudBase, cloudTop } = Game.config.world;
  const clouds = pass({
    tDepth: { value: main.depthTexture }, tPuff: { value: puffTexture() },
    ...Game.air, tCloudMap: shared.tCloudMap, fogFar: shared.fogFar,
    toWorld: { value: new THREE.Matrix4() }, eye: shared.eye, steps: { value: 30 },
  }, `
    precision highp sampler3D;
    uniform sampler2D tDepth, tCloudMap;
    uniform sampler3D tPuff;
    uniform mat4 toWorld;
    uniform vec3 eye;
    uniform float fogFar, steps;
    uniform vec3 cloudLit, cloudDark;
    ${Game.glsl.sky}
    ${Game.glsl.textures}
    const float BASE = ${cloudBase.toFixed(1)}, TOP = ${cloudTop.toFixed(1)};
    float density(vec3 p, float cheap) {
      float y = (p.y - BASE) / (TOP - BASE);
      if (y < 0.0 || y > 1.0) return 0.0;
      vec2 q = p.xz + time * vec2(5.0, 2.5);
      float where = texture2D(tCloudMap, q * 0.000155).r * 0.62 + texture2D(tCloudMap, q * 0.00062 + 0.3).r * 0.38;
      float heap = smoothstep(0.52, 0.80, where);                 // big heaps with clear sky between
      // flat underneath, domed on top: the thicker the heap, the higher it towers
      float shape = min(heap * 2.4, 0.30 + heap * 0.95) - y * (1.05 - 0.25 * heap) - 0.34 * (1.0 - smoothstep(0.0, 0.07, y));
      if (heap < 0.01 || shape < 0.02) return 0.0;
      vec3 r = vec3(q.x, p.y * 1.25, q.y);
      float puff = texture(tPuff, r * 0.0016 + texture2D(tCloudMap, q * 0.0005).r * 0.12).r;
      if (cheap < 0.5) puff = puff * 0.54 + texture(tPuff, r * 0.0062 + 0.4).r * 0.29 + texture(tPuff, r * 0.0193 + vec3(0.0, time * 0.004, 0.0)).r * 0.17;
      return smoothstep(0.0, 0.13, shape - (1.0 - puff) * 0.86 + 0.05);
    }
    void main() {
      vec4 far = toWorld * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
      vec3 ray = far.xyz / far.w - eye;
      vec3 dir = normalize(ray);
      float z = texture2D(tDepth, vUv).r;
      float limit = 6500.0;
      if (z < 1.0) { vec4 w = toWorld * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0); limit = min(limit, length(w.xyz / w.w - eye)); }
      float t0 = (BASE - eye.y) / dir.y, t1 = (TOP - eye.y) / dir.y;
      if (abs(dir.y) < 0.0005) { bool inside = eye.y > BASE && eye.y < TOP; t0 = inside ? 0.0 : 1e9; t1 = 1e9; }
      float from = max(min(t0, t1), 0.0), to = min(max(t0, t1), limit);
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      if (from >= to) return;
      to = min(to, from + 3800.0);

      // start each pixel at a slightly different depth, in a 4 x 4 pattern that the next step averages away
      ivec2 g = ivec2(gl_FragCoord.xy) & 3;
      int order = ((g.x ^ g.y) & 1) * 8 + (g.y & 1) * 4 + (((g.x ^ g.y) >> 1) & 1) * 2 + ((g.y >> 1) & 1);
      float jitter = (float(order) + 0.5) / 16.0;
      float s = max(dot(dir, LIGHT), 0.0);
      float toward = 0.55 + 1.1 * pow(s, 4.0) + 2.6 * pow(s, 40.0);      // bright silver lining near the sun
      vec3 sunColor = cloudLit, shade = cloudDark;
      float left = 1.0, depth = 0.0, weight = 0.0;
      vec3 sum = vec3(0.0);
      // small steps close by, longer ones far away
      float span = to - from;
      float pastT = 0.0;
      for (float i = 0.0; i < steps; i++) {
        float u = (i + jitter) / steps, tt = u * mix(1.0, u, smoothstep(400.0, 3000.0, span) * 0.8) * span;
        float stepSize = max(tt - pastT, 1.0); pastT = tt;
        float t = from + tt;
        vec3 p = eye + dir * t;
        float d = density(p, step(2500.0, t));
        if (d < 0.01) continue;
        float ahead = density(p + LIGHT * 24.0, step(1400.0, t)) * 30.0 + density(p + LIGHT * 70.0, 1.0) * 55.0 + density(p + LIGHT * 170.0, 1.0) * 100.0;
        // light that went straight through, plus light that wandered around inside
        float lit = (0.72 * exp(-ahead * 0.026) + 0.28 * exp(-ahead * 0.006)) * (1.0 - 0.60 * exp(-d * 4.0));
        float y = (p.y - BASE) / (TOP - BASE);
        vec3 c = sunColor * lit * toward * 1.22 + shade * (0.40 + 0.95 * smoothstep(0.0, 0.75, y));
        float a = 1.0 - exp(-d * stepSize * 0.028);
        sum += c * a * left; depth += t * a * left; weight += a * left;
        left *= 1.0 - a;
        if (left < 0.02) break;
      }
      if (weight < 0.001) return;
      depth /= weight;
      sum = applyAir(sum / weight, dir * depth, eye.y, fogFar) * weight;
      gl_FragColor = vec4(sum, left);
    }`);

  // Average each 4 x 4 block of the cloud picture. Exactly cancels the stepping pattern above.
  // Sky and land are averaged separately, otherwise bright cloud leaks over the edges of trees.
  const calm = pass({ tPicture: { value: cloudRaw.texture }, tDepth: { value: main.depthTexture } }, `
    uniform sampler2D tPicture, tDepth;
    void main() {
      vec2 t = 1.0 / vec2(textureSize(tPicture, 0));
      float here = step(1.0, texture2D(tDepth, vUv).r), n = 0.0;
      vec4 sum = vec4(0.0);
      for (int j = -1; j <= 2; j++) for (int i = -1; i <= 2; i++) {
        vec2 c = vUv + vec2(i, j) * t;
        float same = abs(here - step(1.0, texture2D(tDepth, c).r)) < 0.5 ? 1.0 : 0.0001;
        sum += texture2D(tPicture, c) * same; n += same;
      }
      gl_FragColor = sum / n;
    }`);

  // ---------- glow ----------
  const shrink = pass({ tPicture: { value: null }, tClouds: { value: cloudTarget.texture }, first: { value: 0 }, texel: texel() }, `
    uniform sampler2D tPicture, tClouds; uniform vec2 texel; uniform float first;
    vec3 get(vec2 o) { vec3 c = clamp(texture2D(tPicture, vUv + o * texel).rgb, 0.0, 40.0);
      if (first > 0.5) { vec4 k = texture2D(tClouds, vUv + o * texel); c = c * k.a + k.rgb; c *= 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * 0.06); } return c; }
    void main() {
      vec3 c = get(vec2(0.0)) * 4.0 + get(vec2(-1.0)) + get(vec2(1.0)) + get(vec2(1.0, -1.0)) + get(vec2(-1.0, 1.0));
      gl_FragColor = vec4(c / 8.0, 1.0);
    }`);
  const grow = pass({ tPicture: { value: null }, texel: texel() }, `
    uniform sampler2D tPicture; uniform vec2 texel;
    void main() {
      vec3 c = vec3(0.0);
      for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0);
        c += texture2D(tPicture, vUv + o * texel * 0.5).rgb * 2.0 + texture2D(tPicture, vUv + vec2(o.x + o.y, o.x - o.y) * 0.5 * texel).rgb; }
      gl_FragColor = vec4(c / 12.0, 1.0);
    }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });

  // ---------- sunbeams: smear the bright sky outwards from the sun ----------
  const beamStart = pass({ tDepth: { value: main.depthTexture }, tClouds: { value: cloudTarget.texture }, sun: { value: new THREE.Vector3() }, aspect: { value: 1 } }, `
    uniform sampler2D tDepth, tClouds; uniform vec3 sun; uniform float aspect;
    void main() {
      float open = step(1.0, texture2D(tDepth, vUv).r) * texture2D(tClouds, vUv).a;
      float d = length((vUv - sun.xy) * vec2(aspect, 1.0));
      gl_FragColor = vec4(vec3(open * exp(-d * 4.5)), 1.0);
    }`);
  const beamSmear = pass({ tPicture: { value: null }, sun: beamStart.uniforms.sun, reach: { value: 1 } }, `
    uniform sampler2D tPicture; uniform vec3 sun; uniform float reach;
    void main() {
      vec2 stride = (sun.xy - vUv) * reach / 12.0;
      float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), c = 0.0;
      for (float i = 0.0; i < 12.0; i++) c += texture2D(tPicture, vUv + stride * (i + j)).r;
      gl_FragColor = vec4(vec3(c / 12.0), 1.0);
    }`);

  // ---------- final picture ----------
  const finish = pass({
    tPicture: { value: main.texture }, tDepth: { value: main.depthTexture }, tClouds: { value: cloudTarget.texture }, tGlow: { value: glow[0].texture }, tBeams: { value: rayTargets[0].texture },
    exposure: { value: cfg.exposure }, bloom: { value: cfg.bloom }, beams: { value: 0 }, time: shared.time, lamp: Game.air.lamp, night: Game.air.night, rich: { value: 1.2 }, under: { value: 0 },
  }, `
    uniform sampler2D tPicture, tDepth, tClouds, tGlow, tBeams;
    // the cloud picture is smaller than the screen: use only its pixels that also lie on sky (or also on land)
    vec4 cloudsHere() {
      vec2 size = vec2(textureSize(tClouds, 0)), p = vUv * size - 0.5, f = fract(p), base = (floor(p) + 0.5) / size;
      float here = step(1.0, texture2D(tDepth, vUv).r), n = 0.0;
      vec4 sum = vec4(0.0);
      for (int k = 0; k < 4; k++) {
        vec2 o = vec2(k & 1, k >> 1), c = base + o / size;
        float w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 0.002;
        w *= abs(here - step(1.0, texture2D(tDepth, c).r)) < 0.5 ? 1.0 : 0.0005;
        sum += texture2D(tClouds, c) * w; n += w;
      }
      return sum / n;
    }
    uniform float exposure, bloom, beams, time, night, rich;
    uniform vec3 lamp;
    vec3 film(vec3 x) {      // ACES film curve (Stephen Hill's fit)
      x = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * x;
      x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081);
      return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * x, 0.0, 1.0);
    }
    uniform float under;
    void main() {
      vec4 k = cloudsHere();
      vec2 seen = vUv + under * vec2(sin(vUv.y * 19.0 + time * 3.1), cos(vUv.x * 15.0 + time * 2.3)) * 0.006;      // the view swims under water
      vec3 c = max(texture2D(tPicture, seen).rgb, 0.0) * k.a + k.rgb;      // never below zero: that would turn blue
      c = mix(c, texture2D(tGlow, vUv).rgb / 5.0, bloom);
      c += lamp * texture2D(tBeams, vUv).r * beams;
      if (under > 0.01) {
        float grey0 = dot(c, vec3(0.3, 0.5, 0.2)); c = mix(c, (vec3(0.02, 0.16, 0.20) + vec3(0.12, 0.55, 0.60) * grey0) * (0.6 + 0.5 * vUv.y), under * 0.72);
        // light wavering down from the surface, and fine silt drifting past
        float ray = sin(vUv.x * 13.0 + vUv.y * 3.0 + time * 0.7) * sin(vUv.x * 7.3 - vUv.y * 2.0 - time * 0.43);
        c += (lamp * 0.10 + vec3(0.01, 0.03, 0.03)) * smoothstep(0.1, 0.9, ray) * smoothstep(0.1, 1.0, vUv.y) * under;
        vec2 g = vUv * vec2(1.6, 1.0) * 26.0 + vec2(time * 0.35, -time * 0.12), id = floor(g); float h = fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5);
        c += vec3(0.30, 0.42, 0.40) * smoothstep(0.07, 0.0, length(fract(g) - 0.3 - 0.4 * vec2(h, fract(h * 17.0)))) * step(0.80, h) * under * 0.22 * (0.2 + dot(lamp, vec3(0.3)));
      }
      vec2 e = vUv - 0.5;
      c *= 1.0 - dot(e, e) * 0.32;
      float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(grey), c, rich), 0.0);      // richer colour
      // like painted film: shadows lean to blue-violet, bright parts to amber (less so at night)
      float bright = grey / (grey + 0.32);
      c *= mix(mix(vec3(0.86, 0.94, 1.20), vec3(1.07, 1.00, 0.90), smoothstep(0.10, 0.75, bright)), vec3(1.0), night * 0.6);
      c = film(c * exposure);
      c = mix(12.92 * c, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy + fract(time) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;    // hides banding
      gl_FragColor = vec4(c, 1.0);
    }`);

  const look = new THREE.Vector3();
  let beamsNow = 0;
  let q = Game.config.quality.high;
  return {
    clouds, finish,
    setQuality(next) {
      q = next;
      clouds.uniforms.steps.value = q.cloudSteps;
      if (main.samples !== q.smoothEdges) { main.samples = q.smoothEdges; main.dispose(); }
    },
    resize(width, height) {
      const size = (t, s) => t.setSize(Math.max(2, Math.round(width * s)), Math.max(2, Math.round(height * s)));
      size(main, 1);
      size(cloudTarget, q.clouds);
      size(cloudRaw, q.clouds);
      rayTargets.forEach((t) => size(t, 0.25));
      glow.forEach((t, i) => size(t, 0.5 ** (i + 1)));
      water.resize(width * q.reflections, height * q.reflections);
    },
    render(hideInMirror) {
      shared.eye.value.copy(camera.position);
      water.drawMirror(renderer, camera, hideInMirror);
      renderer.setRenderTarget(main);
      renderer.render(scene, camera);

      clouds.uniforms.toWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      draw(clouds, cloudRaw);
      draw(calm, cloudTarget);

      renderer.autoClear = false;
      shrink.uniforms.first.value = 1;
      let from = main;
      for (const t of glow) {
        shrink.uniforms.tPicture.value = from.texture;
        shrink.uniforms.texel.value.set(1 / from.width, 1 / from.height);
        draw(shrink, t);
        shrink.uniforms.first.value = 0;
        from = t;
      }
      for (let i = glow.length - 1; i > 0; i--) {
        grow.uniforms.tPicture.value = glow[i].texture;
        grow.uniforms.texel.value.set(1 / glow[i].width, 1 / glow[i].height);
        draw(grow, glow[i - 1]);
      }

      // beams fade out as the sun leaves the view
      look.copy(Game.sunDirection).transformDirection(camera.matrixWorldInverse);
      finish.uniforms.rich.value = Game.clock.rich;
      const ahead = Game.smooth(0.15, 0.6, -look.z);
      beamsNow = ahead * cfg.rays;
      finish.uniforms.beams.value = beamsNow;
      if (beamsNow > 0.001) {
        const p = camera.projectionMatrix.elements;
        beamStart.uniforms.sun.value.set(look.x * p[0] / -look.z * 0.5 + 0.5, look.y * p[5] / -look.z * 0.5 + 0.5, 0);
        beamStart.uniforms.aspect.value = camera.aspect;
        draw(beamStart, rayTargets[0]);
        for (const [a, b, reach] of [[0, 1, 0.75], [1, 0, 0.16]]) {
          beamSmear.uniforms.tPicture.value = rayTargets[a].texture;
          beamSmear.uniforms.reach.value = reach;
          draw(beamSmear, rayTargets[b]);
        }
      }
      draw(finish, null);
      renderer.autoClear = true;
    },
  };
};
