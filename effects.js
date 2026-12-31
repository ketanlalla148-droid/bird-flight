// Small things in the air: wind streaks at speed.
Game.createEffects = (scene, water) => {
  const WIND = 150, BOX = 46;

  // ---------- wind streaks: thin slivers of air standing still while you rush past ----------
  const wind = new THREE.InstancedBufferGeometry();
  wind.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  wind.setIndex([0, 1, 2, 2, 1, 3]);
  const seeds = new Float32Array(WIND * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  wind.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  wind.instanceCount = WIND;
  const windUniforms = {
    ...Game.air, velocity: { value: new THREE.Vector3() },
    center: { value: new THREE.Vector3() },
    strength: { value: 0 },
  };
  const windMesh = new THREE.Mesh(wind, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: windUniforms,
    vertexShader: `
      attribute vec4 seed;
      uniform vec3 velocity, center;
      uniform float strength;
      varying float vFade;
      varying vec2 vAcross;
      const float BOX = ${BOX.toFixed(1)};
      void main() {
        // fixed spots in the world, repeated in a box that travels with the camera
        vec3 spot = center + mod(seed.xyz * BOX - center, BOX) - BOX * 0.5;
        vec3 along = velocity * (0.022 + 0.022 * seed.w);
        vec3 p = spot + along * (position.y - 0.5);
        vec3 toCam = cameraPosition - p;
        float dist = length(toCam);
        vec3 across = normalize(cross(velocity, toCam) + vec3(1e-5));
        p += across * position.x * (0.006 + dist * 0.0007);
        vFade = strength * (0.35 + 0.65 * seed.w) * smoothstep(2.0, 6.0, dist) * (1.0 - smoothstep(BOX * 0.32, BOX * 0.5, dist));
        vAcross = vec2(position.x, position.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      varying float vFade;
      varying vec2 vAcross;
      uniform vec3 lamp, skyLight;
      void main() {
        float a = vFade * (1.0 - vAcross.x * vAcross.x) * sin(vAcross.y * 3.1416);
        gl_FragColor = vec4(lamp * 0.7 + skyLight * 0.55, a);
      }`,
  }));
  windMesh.frustumCulled = false;
  windMesh.renderOrder = 20;
  scene.add(windMesh);

  // ---------- spray: droplets thrown up when the bird touches a lake ----------
  // A falling drop is far too quick to be seen as a ball: the eye and a camera see a short bright thread.
  // Each one is a thin card, stretched along its own flight. Size above 0.88 = a soft puff of fine mist.
  const DROPS = 1800;
  const spray = new THREE.InstancedBufferGeometry();
  const start = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4).fill(-100), 4);     // place, time of birth
  const speed = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4), 4);                // velocity, size
  spray.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  spray.setIndex([0, 1, 2, 2, 1, 3]);
  spray.setAttribute('start', start);
  spray.setAttribute('speed', speed);
  spray.instanceCount = DROPS;
  const drops = new THREE.Mesh(spray, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...Game.air, eyeSpeed: { value: new THREE.Vector3() } },
    vertexShader: `
      attribute vec4 start, speed;
      uniform float time; uniform vec3 eyeSpeed;
      varying float vFade, vMist; varying vec2 vQ;
      void main() {
        float age = time - start.w, mist = step(0.88, speed.w), life = mix(0.45 + speed.w * 0.75, 0.55 + (speed.w - 0.88) * 4.0, mist);
        vQ = position.xy; vMist = mist;
        // the air stops small drops sooner than big ones, mist almost at once
        float k = mix(1.6 - speed.w, 4.0, mist), slow = (1.0 - exp(-age * k)) / k;
        vec3 p = start.xyz + speed.xyz * slow - vec3(0.0, mix(4.9, 0.5, mist) * age * age, 0.0);
        if (age > life || age < 0.0 || p.y < -0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec3 v = speed.xyz * exp(-age * k) - vec3(0.0, 9.8 * age, 0.0);
        vFade = mix(1.0 - pow(age / life, 3.0), 0.10 * (1.0 - age / life), mist);
        vec4 c = viewMatrix * vec4(p, 1.0);
        if (mist > 0.5) c.xy += position.xy * (0.10 + age * 0.75);
        else {
          vec2 way = (mat3(viewMatrix) * (v - eyeSpeed)).xy; float fast = length(way);
          way = fast > 0.01 ? way / fast : vec2(0.0, 1.0);
          float thin = max(0.0035 + 0.0065 * speed.w * speed.w, -c.z * 0.0006);      // never thinner than a pixel or so
          c.xy += way * position.y * (thin + min(fast * 0.0065, 0.13)) + vec2(-way.y, way.x) * position.x * thin;
        }
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: `
      varying float vFade, vMist; varying vec2 vQ;
      uniform vec3 lamp, skyLight;
      void main() {
        float across = 1.0 - vQ.x * vQ.x, along = 1.0 - vQ.y * vQ.y, r = length(vQ);
        // clear water: mostly see-through, with one bright glint down the middle
        float a = vMist > 0.5 ? pow(max(1.0 - r, 0.0), 1.5) : along * across * (0.30 + 0.55 * smoothstep(0.55, 0.95, across));
        vec3 c = vMist > 0.5 ? lamp * 0.7 + skyLight * 0.55 : skyLight * 0.75 + lamp * (0.55 + 1.3 * smoothstep(0.8, 1.0, across));
        gl_FragColor = vec4(c, a * vFade);
      }`,
  }));
  drops.frustumCulled = false;
  drops.renderOrder = 10;
  scene.add(drops);
  let next = 0;
  // one droplet: place, velocity, size (above 0.88 it is a puff of mist)
  function drop(x, y, z, vx, vy, vz, size) {
    const k = next * 4;
    next = (next + 1) % DROPS;
    start.array[k] = x; start.array[k + 1] = y; start.array[k + 2] = z; start.array[k + 3] = Game.shared.time.value;
    speed.array[k] = vx; speed.array[k + 1] = vy; speed.array[k + 2] = vz; speed.array[k + 3] = size;
    start.needsUpdate = speed.needsUpdate = true;
  }

  // ---------- leaves and dust: small tumbling flakes ----------
  const FLAKES = 260;
  const flakes = new THREE.InstancedBufferGeometry();
  flakes.setAttribute('position', new THREE.Float32BufferAttribute([-1, -0.55, 0, 1, -0.55, 0, -1, 0.55, 0, 1, 0.55, 0], 3));
  flakes.setIndex([0, 1, 2, 2, 1, 3]);
  const flakeStart = new THREE.InstancedBufferAttribute(new Float32Array(FLAKES * 4).fill(-100), 4);
  const flakeSpeed = new THREE.InstancedBufferAttribute(new Float32Array(FLAKES * 4), 4);
  const flakeColor = new THREE.InstancedBufferAttribute(new Float32Array(FLAKES * 3), 3);
  flakes.setAttribute('start', flakeStart);
  flakes.setAttribute('speed', flakeSpeed);
  flakes.setAttribute('tint', flakeColor);
  flakes.instanceCount = FLAKES;
  const flakeMesh = new THREE.Mesh(flakes, new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: Game.air,
    vertexShader: `
      attribute vec4 start, speed; attribute vec3 tint;
      uniform float time;
      varying vec3 vTint; varying vec2 vLeaf;
      void main() {
        vLeaf = vec2(position.x, position.y / 0.55);
        float age = time - start.w, life = 1.6 + speed.w * 1.6;
        if (age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        // thrown out fast, soon stopped by the air, then fluttering down
        vec3 p = start.xyz + speed.xyz * (1.0 - exp(-age * 2.2)) / 2.2 - vec3(0.0, 1.5 * age * age / (1.0 + age * 0.6), 0.0);
        p.x += sin(age * 5.0 + speed.w * 30.0) * 0.25 * age;
        float a = age * (5.0 + speed.w * 7.0) + speed.w * 40.0, c = cos(a), s = sin(a);
        vec3 q = position * (0.055 + 0.06 * speed.w) * (1.0 - smoothstep(life * 0.7, life, age));
        q = vec3(q.x, q.y * c, q.y * s);
        q.xz = mat2(cos(a * 0.7), sin(a * 0.7), -sin(a * 0.7), cos(a * 0.7)) * q.xz;
        vTint = tint * (0.75 + 0.35 * s);
        gl_Position = projectionMatrix * viewMatrix * vec4(p + q, 1.0);
      }`,
    fragmentShader: 'uniform vec3 lamp, skyLight; varying vec3 vTint; varying vec2 vLeaf; void main() { if (abs(vLeaf.y) > 1.0 - vLeaf.x * vLeaf.x) discard; gl_FragColor = vec4(vTint * (lamp * 0.9 + skyLight * 0.6) * (0.8 + 0.3 * abs(vLeaf.y)), 1.0); }',
  }));
  flakeMesh.frustumCulled = false;
  scene.add(flakeMesh);
  let nextFlake = 0;
  const tint = new THREE.Color();
  function flake(e, f, color, spreadOut, keep) {
    const k = nextFlake, r = Math.random;
    nextFlake = (nextFlake + 1) % FLAKES;
    flakeStart.setXYZW(k, e.x + (r() - 0.5) * 2.4, e.y + (r() - 0.6) * 1.6, e.z + (r() - 0.5) * 2.4, Game.shared.time.value);
    flakeSpeed.setXYZW(k, f.velocity.x * keep * r() + (r() - 0.5) * spreadOut, r() * spreadOut * 0.6, f.velocity.z * keep * r() + (r() - 0.5) * spreadOut, r());
    tint.set(color).multiplyScalar(0.8 + r() * 0.7);
    flakeColor.setXYZ(k, tint.r, tint.g, tint.b);
    flakeStart.needsUpdate = flakeSpeed.needsUpdate = flakeColor.needsUpdate = true;
  }

  // ---------- wing tip ribbons: thin twisting threads of air at top speed, in hard rolls and out of dives ----------
  const LONG = 46, ribbonAt = [0, 1].map(() => Array.from({ length: LONG }, () => new THREE.Vector4())), rp = new Float32Array(LONG * 2 * 2 * 3), ra = new Float32Array(LONG * 2 * 2), ribbon = new THREE.BufferGeometry(), ri = [];
  for (const k of [0, 1]) for (let i = 0; i < LONG - 1; i++) { const o = (k * LONG + i) * 2; ri.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  ribbon.setAttribute('position', new THREE.BufferAttribute(rp, 3)); ribbon.setAttribute('alpha', new THREE.BufferAttribute(ra, 1)); ribbon.setIndex(ri);
  const ribbonMesh = new THREE.Mesh(ribbon, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: Game.air,
    vertexShader: 'attribute float alpha; varying float vA; void main() { vA = alpha; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vA; uniform vec3 lamp, skyLight; void main() { gl_FragColor = vec4(lamp * 0.6 + skyLight * 0.9 + 0.05, vA); }' }));
  ribbonMesh.frustumCulled = false; ribbonMesh.renderOrder = 19; scene.add(ribbonMesh);
  let ribbonPower = 0, ribbonStep = 0; const rv = new THREE.Vector3(), rw = new THREE.Vector3();
  function ribbons(dt, f, camera) {
    const want = Math.max(Game.smooth(46, 62, f.speed) * 0.55 * (1 - f.tuck), Game.smooth(2.4, 4, Math.abs(f.rollRate)) * Game.smooth(16, 30, f.speed) * 0.8, f.snap, f.dive * 0.8, Game.smooth(3.4, 5, f.load) * 0.7);
    ribbonPower = Game.damp(ribbonPower, want, want > ribbonPower ? 9 : 4, dt); ribbonStep += dt;
    const push = ribbonStep > 1 / 70; if (push) ribbonStep = 0;
    for (const k of [0, 1]) {
      const list = ribbonAt[k], tip = Game.bird ? Game.bird.tip(k, rv) : rv.copy(f.position);
      if (push) { const last = list.pop(); list.unshift(last.set(tip.x, tip.y, tip.z, ribbonPower)); } else list[0].set(tip.x, tip.y, tip.z, ribbonPower);
      if (tip.distanceToSquared(rw.set(list[1].x, list[1].y, list[1].z)) > 90) for (const q of list) q.set(tip.x, tip.y, tip.z, 0);
      for (let i = 0; i < LONG; i++) {
        const q = list[i], n = list[Math.min(LONG - 1, i + 1)], m = list[Math.max(0, i - 1)], o = (k * LONG + i) * 2, t = i / LONG;
        rv.set(m.x - n.x, m.y - n.y, m.z - n.z).cross(rw.set(camera.position.x - q.x, camera.position.y - q.y, camera.position.z - q.z)).normalize().multiplyScalar(0.006 + 0.028 * t);
        rp[o * 3] = q.x + rv.x; rp[o * 3 + 1] = q.y + rv.y; rp[o * 3 + 2] = q.z + rv.z; rp[o * 3 + 3] = q.x - rv.x; rp[o * 3 + 4] = q.y - rv.y; rp[o * 3 + 5] = q.z - rv.z;
        ra[o] = ra[o + 1] = q.w * (1 - t) * Math.min(1, i / 3) * 0.55;
      }
    }
    ribbon.attributes.position.needsUpdate = ribbon.attributes.alpha.needsUpdate = true; ribbonMesh.visible = ribbonPower > 0.01 || ribbonAt[0].some((q) => q.w > 0.02);
  }
  // ---------- rings of air and a bright burst at the moment of a hit or a wing snap ----------
  const BURSTS = 10, burstGeometry = new THREE.InstancedBufferGeometry(); burstGeometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); burstGeometry.setIndex([0, 1, 2, 2, 1, 3]);
  const burstAt = new THREE.InstancedBufferAttribute(new Float32Array(BURSTS * 4).fill(-100), 4), burstKind = new THREE.InstancedBufferAttribute(new Float32Array(BURSTS * 3), 3); burstGeometry.setAttribute('at', burstAt); burstGeometry.setAttribute('kind', burstKind); burstGeometry.instanceCount = BURSTS;
  const burstMesh = new THREE.Mesh(burstGeometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: Game.air,
    vertexShader: `attribute vec4 at; attribute vec3 kind; uniform float time; varying vec2 q; varying float vT, vStar, vSeed;
      void main() { float life = kind.y, t = (time - at.w) / life; q = position.xy; vT = t; vStar = kind.z; vSeed = at.w; if (t < 0.0 || t > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec4 p = viewMatrix * vec4(at.xyz, 1.0); p.xy += position.xy * kind.x * (0.35 + 0.65 * (1.0 - pow(1.0 - t, 3.0))); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec2 q; varying float vT, vStar, vSeed; uniform vec3 lamp, skyLight;
      void main() { float r = length(q), a = atan(q.y, q.x), ring = smoothstep(0.10, 0.0, abs(r - 0.86)) * (1.0 - vT);
        float spikes = 0.30 + 0.55 * pow(abs(sin(a * 4.5 + vSeed * 7.0)) * abs(cos(a * 2.5 + vSeed * 3.0)), 0.8), star = smoothstep(spikes, spikes * 0.35, r) * pow(1.0 - vT, 2.0);
        vec3 c = (lamp * 0.35 + skyLight * 0.5 + 0.12) * ring * 0.55 + vec3(1.6, 1.05, 0.45) * star * vStar; gl_FragColor = vec4(c, 1.0); }` }));
  burstMesh.frustumCulled = false; burstMesh.renderOrder = 25; scene.add(burstMesh); let nextBurst = 0;
  function pow(x, y, z, size, life, star) { const k = nextBurst++ % BURSTS; burstAt.setXYZW(k, x, y, z, Game.shared.time.value); burstKind.setXYZ(k, size, life, star); burstAt.needsUpdate = burstKind.needsUpdate = true; }

  let owed = 0, travelled = 0, misty = 0, dripping = 0, inWater = false;
  let shaking = null;
  const owedTip = [0, 0];
  const r = Math.random;
  return {
    meshes: [windMesh, drops, flakeMesh, ribbonMesh, burstMesh],
    clear() { start.array.fill(-100); flakeStart.array.fill(-100); start.needsUpdate = flakeStart.needsUpdate = true; },
    event(e, f) {
      if (e.kind === 'person') {
        pow(e.x, e.y, e.z, 1.1 + 1.5 * e.strength, 0.24, 1);
        // papers, feathers and dust fly
        for (let i = 0; i < 10 + 16 * e.strength; i++) flake(e, f, i % 3 === 0 ? 0xe8e2d4 : i % 3 === 1 ? 0xa85a2c : [0xd9534a, 0x3f79b8, 0xe0b040][i % 9 % 3], 11, 0.75);
      } else if (e.kind === 'slam') for (let i = 0; i < 4 + 10 * e.strength; i++) flake(e, { velocity: { x: 0, z: 0 } }, 0x8a8078, 6, 0);
      else if (e.kind === 'snap') { pow(e.x, e.y, e.z, 3 + 3 * e.strength, 0.5, 0); pow(e.x, e.y, e.z, 1.8 + 2 * e.strength, 0.36, 0); for (let i = 0; i < 70; i++) { const s = i & 1 ? 1 : -1; drop(e.x + f.right.x * s * r(), e.y + r() * 0.4, e.z + f.right.z * s * r(), f.velocity.x * 0.35 + f.right.x * s * (4 + r() * 9), f.velocity.y * 0.35 + (r() - 0.5) * 7, f.velocity.z * 0.35 + f.right.z * s * (4 + r() * 9), 0.89 + r() * 0.1); } }
      else if (e.kind === 'shake') {
        // a wheel of fine drops, thrown off by the shaking feathers
        const wet = e.strength; 
        shaking = { left: 420 * wet, all: 420 * wet };
      } else if (e.kind === 'leaves') for (let i = 0; i < 9 * e.strength + 2; i++) flake(e, f, 0x4d5a22, 7, 0.45);
      else if (e.kind === 'gold leaves') for (let i = 0; i < 12 * e.strength + 3; i++) flake(e, f, 0xc98a26, 7, 0.45);
      else if (e.kind === 'rock' || e.kind === 'trunk' || e.kind === 'ground') for (let i = 0; i < 14 * e.strength + 3; i++) flake(e, f, e.kind === 'rock' ? 0x8a7a68 : e.kind === 'trunk' ? 0x7a4a32 : 0x6f6236, 9, 0.2);
      else if (e.kind === 'splash') {
        // a crown of water, with mist, and strong rings
        for (let i = 0; i < 90 + 420 * e.strength; i++) {
          const a = r() * 6.283, out = (1.5 + r() * 7) * (0.5 + e.strength), up = (2 + r() * 11) * (0.4 + e.strength * 0.8);
          drop(e.x + Math.cos(a) * r() * 1.6, 0.05, e.z + Math.sin(a) * r() * 1.6, Math.cos(a) * out + f.velocity.x * 0.35, up, Math.sin(a) * out + f.velocity.z * 0.35, r() * (r() < 0.12 ? 1 : 0.85));
        }
        water.touch(e.x, e.z, 1 + e.strength * 1.4);
      }
    },
    update(dt, f, camera, wet) {
      ribbons(dt, f, camera);
      if (shaking) {
        const p = f.position, v = f.velocity, n = Math.min(shaking.left, shaking.all * dt / (Game.config.wet.shakeTime * 0.8)); shaking.left -= n;
        for (let i = 0; i < n; i++) { const a = r() * 6.283, c = Math.cos(a), s = Math.sin(a), out = 2.5 + r() * 5; drop(p.x + (f.right.x * c + f.up.x * s) * 0.4 + f.nose.x * (r() - 0.5), p.y + (f.right.y * c + f.up.y * s) * 0.4, p.z + (f.right.z * c + f.up.z * s) * 0.4 + f.nose.z * (r() - 0.5), v.x * 0.9 + (f.right.x * c + f.up.x * s) * out, v.y * 0.9 + (f.right.y * c + f.up.y * s) * out + 1.5, v.z * 0.9 + (f.right.z * c + f.up.z * s) * out, r() < 0.1 ? 0.9 : r() * r() * 0.85); }
        if (shaking.left < 1) shaking = null;
      }
      // a soaked bird drips from its wings and tail
      if (f.soaked > 0.05 && f.wade < 0.2) for (dripping = Math.min(6, dripping + dt * 34 * f.soaked * f.soaked); dripping >= 1; dripping--) {
        const s = (r() - 0.5) * 3.6 * Game.config.birdSize, back = 0.2 + r() * 0.5, p = f.position, v = f.velocity; drop(p.x + f.right.x * s - f.nose.x * back, p.y + f.right.y * s - 0.08, p.z + f.right.z * s - f.nose.z * back, v.x * 0.93, v.y * 0.9 - 0.2, v.z * 0.93, r() * r() * 0.6);
      }
      windUniforms.velocity.value.copy(f.velocity);
      windUniforms.center.value.copy(camera.position);
      const strength = Math.min(1, f.dive * 0.75 + Game.smooth(24, 80, f.speed) * 0.36 + Game.smooth(3, 16, f.acceleration) * 0.30 + f.burst * 0.30) * (1 - f.wade);
      windUniforms.strength.value = Game.damp(windUniforms.strength.value, strength, 8, dt);
      windMesh.visible = windUniforms.strength.value > 0.01;
      drops.material.uniforms.eyeSpeed.value.copy(f.velocity).multiplyScalar(0.85);      // the camera flies along

      const { position: p, velocity: v, right } = f;
      if (f.wade > 0) {
        const power = Math.min(1.3, 0.35 + f.speed / 50);
        owed = Math.min(owed + dt * f.speed * 24 * (0.3 + f.wade), 60);
        for (; owed >= 1; owed--) {
          const s = owed & 1 ? 1 : -1, out = s * (0.3 + r() * 1.7);
          drop(p.x + right.x * out, 0.05, p.z + right.z * out, v.x * (0.25 + r() * 0.3) + right.x * s * r() * 3, (1.5 + r() * 4.5) * power, v.z * (0.25 + r() * 0.3) + right.z * s * r() * 3, r());
        }
      }
      // a wing tip slicing the surface throws up a thin fan of spray and leaves its own trail
      for (const k of [0, 1]) {
        if (f.tipWet[k] <= 0 || f.speed < 6) continue;
        const s = (k ? -2.1 : 2.1) * Game.config.birdSize, x = p.x + right.x * s, z = p.z + right.z * s;
        owedTip[k] = Math.min(owedTip[k] + dt * f.speed * 11 * f.tipWet[k], 40);
        for (; owedTip[k] >= 1; owedTip[k]--) {
          drop(x + (r() - 0.5) * 0.3, 0.05, z + (r() - 0.5) * 0.3, v.x * (0.3 + r() * 0.35) + right.x * Math.sign(s) * r() * 2.5, 1 + r() * 4, v.z * (0.3 + r() * 0.35) + right.z * Math.sign(s) * r() * 2.5, r() * 0.95);
        }
      }
      if (f.wade > 0 || f.tipWet[0] + f.tipWet[1] > 0.2) {
        travelled += f.speed * dt;
        if (travelled > 4 || !inWater) {
          travelled = 0;
          const k = f.wade > 0 ? 0 : f.tipWet[0] > f.tipWet[1] ? 1.3 : -1.3;
          water.touch(p.x + right.x * k, p.z + right.z * k, f.wade > 0 ? 0.6 + 0.4 * f.wade : 0.5, inWater);
          inWater = true;
        }
      } else inWater = false;
      // droplets while flying through a waterfall
      misty = Game.damp(misty, wet, 6, dt);
      if (misty > 0.05) for (let i = 0; i < 26 * misty; i++) drop(p.x + (r() - 0.5) * 4, p.y + (r() - 0.3) * 2, p.z + (r() - 0.5) * 4, v.x * 0.5 + (r() - 0.5) * 8, r() * 5, v.z * 0.5 + (r() - 0.5) * 8, r());
    },
  };
};
