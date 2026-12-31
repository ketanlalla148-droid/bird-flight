// Small repeating textures, made by code at start-up. The ground, water and clouds use them.
// (Real textures blur neatly in the distance; noise calculated per pixel would sparkle.)
(() => {
  const SIZE = 512;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // Smooth noise that repeats every `n` cells. Every grid point gets a random slope rather than a
  // random height, which hides the grid itself. Roughly 0..1
  function tiled(n) {
    const angle = Float32Array.from({ length: n * n }, () => random() * 6.2832);
    const gx = angle.map(Math.cos), gy = angle.map(Math.sin);
    return (u, v) => {
      const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
      const p = a * a * a * (a * (a * 6 - 15) + 10), q = b * b * b * (b * (b * 6 - 15) + 10);
      const i0 = i % n, i1 = (i + 1) % n, j0 = (j % n) * n, j1 = ((j + 1) % n) * n;
      const top = (gx[j0 + i0] * a + gy[j0 + i0] * b) * (1 - p) + (gx[j0 + i1] * (a - 1) + gy[j0 + i1] * b) * p;
      const low = (gx[j1 + i0] * a + gy[j1 + i0] * (b - 1)) * (1 - p) + (gx[j1 + i1] * (a - 1) + gy[j1 + i1] * (b - 1)) * p;
      return 0.5 + 0.72 * (top * (1 - q) + low * q);
    };
  }
  // Layers of noise. `shape` bends each layer (for example into sharp cracks).
  function layers(first, count, fade, shape) {
    // bend the noise sideways a little, otherwise its square grid shows up as bricks
    const bendU = tiled(first), bendV = tiled(first * 2);
    const list = Array.from({ length: count }, (_, k) => tiled(first << k));
    const out = new Float32Array(SIZE * SIZE);
    let low = Infinity, high = -Infinity;
    for (let j = 0, k = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, k++) {
      let sum = 0, amp = 1;
      const a = i / SIZE, b = j / SIZE;
      const u = (a + (bendU(a, b) - 0.5) * 0.4 / first + 1) % 1, v = (b + (bendV(a, b) - 0.5) * 0.4 / first + 1) % 1;
      for (const f of list) { sum += amp * shape(f(u, v)); amp *= fade; }
      out[k] = sum;
      if (sum < low) low = sum;
      if (sum > high) high = sum;
    }
    for (let k = 0; k < out.length; k++) out[k] = (out[k] - low) / (high - low);
    return out;
  }
  const soft = layers(4, 7, 0.55, (v) => v);
  const rocky = layers(5, 6, 0.6, (v) => 1 - Math.abs(v * 2 - 1));
  const fine = layers(32, 4, 0.8, (v) => v);
  const broad = layers(3, 4, 0.5, (v) => v);

  const texture = (fill) => {
    const data = new Uint8Array(SIZE * SIZE * 4);
    for (let j = 0, k = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, k++) fill(data, k * 4, k, i, j);
    const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const slope = (map, i, j, strength) => {
    const w = SIZE - 1, r = j * SIZE;
    return [
      byte(0.5 + (map[r + ((i - 1) & w)] - map[r + ((i + 1) & w)]) * strength),
      byte(0.5 + (map[((j - 1) & w) * SIZE + i] - map[((j + 1) & w) * SIZE + i]) * strength),
    ];
  };
  function precise(map) {
    const t = new THREE.DataTexture(Uint16Array.from(map, THREE.DataUtils.toHalfFloat), SIZE, SIZE, THREE.RedFormat, THREE.HalfFloatType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }
  // Shared by every material. `.value` can change and all of them see it.
  Game.shared = {
    time: { value: 0 },
    fallAt: { value: [0, 1, 2].map(() => new THREE.Vector4(1e6, 1e6, 1, 0)) },      // the closest waterfalls: place and direction
    tValue: { value: texture((d, o, k) => { d[o] = byte(soft[k]); d[o + 1] = byte(rocky[k]); d[o + 2] = byte(fine[k]); d[o + 3] = byte(broad[k]); }) },
    // smoother numbers for the clouds, which would show the 256 steps of an ordinary texture
    tCloudMap: { value: precise(broad) },
    tSlope: { value: texture((d, o, k, i, j) => { [d[o], d[o + 1]] = slope(soft, i, j, 6); [d[o + 2], d[o + 3]] = slope(rocky, i, j, 4); }) },
    gust: { value: new THREE.Vector4(0, -999, 0, 0) },      // the bird, for bending branches
    fogFar: { value: Game.config.world.viewDistance },
    eye: { value: new THREE.Vector3() },       // the player's camera (also while drawing reflections)
  };
})();
