// Smooth movement helpers. Everything that moves by itself (wings, tail, camera, dials) uses these.
(() => {
  // Move a value a share of the way each moment. Gives the same result at any frame rate.
  Game.damp = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

  // Save memory: corners shared by neighbouring triangles are stored once, and the numbers are thrown away here
  // as soon as the graphics chip has its own copy. Only for shapes that never change afterwards.
  Game.lean = (g) => {
    if (!g.boundingSphere) g.computeBoundingSphere();
    const lists = Object.values(g.attributes), n = g.attributes.position.count;
    if (!g.index) {
      const index = new Uint32Array(n), keep = new Uint32Array(n); let m = 0;
      const same = (i, j) => { for (const { array, itemSize: s } of lists) for (let k = 0; k < s; k++) if (array[i * s + k] !== array[j * s + k]) return false; return true; };
      for (let i = 0; i < n; i++) {
        const first = i - i % 3 - 3; let found = -1;
        for (let j = Math.max(0, first); j < first + 3; j++) if (same(i, j)) { found = index[j]; break; }
        if (found < 0) { found = m; keep[m++] = i; }
        index[i] = found;
      }
      for (const name of Object.keys(g.attributes)) {
        const a = g.attributes[name], s = a.itemSize, to = new a.array.constructor(m * s);
        for (let i = 0; i < m; i++) for (let k = 0; k < s; k++) to[i * s + k] = a.array[keep[i] * s + k];
        g.setAttribute(name, new THREE.BufferAttribute(to, s, a.normalized));
      }
      g.setIndex(new THREE.BufferAttribute(index, 1));
    }
    const forget = function () { this.array = null; };
    for (const a of [...Object.values(g.attributes), g.index]) a.onUpload(forget);
    return g;
  };

  // A real spring: it speeds up and slows down softly, and with bounce < 1 swings a little past.
  //   speed  = how quickly it follows (about 4 = lazy, 20 = snappy)
  //   damping = 1: no overshoot, 0.5: springy
  Game.Spring = class {
    constructor(value, speed, damping = 1) { this.value = value; this.velocity = 0; this.speed = speed; this.damping = damping; }
    set(value) { this.value = value; this.velocity = 0; }
    kick(v) { this.velocity += v; }
    to(target, dt) {
      // small equal steps keep it steady on slow computers
      for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 0.008) {
        const h = Math.min(left, 0.008);
        this.velocity += ((target - this.value) * this.speed * this.speed - 2 * this.damping * this.speed * this.velocity) * h;
        this.value += this.velocity * h;
      }
      return this.value;
    }
  };
})();
