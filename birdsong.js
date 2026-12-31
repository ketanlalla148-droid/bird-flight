// Birdsong: other birds that sit in the woods, meadows and on the lakes, and sing as you fly past.
// Each singer has a real spot in the world, so its song comes from the correct side and fades with distance.
// Which bird you hear depends on the place and the hour. The sound itself is made in audio.js (sing).
Game.createBirdsong = (audio) => {
  const { smooth } = Game, S = Game.config.sound.birds;
  const rnd = (a, b) => a + Math.random() * (b - a), pick = (list) => list[Math.floor(Math.random() * list.length)];

  // how much of each part of the day it is, 0..1
  const dawn = (h) => smooth(4.3, 5.6, h) * (1 - smooth(8.5, 10.5, h));
  const day = (h) => smooth(5.8, 7.5, h) * (1 - smooth(17.8, 19.2, h));
  const dusk = (h) => smooth(16.2, 17.4, h) * (1 - smooth(20.0, 21.2, h));
  const night = (h) => Math.max(smooth(19.6, 21.0, h), 1 - smooth(4.2, 5.4, h));

  // A song is a list of notes: [start, length, pitch at the start, pitch at the end, loudness, warble speed, warble depth]
  // All singers use the same five-note scale, so whatever sings together is in tune. The key drifts slowly.
  const SCALE = [0, 2, 4, 7, 9];
  let key = 0;
  // every singer starts from the home note of the music that is playing (see music.js), so they never clash with it
  const pitch = (near, step) => { const base = 392 * 2 ** Math.round(Math.log2(near / 392)); return base * 2 ** ((Game.music ? Game.music.key : 0) / 12) * 2 ** ((key + SCALE[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12); };
  // Write a melody: steps of the scale, each with a length in beats. Notes glide into each other like a flute.
  function melody(base, voice, beat, line, loud = 0.8) {
    const notes = []; let t = 0;
    line.forEach(([step, beats], i) => {
      const long = beats * beat * rnd(0.94, 1.06), p = pitch(base, step) * voice, from = i ? p * (line[i - 1][0] < step ? 0.965 : 1.03) : p * 0.97;
      notes.push([t, Math.min(0.09, long * 0.25), from, p, loud * 0.7, 0, 0]);
      notes.push([t + Math.min(0.09, long * 0.25), long * 0.92, p, p * 0.997, loud * (1 - i / line.length * 0.25), long > 0.4 ? 5.2 : 0, p * 0.007]);
      t += long;
    });
    return notes;
  }
  const KINDS = {
    // slow flute phrases that rise, hang and fall: the main voice of the woods
    thrush: { home: 'forest', when: (h) => Math.max(dawn(h), dusk(h), 0.7 * day(h)), rest: [5, 10], volume: 1.0,
      song: (v) => melody(880, v, 0.30, pick([[[0, 2], [2, 1], [4, 1], [5, 3]], [[4, 2], [2, 1], [3, 1], [1, 1], [0, 3]], [[2, 1.5], [4, 0.5], [5, 2], [4, 1], [2, 3]], [[0, 1], [3, 2.5], [2, 1], [4, 1], [3, 3]], [[5, 2], [4, 1], [2, 1.5], [0, 3.5]]])) },
    // a softer, wandering tune
    robin: { home: 'forest', when: (h) => Math.max(day(h), dawn(h), 0.6 * dusk(h)), rest: [6, 12], volume: 0.75, song(v) {
      const line = []; let s = pick([2, 3, 4]);
      for (let i = 0, n = 6 + Math.floor(Math.random() * 3); i < n; i++) { line.push([s, i === n - 1 ? 3 : pick([1, 1, 1.5, 2])]); s = Math.max(0, Math.min(7, s + pick([-2, -1, 1, 1, 2]))); }
      return melody(990, v, 0.24, line, 0.7);
    } },
    // high above the meadow: a long flowing line, no trills
    lark: { home: 'meadow', when: (h) => Math.max(day(h), dawn(h), 0.7 * dusk(h)), rest: [5, 9], volume: 0.7, song(v) {
      const line = [], up = pick([[0, 1, 2, 4, 5], [2, 3, 4, 5, 7], [0, 2, 3, 5, 6]]);
      for (const s of up) line.push([s, 1]);
      line.push([up[4] + 1, 2.5]);
      for (const s of [up[3], up[2], up[0]]) line.push([s, 1.4]);
      line.push([up[1], 3.5]);
      return melody(1040, v, 0.23, line, 0.65);
    } },
    // a dove, low and round
    dove: { home: 'forest', when: (h) => 0.45 * Math.max(day(h), dawn(h), dusk(h)), rest: [7, 12], volume: 1.2, song(v) {
      const a = pitch(440, 0) * v;
      return [[0, 0.42, a * 0.94, a * 1.12, 0.6, 0, 0], [0.42, 0.34, a * 1.12, a, 0.7, 0, 0], [1.0, 0.62, a, a * 0.98, 0.8, 5, 5], [1.85, 0.7, a, a * 0.96, 0.7, 5, 5]];
    } },
    // hoo, hoo-hoo, hooo
    owl: { home: 'forest', when: night, rest: [7, 14], volume: 1.4, song(v) {
      const a = 390 * v;
      return [[0, 0.32, a * 0.96, a, 0.8, 0, 0], [0.62, 0.15, a, a, 0.6, 0, 0], [0.84, 0.15, a, a, 0.6, 0, 0], [1.25, 0.75, a * 1.02, a * 0.9, 1, 6, 9]];
    } },
    // the long, lonely call of a loon across a lake
    loon: { home: 'lake', when: (h) => Math.max(dusk(h), night(h), 0.7 * dawn(h)), rest: [8, 15], volume: 1, song(v) {
      const a = 740 * v;
      return [[0, 0.55, a, a * 1.05, 0.6, 0, 0], [0.56, 1.0, a * 1.42, a * 1.5, 1, 5, 10], [1.58, 0.7, a * 1.12, a, 0.6, 0, 0]];
    } },
  };
  const names = Object.keys(KINDS);

  // the kind of place this is, or '' where no bird would sing
  function homeAt(x, z, height) {
    if (Game.cityEdge(x, z) < 90) return '';
    if (height < -1.5) return 'lake';
    if (height < 0.6 || height > 230) return '';
    const e = 4, slope = 1 - e / Math.hypot(Game.heightAt(x + e, z) - height, e, Game.heightAt(x, z + e) - height);      // 0 = flat, the same measure the trees use
    const forest = Game.forestAt(x, z, height, slope);
    return forest > 0.35 ? 'forest' : forest < 0.12 && slope < 0.12 ? 'meadow' : '';
  }

  const singers = [];
  for (let i = 0; i < S.most; i++) singers.push({ on: false, kind: '', x: 0, y: 0, z: 0, wait: 0, voice: 1 });
  const log = { songs: 0, kinds: {} };
  let look = 0, turn = 0, keyLeft = 40;

  function settle(s, f) {
    // mostly ahead of you, so you hear it come closer and pass by
    const heading = Math.atan2(f.forward.x, -f.forward.z) + rnd(-1.1, 1.1), away = rnd(0.35, 0.95) * S.range;
    const x = f.position.x + Math.sin(heading) * away, z = f.position.z - Math.cos(heading) * away, height = Game.heightAt(x, z);
    const home = homeAt(x, z, height);
    if (!home) return;
    let total = 0;
    for (const n of names) if (KINDS[n].home === home) total += KINDS[n].when(Game.clock.hour);
    if (total < 0.05 || Math.random() > total) return;          // quiet hours: fewer singers
    let r = Math.random() * total, kind = '';
    for (const n of names) if (KINDS[n].home === home && KINDS[n].when(Game.clock.hour) > 0) { kind = n; if ((r -= KINDS[n].when(Game.clock.hour)) <= 0) break; }
    if (kind === 'loon' && singers.some((o) => o.on && o.kind === 'loon')) return;      // one is lonelier
    s.on = true; s.kind = kind; s.x = x; s.z = z; s.y = Math.max(0, height) + (home === 'forest' ? 11 : home === 'meadow' ? 16 : 0.3);
    s.voice = rnd(0.997, 1.003); s.wait = rnd(0, 0.8);
  }

  return {
    singers, log, kinds: KINDS, homeAt,
    clear() { for (const s of singers) s.on = false; },
    update(dt, f) {
      if (!audio.ready || S.volume <= 0) return;
      if ((look -= dt) <= 0) {
        look = 0.4;
        for (const s of singers) if (!s.on) { settle(s, f); break; }
      }
      if ((keyLeft -= dt) <= 0) { keyLeft = rnd(40, 70); key = 0; }
      turn -= dt;
      for (const s of singers) {
        if (!s.on) continue;
        const dx = s.x - f.position.x, dy = s.y - f.position.y, dz = s.z - f.position.z, away = Math.hypot(dx, dy, dz);
        if (away > S.range * 1.3) { s.on = false; continue; }
        if ((s.wait -= dt) > 0 || turn > 0) continue;      // they take turns: one tune at a time, with a short answer over its end
        const k = KINDS[s.kind], near = (1 - smooth(S.range * 0.55, S.range * 1.25, away)) / (1 + (away / 55) ** 2);
        s.wait = rnd(k.rest[0], k.rest[1]) * S.quiet;
        if (k.when(Game.clock.hour) < 0.05) { s.on = false; continue; }      // its time of day is over
        const loud = S.volume * k.volume * near * (1 - 0.8 * f.squeeze);
        const notes = k.song(s.voice), last = notes[notes.length - 1];
        s.wait += last[0] + last[1]; turn = (last[0] + last[1]) + rnd(5, 14);
        if (loud > 0.002 && audio.sing(notes, loud, (dx * f.right.x + dy * f.right.y + dz * f.right.z) / (away + 12), away)) { log.songs++; log.kinds[s.kind] = (log.kinds[s.kind] || 0) + 1; }
      }
    },
  };
};
