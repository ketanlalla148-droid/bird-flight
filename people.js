// People: they walk the sidewalks (or the village), wait for green, get scared of a big bird and run.
// If the bird hits one, the body goes limp (a ragdoll), is pushed along, and gets up again unharmed.
//
// A body is one smooth skin over 13 bones. The bones are worked out here and handed to the graphics chip
// in a small picture (4 numbers per dot), so all people are drawn at once.
(() => {
  const C = Game.cityPlan, { smooth, damp } = Game, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, R = Math.random;
  const B = 13, WIDE = B * 2 + 4;
  const PEL = 0, CHE = 1, HEA = 2, UL = 3, FL = 4, UR = 5, FR = 6, TL = 7, SL = 8, OL = 9, TR = 10, SR = 11, OR = 12;
  // where each joint is on a person of 1.75 m, standing. Forward is +z, the left hand is at +x.
  const REST = [[0, .93, 0], [0, 1.08, 0], [0, 1.47, 0], [.178, 1.41, 0], [.203, 1.13, 0], [-.178, 1.41, 0], [-.203, 1.13, 0], [.09, .90, 0], [.093, .49, 0], [.095, .085, 0], [-.09, .90, 0], [-.093, .49, 0], [-.095, .085, 0]];
  const PARENT = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 8, 0, 10, 11];

  // ---------- the body ----------
  // cloth: 0 skin, 1 top, 2 trousers, 3 shoe, 4 hair, 5 sleeve, 6 trouser leg, 7 head, 8 bag, 9 hat, 10 sole
  // piece: 0 always there, 1 short hair, 2 long hair, 3 skirt or long coat, 4 backpack, 5 cap
  function body(fine) {
    const pos = [], nor = [], offA = [], offB = [], skin = [], tag = [];
    const AROUND = fine ? 14 : 6, a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
    // rings: { c: middle, x, z: half sizes, s: [bone, bone, share of the second] }, joined into a smooth tube
    function tube(rings, cloth, piece, { axis = 'y', form = null, bones = null } = {}) {
      if (!fine) rings = rings.filter((r, i) => i === 0 || i === rings.length - 1 || i % 2 === 0 || r.keep);
      const P = rings.map((r) => Array.from({ length: AROUND }, (_, k) => {
        const t = k / AROUND * 6.28318, cx = Math.cos(t), sz = Math.sin(t), q = form ? form(r, cx, sz) : [r.x * cx, r.z * sz];
        return axis === 'y' ? [r.c[0] + q[0], r.c[1], r.c[2] + q[1]] : [r.c[0] + q[0], r.c[1] + q[1], r.c[2]];
      }));
      const last = P.length - 1, up = axis === 'y' ? Math.sign(rings[last].c[1] - rings[0].c[1]) : -Math.sign(rings[last].c[2] - rings[0].c[2]);
      const N = P.map((ring, i) => ring.map((p, k) => {
        const l = ring[(k + AROUND - 1) % AROUND], r = ring[(k + 1) % AROUND], u = P[Math.min(last, i + 1)][k], d = P[Math.max(0, i - 1)][k];
        n.crossVectors(a.set(u[0] - d[0], u[1] - d[1], u[2] - d[2]), b.set(r[0] - l[0], r[1] - l[1], r[2] - l[2])).multiplyScalar(up);
        if (n.lengthSq() < 1e-14) n.set(0, i ? up : -up, 0); return n.normalize().toArray();
      }));
      const put = (i, k) => {
        const p = P[i][k], s = bones ? bones(p) : rings[i].s, A = REST[s[0]], D = REST[s[1]];
        pos.push(...p); nor.push(...N[i][k]); offA.push(p[0] - A[0], p[1] - A[1], p[2] - A[2]); offB.push(p[0] - D[0], p[1] - D[1], p[2] - D[2]); skin.push(...s); tag.push(cloth, piece);
      };
      for (let i = 0; i < last; i++) for (let k = 0; k < AROUND; k++) {
        const q = (k + 1) % AROUND;
        for (const [r, m] of up > 0 ? [[i, k], [i + 1, q], [i, q], [i, k], [i + 1, k], [i + 1, q]] : [[i, k], [i, q], [i + 1, q], [i, k], [i + 1, q], [i + 1, k]]) put(r, m);
      }
    }
    const ring = (y, x, z, dz = 0, s = [0, 0, 0], cx = 0, keep = false) => ({ c: [cx, y, dz], x, z, s, keep });
    // hips, then chest up to the neck
    const waist = (y) => [PEL, CHE, smooth(.98, 1.16, y)];
    tube([[.79, .03, .05], [.82, .125, .088], [.87, .158, .108, -.008], [.92, .162, .112, -.010], [.98, .150, .102, -.004], [1.03, .140, .094]].map(([y, x, z, o = 0]) => ring(y, x, z, o)), 2, 0);
    tube([[.925, .166, .114, -.006], [.935, .172, .120, -.006], [1.0, .160, .112, -.002], [1.08, .150, .104, 0], [1.16, .157, .110, .004], [1.25, .174, .120, .010], [1.32, .186, .116, .008], [1.38, .186, .098, .000], [1.42, .168, .082, -.006], [1.45, .112, .070, -.008], [1.475, .066, .064, -.006], [1.478, .054, .056, -.004]].map(([y, x, z, o = 0]) => ring(y, x, z, o, waist(y))), 1, 0);
    // neck and head
    const H = [HEA, HEA, 0];
    tube([[1.42, .058, .058, -.010], [1.47, .053, .056, -.004], [1.505, .052, .058, .002], [1.525, .046, .066, .018], [1.54, .056, .080, .015], [1.565, .064, .089, .010], [1.60, .071, .094, .005], [1.645, .076, .098, .000], [1.685, .075, .096, -.004], [1.72, .062, .082, -.007], [1.742, .036, .050, -.008], [1.750, .001, .001, -.008]].map(([y, x, z, o]) => ring(y, x, z, o, [CHE, HEA, smooth(1.41, 1.50, y)])), 7, 0,
      { form: (r, c, s) => { const brow = r.c[1] > 1.52 && r.c[1] < 1.72 && s > 0 ? 1 - .10 * (1 - Math.abs(c)) * smooth(.5, 1, s) : 1; return [r.x * c * (s > 0 && r.c[1] > 1.51 && r.c[1] < 1.58 ? 1 - .22 * s : 1), r.z * s * brow]; } });
    if (fine) {
      tube([[1.576, .004, .003, .088], [1.582, .016, .017, .093], [1.594, .014, .019, .094], [1.615, .009, .012, .092], [1.635, .006, .004, .088]].map(([y, x, z, o]) => ring(y, x, z, o, H)), 7, 0);      // nose
      for (const s of [1, -1]) tube([[1.572, .004, .006, -.002], [1.590, .010, .014, -.004], [1.615, .012, .019, -.008], [1.632, .004, .008, -.008]].map(([y, x, z, o]) => ring(y, x, z, o, H, s * .078)), 7, 0);
    }
    // hair: a cap over the skull that leaves the face free
    const hair = (list, piece, low) => tube(list.map(([y, x, z, o]) => ring(y, x, z, o, H)), 4, piece, { form: (r, c, s) => { const y = r.c[1], face = smooth(low, low + .5, s) * (1 - smooth(1.675, 1.700, y)); return [r.x * c * (1 - face * .28), r.z * s * (1 - face * .30)]; }, bones: (p) => [CHE, HEA, smooth(1.36, 1.50, p[1])] });
    hair([[1.535, .058, .070, -.012], [1.56, .074, .100, -.010], [1.60, .083, .110, -.008], [1.645, .088, .112, -.006], [1.69, .087, .110, -.006], [1.728, .074, .095, -.008], [1.756, .046, .060, -.010], [1.768, .001, .001, -.010]], 1, -.05);
    hair([[1.375, .040, .012, -.104], [1.39, .074, .026, -.100], [1.44, .092, .046, -.080], [1.50, .096, .078, -.042], [1.56, .096, .102, -.018], [1.61, .094, .112, -.010], [1.65, .092, .114, -.007], [1.69, .090, .112, -.006], [1.73, .076, .097, -.008], [1.760, .046, .060, -.010], [1.772, .001, .001, -.010]], 2, .25);
    tube([[1.672, .086, .110, -.004], [1.69, .089, .113, -.004], [1.73, .080, .102, -.006], [1.765, .050, .066, -.008], [1.776, .001, .001, -.008]].map(([y, x, z, o]) => ring(y, x, z, o, H)), 9, 5);
    tube([[1.676, .060, .04, .13], [1.684, .078, .072, .125], [1.692, .060, .04, .12]].map(([y, x, z, o]) => ring(y, x, z, o, H)), 9, 5);
    // skirt, or the lower half of a long coat: hangs between the hips and the thighs
    tube([[.96, .160, .112], [.90, .176, .126], [.82, .186, .138], [.72, .196, .150], [.62, .206, .160], [.56, .210, .164], [.565, .195, .150]].map(([y, x, z]) => ring(y, x, z, -.004)), 1, 3, { bones: (p) => [PEL, p[0] > 0 ? TL : TR, (1 - smooth(.62, .92, p[1])) * (.62 + 1.4 * Math.min(.2, Math.abs(p[0])))] });
    const chest = [CHE, CHE, 0];
    tube([[1.02, .01, .01, -.17], [1.03, .115, .055, -.17], [1.10, .138, .080, -.180], [1.22, .135, .076, -.180], [1.34, .118, .058, -.165], [1.385, .070, .030, -.145], [1.39, .01, .01, -.145]].map(([y, x, z, o]) => ring(y, x, z, o, chest)), 8, 4);
    for (const s of [1, -1]) {
      const U = s > 0 ? UL : UR, F = s > 0 ? FL : FR, T = s > 0 ? TL : TR, S = s > 0 ? SL : SR, O = s > 0 ? OL : OR;
      const arm = (y) => (y > 1.36 ? [U, CHE, .45 * smooth(1.36, 1.46, y)] : [U, F, 1 - smooth(1.07, 1.19, y)]);
      tube([[1.445, .001, .001, .140], [1.438, .026, .034, .150], [1.415, .045, .052, .163], [1.37, .054, .060, .175], [1.31, .054, .060, .182], [1.24, .051, .056, .190], [1.17, .046, .050, .198], [1.13, .045, .049, .203], [1.08, .045, .049, .206], [1.00, .040, .044, .210], [.93, .034, .038, .214], [.895, .034, .038, .216], [.893, .026, .029, .216]].map(([y, x, z, cx]) => ring(y, x, z, 0, arm(y), s * cx)), 5, 0);
      tube([[.93, .022, .026], [.895, .021, .027], [.865, .019, .036], [.83, .019, .042], [.79, .017, .040], [.755, .014, .034], [.725, .010, .024], [.715, .001, .001]].map(([y, x, z]) => ring(y, x, z, .006, [F, F, 0], s * .217)), 0, 0);
      if (fine) tube([[.872, .008, .010, .030], [.845, .012, .013, .046], [.815, .010, .011, .055], [.792, .001, .001, .056]].map(([y, x, z, o]) => ring(y, x, z, o, [F, F, 0], s * .211)), 0, 0);       // thumb
      const leg = (y) => (y > .7 ? [T, PEL, .5 * smooth(.80, .95, y)] : [T, S, 1 - smooth(.42, .56, y)]);
      tube([[.95, .066, .088, -.006], [.90, .083, .104, -.008], [.84, .088, .104, -.006], [.76, .082, .094, -.002], [.66, .072, .082, 0], [.57, .063, .072, .002], [.51, .060, .069, .004], [.46, .057, .066, 0], [.38, .056, .068, -.010], [.28, .053, .062, -.012], [.18, .050, .058, -.008], [.10, .050, .060, -.002], [.075, .052, .064, .002], [.076, .036, .046, 0]].map(([y, x, z, o], i) => ring(y, x, z, o, leg(y), s * lerp(.095, .092, i / 13))), 6, 0);
      // shoe: rings from heel to toe, flat underneath
      const foot = [O, O, 0], shoe = (list, cloth, floor) => tube(list.map(([z, x, h]) => ({ c: [s * (.095 + z * .10), floor, z], x, z: h, s: foot })), cloth, 0, { axis: 'z', form: (r, c, t) => [r.x * Math.sign(c) * Math.pow(Math.abs(c), .7), r.z * Math.max(0, t)] });
      shoe([[-.082, .001, .001], [-.080, .028, .060], [-.060, .038, .088], [-.02, .040, .100], [.03, .041, .092], [.08, .046, .066], [.12, .047, .052], [.155, .040, .044], [.180, .022, .034], [.188, .001, .001]], 3, .012);
      shoe([[-.090, .001, .001], [-.086, .034, .022], [-.05, .043, .022], [.03, .043, .020], [.10, .051, .020], [.155, .045, .020], [.188, .024, .020], [.196, .001, .001]], 10, 0);
    }
    const g = new THREE.InstancedBufferGeometry(), f = (name, list, k) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, k));
    f('position', pos, 3); f('normal', nor, 3); f('offA', offA, 3); f('offB', offB, 3); f('skin', skin, 3); f('tag', tag, 2);
    return g;
  }

  const SKIN_VERTEX = `
    attribute vec3 offA, offB, skin; attribute vec2 tag; attribute float row; uniform highp sampler2D bones;
    vec4 dot4(float k) { return texelFetch(bones, ivec2(int(k + 0.5), int(row + 0.5)), 0); }
    vec3 turnBy(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }`;
  const SKIN_POSITION = `
    vec4 pa = dot4(skin.x * 2.0), qa = dot4(skin.x * 2.0 + 1.0), pb = dot4(skin.y * 2.0), qb = dot4(skin.y * 2.0 + 1.0), looks = dot4(26.0), more = dot4(27.0);
    // women have narrower shoulders and waists, and everyone is a little thicker or thinner
    float slim = looks.w >= 100.0 ? 1.0 : 0.0, pieces = mod(looks.w, 100.0);
    vec3 fat = vec3(0.0);
    if (tag.x < 3.5 || tag.x > 4.5 && tag.x < 6.5) {
      float trunk = tag.x > 0.5 && tag.x < 2.5 ? 1.0 : 0.0;
      fat = normal * (more.w - 1.0) * (trunk > 0.5 ? 0.16 * (1.0 - 0.5 * smoothstep(1.2, 1.45, position.y)) : 0.045);
      if (tag.x < 0.5 || tag.x > 2.5 && tag.x < 3.5) fat *= 0.2;
      fat.x -= position.x * trunk * slim * (0.17 * smoothstep(0.95, 1.10, position.y) * (1.0 - 0.45 * smoothstep(1.12, 1.35, position.y)));
      fat.z += slim * trunk * 0.030 * exp(-pow((position.y - 1.265) / 0.065, 2.0)) * smoothstep(0.03, 0.10, position.z);
      if (tag.x > 4.5 && tag.x < 5.5) fat.xz -= offA.xz * slim * 0.16;
    }
    if (mod(floor(pieces / 4.0), 2.0) > 0.5 && (tag.x > 5.5 && tag.x < 6.5 || tag.x > 1.5 && tag.x < 2.5) && position.y > 0.57) fat -= normal * 0.045;      // legs stay inside a skirt
    // hide the pieces this person doesn't wear
    float worn = tag.y < 0.5 ? 1.0 : mod(floor(pieces / exp2(tag.y - 1.0)), 2.0);
    vec3 skinned = mix(pa.xyz + turnBy(qa, (offA + fat) * pa.w), pb.xyz + turnBy(qb, (offB + fat) * pb.w), skin.z);
    if (worn < 0.5) skinned = pa.xyz;`;

  function clothes(bones) {
    const m = new THREE.MeshLambertMaterial();
    m.onBeforeCompile = (shader) => {
      Game.withSunlight(shader); shader.uniforms.bones = bones;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${SKIN_VERTEX}\nvarying vec3 vRest, vAt; varying vec2 vTag; flat varying vec4 vTop, vLegs, vHair, vSkin;`)
        .replace('#include <beginnormal_vertex>', `${SKIN_POSITION}\nvec3 objectNormal = normalize(mix(turnBy(qa, normal), turnBy(qb, normal), skin.z));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = skinned; vRest = position; vTag = tag; vTop = looks; vLegs = more; vHair = dot4(28.0); vSkin = dot4(29.0); vAt = (modelMatrix * vec4(skinned, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <fog_pars_fragment>', '')
        .replace('#include <common>', `#include <common>\nvarying vec3 vRest, vAt; varying vec2 vTag; flat varying vec4 vTop, vLegs, vHair, vSkin; uniform float night;\n#include <fog_pars_fragment>\n${Game.glsl.textures}\n${Game.glsl.city}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float cloth = floor(vTag.x + 0.5); vec3 p = vRest, c = vSkin.rgb; float style = vHair.w;      // 1 short sleeves, 2 bare legs, 4 open jacket, 8 stripes
          bool shortSleeve = mod(style, 2.0) > 0.5, bare = mod(floor(style / 2.0), 2.0) > 0.5, open = mod(floor(style / 4.0), 2.0) > 0.5, stripes = mod(floor(style / 8.0), 2.0) > 0.5;
          if (cloth == 1.0 || cloth == 5.0) {
            c = vTop.rgb;
            if (stripes) c = mix(c, vec3(0.62, 0.58, 0.52), smoothstep(0.35, 0.5, abs(fract(p.y * 13.0) - 0.5) * 1.4));
            if (cloth == 5.0 && shortSleeve && p.y < 1.235) c = vSkin.rgb;
            if (cloth == 1.0 && open && p.z > 0.0) { float gap = 0.022 + 0.10 * smoothstep(1.18, 1.45, p.y) * 0.55; c = mix(vec3(0.60, 0.57, 0.53), c, smoothstep(gap, gap + 0.004, abs(p.x))); c *= 1.0 - 0.45 * smoothstep(0.012, 0.0, abs(abs(p.x) - gap - 0.004)); }
            // soft creases where cloth bunches at the waist, elbows and shoulders, and the weave close up
            float bunch = exp(-pow((p.y - 1.02) * 14.0, 2.0)) + 0.7 * exp(-pow((p.y - 1.14) * 12.0, 2.0)) * step(4.5, cloth) + 0.35;
            float fold = texture2D(tValue, vec2(p.x * 0.55 + p.z * 0.4, p.y * 1.5) + vHair.r * 9.0).g; c *= 1.0 - 0.34 * bunch * smoothstep(0.45, 0.9, fold);
            c *= 0.93 + 0.14 * texture2D(tValue, vec2(p.x + p.z, p.y) * 7.0).b;
            // some jackets have a glowing seam
            if (cloth == 1.0 && fract(vHair.g * 91.0 + vTop.r * 37.0) < 0.22) { float seam = smoothstep(0.007, 0.003, abs(p.y - 1.30)) + smoothstep(0.006, 0.003, abs(abs(p.x) - 0.115)) * step(p.y, 1.30); totalEmissiveRadiance += (fract(vTop.g * 57.0) < 0.5 ? vec3(0.1, 0.9, 1.0) : vec3(1.0, 0.2, 0.7)) * seam * night * 2.4; }
          } else if (cloth == 2.0 || cloth == 6.0) {
            c = vLegs.rgb; if (cloth == 6.0 && bare && p.y < 0.52) c = vSkin.rgb;
            if (cloth == 2.0 && p.y > 0.985) c = vec3(0.03, 0.02, 0.018);
            c *= 1.0 - 0.30 * smoothstep(0.45, 0.9, texture2D(tValue, vec2(p.x * 0.7 + p.z * 0.5, p.y * 1.3) + vHair.r * 5.0).g) * (0.4 + exp(-pow((p.y - 0.50) * 9.0, 2.0)) + exp(-pow((p.y - 0.12) * 14.0, 2.0)));
            c *= 0.94 + 0.12 * texture2D(tValue, vec2(p.x + p.z, p.y) * 7.0).b;
          } else if (cloth == 3.0) c = vSkin.w < 0.5 ? vec3(0.025, 0.022, 0.024) : vSkin.w < 1.5 ? vec3(0.62, 0.60, 0.56) : vec3(0.16, 0.075, 0.035);
          else if (cloth == 4.0) { float strand = texture2D(tValue, vec2(atan(p.x, p.z + 0.02) * 1.6, p.y * 0.35)).b; c = vHair.rgb * (0.55 + 0.9 * strand) + (skyLight * 0.05 + lamp * 0.10) * smoothstep(0.045, 0.0, abs(p.y - 1.70 - 0.02 * strand)) * (0.5 + strand); }      // with a ring of shine
          else if (cloth == 8.0 || cloth == 9.0) c = vLegs.rgb * 0.7 + 0.03; else if (cloth == 10.0) c = vec3(0.30, 0.29, 0.28);
          else if (cloth == 7.0) {
            // the face, drawn on: eyes, brows, lips and warm cheeks
            if (p.z > 0.02) {
              vec2 e = vec2(abs(p.x) - 0.030, p.y - 1.622); float eye = length(e * vec2(1.0, 1.9)), soft = fwidth(p.x) + 0.0008;
              c = mix(c, c * vec3(1.06, 0.80, 0.76), 0.55 * exp(-dot(vec2(abs(p.x) - 0.042, p.y - 1.585), vec2(abs(p.x) - 0.042, p.y - 1.585)) * 2200.0));
              c *= 1.0 - 0.30 * exp(-dot(e, e) * 2600.0);
              c = mix(c, vec3(0.62, 0.60, 0.58), smoothstep(0.0145 + soft, 0.0145, eye));
              c = mix(c, vec3(0.035, 0.02, 0.015), smoothstep(0.0072 + soft, 0.0072, length(e)) * step(eye, 0.0150));
              c = mix(c, vec3(0.03, 0.018, 0.015), smoothstep(0.004 + soft, 0.002, abs(e.y - 0.0075 + e.x * e.x * 14.0)) * step(abs(e.x), 0.016) * 0.85);
              c = mix(c, vHair.rgb * 0.6, smoothstep(0.0036 + soft, 0.0026, abs(e.y - 0.022 + e.x * e.x * 9.0)) * step(abs(e.x), 0.019) * 0.85);
              vec2 m = vec2(p.x, p.y - 1.556); c = mix(c, vSkin.rgb * vec3(0.78, 0.42, 0.40), smoothstep(1.0 + soft * 60.0, 0.9, length(m / vec2(0.022, 0.0068))));
              c *= 1.0 - 0.55 * smoothstep(0.0012 + soft, 0.0, abs(m.y - m.x * m.x * 3.0)) * step(abs(m.x), 0.021);
            }
          }
          c *= 0.72 + 0.28 * smoothstep(0.0, 0.10, abs(p.y - 1.495) + step(cloth, 6.5) * 0.1);      // shade under the chin
          diffuseColor.rgb = c;
          totalEmissiveRadiance += c * (neonAt(vAt.xz) * 1.1 + vec3(1.0, 0.66, 0.36) * 0.9) * night;      // shop windows and lamps
          sunlight = cloudShade(vAt.xz);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${Game.rimLight(0.9)}`);
    };
    return m;
  }

  // ---------- small helpers for turning (quaternions kept in plain lists of numbers) ----------
  const turn = (o, k, axis, angle) => {      // turn number k in o, about its own axis
    const s = Math.sin(angle / 2), w = Math.cos(angle / 2), i = k * 8 + 4, x = o[i], y = o[i + 1], z = o[i + 2], q = o[i + 3];
    if (axis === 0) { o[i] = x * w + q * s; o[i + 1] = y * w + z * s; o[i + 2] = z * w - y * s; o[i + 3] = q * w - x * s; }
    else if (axis === 1) { o[i] = x * w - z * s; o[i + 1] = y * w + q * s; o[i + 2] = z * w + x * s; o[i + 3] = q * w - y * s; }
    else { o[i] = x * w + y * s; o[i + 1] = y * w - x * s; o[i + 2] = z * w + q * s; o[i + 3] = q * w - z * s; }
  };
  const spun = [0, 0, 0];
  const rotate = (o, k, x, y, z) => { const i = k * 8 + 4, a = o[i], b = o[i + 1], c = o[i + 2], w = o[i + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); spun[0] = x + w * tx + b * tz - c * ty; spun[1] = y + w * ty + c * tx - a * tz; spun[2] = z + w * tz + a * ty - b * tx; return spun; };

  // ---------- how people move: joint angles measured from real walking and running, in degrees ----------
  // eleven moments of one stride, from one heel touching the ground to the same heel touching again
  const WALK = { hip: [28, 24, 16, 7, -2, -10, -5, 13, 26, 31, 28], knee: [5, 16, 17, 10, 6, 10, 34, 61, 57, 22, 5], foot: [0, -5, 4, 8, 10, 4, -17, -9, 0, 2, 0] };
  const RUN = { hip: [36, 31, 18, 2, -10, -13, -1, 22, 43, 48, 36], knee: [18, 38, 40, 28, 18, 28, 62, 92, 96, 56, 18], foot: [5, 18, 23, 10, -13, -21, -10, -2, 3, 6, 5] };
  const curve = (list, t) => { t = (t - Math.floor(t)) * 10; const i = Math.floor(t), f = t - i, p = list[(i + 9) % 10], q = list[i % 10], r = list[(i + 1) % 10], s = list[(i + 2) % 10]; return 0.01745 * (q + 0.5 * f * (r - p + f * (2 * p - 5 * q + 4 * r - s + f * (3 * (q - r) + s - p)))); };
  const joint = (name, t, run) => lerp(curve(WALK[name], t), run > 0 ? curve(RUN[name], t) : 0, run);

  function pose(p, o, ground) {
    const s = p.tall, go = smooth(0.05, 0.9, p.v), run = p.run = smooth(2.0, 3.6, p.v), t = p.stride, w = 6.28318 * t, duck = p.duck, amp = go * (run > 0 ? 1 : 0.72 + 0.28 * smooth(0.6, 1.4, p.v));
    for (let k = 0; k < B; k++) o[k * 8 + 3] = s;
    o[HEA * 8 + 3] = s * p.head;
    const copy = (to, from) => { for (let i = 4; i < 8; i++) o[to * 8 + i] = o[from * 8 + i]; };
    const place = (k) => { const m = PARENT[k], r = REST[k], q = REST[m], width = k === UL || k === UR ? p.shoulders : 1; rotate(o, m, (r[0] - q[0]) * s * width, (r[1] - q[1]) * s, (r[2] - q[2]) * s); o[k * 8] = o[m * 8] + spun[0]; o[k * 8 + 1] = o[m * 8 + 1] + spun[1]; o[k * 8 + 2] = o[m * 8 + 2] + spun[2]; };
    // hips: they turn, sink on the free side and sway over the standing leg
    o[4] = 0; o[5] = Math.sin(p.heading / 2); o[6] = 0; o[7] = Math.cos(p.heading / 2);
    turn(o, PEL, 1, -Math.cos(w) * 0.09 * amp * (1 + run * 0.6)); turn(o, PEL, 2, Math.sin(w - 0.5) * 0.045 * amp + p.sway * (1 - go)); turn(o, PEL, 0, 0.02 + run * 0.07 + duck * 0.45);
    const side = Math.sin(w - 0.3) * 0.022 * amp * s, ch = Math.cos(p.heading), sh = Math.sin(p.heading);
    o[0] = p.x + ch * side; o[1] = 0; o[2] = p.z - sh * side;
    // legs. The left foot lands at 0, the right one half a stride later
    let low = 1e9;
    for (let n = 0; n < 2; n++) {
      const T = n ? TR : TL, at = t + n * 0.5, hip = joint('hip', at, run) * amp + duck * 1.65, knee = joint('knee', at, run) * amp + 0.04 + duck * 2.05, foot = joint('foot', at, run) * amp + duck * 0.42;
      place(T); copy(T, PEL); turn(o, T, 0, -hip); turn(o, T, 2, (n ? -1 : 1) * (0.015 + (1 - go) * 0.045 + duck * 0.15));
      place(T + 1); copy(T + 1, T); turn(o, T + 1, 0, knee);
      place(T + 2); copy(T + 2, T + 1); turn(o, T + 2, 0, -foot); turn(o, T + 2, 1, (n ? -1 : 1) * 0.10);
      if (go < 1) { /* standing: soles flat */ }
      for (const z of [-0.075, 0.09, 0.185]) { rotate(o, T + 2, 0, (z > 0.1 ? -0.077 : -0.085) * s, z * s); low = Math.min(low, o[(T + 2) * 8 + 1] + spun[1]); }
    }
    const lift = ground - low + Math.max(0, Math.cos(2 * w - 2.6)) * 0.055 * run * s;
    // back and head: the chest turns against the hips, the head stays calm and looks at the bird
    place(CHE); copy(CHE, PEL); turn(o, CHE, 1, Math.cos(w) * 0.17 * amp * (1 + run * 0.7)); turn(o, CHE, 2, -Math.sin(w - 0.5) * 0.055 * amp - p.sway * (1 - go)); turn(o, CHE, 0, run * 0.12 + duck * 0.55 + p.breath);
    place(HEA); copy(HEA, CHE); turn(o, HEA, 1, p.lookY - Math.cos(w) * 0.08 * amp); turn(o, HEA, 0, p.lookX - run * 0.14 - duck * 0.3);
    for (let n = 0; n < 2; n++) {
      const U = n ? UR : UL, m = n ? -1 : 1, swing = -Math.cos(w) * m, up = p.armsUp * (0.85 + 0.15 * Math.sin(p.age * 13 + n * 2)), phone = n ? p.phone : 0;
      const reach = (swing * lerp(0.36, 0.72, run) + 0.06) * amp * p.swing + 0.04, bend = lerp(0.14 + amp * (0.20 + 0.16 * swing), 1.55 + swing * 0.25, run);
      place(U); copy(U, CHE);
      turn(o, U, 0, -lerp(lerp(lerp(reach, 0.55, phone), 2.5, up), 2.55, duck)); turn(o, U, 2, m * lerp(0.07 + run * 0.10 + p.wide * 0.10, 0.35, Math.max(up, duck) * 0.8)); turn(o, U, 1, -m * (0.25 + run * 0.25) * (1 - up));
      place(U + 1); copy(U + 1, U); turn(o, U + 1, 0, -lerp(lerp(lerp(bend, 1.9, phone), 0.5, up), 2.0, duck));
    }
    for (let k = 0; k < B; k++) o[k * 8 + 1] += lift;
  }

  // ---------- ragdoll: thirteen heavy points joined by sticks ----------
  const HL = 0, HR = 1, CL = 2, CR = 3, HD = 4, EL = 5, ER = 6, WL = 7, WR = 8, KL = 9, KR = 10, AL = 11, AR = 12;
  const FROM = [[TL], [TR], [UL], [UR], [HEA, 0, .19, 0], [FL], [FR], [FL, 0, -.27, 0], [FR, 0, -.27, 0], [SL], [SR], [OL], [OR]];
  const STICKS = [[HL, HR], [CL, CR], [HL, CL], [HR, CR], [HL, CR], [HR, CL], [HD, CL], [HD, CR], [CL, EL], [EL, WL], [CR, ER], [ER, WR], [HL, KL], [KL, AL], [HR, KR], [KR, AR]];
  // points that may not come closer than this (so joints don't fold through the body)
  const APART = [[HD, HL, .60], [HD, HR, .60], [AL, HL, .38], [AR, HR, .38], [KL, KR, .13], [AL, AR, .13], [WL, CL, .20], [WR, CR, .20], [KL, CL, .34], [KR, CR, .34], [EL, HL, .16], [ER, HR, .16], [WL, HR, .15], [WR, HL, .15]];
  const SIZE = [.11, .11, .11, .11, .11, .05, .05, .045, .045, .06, .06, .06, .06];

  Game.createPeople = (scene, city, traffic) => {
    const MOST = 170, group = new THREE.Group(), people = [];
    const data = new Float32Array(WIDE * 4 * MOST), picture = new THREE.DataTexture(data, WIDE, MOST, THREE.RGBAFormat, THREE.FloatType), bones = { value: picture };
    picture.needsUpdate = true; group.visible = false; scene.add(group);
    const material = clothes(bones), depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (shader) => { shader.uniforms.bones = bones; shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN_VERTEX).replace('#include <begin_vertex>', SKIN_POSITION + '\nvec3 transformed = skinned;'); };
    const meshes = [true, false].map((fine) => {
      const g = body(fine), row = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1); g.setAttribute('row', row); g.instanceCount = 0;
      const m = new THREE.Mesh(g, material); m.customDepthMaterial = depth; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; group.add(m); m.userData.row = row; return m;
    });

    const under = Game.softShadows(MOST, 0.62, 2.0); group.add(under.mesh);
    const SKINS = [0xf0cba8, 0xe8bd94, 0xe3b08a, 0xecc4a0, 0xd8a27a, 0xc98e66, 0xa56a44, 0x6a4028], HAIRS = [0x0e0c0e, 0x0e0c0e, 0x15100e, 0x15100e, 0x241712, 0x3d2417, 0x8a8a90, 0xd86a9a, 0x3fa0a8, 0xb8b4c4];
    const TOPS = [0x14151a, 0x14151a, 0x22252e, 0xecebe6, 0xecebe6, 0x3a4252, 0xb9b4a8, 0x7a2434, 0xf0c23a, 0x2f6f78, 0x8f7ab8, 0xe08aa4, 0x4f5a48, 0xc9b59a], LEGS = [0x121318, 0x17171b, 0x1c2438, 0x2a3850, 0x3c3f46, 0x8a7c66, 0xc9c4b6];
    const any = (l) => l[Math.floor(R() * l.length)], col = new THREE.Color();
    function dress(p) {      // a new person: size, clothes, hair and habits
      const woman = R() < 0.5, child = R() < 0.07, L = p.looks, put = (k, hex, w) => { col.set(hex); L[k * 4] = col.r; L[k * 4 + 1] = col.g; L[k * 4 + 2] = col.b; L[k * 4 + 3] = w; };
      p.tall = child ? 0.62 + R() * 0.2 : (woman ? 0.945 : 1.015) + (R() + R() - 1) * 0.065; p.tall *= Game.config.peopleSize; p.head = child ? 1.0 / Math.sqrt(p.tall / Game.config.peopleSize) : 1.0; p.shoulders = woman ? 0.89 : 1.0;
      const cap = R() < 0.13, long = woman && R() < 0.72, dressy = woman && R() < 0.30, coat = !dressy && R() < 0.22, bag = R() < 0.24, shorts = !coat && !dressy && R() < 0.14;
      put(0, any(TOPS), (long ? 2 : 1) + (dressy || coat ? 4 : 0) + (bag ? 8 : 0) + (cap ? 16 : 0) + (woman ? 100 : 0));
      put(1, any(LEGS), 0.85 + R() * R() * 0.75); put(2, any(HAIRS), (R() < 0.35 && !coat ? 1 : 0) + (dressy || shorts ? 2 : 0) + (R() < 0.4 && !dressy ? 4 : 0) + (R() < 0.12 && !coat ? 8 : 0)); put(3, any(SKINS), Math.floor(R() * 3));
      p.pace = (child ? 1.15 : 1.32) * (0.85 + R() * 0.32); p.fast = (child ? 3.9 : 4.9) * (0.85 + R() * 0.35); p.brave = 0.75 + R() * 0.5; p.slow = 0.12 + R() * R() * 0.9;      // some freeze for a moment
      p.swing = 0.7 + R() * 0.5; p.wide = R(); p.keep = 3.3 + R() * 4.6; p.pitch = child ? 1.5 : woman ? 1.2 : 0.8;
    }
    const rag = () => ({ x: new Float32Array(39), old: new Float32Array(39), long: new Float32Array(STICKS.length), quiet: 0, time: 0 });
    for (let n = 0; n < MOST; n++) { const p = { on: false, looks: new Float32Array(16), bones: new Float32Array(B * 8), from: new Float32Array(B * 8), rag: rag(), route: [] }; people.push(p); }

    // ---------- places: the city, or a village ----------
    let zone = null, chain = 0, chainLeft = 0;
    const HIT = Game.config.hit;
    const flatGround = (u, v) => {
      const a = Math.abs(u - C.avenue(clamp(Math.round((u + 345) / C.PX), 0, C.NX))), s = Math.abs(v - C.street(clamp(Math.round((v + 462) / C.PZ), 0, C.NZ)));
      const park = u > C.avenue(2) + C.AR && u < C.avenue(4) - C.AR && v > C.street(1) + C.SR && v < C.street(4) - C.SR;
      return C.Y + 0.02 + (park ? C.CURB : C.CURB * Math.min(smooth(C.AR - 0.25, C.AR + 0.05, a), smooth(C.SR - 0.25, C.SR + 0.05, s))) - 0.01;
    };
    const near1 = (u) => clamp(Math.round((u + 345) / C.PX), 0, C.NX), near2 = (v) => clamp(Math.round((v + 462) / C.PZ), 0, C.NZ);
    // keep a point out of the buildings: [x, z] is changed in place
    const spot = [0, 0];
    function outside(u, v, r) {
      u = clamp(u, -C.HX + 0.6, C.HX - 0.6); v = clamp(v, -C.HZ + 0.6, C.HZ - 0.6);
      const i = near1(u), j = near2(v), a = u - C.avenue(i), s = v - C.street(j), da = Math.abs(a) - (C.AW - r), ds = Math.abs(s) - (C.SW - r);
      const bi = a > 0 ? i : i - 1, bj = s > 0 ? j : j - 1;
      if (da > 0 && ds > 0 && bi >= 0 && bi < C.NX && bj >= 0 && bj < C.NZ && !C.isPark(bi, bj)) { if (da < ds) u -= Math.sign(a) * da; else v -= Math.sign(s) * ds; }
      spot[0] = u; spot[1] = v; return spot;
    }
    const cityZone = (c) => ({ key: 'c' + c.key, city: true, x: c.x, z: c.z, count: MOST, ground: flatGround, outside });
    function villageZone(v) {
      return { key: 'v' + v.x + ',' + v.z, x: v.x, z: v.z, reach: v.reach - 14, count: 26, ground: (x, z) => Game.heightAt(v.x + x, v.z + z), outside(x, z, r) {
        const X = v.x + x, Z = v.z + z, y = Game.heightAt(X, Z) + 1.2, d = v.solid(X, y, Z);
        if (d < r) { const e = 0.3, gx = v.solid(X + e, y, Z) - v.solid(X - e, y, Z), gz = v.solid(X, y, Z + e) - v.solid(X, y, Z - e), l = Math.hypot(gx, gz) || 1; x += gx / l * (r - d); z += gz / l * (r - d); }
        spot[0] = x; spot[1] = z; return spot;
      } };
    }

    // ---------- finding the way ----------
    // A person knows the street corner it came to: crossing (i, j), and which of its four corners (a, b).
    const corner = (p) => [C.avenue(p.i) + p.a * (C.AR + p.keep), C.street(p.j) + p.b * (C.SR + p.keep)];
    const roadAt = { avenue: (i, j, b) => C.avenueOpen(i, b > 0 ? j : j - 1), street: (i, j, a) => C.streetOpen(j, a > 0 ? i : i - 1) };
    function choose(p) {
      const list = [], { i, j, a, b } = p;
      if (roadAt.avenue(i, j, b)) list.push([3, 'ahead', i, j + b, a, -b]);
      if (roadAt.street(i, j, a)) list.push([2, 'ahead', i + a, j, -a, b]);
      list.push([1.6, 'street', i, j, a, -b], [1.3, 'avenue', i, j, -a, b]);
      const free = list.filter((l) => `${l[2]},${l[3]},${l[4]},${l[5]}` !== p.last), sum = free.reduce((s, l) => s + l[0], 0);
      let r = R() * sum, pick = free[0]; for (const l of free) if ((r -= l[0]) <= 0) { pick = l; break; }
      p.last = `${i},${j},${a},${b}`;
      const [, kind, i2, j2, a2, b2] = pick, edge = 0.9 + p.wide * 2.1, U = C.avenue(i), V = C.street(j);
      // crossing: to the kerb, wait for green, over the stripes, and on
      if (kind === 'street' && roadAt.street(i, j, a)) { const u = U + a * (C.AR + edge); p.route.push([u, V + b * (C.SR + 0.7)], [u, V - b * (C.SR + 0.7), { avenue: true, group: (i + j + 40) % 2, long: C.SR * 2 + 1.4 }]); }
      if (kind === 'avenue' && roadAt.avenue(i, j, b)) { const v = V + b * (C.SR + edge); p.route.push([U + a * (C.AR + 0.7), v], [U - a * (C.AR + 0.7), v, { avenue: false, group: (i + j + 40) % 2, long: C.AR * 2 + 1.4 }]); }
      p.i = i2; p.j = j2; p.a = a2; p.b = b2; p.route.push(corner(p));
    }
    // after running away: walk to the closest corner over the sidewalk
    function findWay(p) {
      p.route.length = 0; if (!zone.city) return;
      p.i = near1(p.x); p.j = near2(p.z); p.a = p.x > C.avenue(p.i) ? 1 : -1; p.b = p.z > C.street(p.j) ? 1 : -1; p.last = '';
      const [u, v] = corner(p), du = Math.abs(p.x - C.avenue(p.i)), dv = Math.abs(p.z - C.street(p.j));
      if (du < dv * C.AW / C.SW) p.route.push([u, p.z]); else p.route.push([p.x, v]);
      p.route.push([u, v]);
    }

    function spawn(p, f, first) {
      const bx = f.position.x - zone.x, bz = f.position.z - zone.z, ahead = Math.atan2(f.forward.z, f.forward.x);
      for (let k = 0; k < 14; k++) {
        const angle = first ? R() * 6.283 : ahead + (R() + R() - 1) * 2.4, far = first ? 8 + Math.sqrt(R()) * 145 : 105 + R() * 50;
        let x = zone.city ? bx + Math.cos(angle) * far : (R() - 0.5) * 2 * zone.reach, z = zone.city ? bz + Math.sin(angle) * far : (R() - 0.5) * 2 * zone.reach;
        p.keep = 3.3 + R() * 2.3; p.route.length = 0; p.last = '';
        if (zone.city) {
          if (Math.abs(x) > C.HX - 6 || Math.abs(z) > C.HZ - 6) continue;
          const i = near1(x), j = near2(z), du = Math.abs(x - C.avenue(i)), dv = Math.abs(z - C.street(j)); p.a = R() < 0.5 ? 1 : -1; p.b = R() < 0.5 ? 1 : -1; p.i = i; p.j = j;
          if (du / C.PX < dv / C.PZ) { const m = z > C.street(j) ? 1 : -1; if (!roadAt.avenue(i, j, m) || dv < C.SW) continue; x = C.avenue(i) + p.a * (C.AR + p.keep); if (R() < 0.5) p.b = m; else { p.j = j + m; p.b = -m; } }
          else { const m = x > C.avenue(i) ? 1 : -1; if (!roadAt.street(i, j, m) || du < C.AW) continue; z = C.street(j) + p.b * (C.SR + p.keep); if (R() < 0.5) p.a = m; else { p.i = i + m; p.a = -m; } }
        } else if (Math.hypot(x, z) > zone.reach || zone.ground(x, z) < 1.2 || Math.hypot(zone.ground(x + 2, z) - zone.ground(x - 2, z), zone.ground(x, z + 2) - zone.ground(x, z - 2)) > 2.2) continue;
        zone.outside(x, z, 0.4);
        if (!zone.city && Math.hypot(spot[0] - x, spot[1] - z) > 0.01) continue;
        const keep = p.keep; dress(p); p.keep = keep;
        Object.assign(p, { on: true, x: spot[0], z: spot[1], vx: 0, vz: 0, v: 0, heading: R() * 6.283, stride: R(), state: 'walk', still: 0, fear: 0, alarm: 0, calm: 0, duck: 0, armsUp: 0, panic: 0, sway: 0, breath: 0, lookX: 0, lookY: 0, phone: 0, wantPhone: 0, age: R() * 50, shout: 0, up: 1, run: 0, stuck: 0, ground: zone.ground(spot[0], spot[1]) });
        if (R() < 0.13) { p.still = 6 + R() * 25; p.wantPhone = R() < 0.6 ? 1 : 0; }
        if (zone.city) { p.route.push(corner(p)); p.heading = Math.atan2(p.route[0][0] - p.x, p.route[0][1] - p.z); if (!p.still) { p.v = p.pace; } }
        return;
      }
    }

    // ---------- walking, being scared, running ----------
    const turnTo = (a, b, most) => { let d = (b - a) % 6.28318; if (d > 3.14159) d -= 6.28318; if (d < -3.14159) d += 6.28318; return a + clamp(d, -most, most); };
    function live(p, dt, bird, f) {
      p.age += dt; p.shout -= dt;
      const dx = p.x - bird.x, dz = p.z - bird.z, dy = bird.y - (p.ground + 1), away = Math.hypot(dx, dz), all = Math.hypot(away, dy);
      let wx = 0, wz = 0;
      // Scared? A fast bird frightens from further away, most of all when it comes straight at you
      const coming = away > 0.1 ? -(dx * -bird.vx + dz * -bird.vz) / (away * Math.max(bird.v, 1)) : 1, reach = (3.2 + bird.v * (0.32 + 0.38 * Math.max(0, coming))) / p.brave;
      if (all < reach && dy < 15 && bird.v > 0.8 || all < 2.2) {
        p.alarm += dt * (1 + 1.5 * (1 - all / Math.max(reach, 2.2)));
        if (p.state === 'walk' && p.alarm > p.slow) {
          p.state = 'flee'; p.still = 0; p.wantPhone = 0; p.route.length = 0;
          p.panic = R() < 0.3 ? 1 : 0; p.cower = all < 9 && R() < 0.25 ? 0.9 + R() : 0;
          if (p.shout <= 0 && R() < 0.16) { p.shout = 4; f.events.push({ kind: 'scream', strength: clamp(1 - all / 45, 0.1, 1), pitch: p.pitch * (0.9 + R() * 0.25), side: clamp((dx * f.right.x + dz * f.right.z) / 12, -1, 1), x: zone.x + p.x, y: p.ground + 1.6, z: zone.z + p.z }); }
        }
        if (p.state === 'flee') p.calm = 2.2 + R() * 2.5;
      } else p.alarm = Math.max(0, p.alarm - dt);
      let want = 0, quick = 2.4;
      if (p.state === 'flee') {
        p.calm -= dt; p.cower -= dt;
        if (p.cower <= 0) {
          // to the side of the bird's path, and away from it
          let sx = -bird.vz, sz = bird.vx; const l = Math.hypot(sx, sz) || 1, m = sx * dx + sz * dz >= 0 ? 1 : -1, k = bird.v > 5 ? 1.1 : 0; sx *= m / l * k; sz *= m / l * k;
          wx = dx / (away || 1) + sx; wz = dz / (away || 1) + sz;
          if (p.wall > 0) { p.wall -= dt; wx = p.tx; wz = p.tz; }       // along the wall for a moment
          want = p.fast * (0.75 + 0.25 * smooth(0, 2.5, p.calm)); quick = 7.5;
        } else quick = 9;
        if (p.calm <= 0) { p.state = 'walk'; p.still = R() < 0.5 ? 1 + R() * 2.5 : 0; findWay(p); }
      } else if (p.still > 0) { p.still -= dt; if (p.still <= 0) p.wantPhone = 0; }
      else {
        if (!p.route.length) { if (zone.city) choose(p); else { const a = R() * 6.283, r = Math.sqrt(R()) * zone.reach * 0.8, x = Math.cos(a) * r, z = Math.sin(a) * r; if (zone.ground(x, z) > 1.5) p.route.push([x, z]); if (R() < 0.4) p.still = 2 + R() * 9; } }
        const to = p.route[0];
        if (to) {
          wx = to[0] - p.x; wz = to[1] - p.z; const left = Math.hypot(wx, wz); want = p.pace;
          if (to[2] && !to.going) {        // at the kerb
            if (traffic.greenLeft(to[2].avenue, to[2].group) > to[2].long / Math.max(p.pace, 1.35) + 0.3) to.going = true; else want = 0;
          }
          if (to.going) want = Math.max(1.45, p.pace);
          if (left < 0.5) p.route.shift();
        }
      }
      // give each other room
      if (want > 0) { const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l; }
      let ax = 0, az = 0;
      for (const q of p.around) {
        if (!q.on || q.state === 'limp') continue;
        const ex = p.x - q.x, ez = p.z - q.z, d = Math.hypot(ex, ez) || 0.01; if (d > 2.6) continue;
        if (d < 0.75) { ax += ex / d * (0.75 - d) * 5; az += ez / d * (0.75 - d) * 5; }
        const front = -(ex * wx + ez * wz) / d; if (front > 0.7 && want > 0 && p.state === 'walk') { const o = (ex * wz - ez * wx) >= -0.05 ? 1 : -1, k = (1 - d / 2.6) * 0.9; ax += wz * o * k; az -= wx * o * k; }
      }
      const tx = wx * want + ax, tz = wz * want + az, k = 1 - Math.exp(-quick * dt);
      p.vx += (tx - p.vx) * k; p.vz += (tz - p.vz) * k;
      let nx = p.x + p.vx * dt, nz = p.z + p.vz * dt; zone.outside(nx, nz, 0.32);
      if (p.state === 'flee' && p.wall <= 0 && Math.hypot(spot[0] - nx, spot[1] - nz) > 0.6 * p.v * dt && p.v > 0.5) { const ox = spot[0] - nx, oz = spot[1] - nz, l = Math.hypot(ox, oz), m = (-oz * dx + ox * dz) > 0 ? 1 : -1; p.wall = 0.6; p.tx = -oz / l * m; p.tz = ox / l * m; }
      nx = spot[0]; nz = spot[1];
      if (zone.city) for (const c of traffic.near) { const d = traffic.gapTo(c, nx, C.Y + 0.8, nz); if (d < 0.3) { const e = 0.1, gx = traffic.gapTo(c, nx + e, C.Y + 0.8, nz) - d, gz = traffic.gapTo(c, nx, C.Y + 0.8, nz + e) - d, l = Math.hypot(gx, gz) || 1; nx += gx / l * (0.3 - d); nz += gz / l * (0.3 - d); } }
      if (!zone.city && (zone.ground(nx, nz) < 0.7 || Math.hypot(nx, nz) > zone.reach + 25)) { nx = p.x; nz = p.z; p.route.length = 0; if (p.state === 'flee' && p.wall <= 0) { p.wall = 0.7; p.tx = -dz / away; p.tz = dx / away; } }
      const v = Math.hypot(nx - p.x, nz - p.z) / Math.max(dt, 1e-4); p.x = nx; p.z = nz; p.v += (Math.min(v, 7) - p.v) * Math.min(1, dt * 10);
      if (want > 0.5 && p.v < 0.15 && p.state === 'walk') { if ((p.stuck += dt) > 4) { p.stuck = 0; findWay(p); choose.length; } } else p.stuck = 0;
      if (p.v > 0.25) p.heading = turnTo(p.heading, Math.atan2(p.vx, p.vz), dt * (p.state === 'flee' ? 9 : 4.5));
      // a stride gets longer with speed: about 1.4 m walking and 3 m running
      p.stride += p.v * dt / (p.tall * (0.62 + 0.60 * Math.min(p.v, 1.6) + 0.52 * Math.max(0, p.v - 1.6)));
      const e = (rate) => 1 - Math.exp(-rate * dt), flee = p.state === 'flee';
      p.duck += ((flee && p.cower > 0 ? 1 : 0) - p.duck) * e(9); p.armsUp += ((flee && p.panic && p.cower <= 0 ? 1 : 0) - p.armsUp) * e(6); p.phone += (p.wantPhone - p.phone) * e(3);
      p.sway = Math.sin(p.age * 0.6) * 0.012; p.breath = Math.sin(p.age * (flee ? 7 : 1.7)) * 0.012;
      // heads follow the bird
      let ly = 0, lx = p.phone * 0.5;
      if (all < 48 && dy < 45 && (!p.phone || all < 20)) { let d = (Math.atan2(-dx, -dz) - p.heading) % 6.28318; if (d > 3.14159) d -= 6.28318; if (d < -3.14159) d += 6.28318; if (Math.abs(d) < 2.2) { ly = clamp(d, -1.15, 1.15); lx = clamp(-Math.atan2(dy - 0.6, away), -0.75, 0.35); } }
      p.lookY += (ly - p.lookY) * e(5); p.lookX += (lx - p.lookX) * e(5);
      p.ground += (zone.ground(p.x, p.z) - p.ground) * e(16);
      pose(p, p.bones, p.ground);
      if (p.up < 1) blend(p, dt);
    }

    // ---------- falling and getting up ----------
    function fall(p, bird, hx, hy, hz, power) {
      const r = p.rag, o = p.bones, h = 1 / 120, speed = Math.max(1, bird.v), tumble = Math.min(11, 2 + bird.v * 0.22) * (R() < 0.75 ? 1 : -0.7) * power, twist = (R() - 0.5) * 9 * power;
      for (let k = 0; k < 13; k++) {
        const F = FROM[k], i = F[0] * 8; let x = o[i], y = o[i + 1], z = o[i + 2]; if (F.length > 1) { rotate(o, F[0], F[1] * p.tall, F[2] * p.tall, F[3] * p.tall); x += spun[0]; y += spun[1]; z += spun[2]; }
        const near = Math.exp(-((x - hx) ** 2 + (y - hy) ** 2 + (z - hz) ** 2) * 4), push = power * HIT.launch * (0.80 + 0.40 * near), j = k * 3;
        // tumble: over the wing, head over heels, and a random twist
        const rx = x - p.x, ry = y - p.ground - 0.95 * p.tall, rz = z - p.z, spinX = tumble * bird.vz / speed + twist * 0.4, spinZ = -tumble * bird.vx / speed + twist * 0.3, tx = twist * rz - spinZ * ry, ty = spinZ * rx - spinX * rz, tz = spinX * ry - twist * rx;
        r.x[j] = x; r.x[j + 1] = y; r.x[j + 2] = z;
        r.old[j] = x - (p.vx + (bird.vx - p.vx) * push + tx + (R() - 0.5) * 0.8) * h; r.old[j + 1] = y - (Math.max(bird.vy, -bird.v * 0.2) * push * 0.6 + (HIT.lift + Math.min(7, bird.v * 0.13)) * power + ty + (R() - 0.5) * 0.6) * h; r.old[j + 2] = z - (p.vz + (bird.vz - p.vz) * push + tz + (R() - 0.5) * 0.8) * h;
      }
      STICKS.forEach(([a, b], n) => { r.long[n] = Math.hypot(r.x[a * 3] - r.x[b * 3], r.x[a * 3 + 1] - r.x[b * 3 + 1], r.x[a * 3 + 2] - r.x[b * 3 + 2]); });
      p.sx = p.x; p.sz = p.z; r.slam = 0; r.told = false; p.state = 'limp'; r.quiet = r.time = r.left = r.down = 0; r.kick = 0.3; r.rest = 0.9 + R() * 1.8; p.up = 1; p.route.length = 0; p.phone = p.wantPhone = 0;
    }
    function limp(p, dt, bird) {
      const r = p.rag, x = r.x, old = r.old, H = 1 / 120; again(p, r, x, old, H, dt, bird); r.left = Math.min(r.left + dt, 0.05); r.time += dt; let speed = 0;
      while (r.left >= H) {
        r.left -= H; speed = 0;
        for (let i = 0; i < 39; i += 3) {
          let vx = (x[i] - old[i]) * 0.9992, vy = (x[i + 1] - old[i + 1]) * 0.9992, vz = (x[i + 2] - old[i + 2]) * 0.9992; const v = Math.hypot(vx, vy, vz), top = 0.34; if (v > top) { vx *= top / v; vy *= top / v; vz *= top / v; } speed += Math.min(v, top);
          old[i] = x[i]; old[i + 1] = x[i + 1]; old[i + 2] = x[i + 2]; x[i] += vx; x[i + 1] += vy - 9.81 * H * H; x[i + 2] += vz;
        }
        for (let n = 0; n < 7; n++) {
          for (let s = 0; s < STICKS.length; s++) pull(x, STICKS[s][0] * 3, STICKS[s][1] * 3, r.long[s], 0);
          for (const [a, b, d] of APART) pull(x, a * 3, b * 3, d * p.tall, 1);
          if (n & 1) hinges(x, p.tall);
          for (let k = 0; k < 13; k++) { const i = k * 3, g = zone.ground(x[i], x[i + 2]) + SIZE[k] * p.tall; if (x[i + 1] < g) x[i + 1] = g; }
        }
        // the whole weight rests on the few points that touch the street, so they rub harder
        const grip = HIT.slide * 9.81 * H * H * Math.min(5, 13 / Math.max(1, r.down)); r.down = 0;
        for (let k = 0; k < 13; k++) {
          const i = k * 3, size = SIZE[k] * p.tall, g = zone.ground(x[i], x[i + 2]) + size;
          if (x[i + 1] <= g + 0.004) { r.down++; const sx = x[i] - old[i], sz = x[i + 2] - old[i + 2], sv = Math.hypot(sx, sz), keep = sv > grip ? (sv - grip) / sv : 0; old[i] = x[i] - sx * keep; old[i + 2] = x[i + 2] - sz * keep; const down = old[i + 1] - x[i + 1]; if (down > 0) { old[i + 1] = x[i + 1] - down * (down > 0.02 ? 0.46 : 0.14); if (down > 0.035) r.slam = Math.max(r.slam, down / H); } }
          if (x[i + 1] < zone.ground(x[i], x[i + 2]) + 6) { zone.outside(x[i], x[i + 2], size); if (zone.city && k % 3 === 0) traffic.shove(x, old, i, size, H); const ex = spot[0] - x[i], ez = spot[1] - x[i + 2]; if (ex * ex + ez * ez > 1e-10) { r.slam = Math.max(r.slam, Math.hypot(x[i] - old[i], x[i + 2] - old[i + 2]) / H * 0.8); x[i] += ex; x[i + 2] += ez; old[i] = x[i] - (x[i] - old[i]) * (Math.abs(ex) > 1e-6 ? -0.45 : 1); old[i + 2] = x[i + 2] - (x[i + 2] - old[i + 2]) * (Math.abs(ez) > 1e-6 ? -0.45 : 1); } }
          // the bird's body and wings keep shoving, whichever way it flies
          const d = toBird(bird, x[i], x[i + 1], x[i + 2]), room = bird.thick + size;
          if (d < room && bird.v > 0.5) { const m = (room - d) / Math.max(d, 0.02); x[i] += toX * m; x[i + 1] += toY * m; x[i + 2] += toZ * m; old[i] += (x[i] - bird.vx * 0.85 * H - old[i]) * 0.35; old[i + 1] += (x[i + 1] - bird.vy * 0.5 * H - old[i + 1]) * 0.35; old[i + 2] += (x[i + 2] - bird.vz * 0.85 * H - old[i + 2]) * 0.35; }
        }
      }
      // hitting the street or a wall: a thump you can hear and feel
      r.wait = (r.wait || 0) - dt; if (r.slam > 4 && r.wait <= 0) { r.wait = 0.32; events.push({ kind: 'slam', strength: Math.min(1, r.slam / 18), x: zone.x + p.x, y: x[1], z: zone.z + p.z }); } r.slam = 0;
      const pace = speed / 13 / H;
      // a flying person bowls over the ones in the way
      if (pace > 4.5) for (const q of people) if (q.on && q !== p && (q.state === 'walk' || q.state === 'flee' || q.state === 'rise') && Math.abs(q.x - p.x) < 0.9 && Math.abs(q.z - p.z) < 0.9 && x[1] - q.ground < 2) {
        const w = { vx: (x[0] - old[0]) / H, vy: 1, vz: (x[2] - old[2]) / H }; w.v = Math.hypot(w.vx, w.vz); fall(q, w, q.x, q.ground + 1, q.z, 0.75); count(q, w.v * 0.8, q.x, q.ground + 1, q.z, true);
      }
      if (speed > 0 && pace < 3 && r.time > 0.5 && !r.told) { r.told = true; const far = Math.hypot(p.x - p.sx, p.z - p.sz); if (far > 6) events.push({ kind: 'flew', strength: far, x: 0, y: 0, z: 0 }); }
      if (speed > 0) r.quiet = speed / 13 / H < 0.35 ? r.quiet + dt : 0;
      p.x = (x[0] + x[3]) / 2; p.z = (x[2] + x[5]) / 2; p.v = 0;
      shapeFrom(p);
      if (r.time > 2 && r.quiet > r.rest || r.time > 16) {        // unharmed: up again
        zone.outside(p.x, p.z, 0.35); p.x = spot[0]; p.z = spot[1]; p.ground = zone.ground(p.x, p.z);
        const up = x[CL * 3] + x[CR * 3] - x[0] - x[3], uz = x[CL * 3 + 2] + x[CR * 3 + 2] - x[2] - x[5]; p.heading = Math.atan2(up, uz);
        p.from.set(p.bones); p.up = 0; p.vx = p.vz = 0; p.state = 'rise'; p.duck = 1; p.armsUp = 0; p.cower = 0; p.lookX = p.lookY = 0;
      }
    }
    // knees only bend backwards and elbows only forwards
    function hinges(x, tall) {
      const rx = x[0] - x[3], ry = x[1] - x[4], rz = x[2] - x[5], ux = x[6] + x[9] - x[0] - x[3], uy = x[7] + x[10] - x[1] - x[4], uz = x[8] + x[11] - x[2] - x[5];
      let fx = ry * uz - rz * uy, fy = rz * ux - rx * uz, fz = rx * uy - ry * ux; const l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
      for (const [a, m, b, way] of BENDS) {
        const A = a * 3, M = m * 3, E = b * 3, d = ((x[M] - (x[A] + x[E]) / 2) * fx + (x[M + 1] - (x[A + 1] + x[E + 1]) / 2) * fy + (x[M + 2] - (x[A + 2] + x[E + 2]) / 2) * fz) * way, want = 0.012 * tall;
        if (d >= want) continue;
        const k = (want - d) * way * 0.25; x[M] += fx * k; x[M + 1] += fy * k; x[M + 2] += fz * k;
        x[A] -= fx * k * 0.5; x[A + 1] -= fy * k * 0.5; x[A + 2] -= fz * k * 0.5; x[E] -= fx * k * 0.5; x[E + 1] -= fy * k * 0.5; x[E + 2] -= fz * k * 0.5;
      }
    }
    const BENDS = [[HL, KL, AL, 1], [HR, KR, AR, 1], [CL, EL, WL, -1], [CR, ER, WR, -1]];
    // Somebody who is already flying or sliding can be hit again, and again: keep them in the air!
    function again(p, r, x, old, H, dt, bird) {
      r.kick -= dt;
      if (r.kick <= 0 && bird.v > 7) {
        let near = 9; for (const i of [0, 6, 12]) near = Math.min(near, toBird(bird, x[i], x[i + 1], x[i + 2]));
        const vx = (x[0] - old[0]) / H, vy = (x[1] - old[1]) / H, vz = (x[2] - old[2]) / H, closing = ((bird.vx - vx) * bird.vx + (bird.vz - vz) * bird.vz) / bird.v;
        if (near < bird.thick + 0.5 * p.tall && closing > 2.5) {
          r.kick = 0.4; r.quiet = 0; r.time = Math.min(r.time, 1); const up = HIT.lift * 0.9 + Math.min(6, bird.v * 0.11), sx = (R() - 0.5) * 12, sz = (R() - 0.5) * 12;
          for (let i = 0; i < 39; i += 3) { const dy = x[i + 1] - x[1], ex = x[i] - x[0], ez = x[i + 2] - x[2]; old[i] = x[i] - (bird.vx * HIT.launch - sz * dy) * H; old[i + 1] = x[i + 1] - (Math.max(0, bird.vy * 0.6) + up + sz * ex - sx * ez) * H; old[i + 2] = x[i + 2] - (bird.vz * HIT.launch + sx * dy) * H; }
          count(p, closing, x[0], x[1], x[2], false); events[events.length - 1].again = true;
        }
      }
      // bodies in a heap push each other apart
      for (const q of limps) if (q !== p && Math.abs(q.x - p.x) < 1.2 && Math.abs(q.z - p.z) < 1.2) for (const i of [0, 6]) for (const j of [0, 6]) {
        const y = q.rag.x, dx = x[i] - y[j], dy = x[i + 1] - y[j + 1], dz = x[i + 2] - y[j + 2], d = Math.hypot(dx, dy, dz), room = 0.34 * p.tall; if (d >= room || d < 1e-4) continue;
        const m = (room - d) / d * 0.3; for (const k of [i, i + 3]) { x[k] += dx * m; x[k + 1] += dy * m; x[k + 2] += dz * m; }
      }
    }
    let limps = [];
    let events = [];
    // every hit within a few seconds of the last one makes the chain longer
    function count(p, speed, x, y, z, bowled) {
      hits++; chain = chainLeft > 0 ? chain + 1 : 1; chainLeft = 2.6;
      events.push({ kind: 'person', strength: Math.min(1, 0.25 + speed / 45), chain, bowled, x: zone.x + x, y, z: zone.z + z });
      if (p.shout <= 1 && (chain === 1 || R() < 0.25)) { p.shout = 3; events.push({ kind: 'scream', strength: 0.9, pitch: p.pitch, side: 0, x: zone.x + x, y, z: zone.z + z }); }
    }
    const pull = (x, a, b, long, only) => { const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], d = Math.hypot(dx, dy, dz) || 1e-5; if (only && d >= long) return; const m = (d - long) / d * 0.5; x[a] += dx * m; x[a + 1] += dy * m; x[a + 2] += dz * m; x[b] -= dx * m; x[b + 1] -= dy * m; x[b + 2] -= dz * m; };
    // metres from the line through the bird's wings; sets toX, toY, toZ: from there to the point
    let toX = 0, toY = 0, toZ = 0;
    const toBird = (b, x, y, z) => { const t = clamp((x - b.x) * b.rx + (y - b.y) * b.ry + (z - b.z) * b.rz, -b.span, b.span); toX = x - b.x - b.rx * t; toY = y - b.y - b.ry * t; toZ = z - b.z - b.rz * t; return Math.hypot(toX, toY, toZ); };
    // bones from the ragdoll's points
    const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion();
    function aim(o, k, yx, yy, yz, xx, xy, xz) {
      Y.set(yx, yy, yz); if (Y.lengthSq() < 1e-8) Y.set(0, 1, 0); Y.normalize(); X.set(xx, xy, xz).addScaledVector(Y, -(xx * Y.x + xy * Y.y + xz * Y.z)); if (X.lengthSq() < 1e-6) X.set(Y.y, -Y.x, 0.01).addScaledVector(Y, -0.01 * Y.z); X.normalize(); Z.crossVectors(X, Y); Q.setFromRotationMatrix(M.makeBasis(X, Y, Z)); const i = k * 8 + 4; o[i] = Q.x; o[i + 1] = Q.y; o[i + 2] = Q.z; o[i + 3] = Q.w;
    }
    function shapeFrom(p) {
      const x = p.rag.x, o = p.bones, m = (a, b, e) => (x[a * 3 + e] + x[b * 3 + e]) / 2, hx = m(HL, HR, 0), hy = m(HL, HR, 1), hz = m(HL, HR, 2), cx = m(CL, CR, 0), cy = m(CL, CR, 1), cz = m(CL, CR, 2), at = (k, a, b, c) => { o[k * 8] = a; o[k * 8 + 1] = b; o[k * 8 + 2] = c; };
      const a = [x[0] - x[3], x[1] - x[4], x[2] - x[5]], c = [x[6] - x[9], x[7] - x[10], x[8] - x[11]];
      aim(o, PEL, cx - hx, cy - hy, cz - hz, ...a); at(PEL, lerp(hx, cx, .06), lerp(hy, cy, .06), lerp(hz, cz, .06)); aim(o, CHE, cx - hx, cy - hy, cz - hz, ...c); at(CHE, lerp(hx, cx, .35), lerp(hy, cy, .35), lerp(hz, cz, .35));
      aim(o, HEA, x[12] - cx, x[13] - cy, x[14] - cz, ...c); at(HEA, cx + Y.x * .06 * p.tall, cy + Y.y * .06 * p.tall, cz + Y.z * .06 * p.tall);
      for (const [k, s, e, q] of [[UL, CL, EL, c], [FL, EL, WL, c], [UR, CR, ER, c], [FR, ER, WR, c], [TL, HL, KL, a], [SL, KL, AL, a], [TR, HR, KR, a], [SR, KR, AR, a]]) { aim(o, k, x[s * 3] - x[e * 3], x[s * 3 + 1] - x[e * 3 + 1], x[s * 3 + 2] - x[e * 3 + 2], ...q); at(k, x[s * 3], x[s * 3 + 1], x[s * 3 + 2]); }
      for (const [k, s] of [[OL, AL], [OR, AR]]) { for (let i = 4; i < 8; i++) o[k * 8 + i] = o[(k - 1) * 8 + i]; turn(o, k, 0, 0.45); at(k, x[s * 3], x[s * 3 + 1], x[s * 3 + 2]); }
    }
    function rise(p, dt) {
      p.age += dt; p.up = Math.min(1, p.up + dt / 1.7); p.duck = 1 - smooth(0.42, 1, p.up); p.stride = 0; p.armsUp = 0;
      pose(p, p.bones, p.ground); mixBones(p, smooth(0, 0.62, p.up));
      if (p.up >= 1) { p.state = 'flee'; p.calm = 1.2; p.panic = 0; p.cower = 0; p.wall = 0; p.alarm = 0; }
    }
    function mixBones(p, t) {
      const o = p.bones, s = p.from;
      for (let i = 0; i < B * 8; i += 8) {
        for (let k = 0; k < 3; k++) o[i + k] = lerp(s[i + k], o[i + k], t);
        const d = o[i + 4] * s[i + 4] + o[i + 5] * s[i + 5] + o[i + 6] * s[i + 6] + o[i + 7] * s[i + 7] < 0 ? -1 : 1; let l = 0;
        for (let k = 4; k < 8; k++) { o[i + k] = lerp(s[i + k] * d, o[i + k], t); l += o[i + k] ** 2; } l = 1 / Math.sqrt(l || 1); for (let k = 4; k < 8; k++) o[i + k] *= l;
      }
      // keep the limbs the right length: rebuild the places from the turns
      for (let k = 1; k < B; k++) { const m = PARENT[k], a = REST[k], b = REST[m], w = k === UL || k === UR ? p.shoulders : 1; rotate(o, m, (a[0] - b[0]) * p.tall * w, (a[1] - b[1]) * p.tall, (a[2] - b[2]) * p.tall); for (let e = 0; e < 3; e++) o[k * 8 + e] = o[m * 8 + e] + spun[e]; }
      // and nothing under the ground
      let low = 1e9; for (let k = 0; k < B; k++) low = Math.min(low, o[k * 8 + 1] - (k === OL || k === OR ? .06 : .09) * p.tall); if (low < p.ground) for (let k = 0; k < B; k++) o[k * 8 + 1] += p.ground - low;
    }
    const blend = (p, dt) => { p.up = Math.min(1, p.up + dt); };

    const bird = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, v: 0, rx: 1, ry: 0, rz: 0, span: 1, thick: 0.10 + 0.40 * Game.config.birdSize };
    let onRoad = [], hits = 0, tick = 0, cx = 0, cy = 0, cz = 0;
    const me = {
      group, people, meshes, get hits() { return hits; }, get zone() { return zone; },
      stats: () => { const s = { on: 0, near: meshes[0].geometry.instanceCount, far: meshes[1].geometry.instanceCount, hits }; for (const p of people) if (p.on) { s.on++; s[p.state] = (s[p.state] || 0) + 1; } return s; },
      // for the cars: metres to the closest person in the way
      inWay(car, reach) {
        const s = Math.sin(car.heading), c = Math.cos(car.heading); let best = 1e3;
        for (const p of onRoad) { const dx = p.x - car.x, dz = p.z - car.z, a = dx * s + dz * c - car.long / 2; if (a > -0.4 && a < Math.min(reach, best) && Math.abs(dx * c - dz * s) < car.wide / 2 + 0.55) best = a; }
        return best;
      },
      update(dt, f, camera) {
        const pos = f.position; let next = null;
        if (city.here && Game.cityEdge(pos.x, pos.z) < 140) next = zone && zone.key === 'c' + city.here.key ? zone : cityZone(city.here);
        else { const v = Game.placeAt(pos.x, pos.z); if (v && v.kind === 'village' && Math.hypot(pos.x - v.x, pos.z - v.z) < 330) next = zone && zone.key === 'v' + v.x + ',' + v.z ? zone : villageZone(v); }
        const fresh = next !== zone; if (fresh) { zone = next; for (const p of people) p.on = false; onRoad = []; }
        group.visible = !!zone; if (!zone) return;
        group.position.set(zone.x, 0, zone.z);
        const px = bird.x, py = bird.y, pz = bird.z;
        Object.assign(bird, { x: pos.x - zone.x, y: pos.y, z: pos.z - zone.z, vx: f.velocity.x, vy: f.velocity.y, vz: f.velocity.z, v: f.speed, rx: f.right.x, ry: f.right.y, rz: f.right.z, span: 2.15 * Game.config.birdSize * (1 - f.tuck * 0.6) });
        if (camera) { cx = camera.position.x - zone.x; cy = camera.position.y; cz = camera.position.z - zone.z; }
        // the bird may move half a metre between two pictures: look along the whole way
        const gone = Math.hypot(bird.x - px, bird.y - py, bird.z - pz), looks = gone < 8 ? Math.min(6, 1 + Math.floor(gone / 0.35)) : 1; tick++; limps = people.filter((p) => p.on && p.state === 'limp');
        events = f.events; chainLeft -= dt; const help = HIT.help * smooth(8, 20, f.speed);
        dt = Math.min(dt, 0.05); let spawned = 0; onRoad.length = 0;
        for (let n = 0; n < zone.count; n++) {
          const p = people[n];
          if (p.on && zone.city && (p.x - bird.x) ** 2 + (p.z - bird.z) ** 2 > 168 * 168) p.on = false;
          if (!p.on) { if (fresh || spawned < 10) { spawned++; spawn(p, f, fresh); if (p.on) { p.wall = 0; p.around = []; p.cower = 0; pose(p, p.bones, p.ground); } } if (!p.on) continue; }
          if (dt > 0) {
            if ((tick + n) % 8 === 0) { p.around.length = 0; for (let m = 0; m < zone.count; m++) { const q = people[m]; if (q !== p && q.on && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 16) p.around.push(q); } }
            if (p.state === 'limp') limp(p, dt, bird); else if (p.state === 'rise') rise(p, dt); else live(p, dt, bird, f);
            if (p.state !== 'limp' && bird.v > 3 && Math.abs(p.x - bird.x) < 6 && Math.abs(p.z - bird.z) < 6 && bird.y - p.ground < 5) touch: for (let k = 1; k <= looks; k++) {
              const back = (1 - k / looks), ox = (bird.x - px) * back, oy = (bird.y - py) * back, oz = (bird.z - pz) * back;
              for (let h = 0.25; h < 1.05; h += 0.18) { const y = p.ground + h * 1.72 * p.tall * (1 - p.duck * 0.45); if (toBird(bird, p.x + ox, y + oy, p.z + oz) < bird.thick + help + 0.20 * p.tall) {
                const strong = 1 + 0.35 * f.dive; fall(p, bird, p.x, y, p.z, strong); count(p, bird.v * strong, p.x, y, p.z, false);
                // a dive-bomb blasts everyone close by off their feet
                if (f.dive > 0.35 || f.snap > 0.3) for (const q of people) if (q.on && q !== p && q.state !== 'limp') { const ex = q.x - p.x, ez = q.z - p.z, e = Math.hypot(ex, ez); if (e < 5.5) { const k = (1 - e / 7) * bird.v * 0.6 / Math.max(e, 0.3), w = { vx: ex * k + bird.vx * 0.25, vy: 2, vz: ez * k + bird.vz * 0.25 }; w.v = Math.hypot(w.vx, w.vz); fall(q, w, q.x, q.ground + 0.9, q.z, 0.9); count(q, w.v, q.x, q.ground + 1, q.z, true); } }
                f.velocity.multiplyScalar(0.985); f.rollRate -= clamp((p.x - bird.x) * bird.rx + (p.z - bird.z) * bird.rz, -1, 1) * 0.8;      // a small bump for the bird too
                break touch;
              } }
            }
          }
          if (zone.city) { const i = near1(p.x), j = near2(p.z); if (Math.abs(p.x - C.avenue(i)) < C.AR || Math.abs(p.z - C.street(j)) < C.SR) onRoad.push(p); }
        }
        // hand the bones to the graphics chip: many-sided bodies close by, simple ones further away
        let rows = 0; const counts = [0, 0]; under.start();
        for (let n = 0; n < zone.count; n++) {
          const p = people[n]; if (!p.on) continue;
          under.add(p.x, p.ground + 0.025, p.z, 0.85, p.state === 'limp' ? 1.3 : 0.95, p.heading);
          data.set(p.bones, rows * WIDE * 4); data.set(p.looks, (rows * WIDE + B * 2) * 4);
          const d = (p.x - cx) ** 2 + (p.z - cz) ** 2 + (p.ground - cy) ** 2, m = d < 1100 ? 0 : 1; meshes[m].userData.row.array[counts[m]++] = rows++;
        }
        for (const m of [0, 1]) { meshes[m].geometry.instanceCount = counts[m]; meshes[m].visible = counts[m] > 0; meshes[m].userData.row.needsUpdate = true; }
        picture.needsUpdate = true;
      },
    };
    return me;
  };
})();
