// Sky with sun, moon and stars, the sun light, and the haze.
// Colours here are light amounts, not screen colours: post.js turns them into screen colours.
(() => {
  // Shared by the sky, the haze, the lakes and the clouds, so they always agree on colour.
  // The values change with the time of day (daytime.js).
  const SKY_GLSL = /* glsl */`
    uniform vec3 SUN, MOON, LIGHT, lamp, skyLight, skyHigh, skyMid, skyMidSun, skyLow, skyLowSun, skyGlow, hazeA, hazeB;
    vec3 skyBase(vec3 dir) {
      float y = max(dir.y, 0.0);
      float c = dot(dir, SUN);
      float toSun = c * 0.5 + 0.5;
      vec3 mid = mix(skyMid, skyMidSun, pow(toSun, 2.5));
      vec3 low = mix(skyLow, skyLowSun, pow(toSun, 2.8));
      vec3 col = mix(low, mid, smoothstep(0.0, 0.24, y));
      col = mix(col, skyHigh, smoothstep(0.08, 0.72, y));
      // light scattered forward by dust around the sun
      float s = max(c, 0.0);
      col += skyGlow * (pow(s, 10.0) * 0.42 + pow(s, 70.0) * 0.9);
      return col;
    }
    // Air between the eye and something at eye + ray. Returns how much of the thing is left (rgb).
    vec3 airClear(vec3 ray, float dist, float eyeY, float far) {
      // thicker low down, so valleys and lakes are misty and peaks are clear
      float dy = ray.y * 0.0055;
      float thick = exp(-max(eyeY, 0.0) * 0.0055) * (abs(dy) > 0.001 ? (1.0 - exp(-dy)) / dy : 1.0);
      float d = max(dist - 90.0, 0.0);
      vec3 clear = exp(-d * (vec3(0.00030, 0.00026, 0.00022) + 0.00013 * thick));
      return clear * (1.0 - smoothstep(far * 0.72, far * 0.98, dist));
    }
    // Far-off ridges become flat layers of colour: cobalt first, then violet, and only the last ones the sky itself.
    vec3 applyAir(vec3 col, vec3 ray, float eyeY, float far) {
      float dist = length(ray);
      vec3 dir = ray / dist;
      vec3 clear = airClear(ray, dist, eyeY, far);
      vec3 haze = mix(hazeA, hazeB, smoothstep(250.0, 5200.0, dist));
      float s = max(dot(dir, SUN), 0.0);
      haze += skyGlow * (0.10 * pow(s, 4.0) + 0.22 * pow(s, 24.0)) * smoothstep(100.0, 3000.0, dist);
      haze = mix(haze, skyBase(dir), smoothstep(far * 0.50, far * 0.97, dist));
      return col * clear + haze * (1.0 - clear);
    }
  `;
  const TEXTURE_GLSL = /* glsl */`
    uniform sampler2D tValue, tSlope;
    uniform float time;
    uniform vec2 sunPath;
    // slow shadows of drifting clouds
    float cloudShade(vec2 p) {
      float n = texture2D(tValue, p * 0.00016 + time * vec2(0.0006, 0.0003)).a;
      return mix(0.30, 1.0, smoothstep(0.36, 0.52, n));
    }
    // Is the sun (or moon) above the skyline here? skyline = how steeply the hills rise in the west and in the east
    float sunOver(vec2 skyline) {
      return smoothstep(-0.02, 0.06, sunPath.x - mix(skyline.x, skyline.y, sunPath.y) * 1.5);
    }
  `;
  Game.glsl = { sky: SKY_GLSL, textures: TEXTURE_GLSL };

  // Replace Three.js's one-colour fog with real air.
  THREE.ShaderChunk.fog_pars_vertex = `
    #ifdef USE_FOG
      varying vec3 vFogDir;
    #endif`;
  THREE.ShaderChunk.fog_vertex = `
    #ifdef USE_FOG
      vFogDir = mvPosition.xyz * mat3(viewMatrix);
    #endif`;
  THREE.ShaderChunk.fog_pars_fragment = `
    #ifdef USE_FOG
      uniform vec3 fogColor;
      uniform float fogNear;
      uniform float fogFar;
      varying vec3 vFogDir;
      ${SKY_GLSL}
    #endif`;
  THREE.ShaderChunk.fog_fragment = `
    #ifdef USE_FOG
      gl_FragColor.rgb = applyAir(gl_FragColor.rgb, vFogDir, cameraPosition.y, fogFar);
    #endif`;

  // Lets a material dim the sun by its own amount: set the variable "sunlight" (0..1) first.
  // Also gives the material the shared light and haze values, which every material with fog needs.
  Game.withSunlight = (shader) => {
    Object.assign(shader.uniforms, Game.air);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nfloat sunlight = 1.0;')
      .replace('#include <lights_fragment_begin>',
        THREE.ShaderChunk.lights_fragment_begin.replaceAll('RE_Direct( directLight', 'directLight.color *= sunlight;\nRE_Direct( directLight'));
  };
  // Glowing edges when the sun is behind or beside something. Put it after <lights_fragment_end>.
  Game.rimLight = (strength) => `
    {
      float rimEdge = pow(1.0 - clamp(abs(dot(normal, geometryViewDir)), 0.0, 1.0), 3.0);
      vec3 toLight = (viewMatrix * vec4(LIGHT, 0.0)).xyz;
      float rimSide = smoothstep(-0.25, 0.6, dot(normal, toLight)) * (0.35 + 0.65 * max(dot(-geometryViewDir, toLight), 0.0));
      reflectedLight.directDiffuse += (diffuseColor.rgb * 2.2 + 0.05) * lamp * rimEdge * rimSide * sunlight * ${strength.toFixed(2)};
    }`;

  Game.createSky = (scene) => {
    scene.fog = new THREE.Fog(0xd0a09a, 1, Game.config.world.viewDistance);
    const { shared } = Game;

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(5000, 48, 32),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          ...Game.air, tCloudMap: shared.tCloudMap,
          eye: shared.eye, inMirror: { value: 0 },
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = position;
            // always centred on whichever camera is drawing
            gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
            gl_Position.z = gl_Position.w;        // furthest of all, so only the open sky is painted
          }`,
        fragmentShader: `
          varying vec3 vDir;
          uniform sampler2D tCloudMap;
          uniform vec3 eye;
          uniform float inMirror, stars;
          uniform vec3 cloudLit, cloudDark;
          ${SKY_GLSL}
          ${TEXTURE_GLSL}
          float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
          // one possible star in every little cube of directions
          vec3 starField(vec3 dir, float grid, float rare) {
            vec3 q = dir * grid, id = floor(q), f = fract(q) - 0.5;
            float h = hash(id);
            if (h < rare) return vec3(0.0);
            vec3 at = (vec3(hash(id + 7.0), hash(id + 13.0), hash(id + 29.0)) - 0.5) * 0.6;
            float d = length(f - at), size = 0.05 + 0.07 * hash(id + 41.0), bright = pow(hash(id + 53.0), 4.0);
            float twinkle = 0.75 + 0.25 * sin(time * (2.0 + 5.0 * hash(id + 3.0)) + h * 90.0);
            vec3 tone = mix(vec3(0.65, 0.78, 1.0), vec3(1.0, 0.80, 0.60), hash(id + 61.0));
            return tone * smoothstep(size, size * 0.2, d) * (0.25 + 2.6 * bright) * twinkle;
          }
          void main() {
            vec3 dir = normalize(vDir);
            vec3 col = skyBase(dir);
            float s = max(dot(dir, SUN), 0.0), m = max(dot(dir, MOON), 0.0);
            float cover = 0.0;
            if (stars > 0.01 && dir.y > 0.0) {
              vec3 far = starField(dir, 62.0, 0.80) * 2.2 + (inMirror > 0.5 ? vec3(0.0) : starField(dir.zxy, 120.0, 0.74) * 1.3);
              // the Milky Way: a soft band across the sky
              vec3 pole = normalize(vec3(0.75, 0.35, 0.55)), way = normalize(cross(pole, vec3(0.0, 1.0, 0.0)));
              vec2 q = vec2(atan(dot(dir, way), dot(dir, cross(way, pole))), dot(dir, pole));
              float band = exp(-pow(q.y * 3.6, 2.0));
              float dust = texture2D(tValue, q * vec2(0.22, 0.40)).r * 0.6 + texture2D(tValue, q * 0.9 + 0.3).r * 0.4;
              band *= 1.0 - 0.75 * exp(-pow((q.y + (dust - 0.5) * 0.35) * 13.0, 2.0));      // dark lane down the middle
              far += (vec3(0.09, 0.13, 0.26) + vec3(0.14, 0.07, 0.10) * dust) * band * smoothstep(0.25, 0.8, dust);
              far += starField(dir.yzx, 135.0, 0.62) * band * 0.8;
              col += far * stars * smoothstep(0.0, 0.18, dir.y);
            }
            if (dir.y > 0.01) {
              // thin, wind-combed ice clouds very high up
              vec2 p = dir.xz / (dir.y + 0.16);
              p = mat2(0.83, 0.55, -0.55, 0.83) * p + time * 0.0006;
              float bend = texture2D(tValue, p * 0.05).a;
              float wisps = texture2D(tValue, p * vec2(0.035, 0.17) + bend * 0.12).r;
              float strands = texture2D(tValue, p * vec2(0.11, 0.75) + bend * 0.3).r;
              cover = smoothstep(0.42, 0.85, wisps * 0.72 + strands * 0.28 + (bend - 0.5) * 0.5);
              cover *= smoothstep(0.02, 0.22, dir.y) * 0.6;
              vec3 cloud = mix(cloudDark * 1.2 + skyLow * 0.45, cloudLit, pow(s, 2.0));
              col = mix(col, cloud, cover);
            }
            if (inMirror > 0.5 && dir.y > 0.02) {
              // Lakes reflect a flat, simple version of the 3D clouds, which are drawn in post.js.
              vec2 q = eye.xz + dir.xz / dir.y * ${(Game.config.world.cloudBase + 60).toFixed(1)} + time * vec2(5.0, 2.5);
              float where = texture2D(tCloudMap, q * 0.000155).r * 0.62 + texture2D(tCloudMap, q * 0.00062 + 0.3).r * 0.38;
              float heap = smoothstep(0.60, 0.70, where + (texture2D(tValue, q * 0.0022).r - 0.5) * 0.12);
              vec3 cloud = mix(cloudDark * 1.35 + cloudLit * 0.12, cloudLit * 0.75, pow(s, 3.0) + (1.0 - heap) * 0.4);
              col = mix(col, cloud, heap * smoothstep(0.05, 0.16, dir.y) * 0.9);
            }
            // the sun: brighter than the screen can show, so it glows
            float disc = inMirror > 0.5 ? smoothstep(0.9990, 1.0, s) * 5.0 : smoothstep(0.99980, 0.99990, s) * 40.0;
            col += mix(vec3(1.0, 0.42, 0.12), vec3(1.0, 0.80, 0.52), smoothstep(0.02, 0.35, SUN.y)) * (disc + pow(s, 1200.0) * 3.0) * smoothstep(-0.03, 0.02, SUN.y);
            // the moon, with darker seas
            float face = smoothstep(0.99955, 0.99965, m);
            if (face > 0.0) { vec3 mu = (dir - MOON) * 24.0; face *= 0.55 + 0.55 * texture2D(tValue, mu.xy * 0.35 + mu.z * 0.2 + 0.31).r; }
            col += vec3(0.80, 0.88, 1.0) * (face * 2.6 * (1.0 - cover * 0.7) + pow(m, 900.0) * 0.30 + pow(m, 40.0) * 0.035) * stars;
            gl_FragColor = vec4(col, 1.0);
          }`,
      })
    );
    dome.renderOrder = 3;
    dome.frustumCulled = false;
    dome.onBeforeRender = (r, sc, cam) => {
      dome.material.uniforms.inMirror.value = cam.userData.mirror ? 1 : 0;
      dome.material.uniformsNeedUpdate = true;
    };
    scene.add(dome);

    // Warm low sun, plus cool light from the sky so shadows are blue rather than black.
    const sun = new THREE.DirectionalLight(0xffffff, 10.5), soft = new THREE.HemisphereLight(0xffffff, 0xffffff, 3.6);
    const { shadowRange: RANGE } = Game.config.graphics;
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -RANGE, right: RANGE, top: RANGE, bottom: -RANGE, near: 1, far: 1600 });
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.5;
    scene.add(sun, sun.target, soft);

    // Move the shadow area in whole shadow-pixels, otherwise shadow edges shimmer.
    const LIGHT = Game.air.LIGHT.value, top = new THREE.Vector3(0, 1, 0), right = new THREE.Vector3(), up = new THREE.Vector3();
    let texel = 1;
    const center = new THREE.Vector3();

    return {
      setQuality(q) {
        if (sun.shadow.mapSize.x !== q.shadowSize && sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
        texel = (RANGE * 2) / q.shadowSize;
      },
      update(dt, focus, forward) {
        shared.time.value += dt;
        Game.clock.update(dt);
        sun.color.fromArray(Game.air.lamp.value.toArray());
        sun.visible = Game.air.lamp.value.y > 0.002;
        soft.color.fromArray(Game.air.skyLight.value.toArray());
        soft.groundColor.fromArray(Game.clock.earth.toArray());
        right.crossVectors(top, LIGHT).normalize();
        up.crossVectors(LIGHT, right);
        center.copy(focus).addScaledVector(forward, RANGE * 0.6);
        const a = center.dot(right), b = center.dot(up);
        center.addScaledVector(right, Math.round(a / texel) * texel - a);
        center.addScaledVector(up, Math.round(b / texel) * texel - b);
        sun.target.position.copy(center);
        sun.position.copy(center).addScaledVector(LIGHT, 800);
      },
    };
  };
})();
