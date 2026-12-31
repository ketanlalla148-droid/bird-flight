// Forests: tiered firs, umbrella pines, giant redwoods and golden broadleaf trees.
// Every tree is drawn in one of three ways:
//   near = every bough, middle = fewer and bigger boughs, far = a flat picture of the near tree.
(() => {
  // Glue several simple shapes into one, painting each a single colour. (The bird uses this too.)
  Game.mergeShapes = (parts) => {
    const pos = [], nor = [], col = [];
    for (const { geometry, color } of parts) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      const c = new THREE.Color(color);
      for (const v of g.attributes.position.array) pos.push(v);
      for (const v of g.attributes.normal.array) nor.push(v);
      for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return out;
  };

  // What each kind of tree looks like to the physics, as shares of its height.
  //   trunk = radius at the foot, bare = height below which there are only trunks, crown = widest radius
  const KINDS = [
    { name: 'fir', trunk: 0.0150, bare: 0.17, crown: 0.20 },
    { name: 'broadleaf', trunk: 0.0230, bare: 0.36, crown: 0.27 },
    { name: 'redwood', trunk: 0.0260, bare: 0.47, crown: 0.125 },
    { name: 'pine', trunk: 0.0140, bare: 0.50, crown: 0.20 },
  ];
  const trunkAt = (kind, h) => KINDS[kind].trunk * (1 - 0.72 * h + 0.85 * Math.exp(-h * 32));      // wider at the foot

  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ---------- one picture: needle bough | leaf clump | solid needles | solid leaves | bark ----------
  function paintLeaves() {
    const W = 2048, H = 512, canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    c.lineCap = 'round';
    const needle = (x, y, angle, length, light) => {
      c.strokeStyle = `hsl(${72 + random() * 62} ${15 + random() * 14}% ${light - 5 + random() * 24}%)`;
      c.lineWidth = 3.4;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sin(angle) * length, y - Math.cos(angle) * length); c.stroke();
    };
    const twig = (x, y, angle, length, light) => {
      const n = Math.round(length / 3.0);
      for (let i = 0; i < n; i++) {
        const t = i / n, px = x + Math.sin(angle) * length * t, py = y - Math.cos(angle) * length * t, l = 23 * (1 - t * 0.45);
        needle(px, py, angle + 0.7 + random() * 0.3, l, light + t * 14);
        needle(px, py, angle - 0.7 - random() * 0.3, l, light + t * 14);
      }
    };
    // a bough growing from the bottom up, solid in the middle and fingered at the edges
    c.fillStyle = 'hsl(95 26% 17%)';
    c.beginPath(); c.moveTo(186, 511); c.lineTo(86, 400); c.lineTo(80, 260); c.lineTo(160, 110); c.lineTo(256, 50); c.lineTo(352, 110); c.lineTo(432, 260); c.lineTo(426, 400); c.lineTo(326, 511); c.fill();
    for (let i = 0; i < 17; i++) {
      const t = i / 17, y = 508 - t * 446, l = 232 * Math.pow(1 - t, 0.62) * (0.80 + random() * 0.25) + 18;
      twig(256, y, 1.02 - t * 0.35, l, 17 + t * 9);
      twig(256, y - 9, -1.02 + t * 0.35, l, 17 + t * 9);
    }
    twig(256, 511, 0, 494, 22);
    // broad leaves, in a loose round clump
    const leaf = (x, y, s, light) => {
      c.fillStyle = `hsl(${46 + random() * 24} ${36 + random() * 20}% ${light}%)`;
      c.beginPath(); c.ellipse(x, y, s, s * 0.6, random() * 6.283, 0, 6.283); c.fill();
    };
    for (let i = 0; i < 620; i++) {
      // ragged: thick in the middle, loose sprigs at the edge
      const a = random() * 6.283, r = Math.pow(random(), 0.7) * (175 + 55 * Math.sin(a * 5) * Math.sin(a * 3 + 1));
      leaf(768 + Math.cos(a) * r, 256 + Math.sin(a) * r, 10 + random() * 8, 20 + random() * 22 + (i / 620) * 12);
    }
    // solid areas, for the insides of boughs and crowns
    c.save(); c.beginPath(); c.rect(1024, 0, 256, H); c.clip();
    c.fillStyle = 'hsl(95 26% 17%)'; c.fillRect(1024, 0, 256, H);
    for (let i = 0; i < 2600; i++) needle(1024 + random() * 256, random() * H, (random() - 0.5) * 2.4 + 3.14, 14 + random() * 16, 15 + random() * 16);
    c.restore(); c.save(); c.beginPath(); c.rect(1280, 0, 256, H); c.clip();
    c.fillStyle = 'hsl(52 36% 24%)'; c.fillRect(1280, 0, 256, H);
    for (let i = 0; i < 1700; i++) leaf(1280 + random() * 256, random() * H, 8 + random() * 8, 20 + random() * 26);
    c.restore();
    // bark: long ridges and deep cracks. It repeats upwards, so everything is drawn twice, one height apart
    c.save(); c.beginPath(); c.rect(1536, 0, 512, H); c.clip();
    c.fillStyle = '#8a7f76'; c.fillRect(1536, 0, 512, H);
    const strip = (x, y, w, h, color) => { c.fillStyle = color; for (const o of [0, -H]) { c.beginPath(); c.ellipse(x, y + h / 2 + o, w / 2, h / 2, 0, 0, 6.283); c.fill(); } };
    for (let i = 0; i < 520; i++) strip(1536 + random() * 512, random() * H, 5 + random() * 15, 70 + random() * 210, `hsl(${22 + random() * 14} ${8 + random() * 10}% ${46 + random() * 24}% / 0.55)`);
    for (let i = 0; i < 430; i++) strip(1536 + random() * 512, random() * H, 2 + random() * 6, 50 + random() * 190, `hsl(20 14% ${12 + random() * 16}% / 0.75)`);
    c.restore();
    // give see-through pixels a leafy colour, otherwise edges turn black
    const d = c.getImageData(0, 0, W, H).data, data = new Uint8Array(d.length);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const o = (j * W + i) * 4, to = ((H - 1 - j) * W + i) * 4, a = d[o + 3];
      const base = i < 512 ? [44, 60, 38] : [120, 108, 48];
      for (let k = 0; k < 3; k++) data[to + k] = a > 40 ? d[o + k] : base[k];
      data[to + 3] = a;
    }
    const t = new THREE.DataTexture(data, W, H);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }
  const BARK = 0.75;       // everything right of this in the picture is bark

  // ---------- tree shapes, 1 unit tall. Colour = how much light gets in (times the bark's own colour) ----------
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const UP = V(0, 1, 0);
  function shape() {
    const pos = [], nor = [], uv = [], col = [], index = [];
    const s = {
      point(p, n, u, v, shade, tone) {
        pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(u, v);
        if (tone) col.push(tone[0] * shade, tone[1] * shade, tone[2] * shade); else col.push(shade, shade, shade);
        return pos.length / 3 - 1;
      },
      strip(a, b, c, d) { index.push(a, b, c, c, b, d); },
      // A round limb through a list of [place, radius]. Bark repeats `turns` times along it.
      limb(line, sides, turns, tone) {
        let last = null;
        line.forEach(([p, r], i) => {
          const along = (line[i + 1] || line[i])[0].clone().sub((line[i - 1] || line[i])[0]).normalize();
          const a = V(0, 0, 1).cross(along); if (a.lengthSq() < 0.01) a.set(1, 0, 0); a.normalize();
          const b = along.clone().cross(a), row = [];
          for (let k = 0; k <= sides; k++) {
            const t = k / sides * 6.2832, n = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t));
            row.push(s.point(p.clone().addScaledVector(n, r), n, BARK + 0.004 + (line[0][1] > 0.022 ? 0.242 : 0.09) * k / sides, i / (line.length - 1) * turns, 0.75, tone));
          }
          if (last) for (let k = 0; k < sides; k++) s.strip(last[k], last[k + 1], row[k], row[k + 1]);
          last = row;
        });
      },
      trunk(kind, height, sides, tone, turns, bend = 0) {
        const heights = [-0.03, 0.012, 0.035, 0.10, 0.3, 0.55, 0.8, 1].filter((h, i) => sides > 6 || i % 2 === 0 || i === 7);
        s.limb(heights.map((h) => [V(bend * Math.sin(h * 3), h * height, bend * Math.sin(h * 4.4 + 1) * 0.6 - bend * 0.5), trunkAt(kind, Math.max(0, h * height))]), sides, turns, tone);
      },
      // One bough: a thick wedge with a ridge along the top, drooping at the end, with needles along its edges.
      bough(from, a, length, width, droop, lift, rows, inside, out3) {
        const out = V(Math.cos(a), 0, Math.sin(a)), side = V(-out.z, 0, out.x);
        let last = null;
        for (let m = 0; m <= rows; m++) {
          const q = m / rows, w = width * [0.42, 1, 0.92, 0.62][Math.round(q * 3)] * 0.5, thick = width * 0.20 * (1 - q * 0.8);
          const mid = from.clone().addScaledVector(out, length * q);
          mid.y += length * (lift * q - droop * q * q);
          const slope = lift - 2 * droop * q, top = V(-out.x * slope, 1, -out.z * slope).normalize();
          const body = V(out.x * 0.55, 0.55, out.z * 0.55);                      // partly the shape of the whole tree
          const light = inside + (1 - inside) * Math.pow(q, 0.8);
          const n = (k) => top.clone().multiplyScalar(0.75).addScaledVector(side, k * 0.62).add(body).normalize();
          const L = mid.clone().addScaledVector(side, -w); L.y -= w * 0.42;
          const R = mid.clone().addScaledVector(side, w); R.y -= w * 0.42;
          const T = mid.clone(); T.y += thick;
          const vv = 0.015 + q * 0.97;
          const row = [s.point(L, n(-1), 0.004, vv, light * 0.92), s.point(T, n(0), 0.125, vv, light), s.point(R, n(1), 0.246, vv, light * 0.92)];
          if (out3) {      // the dark underside
            const B = mid.clone(); B.y -= thick * 0.9 + w * 0.30;
            const down = V(out.x * 0.3, -0.8, out.z * 0.3).normalize();
            row.push(s.point(L, down, 0.004, vv, light * 0.42), s.point(B, down, 0.125, vv, light * 0.32), s.point(R, down, 0.246, vv, light * 0.42));
          }
          if (last) {
            s.strip(last[0], last[1], row[0], row[1]); s.strip(last[1], last[2], row[1], row[2]);
            if (out3) { s.strip(last[4], last[3], row[4], row[3]); s.strip(last[5], last[4], row[5], row[4]); }
          }
          last = row;
        }
      },
      // A lumpy solid ball of leaves
      blob(c, rx, ry, detail, low, high) {
        const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, q = V(0, 0, 0);
        for (let i = 0; i < p.count; i += 3) {
          const ids = [];
          const f = V(0, 0, 0);
          for (let k = 0; k < 3; k++) f.add(q.fromBufferAttribute(p, i + k));
          const ax = Math.abs(f.x), ay = Math.abs(f.y), az = Math.abs(f.z), flat = ax > ay && ax > az ? ['z', 'y'] : ay > az ? ['x', 'z'] : ['x', 'y'];
          for (let k = 0; k < 3; k++) {
            q.fromBufferAttribute(p, i + k);
            const bump = 1 + 0.20 * Math.sin(q.x * 5.1 + c.y * 40) * Math.sin(q.z * 4.7 + c.x * 50) + 0.10 * Math.sin(q.y * 7 + c.z * 60);
            const at = V(c.x + q.x * rx * bump, c.y + q.y * ry * bump, c.z + q.z * rx * bump);
            const n = q.clone().multiplyScalar(0.8).add(V(at.x * 1.6, 0.12, at.z * 1.6)).normalize();
            ids.push(s.point(at, n, 0.6875 + 0.054 * q[flat[0]], 0.5 + 0.216 * q[flat[1]] + c.x * 3, low + (high - low) * (0.5 + q.y * 0.5)));
          }
          index.push(...ids);
        }
      },
      // A flat spray of leaves, facing any way
      card(mid, size, normal, shade) {
        const face = V(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), u = UP.clone().cross(face).normalize(), v = face.clone().cross(u);
        const corner = (x, y) => s.point(mid.clone().addScaledVector(u, x * size).addScaledVector(v, y * size), normal, 0.375 + x * 0.115, 0.5 + y * 0.46, shade);
        s.strip(corner(-1, -1), corner(1, -1), corner(-1, 1), corner(1, 1));
      },
      done() {
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(index);
        return g;
      },
    };
    return s;
  }

  const make = [
    // fir: tier upon tier of drooping boughs
    (fine) => {
      seed = 11;
      const s = shape(), rings = fine ? 13 : 8;
      s.trunk(0, 0.96, fine ? 8 : 4, [0.60, 0.47, 0.40], 3);
      for (let r = 0; r < rings; r++) {
        const t = r / (rings - 1), y = 0.215 + 0.725 * Math.pow(t, 0.90), n = Math.max(3, Math.round((fine ? 11 : 6.5) * (1 - t * 0.55)));
        for (let k = 0; k < n; k++) {
          const a = k / n * 6.283 + r * 2.4 + random() * 0.3, length = (0.178 * Math.pow(1 - t, 0.80) + 0.026) * (0.84 + random() * 0.32);
          s.bough(V(0, y + random() * 0.012, 0), a, length, length * (fine ? 0.56 : 0.95), 0.62 - t * 0.35, 0.10 + t * 0.55, fine ? 3 : 2, 0.30, fine);
        }
      }
      for (let k = 0; k < 3; k++) s.bough(V(0, 0.90, 0), k * 2.09, 0.022, 0.03, -2.2, 2.2, 2, 0.8, false);
      return s.done();
    },
    // broadleaf: a trunk that splits into limbs, each carrying a round cloud of leaves
    (fine) => {
      seed = 23;
      const s = shape(), bark = [0.80, 0.70, 0.60];
      s.trunk(1, 0.50, fine ? 8 : 4, bark, 2, 0.012);
      const clouds = [[0, 0.80, 0, 0.150, 0.155]];
      for (let k = 0; k < 6; k++) {
        const a = k * 1.047 + random() * 0.4, r = 0.125 + random() * 0.045, y = 0.50 + (k % 3) * 0.088 + random() * 0.04;
        clouds.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.105 + random() * 0.03, 0.092 + random() * 0.025]);
      }
      for (const [x, y, z, rx, ry] of clouds) {
        if (fine) s.limb([[V(0, 0.30, 0), 0.011], [V(x * 0.45, y * 0.62 + 0.08, z * 0.45), 0.008], [V(x, y, z), 0.004]], 5, 1, bark);
        s.blob(V(x, y, z), rx * 0.86, ry * 0.86, fine ? 2 : 1, 0.40, 0.92);
        const n = fine ? 16 : 5;
        for (let i = 0; i < n; i++) {
          const h = 1 - 2 * (i + 0.5) / n, a = i * 2.4, w = Math.sqrt(1 - h * h), d = V(Math.cos(a) * w, h, Math.sin(a) * w);
          s.card(V(x + d.x * rx * 0.86, y + d.y * ry * 0.86, z + d.z * rx * 0.86), (fine ? 0.056 : 0.085) * (0.8 + random() * 0.4), d.clone().add(V(x * 2, 0.1, z * 2)).normalize(), 0.70 + 0.28 * h);
        }
      }
      return s.done();
    },
    // redwood: a giant bare column with buttressed roots, and a high narrow crown
    (fine) => {
      seed = 37;
      const s = shape(), rings = fine ? 13 : 8;
      s.trunk(2, 0.97, fine ? 12 : 6, [0.92, 0.52, 0.38], 5);
      if (fine) for (let k = 0; k < 6; k++) {       // roots
        const a = k * 1.047 + random() * 0.5, o = V(Math.cos(a), 0, Math.sin(a));
        s.limb([[o.clone().multiplyScalar(0.017).setY(0.055), 0.004], [o.clone().multiplyScalar(0.037).setY(0.016), 0.008], [o.clone().multiplyScalar(0.062).setY(-0.012), 0.005]], 5, 1, [0.82, 0.46, 0.34]);
      }
      if (fine) for (let k = 0; k < 7; k++) {       // broken old branches
        const a = random() * 6.283, y = 0.26 + k * 0.03, o = V(Math.cos(a), 0, Math.sin(a));
        s.limb([[V(0, y, 0), 0.0032], [o.clone().multiplyScalar(0.036 + random() * 0.02).setY(y + 0.005), 0.0012]], 4, 1, [0.6, 0.45, 0.38]);
      }
      for (let r = 0; r < rings; r++) {
        const t = r / (rings - 1), y = 0.50 + 0.455 * t, n = Math.max(3, Math.round((fine ? 9 : 5.6) * (1 - t * 0.4)));
        for (let k = 0; k < n; k++) {
          const a = k / n * 6.283 + r * 2.1 + random() * 0.6, length = (0.112 * Math.pow(1 - t, 0.6) * (r === 0 ? 0.75 : 1) + 0.020) * (0.72 + random() * 0.5);
          s.bough(V(0, y + random() * 0.015, 0), a, length, length * (fine ? 0.62 : 1.05), 0.75 - t * 0.5, 0.05 + t * 0.6, fine ? 3 : 2, 0.30, fine);
        }
      }
      for (let k = 0; k < 3; k++) s.bough(V(0, 0.935, 0), k * 2.09, 0.020, 0.026, -2.4, 2.4, 2, 0.8, false);
      return s.done();
    },
    // pine: a slim leaning trunk with flat umbrellas of needles near the top
    (fine) => {
      seed = 51;
      const s = shape(), bark = [0.95, 0.60, 0.42], bend = 0.022;
      s.trunk(3, 0.94, fine ? 8 : 4, bark, 3, bend);
      const middle = (h) => V(bend * Math.sin(h / 0.94 * 3), h, bend * Math.sin(h / 0.94 * 4.4 + 1) * 0.6 - bend * 0.5);
      for (let k = 0; k < 10; k++) {
        const t = k / 9, y = 0.53 + 0.42 * t, a = k * 2.4 + random() * 0.4, r = 0.125 * (1 - t * 0.92) * (0.8 + random() * 0.35), base = middle(Math.min(y, 0.94));
        const tip = base.clone().add(V(Math.cos(a) * r, 0.035 * (1 - t), Math.sin(a) * r)), size = 0.082 * (1.12 - t * 0.35), n = fine ? 9 : 5;
        if (fine) s.limb([[base, 0.0065], [base.clone().lerp(tip, 0.55).add(V(0, -0.006, 0)), 0.0045], [tip, 0.002]], 4, 1, bark);
        for (let i = 0; i < n; i++) s.bough(tip.clone().add(V(0, -0.005, 0)), i / n * 6.283 + k, size * (0.8 + random() * 0.4), size * (fine ? 0.72 : 1.2), 0.55, 0.42, fine ? 3 : 2, 0.62, fine);
      }
      return s.done();
    },
  ];

  // ---------- where trees grow ----------
  // Groves of giant redwoods: 0 = none, 1 = in the middle of one
  Game.groveAt = (x, z) => Game.smooth(0.16, 0.27, Game.noise(x * 0.00135 + 60.3, z * 0.00135 - 22.8) + 0.10 * Game.noise(x * 0.008, z * 0.008 + 5));
  // 0 = open meadow, 1 = thick forest
  Game.forestAt = (x, z, height, slope) => {
    if (height < 1.8 || height > 290 || slope > 0.36) return 0;
    const site = Game.siteAt(x, z);       // keep trees off tunnels, arches and waterfalls
    if (site && (site.bare ? site.bare(x, z) : Math.hypot(site.f.x - x, site.f.z - z) < (site.solidReach || site.reach * 0.75))) return 0;
    if (Game.isBuilt && Game.isBuilt(x, z)) return 0;
    if (Game.roadAt(x, z) < 11) return 0;
    if (Game.cityEdge(x, z) < 0) return 0.42;                 // the city park
    const patch = Game.noise(x * 0.0026 + 40.2, z * 0.0026 - 13.6) + 0.55 * Game.noise(x * 0.0105, z * 0.0105 + 70);
    // the tree line is ragged: trees climb higher in some places than in others
    const line = 215 + 55 * Game.noise(x * 0.0043 - 8, z * 0.0043 + 31);
    return Math.max(Game.smooth(-0.14, 0.12, patch), Game.groveAt(x, z) * (1 - Game.smooth(90, 130, height)))
      * Game.smooth(1.8, 5, height) * (1 - Game.smooth(line - 45, line + 20, height)) * (1 - Game.smooth(0.26, 0.36, slope));
  };

  const CELL = 480;
  function* plantCell(cx, cz) {
    const x0 = cx * CELL, z0 = cz * CELL;
    // random numbers that are always the same for the same place
    let s = (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0;
    const rnd = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // the skyline towards sunset and sunrise, for mountain shadows
    const G = 9, gap = CELL / (G - 1), west = new Float32Array(G * G), east = new Float32Array(G * G), pair = [0, 0];
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const x = x0 + i * gap, z = z0 + j * gap;
        Game.horizonAt(x, z, Game.heightAt(x, z) + 14, pair);
        west[j * G + i] = pair[0]; east[j * G + i] = pair[1];
      }
      if (j % 3 === 2) yield;
    }
    const between = (grid, x, z) => {
      const gx = Math.min(x / gap, G - 1.001), gz = Math.min(z / gap, G - 1.001), i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j, o = j * G + i;
      return (grid[o] * (1 - u) + grid[o + 1] * u) * (1 - v) + (grid[o + G] * (1 - u) + grid[o + G + 1] * u) * v;
    };
    const place = [], look = [];
    let low = Infinity, high = -Infinity;
    // two rounds: giant redwoods with wide lanes between them, then everything else
    for (const giants of [true, false]) {
      const count = Math.floor(CELL / (giants ? Game.config.world.redwoodSpacing : Game.config.world.treeSpacing)), step = CELL / count;
      for (let j = 0; j < count; j++) {
        for (let i = 0; i < count; i++) {
          const x = (i + 0.14 + rnd() * 0.72) * step, z = (j + 0.14 + rnd() * 0.72) * step;
          const chance = rnd(), size = rnd(), shade = rnd(), turn = rnd(), pick = rnd();
          const wx = x0 + x, wz = z0 + z, grove = Game.groveAt(wx, wz);
          if (giants ? grove < 0.35 : chance < grove * 0.985) continue;
          const y = Game.heightAt(wx, wz);
          if (y < 1.8 || y > (giants ? 120 : 290)) continue;
          const dx = Game.heightAt(wx + 3, wz) - y, dz = Game.heightAt(wx, wz + 3) - y;
          const slope = 1 - 3 / Math.hypot(dx, 3, dz);
          const density = Game.forestAt(wx, wz, y, slope);
          const lone = !giants && slope < 0.2 && y > 2.2 && y < 200 && !(Game.isBuilt && Game.isBuilt(wx, wz)) ? 0.012 : 0;     // the odd lone tree in a meadow
          if (chance > density * 0.94 + lone) continue;
          const site = Game.siteAt(wx, wz);
          if (site && (site.bare ? site.bare(wx, wz) : Math.hypot(site.f.x - wx, site.f.z - wz) < 135)) continue;
          let kind, tall;
          if (giants) { kind = 2; tall = 46 + size * 32; } else {
            // near the tree line trees are stunted and thin out; young ones grow at the forest edge
            const harsh = Game.smooth(130, 270, y);
            const gold = Game.smooth(0.0, 0.35, Game.noise(wx * 0.0058 + 3, wz * 0.0058 + 90) + 0.12) * (1 - Game.smooth(55, 115, y)) * 0.9 + 0.03;
            const dry = Game.smooth(-0.1, 0.3, Game.noise(wx * 0.0041 - 50, wz * 0.0041 + 12));
            const alone = density < 0.1;
            kind = harsh < 0.1 && (pick < gold || alone) ? 1 : (pick * 7.3) % 1 < dry * 0.75 ? 3 : 0;
            tall = (kind === 1 ? 15 + size * 11 : kind === 3 ? 21 + size * 13 : 17 + size * size * 21)
              * (1 - 0.66 * harsh) * (alone ? 0.95 : 0.60 + 0.40 * Math.min(1, density * 1.5));
          }
          place.push(wx, y - 0.35, wz, tall);
          look.push(turn * 6.283, shade, Math.round(between(west, x, z) * 255) + Math.min(0.996, between(east, x, z)), kind);
          if (y < low) low = y;
          if (y > high) high = y;
        }
        if (j % 6 === 5) yield;
      }
    }
    if (!place.length) return null;
    return { place: new Float32Array(place), look: new Float32Array(look), low, high, count: place.length / 4 };
  }

  // ---------- drawing ----------
  Game.createTrees = (scene, renderer) => {
    const { shared } = Game;
    const { treeDistance, buildTime } = Game.config.world;
    const MIDDLE = 520;                        // beyond this, trees are flat pictures
    const range = { near: 115 };               // within this, every bough is drawn (changes with the quality setting)
    const leaves = paintLeaves(), COUNT = KINDS.length;

    const PLACE_GLSL = `
      attribute vec4 place;      // position, height
      attribute vec4 look;       // turn, shade, skylines (two numbers in one), kind
      uniform vec4 gust;         // where the bird is, and how much air it pushes
      varying vec3 vTint;
      varying vec2 vSkyline;
      vec3 treeTint(vec4 look) {
        float s = look.y;
        if (look.w < 0.5) return mix(vec3(0.50, 0.68, 0.66), vec3(1.12, 1.02, 0.70), s);
        if (look.w < 1.5) return mix(mix(vec3(0.74, 0.88, 0.42), vec3(1.55, 0.92, 0.28), smoothstep(0.10, 0.55, s)), vec3(1.70, 0.46, 0.18), smoothstep(0.66, 0.95, s));
        if (look.w < 2.5) return mix(vec3(0.60, 0.72, 0.60), vec3(1.16, 1.00, 0.62), s);
        return mix(vec3(0.58, 0.80, 0.74), vec3(1.02, 1.04, 0.78), s);
      }
      vec2 skylines(float packed) { return vec2(floor(packed) / 255.0, fract(packed)); }`;
    const SHAPE_GLSL = `
      float c = cos(look.x), s = sin(look.x);
      mat2 spin = mat2(c, s, -s, c);
      float wide = 0.90 + 0.28 * fract(look.y * 7.3);
      vec3 transformed = position * place.w;
      transformed.xz = spin * transformed.xz * wide;
      float sway = position.y * position.y * min(place.w, 24.0) * 0.016;
      transformed.x += sin(time * 1.3 + place.x * 0.06 + place.z * 0.04) * sway + sin(time * 3.7 + position.x * 25.0 + place.z) * sway * 0.18;
      transformed.z += cos(time * 1.1 + place.z * 0.05) * sway;
      transformed += place.xyz;
      // boughs bend away from the passing bird, trunks don't
      vec3 fromBird = transformed - gust.xyz;
      float gustNear = (1.0 - smoothstep(1.0, 9.0, length(fromBird))) * step(uv.x, ${BARK.toFixed(2)});
      transformed += (normalize(fromBird + vec3(0.001)) * vec3(1.6, 0.5, 1.6) + sin(time * 34.0 + position.zxy * 30.0) * 0.22) * gustNear * gust.w * position.y;`;

    function treeMaterial() {
      const m = new THREE.MeshLambertMaterial({ map: leaves, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.4, alphaToCoverage: true });
      m.onBeforeCompile = (shader) => {
        shader.uniforms.gust = shared.gust;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\nuniform float time;\n${PLACE_GLSL}\nvarying vec2 vWhere;`)
          .replace('#include <beginnormal_vertex>', `
            vec3 objectNormal = normal;
            { float c0 = cos(look.x), s0 = sin(look.x); objectNormal.xz = mat2(c0, s0, -s0, c0) * objectNormal.xz; }`)
          .replace('#include <begin_vertex>', `${SHAPE_GLSL}
            vTint = treeTint(look); vSkyline = skylines(look.z); vWhere = place.xz;`);
        Game.withSunlight(shader);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>\nvarying vec3 vTint;\nvarying vec2 vWhere, vSkyline;\n${Game.glsl.textures}`)
          // on hair-thin triangles the graphics chip can overshoot vColor (even below zero), which made blue-black
          // and white specks in the forest: always clamp it
          .replace('#include <color_fragment>', `
            vec3 inside = clamp(vColor, 0.0, 1.0);
            float isLeaf = 1.0 - step(${BARK.toFixed(2)}, vMapUv.x), leafLight = inside.g * isLeaf;
            diffuseColor.rgb *= inside * mix(vec3(1.0), vTint, isLeaf);
            diffuseColor.a = max(diffuseColor.a, 1.0 - isLeaf);
            // a tree between you and the bird dissolves
            float eyeAway = length(vViewPosition);
            if (eyeAway < 8.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > smoothstep(2.5, 8.0, eyeAway)) discard;
            sunlight = sunOver(vSkyline) * cloudShade(vWhere);`)
          .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal + vec3(0.0, 0.0001, 0.0));\nvec3 nonPerturbedNormal = normal;')
          .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
            {
              // low sun glows through leaves from behind
              float through = pow(max(dot(-geometryViewDir, (viewMatrix * vec4(LIGHT, 0.0)).xyz), 0.0), 3.0);
              reflectedLight.directDiffuse += diffuseColor.rgb * lamp * through * sunlight * 1.0 * leafLight * leafLight;
            }
            ${Game.rimLight(1.5)}`);
      };
      return m;
    }
    const material = treeMaterial();
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leaves, alphaTest: 0.35, side: THREE.DoubleSide });
    depth.onBeforeCompile = (shader) => {
      shader.uniforms.time = shared.time;
      shader.uniforms.gust = shared.gust;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float time;\n${PLACE_GLSL}`)
        .replace('#include <begin_vertex>', SHAPE_GLSL);
    };

    // A list of trees that is filled in again every frame with the ones in range.
    function batch(geometry, most) {
      const place = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
      const look = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('place', place);
      geometry.setAttribute('look', look);
      geometry.instanceCount = 0;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.customDepthMaterial = depth;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      let n = 0;
      return {
        mesh, geometry,
        add(cell, o) {
          if (n >= most) return;
          for (let k = 0; k < 4; k++) { place.array[n * 4 + k] = cell.place[o + k]; look.array[n * 4 + k] = cell.look[o + k]; }
          n++;
        },
        send() {
          geometry.instanceCount = n;
          mesh.visible = n > 0;
          for (const a of [place, look]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
          n = 0;
        },
      };
    }
    const near = make.map((m) => batch(m(true), 700)), middle = make.map((m) => batch(m(false), 6000));

    // ---------- photograph each near tree once, for the far forests ----------
    function photograph() {
      const W = 128, H = 256;
      const targets = [0, 1].map(() => new THREE.WebGLRenderTarget(W * COUNT, H, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.NoColorSpace }));
      const cam = new THREE.OrthographicCamera(-0.27, 0.27, 1.02, -0.06, -2, 2);
      const stage = new THREE.Scene();
      const color = new THREE.Color(), oldColor = renderer.getClearColor(new THREE.Color()), oldAlpha = renderer.getClearAlpha();
      for (let kind = 0; kind < COUNT; kind++) {
        const g = new THREE.BufferGeometry(), from = near[kind].geometry;
        for (const n of ['position', 'normal', 'uv', 'color']) g.setAttribute(n, from.attributes[n]);
        g.setIndex(from.index);
        targets.forEach((target, normals) => {
          const m = new THREE.ShaderMaterial({
            side: THREE.DoubleSide, uniforms: { map: { value: leaves } },
            vertexShader: 'attribute vec3 color; varying vec3 vN, vC; varying vec2 vUv; void main() { vN = normal; vUv = uv; vC = color; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
            fragmentShader: `uniform sampler2D map; varying vec3 vN, vC; varying vec2 vUv;
              void main() { vec4 t = texture2D(map, vUv); vec3 k = clamp(vC, 0.0, 1.0); if (t.a < 0.4 && vUv.x < ${BARK.toFixed(2)}) discard;
              gl_FragColor = ${normals ? 'vec4(normalize(vN) * 0.5 + 0.5, k.g)' : 'vec4(sqrt(t.rgb * k), 1.0)'}; }`,
          });
          const mesh = new THREE.Mesh(g, m);
          mesh.frustumCulled = false;
          stage.add(mesh);
          target.viewport.set(kind * W, 0, W, H);
          target.scissor.set(kind * W, 0, W, H);
          target.scissorTest = true;
          renderer.setRenderTarget(target);
          renderer.setClearColor(normals ? color.setRGB(0.5, 0.8, 0.7) : kind === 1 ? color.setRGB(0.52, 0.50, 0.30) : color.setRGB(0.22, 0.27, 0.17), 0);
          renderer.clear();
          renderer.render(stage, cam);
          stage.remove(mesh);
          m.dispose();
        });
      }
      renderer.setRenderTarget(null);
      renderer.setClearColor(oldColor, oldAlpha);
      return targets.map((t) => t.texture);
    }
    const [photo, photoNormal] = photograph();
    const farMaterial = new THREE.MeshLambertMaterial({ alphaToCoverage: true });
    farMaterial.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { gust: shared.gust, eye: shared.eye, photo: { value: photo }, photoNormal: { value: photoNormal } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          ${PLACE_GLSL}
          uniform vec3 eye;
          varying vec2 vPhoto, vWhere;
          varying vec3 vRight, vToward;`)
        .replace('#include <begin_vertex>', `
          vec3 toEye = eye - place.xyz;
          float away = length(toEye);
          vToward = normalize(vec3(toEye.x, 0.0, toEye.z));
          vRight = vec3(vToward.z, 0.0, -vToward.x);
          // hidden while the tree is close enough to be drawn properly; shrinks away at the far limit
          float size = place.w * step(${MIDDLE.toFixed(1)}, away) * (1.0 - smoothstep(${(treeDistance * 0.80).toFixed(1)}, ${(treeDistance * 0.98).toFixed(1)}, away + look.y * 300.0 - 150.0));
          float wide = 0.90 + 0.28 * fract(look.y * 7.3);
          vec3 transformed = place.xyz + vRight * (position.x * 0.54 * wide * size) + vec3(0.0, (position.y * 1.08 - 0.06) * size, 0.0);
          vPhoto = vec2((look.w + 0.5 + position.x * 0.99) / ${COUNT.toFixed(1)}, position.y);
          vTint = treeTint(look); vSkyline = skylines(look.z); vWhere = place.xz;`);
      Game.withSunlight(shader);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vTint, vRight, vToward;
          varying vec2 vPhoto, vWhere, vSkyline;
          uniform sampler2D photo, photoNormal;
          ${Game.glsl.textures}`)
        .replace('#include <color_fragment>', `
          vec4 picture = texture2D(photo, vPhoto);
          float solid = clamp((picture.a - 0.32) / max(fwidth(picture.a), 0.05) + 0.5, 0.0, 1.0);
          if (solid < 0.05) discard;
          diffuseColor.rgb = picture.rgb * picture.rgb * vTint;
          diffuseColor.a = solid;
          sunlight = sunOver(vSkyline) * cloudShade(vWhere);`)
        .replace('#include <normal_fragment_begin>', `
          vec4 pn = texture2D(photoNormal, vPhoto);
          vec3 nn = pn.xyz * 2.0 - 1.0;
          vec3 normal = normalize((viewMatrix * vec4(vRight * nn.x + vec3(0.0, nn.y, 0.0) + vToward * nn.z, 0.0)).xyz);
          vec3 nonPerturbedNormal = normal;`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          {
            float through = pow(max(dot(-geometryViewDir, (viewMatrix * vec4(LIGHT, 0.0)).xyz), 0.0), 3.0);
            reflectedLight.directDiffuse += diffuseColor.rgb * lamp * through * sunlight * 1.0 * pn.a * pn.a;
          }
          ${Game.rimLight(1.2)}`);
    };
    const card = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);

    // ---------- plant ahead, forget behind ----------
    const cells = new Map();
    let job = null, clock = 0;
    const far = new THREE.Group();
    scene.add(far);
    const distanceTo = (cx, cz, p) => Math.hypot(
      Math.max(cx * CELL - p.x, 0, p.x - (cx + 1) * CELL), Math.max(cz * CELL - p.z, 0, p.z - (cz + 1) * CELL));
    function finish(key, cx, cz, planted) {
      const cell = { cx, cz, ...planted, mesh: null };
      cells.set(key, cell);
      if (!planted) return;
      const g = new THREE.InstancedBufferGeometry();
      g.setIndex(card.index);
      for (const n of ['position', 'normal', 'uv']) g.setAttribute(n, card.attributes[n]);
      g.setAttribute('place', new THREE.InstancedBufferAttribute(cell.place, 4));
      g.setAttribute('look', new THREE.InstancedBufferAttribute(cell.look, 4));
      g.instanceCount = cell.count;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3((cx + 0.5) * CELL, (cell.low + cell.high) / 2 + 24, (cz + 0.5) * CELL),
        Math.hypot(CELL * 0.71, (cell.high - cell.low) / 2 + 50));
      cell.mesh = new THREE.Mesh(g, farMaterial);
      far.add(cell.mesh);
    }
    function nextMissing(p) {
      const reach = Math.ceil(treeDistance / CELL), fx = Math.floor(p.x / CELL), fz = Math.floor(p.z / CELL);
      let best = treeDistance, found = null;
      for (let cz = fz - reach; cz <= fz + reach; cz++) for (let cx = fx - reach; cx <= fx + reach; cx++) {
        const d = distanceTo(cx, cz, p);
        if (d < best && !cells.has(cx + ',' + cz)) { best = d; found = [cx, cz]; }
      }
      return found;
    }

    return {
      near: near.map((b) => b.mesh),
      range,
      // What trees are around the bird? Fills in: the way out of the branches and how deep it is in them (0..1),
      // and the closest trunk: metres to its bark (gap) and the way straight away from it.
      feel(p, out) {
        out.deep = 0; out.gap = 99;
        for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) {
          // the cells around the bird (usually all the same one)
          const R = 13, cx = Math.floor((p.x + i * R) / CELL), cz = Math.floor((p.z + j * R) / CELL);
          if ((i > 0 && cx === Math.floor((p.x - R) / CELL)) || (j > 0 && cz === Math.floor((p.z - R) / CELL))) continue;
          const c = cells.get(cx + "," + cz);
          if (!c || !c.mesh) continue;
          for (let o = 0, end = c.count * 4; o < end; o += 4) {
            const dx = p.x - c.place[o], dz = p.z - c.place[o + 2];
            if (dx > R || dx < -R || dz > R || dz < -R) continue;
            const tall = c.place[o + 3], h = (p.y - c.place[o + 1]) / tall, kind = c.look[o + 3], k = KINDS[kind];
            if (h < -0.05 || h > 1.03) continue;
            const r = Math.hypot(dx, dz), gap = r - trunkAt(kind, Math.max(h, 0)) * tall;
            if (h < 0.93 && gap < out.gap) { out.gap = gap; out.tx = dx / Math.max(r, 0.05); out.tz = dz / Math.max(r, 0.05); out.key = c.place[o] + c.place[o + 2]; }
            if (h < k.bare) continue;
            // firs and redwoods are cones, the others are rounder
            const t = (h - k.bare) / (1 - k.bare), wide = tall * k.crown * (kind === 0 || kind === 2 ? 1.02 - t * 0.9 : Math.sqrt(Math.max(0, 1 - (t * 2 - 0.9) ** 2)) ) * 0.92 + 0.6;
            const deep = Math.min(1, (wide - r) / 2.6);
            if (deep <= out.deep) continue;
            out.deep = deep;
            out.x = dx / Math.max(r, 0.2); out.z = dz / Math.max(r, 0.2); out.gold = kind === 1;
          }
        }
        return out;
      },
      ready: (x, z) => cells.has(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)),
      stats: () => ({ cells: cells.size, near: near.map((b) => b.geometry.instanceCount), middle: middle.map((b) => b.geometry.instanceCount) }),
      update(focus, camera, everything) {
        clock++;
        if (clock % 60 === 0) for (const [key, c] of cells) {
          if (distanceTo(c.cx, c.cz, focus) < treeDistance + CELL) continue;
          if (c.mesh) { far.remove(c.mesh); c.mesh.geometry.dispose(); }
          cells.delete(key);
        }
        const end = everything ? Infinity : performance.now() + buildTime * 0.5;
        while (performance.now() < end) {
          if (!job) {
            const spot = nextMissing(focus);
            if (!spot) break;
            job = { spot, work: plantCell(...spot) };
          }
          const r = job.work.next();
          if (!r.done) continue;
          finish(job.spot.join(','), ...job.spot, r.value);
          job = null;
        }

        // sort the trees around you into near and middle
        const p = camera.position, e = camera.matrixWorld.elements, dx = -e[8], dy = -e[9], dz = -e[10];
        const spread = Math.cos(Math.min(1.45, Math.atan(Math.tan(camera.fov * 0.00873) * Math.hypot(1, camera.aspect)) + 0.12));
        for (const c of cells.values()) {
          if (!c.mesh) continue;
          const d = distanceTo(c.cx, c.cz, p);
          if (d > MIDDLE) continue;
          for (let o = 0, end = c.count * 4; o < end; o += 4) {
            const x = c.place[o] - p.x, y = c.place[o + 1] - p.y, z = c.place[o + 2] - p.z;
            const far2 = x * x + y * y + z * z;
            if (far2 > MIDDLE * MIDDLE) continue;
            const kind = c.look[o + 3];
            if (far2 < range.near * range.near) near[kind].add(c, o);
            else if (x * dx + y * dy + z * dz > Math.sqrt(far2) * spread - 50) middle[kind].add(c, o);
          }
        }
        for (const b of near) b.send();
        for (const b of middle) b.send();
      },
    };
  };
})();
