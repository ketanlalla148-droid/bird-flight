// All sounds, made by code: birdsong, wind, wing beats, waterfalls, splashes, leaves, knocks, and cave echo.
Game.createAudio = () => {
  const { damp, smooth } = Game;
  let ctx = null, master, dry, echo, parts, muted = false, lastBeat = 0;

  function start() {
    if (ctx) { ctx.resume(); return; }
    const Make = window.AudioContext || window.webkitAudioContext;
    if (!Make) return;
    ctx = new Make();
    const rate = ctx.sampleRate;
    const sound = (seconds, fill, channels = 1) => {
      const b = ctx.createBuffer(channels, Math.round(seconds * rate), rate);
      for (let c = 0; c < channels; c++) fill(b.getChannelData(c));
      return b;
    };
    // soft hiss; the end fades into the start, so the loop can't be heard
    const hiss = sound(4, (d) => {
      let low = 0;
      const fade = Math.round(rate * 0.3), raw = new Float32Array(d.length + fade);
      for (let i = 0; i < raw.length; i++) { low += ((Math.random() * 2 - 1) - low) * 0.35; raw[i] = low * 1.6; }
      for (let i = 0; i < d.length; i++) { const t = Math.min(1, i / fade); d[i] = raw[i] * Math.sqrt(t) + (i < fade ? raw[d.length + i] * Math.sqrt(1 - t) : 0); }
    }, 2);

    const squash = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(squash).connect(ctx.destination);
    dry = ctx.createGain();
    dry.connect(master);
    // cave echo: everything is also sent through a rock-hall reverb, opened only inside caves
    const hall = ctx.createConvolver();
    hall.buffer = sound(2.6, (d) => {
      for (let i = 0; i < d.length; i++) { const t = i / rate; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2.4) * (1 - Math.exp(-t * 60)); }
      for (const [t, a] of [[0.061, 0.9], [0.113, 0.7], [0.187, 0.55], [0.29, 0.35]]) d[Math.round(t * rate)] += a * 4;      // first bounces off the walls
    }, 2);
    echo = ctx.createGain();
    echo.gain.value = 0;
    dry.connect(echo).connect(hall).connect(master);

    const loop = (type, frequency, q) => {
      const s = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      s.buffer = hiss; s.loop = true;
      filter.type = type; filter.frequency.value = frequency; filter.Q.value = q;
      gain.gain.value = 0;
      s.connect(filter).connect(gain).connect(dry);
      s.start(0, Math.random() * 3);
      return { filter, gain, s };
    };
    parts = {
      wind: loop('lowpass', 300, 0.4), whistle: loop('bandpass', 900, 3.5), rush: loop('highpass', 2400, 0.3),
      falls: loop('lowpass', 1100, 0.2), rumble: loop('lowpass', 150, 0.6), water: loop('bandpass', 1700, 0.5),
      hum: loop('bandpass', 190, 7), town: loop('lowpass', 260, 0.5), hiss, hall, flute: ctx.createPeriodicWave(new Float32Array(5), new Float32Array([0, 1, 0.16, 0.07, 0.02])),
    };
  }
  const set = (param, value, time = 0.08) => param.setTargetAtTime(value, ctx.currentTime, time);

  // a short puff of filtered noise
  function puff(volume, from, to, length, type = 'lowpass', attack = 0.012, side = 0) {
    if (!ctx || muted) return;
    const s = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(), t = ctx.currentTime;
    s.buffer = parts.hiss;
    filter.type = type; filter.Q.value = type === 'bandpass' ? 1.2 : 0.5;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    s.connect(filter).connect(gain);
    if (side && ctx.createStereoPanner) { const pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-0.9, Math.min(0.9, side)); gain.connect(pan).connect(dry); } else gain.connect(dry);
    s.start(t, Math.random() * 3); s.stop(t + length + 0.05);
  }
  function thud(volume, pitch) {
    if (!ctx || muted) return;
    const o = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime;
    o.frequency.setValueAtTime(pitch, t);
    o.frequency.exponentialRampToValueAtTime(pitch * 0.4, t + 0.22);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(gain).connect(dry);
    o.start(t); o.stop(t + 0.32);
  }

  // a small golden bell; each ring in a row sounds one step higher
  function chime(n, last) {
    if (!ctx || muted) return;
    const scale = [0, 2, 4, 7, 9], note = (k) => 523.25 * 2 ** ((scale[k % 5] + 12 * Math.min(2, Math.floor(k / 5))) / 12);
    for (const [k, delay] of last ? [[n, 0], [n + 2, 0.10], [n + 4, 0.20]] : [[n, 0]]) for (const [part, volume, length] of [[1, 0.13, 1.1], [2.76, 0.035, 0.5]]) {
      const o = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime + delay;
      o.frequency.value = note(k) * part;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(volume, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      o.connect(gain).connect(dry);
      o.start(t); o.stop(t + length + 0.05);
    }
  }

  // a short startled cry: a buzzing voice through the shape of an open mouth
  let cries = 0;
  function cry(volume, high, side) {
    if (!ctx || muted || cries > 1) return;
    const t = ctx.currentTime, long = 0.28 + Math.random() * 0.35, o = ctx.createOscillator(), wave = ctx.createOscillator(), depth = ctx.createGain(), out = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(300 * high, t); o.frequency.exponentialRampToValueAtTime(560 * high, t + long * 0.3); o.frequency.exponentialRampToValueAtTime(340 * high, t + long);
    wave.frequency.value = 7.5; depth.gain.value = 14 * high; wave.connect(depth).connect(o.frequency);
    out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t + 0.04); out.gain.setValueAtTime(Math.max(0.0002, volume), t + long * 0.55); out.gain.exponentialRampToValueAtTime(0.0001, t + long);
    for (const [frequency, much] of [[850, 1], [1300, 0.6], [2700, 0.22]]) { const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.frequency.value = frequency * (0.9 + high * 0.1); f.Q.value = 7; g.gain.value = much; o.connect(f).connect(g).connect(out); }
    if (pan) { pan.pan.value = Math.max(-0.9, Math.min(0.9, side || 0)); out.connect(pan).connect(dry); } else out.connect(dry);
    cries++; o.onended = () => { cries--; };
    o.start(t); wave.start(t); o.stop(t + long + 0.05); wave.stop(t + long + 0.05);
  }
  // One phrase of birdsong (see birdsong.js for the notes). Far birds sound softer and duller, with more echo of the woods.
  let songs = 0;
  function sing(notes, volume, side, away) {
    if (!ctx || muted || ctx.state !== 'running' || songs > 6) return false;
    const t = ctx.currentTime + 0.03, o = ctx.createOscillator(), warble = ctx.createOscillator(), depth = ctx.createGain(), shape = ctx.createGain(), soft = ctx.createBiquadFilter(), out = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    // a flute-like voice: the note itself with a little of its overtones
    o.setPeriodicWave(parts.flute); shape.gain.setValueAtTime(0, t); depth.gain.setValueAtTime(0, t);
    let end = 0;
    for (const [start, long, from, to, loud, speed, deep] of notes) {
      const a = t + start, edge = Math.min(0.05, long * 0.3);
      o.frequency.setValueAtTime(from, a); o.frequency.exponentialRampToValueAtTime(to, a + long);
      warble.frequency.setValueAtTime(speed || 1, a); depth.gain.setValueAtTime(deep, a);
      shape.gain.setValueAtTime(0, a); shape.gain.linearRampToValueAtTime(loud, a + edge); shape.gain.setValueAtTime(loud, a + long - edge * 1.5); shape.gain.linearRampToValueAtTime(0, a + long);
      end = Math.max(end, start + long);
    }
    soft.type = 'lowpass'; soft.frequency.value = 9000 - 5000 * smooth(30, 200, away); out.gain.value = volume;
    warble.connect(depth).connect(o.frequency); o.connect(shape).connect(soft).connect(out);
    const last = pan || out;
    if (pan) { pan.pan.value = Math.max(-0.85, Math.min(0.85, side)); out.connect(pan); }
    last.connect(dry);
    const woods = ctx.createGain(); woods.gain.value = 0.22 + 0.30 * smooth(20, 160, away); last.connect(woods).connect(parts.hall);
    songs++; o.onended = () => { songs--; last.disconnect(); woods.disconnect(); };
    o.start(t); warble.start(t); o.stop(t + end + 0.05); warble.stop(t + end + 0.05);
    return true;
  }
  let hornWait = 0, closeWait = 0;
  function horn(volume, side) {
    if (!ctx || muted || volume < 0.004 || ctx.currentTime < hornWait) return;
    const t = ctx.currentTime, long = 0.18 + Math.random() * 0.4, out = ctx.createGain(), soft = ctx.createBiquadFilter(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null; hornWait = t + 6;
    soft.type = 'lowpass'; soft.frequency.value = 1500; out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(volume, t + 0.02); out.gain.setValueAtTime(volume, t + long); out.gain.exponentialRampToValueAtTime(0.0001, t + long + 0.08);
    for (const f of [392, 494]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(soft); o.start(t); o.stop(t + long + 0.1); }
    soft.connect(out); if (pan) { pan.pan.value = Math.max(-0.9, Math.min(0.9, side)); out.connect(pan).connect(dry); } else out.connect(dry);
  }

  return {
    start, chime, horn, sing,
    get ctx() { return ctx; }, get master() { return master; },
    get ready() { return !!ctx && !muted; },
    get muted() { return muted; },
    toggle() { muted = !muted; return muted; },
    state: () => ({ on: ctx ? ctx.state : 'off', echo: echo ? echo.gain.value : 0, falls: parts ? parts.falls.gain.gain.value : 0, wind: parts ? parts.wind.gain.gain.value : 0 }),
    event(e) {
      const v = e.strength;
      if (e.kind === 'rock') { thud(0.5 * v + 0.12, 120); puff(0.35 * v + 0.08, 2600, 300, 0.25); }
      else if (e.kind === 'trunk') { thud(0.5 * v + 0.14, 170); puff(0.25 * v + 0.06, 1500, 400, 0.12); }
      else if (e.kind === 'ground') { thud(0.3 * v, 90); puff(0.25 * v + 0.05, 900, 200, 0.3); }
      else if (e.kind === 'splash') { puff(0.7 * v + 0.15, 3800, 350, 0.9 + v * 0.5); thud(0.25 * v, 80); }
      else if (e.kind === 'leaves' || e.kind === 'gold leaves') puff(0.16 * v + 0.05, 5200, 2600, 0.16, 'highpass', 0.02);
      else if (e.kind === 'scream') cry(0.03 + 0.09 * v, e.pitch, e.side);
      else if (e.kind === 'person') {
        // a deep boom, a sharp slap and a rising note for every hit in a row
        const n = Math.min(12, (e.chain || 1) - 1); thud(0.55 * v + 0.25, 92); thud(0.30 * v + 0.12, 210); puff(0.55 * v + 0.15, 4200, 420, 0.09, 'lowpass', 0.002); puff(0.22 * v, 900, 160, 0.30);
        if (n > 0) chime(n - 1, false);
      } else if (e.kind === 'slam') { thud(0.34 * v + 0.08, 74); puff(0.28 * v + 0.05, 1500, 180, 0.14, 'lowpass', 0.003); }
      else if (e.kind === 'snap') { thud(0.30 + 0.25 * v, 60); puff(0.55, 1400, 240, 0.42, 'lowpass', 0.004); puff(0.22, 500, 2600, 0.5, 'bandpass', 0.05); }
      else if (e.kind === 'shake') { for (let i = 0; i < 6; i++) setTimeout(() => { puff(0.17, 1700, 420, 0.09, 'bandpass', 0.008); if (v > 0.1) puff(0.14 * v, 6200, 3000, 0.10, 'highpass', 0.004); }, i * 130); }
      else if (e.kind === 'soaked') puff(0.45, 700, 180, 0.8);
      else if (e.kind === 'close') { if (ctx && ctx.currentTime > closeWait) { closeWait = ctx.currentTime + 1.6; puff(0.06 + 0.24 * v, 1700 + 700 * Math.random(), 260, 0.34, 'bandpass', 0.07, e.side); } }
      else if (e.kind === 'burst') puff(0.35, 380, 2400, 0.75, 'bandpass', 0.12);
      else if (e.kind === 'jump') puff(0.25, 700, 220, 0.3);
    },
    // hush: fade out (paused)
    update(f, fallsAway, hush, stream = 0, town = 0) {
      if (!ctx) return;
      set(master.gain, hush || muted ? 0 : Game.config.sound.volume, 0.12);
      if (hush) return;
      const V = f.speed, fast = smooth(14, 90, V);
      set(parts.wind.gain.gain, 0.035 + fast * 0.40 + f.flare * 0.10 * smooth(8, 30, V));
      set(parts.wind.filter.frequency, 170 + fast * 900 + f.flare * 260);
      set(parts.whistle.gain.gain, smooth(55, 105, V) * 0.09 + f.burst * 0.08 + stream * 0.05);
      set(parts.whistle.filter.frequency, 520 + V * 11 + Math.abs(f.bank) * 90);
      set(parts.rush.gain.gain, fast * fast * 0.15 + f.burst * 0.08 + f.graze * 0.14 + stream * 0.07);
      // waterfalls: a deep roar, sharper up close
      const near = 1 / (1 + (fallsAway / 42) ** 2) * (1 - smooth(300, 520, fallsAway));
      set(parts.falls.gain.gain, near * 0.55, 0.2);
      set(parts.falls.filter.frequency, 420 + near * 3200, 0.2);
      set(parts.rumble.gain.gain, near * 0.8, 0.2);
      set(parts.water.gain.gain, (f.wade * 0.30 + Math.max(...f.tipWet) * 0.10) * smooth(3, 25, V), 0.05);
      set(parts.town.gain.gain, town * 0.30, 0.4);      // the far rumble of a city
      // inside rock: echo, and a low hum like blowing over a bottle
      set(echo.gain, f.squeeze * 0.85, 0.15);
      set(parts.hum.gain.gain, f.squeeze * fast * 0.9, 0.2);
      set(parts.hum.filter.frequency, 130 + V * 1.8, 0.2);
      // one soft whoosh per wing beat
      const beat = Math.floor((f.flapPhase + 1.2) / (Math.PI * 2)), power = Math.max(f.flap, f.work * 0.55);
      if (beat !== lastBeat && power > 0.15) { puff((0.07 + 0.05 * Math.random()) * power * (1 + 0.5 * f.soaked), 520 - 230 * f.soaked, 160 - 60 * f.soaked, 0.26 + 0.12 * f.soaked, 'lowpass', 0.07); if (f.soaked > 0.2) puff(0.10 * power * f.soaked, 2600, 900, 0.12, 'bandpass', 0.02); }
      lastBeat = beat;
    },
  };
};
