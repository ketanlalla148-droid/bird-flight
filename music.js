// The soundtrack: a small whimsical waltz, written down as notes and played by instruments made of code.
// It has three melodies (A, B and a dreamy C). Every time round it moves to another key and other instruments
// take the lead, so it keeps changing. By day it is plucked strings and a flute; at night a slow music box;
// over the city a warm electric piano. Between two rounds there is a moment of silence.
Game.createMusic = (audio) => {
  const { smooth } = Game, S = Game.config.sound, rnd = (a, b) => a + Math.random() * (b - a);
  // Melodies in G: [note, beats], three beats to a bar. 0 = rest. Notes are piano key numbers (67 = G).
  const TUNES = {
    A: {
      chords: [[55, 59, 62, 66], [52, 59, 60, 67], [57, 60, 64, 67], [50, 60, 66, 69], [55, 59, 62, 66], [52, 56, 62, 71], [57, 60, 64, 66], [55, 59, 62, 69]],
      notes: [[74, 1], [79, 1], [83, 1], [81, 1.5], [79, 0.5], [76, 1], [84, 1], [83, 0.5], [81, 0.5], [76, 1], [78, 2], [0, 1],
        [74, 1], [79, 1], [83, 1], [86, 1.5], [83, 0.5], [80, 1], [81, 0.5], [83, 0.5], [84, 1], [78, 1], [79, 2], [0, 1]],
    },
    B: {
      chords: [[48, 55, 64, 71], [48, 55, 63, 69], [47, 57, 62, 66], [52, 56, 62, 71], [57, 60, 64, 67], [50, 60, 66, 69], [52, 59, 62, 67], [50, 60, 66, 69]],
      notes: [[76, 0.5], [79, 0.5], [84, 1], [83, 1], [75, 0.5], [79, 0.5], [84, 1], [81, 1], [83, 1.5], [81, 0.5], [78, 1], [80, 2], [76, 1],
        [81, 0.5], [83, 0.5], [84, 1], [88, 1], [86, 1.5], [84, 0.5], [81, 1], [83, 1], [79, 1], [76, 1], [74, 2], [0, 1]],
    },
    C: {
      chords: [[51, 58, 62, 67], [46, 58, 62, 65], [48, 58, 63, 67], [47, 55, 62, 67], [51, 58, 62, 67], [53, 57, 60, 65], [50, 57, 62, 67], [50, 60, 66, 69]],
      notes: [[79, 2], [82, 1], [77, 2], [74, 1], [75, 1], [79, 1], [84, 1], [83, 2], [0, 1],
        [82, 1.5], [79, 0.5], [75, 1], [81, 1.5], [77, 0.5], [72, 1], [79, 2], [81, 1], [78, 2], [0, 1]],
    },
  };
  // the same tune cut into bars: [start beat, note, beats]
  for (const t of Object.values(TUNES)) { t.bars = Array.from({ length: 8 }, () => []); let at = 0; for (const [n, l] of t.notes) { if (n) t.bars[Math.floor(at / 3)].push([at % 3, n, l]); at += l; } }
  const ROUND = ['intro', 'A', 'A', 'B', 'A', 'C', 'B', 'A', 'end'], KEYS = [0, -2, 3, -4, 1, -5];

  let ctx = null, bus, wet, level, noteTime = 0, part = 0, bar = 0, round = 0, key = 0, on = true, style = 'day', leads = [], fade = 0;
  try { on = localStorage.getItem('bird-music') !== 'off'; } catch (e) { /* on, then */ }
  function connect() {
    ctx = audio.ctx; level = ctx.createGain(); level.gain.value = 0; level.connect(audio.master);
    bus = ctx.createGain(); const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 7000; bus.connect(soft).connect(level);
    // its own small, soft hall
    const N = Math.round(ctx.sampleRate * 1.7), b = ctx.createBuffer(2, N, ctx.sampleRate), hall = ctx.createConvolver();
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let low = 0; for (let i = 0; i < N; i++) { const t = i / N; low += ((Math.random() * 2 - 1) - low) * (0.55 - 0.4 * t); d[i] = low * (1 - t) ** 3 * Math.min(1, i / 400); } }
    hall.buffer = b; wet = ctx.createGain(); wet.gain.value = 0.55; wet.connect(hall).connect(level);
    noteTime = ctx.currentTime + 2.5;
  }
  const hz = (n) => 440 * 2 ** ((n + key - 69) / 12);
  // one voice: a few pure tones [multiple, loudness, fade-out in seconds] that start together
  function strike(t, n, loud, tones, side, send, attack = 0.004) {
    const out = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null, last = pan || out, f = hz(n); out.gain.value = loud;
    if (pan) { pan.pan.value = side; out.connect(pan); } last.connect(bus);
    const s = ctx.createGain(); s.gain.value = send; last.connect(s).connect(wet);
    let end = 0, left = tones.length;
    for (const [m, much, long, type] of tones) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type || 'sine'; o.frequency.value = f * m;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(much, t + attack); g.gain.exponentialRampToValueAtTime(0.0003, t + long); o.connect(g).connect(out);
      o.start(t); o.stop(t + long + 0.02); end = Math.max(end, long); o.onended = () => { if (!--left) { last.disconnect(); s.disconnect(); } };
    }
  }
  const I = {
    box: (t, n, l, v) => strike(t, n + 12, v * 0.17, [[1, 1, 1.5], [2, 0.16, 0.7], [5.4, 0.07, 0.16]], 0.22, 0.8),
    pluck: (t, n, l, v) => strike(t, n, v * 0.22, [[1, 1, 0.42, 'triangle'], [2, 0.35, 0.20], [3, 0.14, 0.11]], -0.25, 0.4),
    bass: (t, n, l, v) => strike(t, n - 12, v * 0.36, [[1, 1, 0.75], [2, 0.30, 0.35, 'triangle']], 0, 0.15, 0.008),
    piano: (t, n, l, v) => strike(t, n, v * 0.20, [[1, 1, 1.4 + l * 0.4], [2, 0.18, 0.8], [7, 0.05, 0.10]], 0.1, 0.5, 0.006),
    flute(t, n, l, v) { sustain(t, n, l * 0.95, v * 0.115, [[1, 1], [2, 0.16], [3, 0.05]], 0.07, 0.14, 0.9, -0.08, 5.1); },
    pad(t, n, l, v) { sustain(t, n, l, v * 0.030, [[1, 1, 'triangle'], [1.004, 0.8, 'triangle'], [2.003, 0.18]], 0.7, 1.1, 0.8, rnd(-0.5, 0.5), 0); },
  };
  function sustain(t, n, long, loud, tones, rise, fall, send, side, vibrato) {
    const g = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null, last = pan || g, s = ctx.createGain(), f = hz(n), stop = t + long + fall + 0.05; let left = tones.length;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.setValueAtTime(loud, t + Math.max(rise, long)); g.gain.linearRampToValueAtTime(0, t + Math.max(rise, long) + fall);
    if (pan) { pan.pan.value = side; g.connect(pan); } last.connect(bus); s.gain.value = send; last.connect(s).connect(wet);
    let sway = null; if (vibrato) { const o = ctx.createOscillator(); sway = ctx.createGain(); o.frequency.value = vibrato; sway.gain.setValueAtTime(0, t); sway.gain.linearRampToValueAtTime(f * 0.006, t + 0.45); o.connect(sway); o.start(t); o.stop(stop); }
    for (const [m, much, type] of tones) { const o = ctx.createOscillator(), a = ctx.createGain(); o.type = type || 'sine'; o.frequency.value = f * m; if (sway) sway.connect(o.frequency); a.gain.value = much; o.connect(a).connect(g); o.start(t); o.stop(stop); o.onended = () => { if (!--left) { last.disconnect(); s.disconnect(); } }; }
  }

  function playBar(t) {
    const name = ROUND[part], tune = TUNES[name === 'intro' || name === 'end' ? 'A' : name], beat = 60 / (style === 'night' ? 84 : style === 'city' ? 92 : 108), chord = tune.chords[bar % 8], night = style === 'night';
    const late = () => rnd(0, 0.014), lead = leads[part], swing = (b) => (b % 1 === 0.5 ? 0.08 : 0);
    // the melody, never quite the same: now and then a grace note, an echo an octave up, or a bar left open
    if (name !== 'intro' && name !== 'end') {
      const list = tune.bars[bar], second = part > 1 && ROUND[part - 1] === name;
      for (const [b, n, l] of list) {
        const at = t + (b + swing(b)) * beat + late(), v = (b === 0 ? 1 : 0.84) * rnd(0.9, 1.05);
        if (lead !== 'flute' && b === 0 && l >= 1 && Math.random() < 0.16) I[lead](at - 0.09, n - 2 + (chord.includes(n - 14) ? 0 : 1), 0.1, v * 0.5);
        I[lead](at, n, l * beat, v);
        if (second && l >= 1 && Math.random() < 0.4) I.box(at + beat * 0.5, n, 0.5, 0.28);
      }
      // when the tune rests, the music box answers
      if (list.length && list[list.length - 1][0] + list[list.length - 1][2] < 2.5) [1, 2, 3].forEach((k, i) => I.box(t + (2 + i * 0.33) * beat, chord[k] + 12, 0.3, 0.34));
    }
    // underneath: bass and two light plucks (oom-pah-pah), or rolling broken chords
    const thin = name === 'end' ? 1 - bar / 4 : 1, rolling = name === 'C' || night || (part + round) % 4 === 3;
    if (!(name === 'intro' && bar < 2)) I.bass(t + late(), chord[0], 1, (night ? 0.55 : 0.8) * thin);
    if (rolling) [0, 1, 2, 3, 2, 1].forEach((k, i) => I[night ? 'box' : style === 'city' ? 'piano' : 'pluck'](t + (i * 0.5 + swing(i * 0.5)) * beat + late(), chord[k] + (night ? 0 : 12), 0.4, (i ? 0.36 : 0.5) * thin));
    else for (const b of [1, 2]) for (const k of b === 1 ? [1, 3] : [2, 3]) I[style === 'city' ? 'piano' : 'pluck'](t + b * beat + late(), chord[k] + 12 * (k === 1), 0.4, 0.40 * thin);
    if (part % 2 === 0 || name === 'C' || night) for (const k of [1, 2, 3]) I.pad(t, chord[k], 3 * beat * 0.9, (name === 'C' ? 1.3 : 0.9) * thin);
    if (name === 'end' && bar === 3) { [0, 1, 2, 3].forEach((k, i) => I.box(t + i * 0.12, tune.chords[0][k] + 12, 1, 0.5)); }
    noteTime = t + 3 * beat;
    if (++bar >= (name === 'intro' || name === 'end' ? 4 : 8)) { bar = 0; if (++part >= ROUND.length) { part = 0; round++; noteTime += rnd(9, 18); begin(); } }
  }
  let wish = 'day';
  function begin() {
    style = wish; key = KEYS[round % KEYS.length]; me.key = key; 
    const set = style === 'night' ? ['box', 'box', 'flute'] : style === 'city' ? ['piano', 'flute', 'piano'] : ['flute', 'box', 'pluck'];
    leads = ROUND.map((n, i) => (n === 'C' ? (style === 'day' ? 'flute' : set[0]) : set[(i + round) % 3]));
  }
  const me = {
    key: 0, get on() { return on; },
    stats: () => ({ on, style, part: ROUND[part], bar, round, key, level: level ? level.gain.value : 0 }),
    toggle() { on = !on; try { localStorage.setItem('bird-music', on ? 'on' : 'off'); } catch (e) { /* not remembered then */ } return on; },
    update(dt, night, city) {
      if (!audio.ctx || audio.ctx.state !== 'running') return;
      if (!ctx) { connect(); begin(); }
      wish = city > 0.5 ? 'city' : night > 0.5 ? 'night' : 'day';
      const goal = on && !audio.muted ? S.music : 0; fade += (goal - fade) * (1 - Math.exp(-dt * 1.2));
      level.gain.setTargetAtTime(fade, ctx.currentTime, 0.1);
      if (!goal && fade < 0.004) { noteTime = ctx.currentTime + 0.3; return; }      // silent: no work at all
      // arriving at another place or hour: finish this melody, then start a new round in the new style
      if (wish !== style && bar === 0 && part > 0 && part < ROUND.length - 1) { part = 0; round++; noteTime = Math.max(noteTime, ctx.currentTime) + 1.2; begin(); }
      if (noteTime < ctx.currentTime) noteTime = ctx.currentTime + 0.1;      // back from a pause
      if (noteTime < ctx.currentTime + 0.45) playBar(noteTime);
    },
  };
  return me;
};
