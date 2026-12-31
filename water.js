// Lakes: a real mirror image of the scenery, ripples, clear shallows, foam at the shore, and wakes.
Game.createWater = (scene, levels) => {
  const { shared } = Game;
  const WAKES = 32;
  const wakes = Array.from({ length: WAKES }, () => new THREE.Vector4(0, 0, -100, 0));   // x, z, when, strength (below zero: joined to the one before, as one long wake)
  let nextWake = 0;
  const churning = Array.from({ length: 3 }, () => new THREE.Vector4(0, 0, 0, 0));      // x, z, size: under waterfalls

  const cave = new THREE.Vector4(), caveSize = new THREE.Vector3();       // the closest sea-cave: it is dark in there
  const mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: false });
  const common = {
    ...Game.air, fogFar: shared.fogFar, eye: shared.eye,
    tMirror: { value: mirror.texture },
    mirrorMatrix: { value: new THREE.Matrix4() },
    wakes: { value: wakes },
    wakeOn: { value: 0 },
    churning: { value: churning }, cave: { value: cave }, caveSize: { value: caveSize },
  };

  const vertexShader = `
    ${Game.glsl.morph}
    uniform mat4 mirrorMatrix;
    attribute vec3 current;
    varying vec3 vPos, vCurrent;
    varying vec4 vMirror;
    varying float vDepth; varying vec2 vSkyline;
    void main() {
      vec4 p = modelMatrix * vec4(position, 1.0);
      // the ground height is known exactly, so the shoreline is exact too
      vDepth = -mix(position.y, info.x, morphAmount(p.xz));
      vSkyline = skyline; vCurrent = current;
      p.y = 0.0;
      vPos = p.xyz;
      vMirror = mirrorMatrix * p;
      gl_Position = projectionMatrix * viewMatrix * p;
    }`;
  const fragmentShader = `
    uniform float fogFar, wakeOn;
    uniform sampler2D tMirror;
    uniform vec4 wakes[${WAKES}], churning[3], cave;
    uniform vec3 caveSize;
    varying vec3 vPos, vCurrent;
    varying vec4 vMirror;
    varying float vDepth; varying vec2 vSkyline;
    ${Game.glsl.sky}
    ${Game.glsl.textures}
    // direction, waves per metre (times 2 pi), steepness
    const vec4 WAVES[9] = vec4[9](vec4(0.94, 0.34, 0.24, 0.020), vec4(0.77, 0.64, 0.38, 0.022), vec4(1.0, -0.08, 0.61, 0.026), vec4(0.83, -0.56, 0.93, 0.028), vec4(0.55, 0.83, 1.45, 0.030),
      vec4(0.98, 0.20, 2.2, 0.032), vec4(0.64, -0.77, 3.4, 0.032), vec4(0.31, 0.95, 5.1, 0.030), vec4(0.90, 0.44, 7.9, 0.028));
    // Foam as it really looks: a torn lace of thin white threads that breaks up as it gets older. much = 0..1
    float lace(vec2 p, float much) {
      p += (texture2D(tSlope, p * 0.035 + time * 0.006).rg - 0.5) * 2.6;
      float a = texture2D(tValue, p * 0.085 + time * vec2(0.004, 0.003)).r, b = texture2D(tValue, p * 0.19 - time * vec2(0.005, 0.004)).r, c = texture2D(tValue, p * 0.61).b;
      float threads = max(1.0 - abs(a - 0.5) * 9.0, 0.85 - abs(b - 0.5) * 8.0);
      return smoothstep(1.02 - much * 1.15, 1.42 - much * 1.05, max(threads, 0.0) * 0.72 + c * 0.55);
    }
    void main() {
      if (vDepth < -0.02) discard;
      vec3 toCam = cameraPosition - vPos;
      float dist = length(toCam);
      vec3 V = toCam / dist;
      vec2 p = vPos.xz;

      // Real waves: each length travels at its own true speed (long ones overtake short ones), in groups that come and go.
      // Waves too small for a pixel are not drawn; they make the surface rougher instead, so far water never flickers.
      vec2 px = dFdx(p), py = dFdy(p);
      float foot = max(length(px), length(py)), rough = 0.0005, crest = 0.0;
      float breeze = smoothstep(0.30, 0.68, texture2D(tValue, p * 0.0011 + time * 0.0009).a), wind = mix(0.35, 1.0, breeze) * smoothstep(-0.2, 2.5, vDepth);
      vec4 groups = texture2D(tValue, p * 0.0075 - time * vec2(0.0040, 0.0026));
      vec2 g = vec2(0.0), bend = (texture2D(tSlope, p * 0.0060 + time * 0.0011).rg - 0.5) * 5.0;
      for (int i = 0; i < 9; i++) {
        vec4 w = WAVES[i];
        float seen = 1.0 - smoothstep(0.7, 2.4, foot * w.z), much = w.w * wind * (0.35 + 1.3 * groups[i % 3]);
        float phase = dot(w.xy, p) * w.z - time * sqrt(9.81 * w.z) + dot(bend, vec2(w.y, w.x)) + float(i) * 1.7;
        float c0 = cos(phase), s0 = sin(phase);
        g += w.xy * c0 * (1.0 + 0.45 * s0) * much * seen; crest += (s0 - 0.22 * cos(2.0 * phase)) * much * seen / w.z;
        rough += much * much * (1.0 - seen * seen) * 0.5;
      }
      // the finest ripples, like cat's paws in a breath of wind
      float tiny = 1.0 - smoothstep(0.08, 0.7, foot), small = 1.0 - smoothstep(0.4, 2.6, foot);
      vec2 r1 = texture2D(tSlope, mat2(0.5, -0.86, 0.86, 0.5) * p * 0.083 + time * vec2(0.013, 0.010)).rg - 0.5, r2 = texture2D(tSlope, p * 0.31 - time * vec2(0.021, 0.034)).rg - 0.5;
      g += (r1 * 0.20 * small + r2 * 0.17 * tiny) * wind; rough += wind * wind * (0.0011 * (1.0 - small) + 0.0009 * (1.0 - tiny));

      // Rivers: everything is carried along by the current. Two copies take turns, so nothing gets stretched.
      float froth = 0.0, rush = 0.0, milk = 0.0, fast = length(vCurrent.xy);
      if (fast > 0.02) {
        vec2 dir = vCurrent.xy / fast; float wild = vCurrent.z * smoothstep(0.1, 0.6, fast), pace = mix(1.6, 7.0, wild);
        vec2 sum = vec2(0.0); float streak = 0.0, clump = 0.0;
        for (int k = 0; k < 2; k++) {
          float life = fract(time * 0.45 + float(k) * 0.5), share = 1.0 - abs(life * 2.0 - 1.0);
          vec2 q = p - dir * pace * (life - 0.5) / 0.45 + float(k) * 37.0;
          sum += (texture2D(tSlope, q * 0.075).rg - 0.5 + (texture2D(tSlope, q * 0.23).rg - 0.5) * 0.7) * share;
          float line = 0.0; for (float j = -1.5; j < 2.0; j++) line += texture2D(tValue, (q + dir * j * 0.9) * 0.24).b;      // smeared along the stream
          streak += line * 0.25 * share; clump += texture2D(tValue, q * 0.052).r * share;
        }
        g += sum * mix(0.22, 1.5, wild) * fast;
        // standing waves: they stay where they are while the water races through
        float stand = texture2D(tValue, p * 0.043).g * 0.6 + texture2D(tValue, p * 0.10 + 0.4).r * 0.4;
        g -= dir * (stand - 0.5) * 1.3 * wild;
        rush = wild * smoothstep(0.60, 0.92, streak * 0.42 + clump * 0.30 + stand * 0.52 + (wild - 0.7) * 0.18);
        milk = wild * 0.75;
      }
      // rings and foam where the bird touched the water
      if (wakeOn > 0.5) for (int i = 0; i < ${WAKES}; i++) {
        vec4 k = wakes[i];
        float age = time - k.z;
        if (age > 6.0 || distance(p, k.xy) > 24.0) continue;
        if (k.w < 0.0) {
          // a stretch of wake: a narrow foamy path with a low wave running off to either side
          vec4 q = wakes[(i + ${WAKES - 1}) % ${WAKES}];
          vec2 way = k.xy - q.xy;
          float t = dot(p - q.xy, way) / max(dot(way, way), 0.01);
          if (t <= 0.0 || t > 1.0 || age + 1.5 < time - q.z) continue;
          age = time - mix(q.z, k.z, t);
          vec2 d = p - mix(q.xy, k.xy, t);
          float r = length(d), front = 0.35 + age * 1.5, fade = -k.w * exp(-age * 0.8);
          g += d / max(r, 0.05) * cos((r - front) * 5.0) * exp(-pow((r - front) * 1.5, 2.0)) * fade * 0.30;
          froth = max(froth, exp(-r * r / (0.05 + age * 0.30)) * exp(-age * 0.95) * -k.w);
        } else {
          vec2 d = p - k.xy;
          float r = length(d), front = 0.6 + age * 2.6, fade = k.w * exp(-age * 0.9);
          g += d / max(r, 0.1) * cos((r - front) * 3.2) * exp(-pow((r - front) * 0.95, 2.0)) * fade * 0.26;
          froth = max(froth, exp(-r * r / (0.7 + age * 1.6)) * exp(-age * 0.9) * min(k.w, 1.0));
        }
      }
      // boiling water and spreading rings under waterfalls
      for (int i = 0; i < 3; i++) if (churning[i].z > 0.0) {
        vec2 d = p - churning[i].xy;
        float r = length(d), size = churning[i].z;
        if (r > size * 4.0) continue;
        vec2 dir = d / max(r, 0.1);
        // The plunge pool: solid white where the water hits, then torn sheets of foam carried outwards, thinning as they go
        float boil = 0.0, sheets = 0.0, inner = 1.0 - smoothstep(size * 0.10, size * 0.75, r), reach = 1.0 - smoothstep(size * 0.25, size * 2.3, r);
        for (int k = 0; k < 2; k++) {
          float life = fract(time * 0.32 + float(k) * 0.5), share = 1.0 - abs(life * 2.0 - 1.0);
          vec2 q = p - dir * (life - 0.5) * mix(9.0, 4.0, smoothstep(0.0, size * 2.0, r)) + float(k) * 23.0;
          boil += (texture2D(tValue, q * 0.075).r * 0.6 + texture2D(tValue, q * 0.21).b * 0.4) * share;
          sheets += lace(q, 0.10 + 0.62 * reach) * share;
          g += (texture2D(tSlope, q * 0.10).rg - 0.5) * share * (inner * 1.6 + reach * 0.45);
        }
        rush = max(rush, max(inner * smoothstep(0.22, 0.62, boil + inner * 0.35), sheets * reach * reach));
        milk = max(milk, reach);
        g += dir * cos(r * 1.1 - time * 4.2) * 0.10 * exp(-r / (size * 1.6));
      }
      vec3 N = normalize(vec3(g.x, 1.0, g.y));
      float facing = max(dot(N, V), 0.02);
      // how much is mirrored, averaged over all the little waves in a pixel
      float sigma = sqrt(rough), fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));

      // mirror image, bent by the ripples and stretched towards you as on real water
      vec2 uv = vMirror.xy / vMirror.w + vec2(g.x * 0.16, g.y * 0.34 * sign(V.z + 1e-4)) * min(1.0, 30.0 / dist + 0.35);
      float smear = (sigma * 0.55 + 0.004) * (0.3 + 0.7 * smoothstep(5.0, 80.0, dist));
      vec3 image = texture2D(tMirror, clamp(uv, 0.002, 0.998)).rgb * 0.4 + texture2D(tMirror, clamp(uv + vec2(0.0, smear), 0.002, 0.998)).rgb * 0.3 + texture2D(tMirror, clamp(uv - vec2(0.0, smear * 0.8), 0.002, 0.998)).rgb * 0.3;

      float light = sunOver(vSkyline) * cloudShade(p);
      // looking into the water: clear and green-blue at the edge, dark further out
      float path = max(vDepth, 0.0) * (1.0 + 0.8 / (facing + 0.35));
      float see = exp(-path * 0.55);
      vec3 body = mix(vec3(0.030, 0.105, 0.098), vec3(0.008, 0.040, 0.058), smoothstep(0.5, 9.0, vDepth));
      // millions of tiny air bubbles turn churned water pale green
      body = mix(body, vec3(0.13, 0.30, 0.28), milk * 0.75); see *= 1.0 - milk * 0.8;
      float dark = 0.0;
      if (caveSize.x > 0.0) {
        vec2 d = p - cave.xy;
        float along = abs(dot(d, cave.zw)), off = abs(dot(d, vec2(-cave.w, cave.z)));
        dark = (1.0 - smoothstep(20.0, caveSize.y, along)) * (1.0 - smoothstep(caveSize.x, caveSize.x + 9.0, off));
      }
      body *= (skyLight * 0.95 + lamp * 0.95 * light) * (1.0 - 0.78 * dark);

      // low sun shines through the tops of the waves
      float through = pow(max(dot(-V.xz, normalize(LIGHT.xz + 1e-4)), 0.0), 3.0) * (1.0 - max(LIGHT.y, 0.0));
      body += vec3(0.020, 0.115, 0.085) * lamp * light * (0.12 + 1.1 * through) * smoothstep(0.0, 0.14, crest) * smoothstep(0.4, 3.0, vDepth) * (1.0 - dark);
      vec3 col = body * (1.0 - fresnel) * (1.0 - see) + image * fresnel;
      float alpha = 1.0 - see * (1.0 - fresnel);

      // sun glitter: the share of little waves that are tilted just right to flash the sun at you
      vec3 H = normalize(V + LIGHT);
      float hn = max(dot(N, H), 0.02), tan2 = (1.0 - hn * hn) / (hn * hn), wide = rough + 0.0016, flash = exp(-tan2 / (2.0 * wide)) / (6.2832 * wide * hn * hn * hn * hn);
      float spark = texture2D(tValue, p * 0.37 + time * 0.03).b * texture2D(tValue, p * 0.29 - time * 0.04).b;
      flash *= (0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0)) * mix(0.35 + 7.0 * smoothstep(0.24, 0.42, spark), 1.0, smoothstep(0.1, 1.2, foot));
      col += lamp * light * min(flash * 0.34, 14.0) * smoothstep(-0.02, 0.06, LIGHT.y);

      // foam: thin lapping line along the shore, and churned water behind the bird
      float lap = 0.10 + 0.06 * sin(time * 0.9 + texture2D(tValue, p * 0.012).r * 14.0);
      float foam = (1.0 - smoothstep(lap * 0.3, lap, vDepth)) * lace(p * 1.7, 0.62) * 0.55 * (1.0 - 0.8 * smoothstep(200.0, 700.0, dist));
      if (froth > 0.01) foam = max(foam, lace(p, min(froth, 1.0)) * min(1.0, froth * 3.0)) * (1.0 - smoothstep(300.0, 900.0, dist));
      foam = max(foam, rush * 0.96 * (1.0 - 0.5 * smoothstep(900.0, 2600.0, dist)));
      // foam is thick: the side facing the light is brighter
      vec3 foamColor = skyLight * 0.60 + lamp * light * (0.62 + 0.38 * clamp(dot(normalize(vec3(g.x * 1.6, 1.0, g.y * 1.6)), LIGHT) + 0.25, 0.0, 1.2));
      col = mix(col, foamColor, foam);
      alpha = max(alpha, foam);

      // the haze must also cover what is seen through the water
      col = applyAir(col / max(alpha, 0.001), -toCam, cameraPosition.y, fogFar) * alpha;
      gl_FragColor = vec4(col, alpha);
    }`;

  const materials = levels.map((level, i) => new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    uniforms: { ...common, range: { value: i === levels.length - 1 ? 1e9 : level.range } },
    vertexShader, fragmentShader,
  }));
  const lakes = new THREE.Group();
  scene.add(lakes);

  // ---------- the mirror image ----------
  let tick = 0, drawn = -9; const turnedTo = new THREE.Quaternion();
  const eye = new THREE.PerspectiveCamera();
  eye.userData.mirror = true;
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), basis = new THREE.Matrix4();
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), sphere = new THREE.Sphere();

  return {
    addTile(geometry, position, level) {
      const mesh = new THREE.Mesh(geometry, materials[level]);
      mesh.position.copy(position);
      mesh.visible = false;
      lakes.add(mesh);
      return mesh;
    },
    removeTile(mesh) { lakes.remove(mesh); },
    resize(width, height) {
      mirror.setSize(Math.max(4, Math.round(width)), Math.max(4, Math.round(height)));
    },
    // trail = true: part of one long wake, not a splash of its own
    touch(px, pz, strength, trail = false) {
      wakes[nextWake].set(px, pz, shared.time.value, trail ? -strength : strength);
      nextWake = (nextWake + 1) % WAKES;
    },
    darken(site) {
      caveSize.x = site ? site.R + 6 : 0;
      if (site) { cave.set(site.f.x, site.f.z, site.f.dx, site.f.dz); caveSize.y = 85; }
    },
    churn(i, spot) { if (spot) churning[i].set(spot.x, spot.z, spot.size, 0); else churning[i].z = 0; },
    drawMirror(renderer, camera, hide) {
      common.wakeOn.value = wakes.some((w) => shared.time.value - w.z < 6) ? 1 : 0;
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const seen = lakes.children.some((m) => {
        if (!m.visible) return false;
        sphere.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld);
        return frustum.intersectsSphere(sphere);
      });
      tick++;
      if (!seen) return false;
      // The mirror image is remembered together with where it was taken from, so it still fits one picture later.
      if (drawn === tick - 1 && turnedTo.angleTo(camera.quaternion) < 0.008) return true;
      drawn = tick; turnedTo.copy(camera.quaternion);

      camera.matrixWorld.extractBasis(x, y, z);
      x.set(-x.x, x.y, -x.z); y.y *= -1; z.y *= -1;
      eye.matrixWorld.makeBasis(x, y, z).setPosition(camera.position.x, -camera.position.y, camera.position.z);
      eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
      eye.matrixAutoUpdate = eye.matrixWorldAutoUpdate = false;
      eye.projectionMatrix.copy(camera.projectionMatrix);
      common.mirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);

      // cut away everything below the water surface
      plane.normal.set(0, 1, 0); plane.constant = 0.15;
      plane.applyMatrix4(eye.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const e = eye.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();

      lakes.visible = false;
      const shown = hide.map((o) => o.visible);
      for (const o of hide) o.visible = false;
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(mirror);
      renderer.render(scene, eye);
      renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = shadows;
      hide.forEach((o, i) => { o.visible = shown[i]; });
      lakes.visible = true;
      return true;
    },
  };
};
