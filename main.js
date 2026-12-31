// Start-up, camera, on-screen display and the game loop.
Game.start = () => {
  const $ = (id) => document.getElementById(id);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
  } catch (e) {
    throw new Error('3D graphics (WebGL) are switched off in this browser. Try Chrome or Edge.');
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;
  let pixelRatio = 1;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(Game.config.camera.fov, 1, 0.8, 12000);
  const resize = () => {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(innerWidth, innerHeight, false);
    post.resize(Math.round(innerWidth * pixelRatio), Math.round(innerHeight * pixelRatio));
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };

  const sky = Game.createSky(scene);
  const terrain = Game.createTerrain(scene);
  const landmarks = Game.createLandmarks(scene, terrain.water);
  const roads = Game.createRoads(scene);
  const rivers = Game.createRivers(scene);
  const villages = Game.createVillages(scene);
  const city = Game.createCity(scene);
  const traffic = Game.createTraffic(scene, city);
  const people = Game.createPeople(scene, city, traffic);
  const trees = Game.createTrees(scene, renderer);
  const meadow = Game.createMeadow(scene);
  const bird = Game.createBird(scene);
  const flight = Game.createFlight();
  const controls = Game.createControls($('view'));
  const input = controls.input;
  const chase = Game.createChaseCamera(camera);
  const effects = Game.createEffects(scene, terrain.water);
  const post = Game.createPost(renderer, scene, camera, terrain.water);
  addEventListener('resize', resize);

  // ---------- picture quality ----------
  const levels = Object.keys(Game.config.quality);
  let quality = Game.config.graphics.quality;
  try { const saved = localStorage.getItem('bird-quality'); if (levels.includes(saved)) quality = saved; } catch (e) { /* not remembered then */ }
  function setQuality(name) {
    const q = Game.config.quality[quality = name];
    try { localStorage.setItem('bird-quality', name); } catch (e) { /* not remembered then */ }
    pixelRatio = Math.min(devicePixelRatio, q.sharpness);
    sky.setQuality(q); post.setQuality(q);
    trees.range.near = q.treeDetail;
    sharpest = pixelRatio; time = frames = good = 0; patience = 12; drops = []; protecting = true; grace = 5;      // give the new quality a fair try
    for (const b of document.querySelectorAll('#quality button')) b.setAttribute('aria-pressed', b.dataset.quality === name);
    resize();
  }
  for (const b of document.querySelectorAll('#quality button')) b.addEventListener('click', () => setQuality(b.dataset.quality));
  const audio = Game.createAudio();
  const birdsong = Game.createBirdsong(audio);
  const map = Game.createCityMap($('map'));
  const music = Game.music = Game.createMusic(audio);
  flight.trees = trees;
  traffic.onHorn = (car) => {
    const dx = city.here.x + car.x - flight.position.x, dz = city.here.z + car.z - flight.position.z, away = Math.hypot(dx, dz, flight.position.y);
    audio.horn(0.10 / (1 + (away / 22) ** 2), (dx * flight.right.x + dz * flight.right.z) / (away + 8));
  };
  const challenges = Game.createChallenges(scene, flight, trees);
  let ringsShown = 0;
  function onRing(got, all, chain) {
    audio.chime(chain - 1, got === all);
    chase.jolt(0.10);
    $('ringText').textContent = got === all ? 'All ' + all + '!' : got + ' of ' + all;
    $('ringTotal').textContent = challenges.total;
    $('rings').classList.add('show', 'pop');
    setTimeout(() => $('rings').classList.remove('pop'), 160);
    ringsShown = 5;
  }
  // ---------- menu and pause ----------
  let state = 'intro';       // intro -> flying <-> paused
  function setState(next) {
    state = next;
    const flying = next === 'flying';
    if (flying) controls.begin(); else controls.end();
    document.body.classList.toggle('flying', flying);
    $('menu').hidden = flying;
    $('hud').hidden = !flying;
    if (next === 'paused') {
      $('title').textContent = 'Paused';
      $('message').textContent = 'The bird will wait for you.';
      $('play').textContent = 'Keep flying';
      $('play').focus();
    }
  }
  $('play').addEventListener('click', () => { audio.start(); $('play').blur(); setState('flying'); });
  const pause = () => { if (state === 'flying') setState('paused'); };
  addEventListener('blur', pause);
  controls.onUnlock = pause;      // Esc gives the mouse back, so it pauses too

  function relocate(where) {
    grace = 4;
    if (where === 'city') flight.placeAtCity(); else flight.placeSomewhere(where);
    terrain.update(flight.position, true);    // build everything at once
    landmarks.update(0, flight.position, true);
    rivers.update(flight.position, true);
    roads.update(0, flight, true);
    villages.update(flight.position, true);
    city.update(flight.position, true);
    traffic.update(0, flight, null);
    people.update(0, flight, camera);
    bird.update(0, flight, input);
    chase.update(0, flight, true);
    trees.update(flight.position, camera, true);
    meadow.update(flight, true);
    effects.clear();
    birdsong.clear();
    challenges.restart();
    challenges.fill(flight.position);
  }
  let timeKey = 0;
  addEventListener('keyup', (e) => {
    if (e.code !== 'KeyT' || !timeKey) return;
    if (!Game.clock.held && state === 'flying') showTip(Game.clock.next(), 2.5);
    timeKey = 0; Game.clock.held = false;
  });
  controls.onKey = (code) => {
    if (code === 'Escape' || code === 'KeyP') {
      if (state === 'flying') setState('paused');
      else if (state === 'paused') setState('flying');
    }
    if (state !== 'flying') return;
    if (code === 'KeyG') { setQuality(levels[(levels.indexOf(quality) + 1) % levels.length]); showTip('Picture quality: ' + quality, 2.5); }
    if (code === 'KeyT') timeKey = performance.now();
    if (code === 'KeyR') flight.shakeOff();
    if (code === 'KeyF') relocate(true);
    if (code === 'KeyN') { relocate('city'); showTip('The city is brightest at night. Press T to change the time.', 5); }
    if (code === 'KeyY') showTip(Game.clock.toggle() ? 'Time moves on' : 'Time stands still', 2.5);
    if (code === 'KeyC') chase.nextDistance();
    if (code === 'KeyM') showTip(audio.toggle() ? 'Sound off' : 'Sound on', 2);
    if (code === 'KeyB') showTip(music.toggle() ? 'Music on' : 'Music off', 2);
    if (code === 'KeyI') {
      controls.inverted = !controls.inverted;
      showTip(controls.inverted ? 'Mouse up now dives' : 'Mouse up now climbs', 3);
    }
  };

  // ---------- tips and numbers ----------
  const tips = [
    [1, 'Nudge the trackpad or mouse to steer. Near the middle, the bird levels itself.', 7],
    [10, 'Scroll with two fingers, or press E and Q, to choose your speed.', 7],
    [19, 'Hold Shift for a burst of speed. Hold S to brake.', 6],
    [28, 'Push the dot to the edge of the ring and hold it for barrel rolls and loops.', 7],
    [38, 'With arrow keys: tap twice and hold to roll or loop.', 6],
    [56, 'Golden rings mark the tricky routes. Fly through them, or just enjoy the view.', 7],
    [76, 'Press N to visit the city. Its streets are wide enough to fly through.', 7],
    [66, 'Press T to change the time of day.', 6],
    [47, 'High up? Hold S and pull right to the edge for a cobra flip.', 6],
  ];

  let toldWet = false;
  let flown = 0, tipLeft = 0, hudWait = 0;
  function showTip(text, seconds) {
    $('tip').textContent = text;
    $('tip').classList.add('show');
    tipLeft = seconds;
  }
  function updateHud(dt) {
    const before = flown;
    flown += dt;
    for (const [at, text, seconds] of tips) if (before < at && flown >= at) showTip(text, seconds);
    if (tipLeft > 0 && (tipLeft -= dt) <= 0) $('tip').classList.remove('show');
    if (flown > 50 && tipLeft <= 0 && flight.skimming && !input.flap) showTip('Hold W or Space to take off again.', 3);

    // the virtual stick around the middle of the screen: faint, clearer the further you push it
    const reach = controls.reach(), push = Math.hypot(controls.stick.x, controls.stick.y);
    const k = 50 / 100;
    if (reach !== ringSize) { ringSize = reach; $('stick').style.width = $('stick').style.height = reach * 2.4 + 'px'; }
    $('dot').setAttribute('transform', `translate(${(controls.stick.x * 100 * k).toFixed(2)} ${(controls.stick.y * -100 * k).toFixed(2)})`);
    $('stick').style.opacity = (0.16 + 0.55 * Game.smooth(0.06, 0.7, push)).toFixed(2);
    $('rim').style.opacity = (0.35 + 0.65 * Game.smooth(0.7, Game.config.flight.edge + 0.06, push)).toFixed(2);

    // speed arc: filled up to your speed, with a mark at your cruise speed
    const { cruiseMin, cruiseMax } = Game.config.flight, full = 90;
    const now = arc.to(Math.min(1, flight.speed / full), dt), goal = mark.to(flight.cruise / full, dt);
    $('arc').setAttribute('stroke-dasharray', `${(Math.max(0.001, now) * 100).toFixed(2)} 200`);
    $('cruise').setAttribute('transform', `rotate(${(goal * 240 - 120).toFixed(2)})`);
    const rush = Math.max(Math.min(1, Math.abs(flight.acceleration) / 14), flight.burst);
    glow = Game.damp(glow, rush, 7, dt);
    $('dial').style.setProperty('--rush', glow.toFixed(3));
    if (Math.abs(flight.cruise - lastCruise) > 0.05) { lastCruise = flight.cruise; cruiseShown = 1.6; }
    cruiseShown -= dt;
    $('cruiseText').style.opacity = cruiseShown > 0 ? 1 : 0;
    if ((hudWait -= dt) <= 0) {
      hudWait = 0.1;
      $('speed').textContent = Math.round(flight.speed * 3.6);
      $('altitude').textContent = Math.max(0, Math.round(flight.clearance - 1));
      $('cruiseText').textContent = 'cruise ' + Math.round(flight.cruise * 3.6);
    }
  }
  const arc = new Game.Spring(0, 14, 0.75), mark = new Game.Spring(0, 12, 0.8);
  let ringSize = 0, glow = 0, lastCruise = flight.cruise, cruiseShown = 0;

  // Before you start, the bird cruises by itself behind the menu.
  function autopilot(time) {
    const ahead = flight.position;
    let high = 0;                                 // look ahead and climb over things
    for (let d = 40; d <= 280; d += 40) high = Math.max(high, Game.heightAt(ahead.x + flight.forward.x * d, ahead.z + flight.forward.z * d));
    input.pitch = THREE.MathUtils.clamp((high + 85 - ahead.y) * 0.012, -0.25, 0.7);
    input.roll = Math.sin(time * 0.25) * 0.3;
    input.flap = false;
    input.yaw = input.throttle = 0;
    input.brake = input.tuck = false;
  }
  // If the computer struggles, draw fewer pixels rather than stutter.
  // If that doesn't help (for example a battery saver caps the speed), put the sharpness back.
  // A hit slows time for a blink, so you feel it. Hits right after each other slow it less.
  let slowLeft = 0, slowRest = 0, under = 0;
  function impact(e) { if (slowRest <= 0) { slowLeft = Game.config.hit.slowTime * (0.6 + 0.6 * e.strength); slowRest = 0.45; } }
  function showChain(e) {
    const words = ['Bonk!', 'Double!', 'Triple!', 'Bowled over!', 'Strike!', 'Unstoppable!'];
    $('chainWord').textContent = e.again ? 'Juggle!' : words[Math.min(words.length, e.chain) - 1]; $('chainCount').textContent = e.chain > 1 ? '×' + e.chain : '';
    if (e.chain === 1) { $('chainFar').textContent = ''; bestThrow = 0; }
    $('chain').classList.remove('pop'); void $('chain').offsetWidth; $('chain').classList.add('show', 'pop'); chainShown = 2.4;
  }
  let chainShown = 0, bestThrow = 0;
  // A little less sharp the moment it gets slow, and slowly sharper again when there is room.
  let time = 0, frames = 0, sharpest = 1, good = 0, patience = 12, raised = 0, drops = [], protecting = true, grace = 5;
  function protectFrameRate(rawDt) {
    if (!protecting || rawDt > 0.5) return;     // over 0.5 s: the tab was in the background
    if ((grace -= rawDt) > 0) return;           // still loading
    time += rawDt; raised += rawDt;
    frames++;
    if (time < 1.2) return;
    const average = time / frames;
    time = frames = 0;
    if (average > 1 / 53) {
      good = 0;
      if (raised < 8) patience = Math.min(120, patience * 2);      // that was too much: wait longer before the next try
      drops.push(average);
      // three steps down and no faster: something else sets the pace (a battery saver, say), so give the sharpness back
      if (drops.length > 3 && drops[drops.length - 1] > drops[0] * 0.94) { pixelRatio = sharpest; protecting = false; resize(); return; }
      if (pixelRatio > 0.65) { pixelRatio = Math.max(0.65, pixelRatio * 0.88); resize(); }
    } else {
      drops.length = 0;
      if (average < 1 / 57 && (good += 1.2) > patience && pixelRatio < sharpest) { good = raised = 0; pixelRatio = Math.min(sharpest, pixelRatio * 1.07); resize(); }
    }
  }

  // ---------- game loop ----------
  const hidden = [...effects.meshes, people.group, rivers.foam, ...meadow.meshes, roads.group];      // too small to matter in the lakes' mirror image
  let still = 0;
  let last = performance.now();
  function frame(now) {
    const raw = Math.max(0, (now - last) / 1000);
    last = now;
    let dt = Math.min(raw, 0.05);
    // paused: nothing moves, so nothing is drawn again (only now and then, in case the window changed)
    still = state === 'paused' ? still + 1 : 0;
    if (still > 3 && still % 30) return;
    slowRest -= dt;
    if (slowLeft > 0) { slowLeft -= dt; dt *= Game.config.hit.slow; } else if (slowRest > 0) dt *= Game.smooth(0.42, 0.18, slowRest) * 0.6 + 0.4;
    protectFrameRate(raw);
    if (timeKey && performance.now() - timeKey > 350) { Game.clock.held = state === 'flying'; showTip(Game.clock.label(), 1.2); }
    if (state !== 'paused') {
      if (state === 'intro') autopilot(now / 1000);
      else controls.update(dt);
      flight.update(dt, input);
      if (state === 'flying') { birdsong.update(dt, flight); music.update(raw, Game.air.night.value, city.here ? 1 - Game.smooth(0, 200, Game.cityEdge(flight.position.x, flight.position.z)) : 0); challenges.update(dt, onRing); if (ringsShown > 0 && (ringsShown -= dt) <= 0) $('rings').classList.remove('show'); }
      bird.update(dt, flight, input);
      terrain.update(flight.position, false);
      landmarks.update(dt, flight.position, false);
      rivers.update(flight.position, false);
      roads.update(dt, flight, false);
      villages.update(flight.position, false);
      city.update(flight.position, false);
      traffic.update(dt, flight, people.inWay);
      people.update(dt, flight, camera);
      chase.update(dt, flight, false);
      trees.update(flight.position, camera, false);
      meadow.update(flight, false);
      for (const e of flight.events) {
        effects.event(e, flight);
        if (state === 'flying') {
          if (e.kind === 'person') { impact(e); showChain(e); }
          else if (e.kind === 'flew' && e.strength > bestThrow) { bestThrow = e.strength; $('chainFar').textContent = 'flew ' + Math.round(e.strength) + ' m'; if (chainShown > 0) chainShown = 2.4; }
          else if (e.kind === 'soaked' && !toldWet) { toldWet = true; showTip('Soaked! Wet feathers are heavy. Press R, or wiggle left and right, to shake them dry.', 7); }
        }
        audio.event(e);
        if (e.kind === 'rock' || e.kind === 'trunk' || e.kind === 'ground' || e.kind === 'splash') chase.jolt(e.strength * (e.kind === 'rock' || e.kind === 'trunk' ? 1 : 0.55));
        else if (e.kind.endsWith('leaves')) chase.jolt(0.07 * e.strength);
        else if (e.kind === 'person') chase.jolt((0.30 + 0.45 * e.strength) / Math.sqrt(e.chain || 1));
        else if (e.kind === 'snap') chase.jolt(0.35); else if (e.kind === 'slam') chase.jolt(0.06 * e.strength);
        else if (e.kind === 'close') chase.jolt(0.05 + 0.17 * e.strength);
      }
      flight.events.length = 0;
      const wet = landmarks.falls.wetness(flight.position); if (wet > 0.45) flight.drench(1);
      effects.update(dt, flight, camera, wet);
      if (chainShown > 0 && (chainShown -= raw) <= 0) $('chain').classList.remove('show');
      under = Game.damp(under, flight.overWater && flight.position.y < 0.1 ? Game.smooth(0.1, -0.7, flight.position.y) : 0, 7, dt); post.finish.uniforms.under.value = under;
      if (state === 'flying') { updateHud(dt); map.update(raw, flight); }
    }
    audio.update(flight, Math.min(landmarks.falls.distance(camera.position), rivers.distance(camera.position)), state !== 'flying', challenges.stream, city.here ? (1 - Game.smooth(-60, 320, Game.cityEdge(flight.position.x, flight.position.z))) * (1 - Game.smooth(60, 420, flight.position.y)) : 0);
    sky.update(state === 'paused' ? 0 : dt, flight.position, chase.forward);
    renderer.info.reset();
    post.render(camera.position.y > 45 ? [...hidden, traffic.group, ...city.details] : hidden);
  }

  setQuality(quality);
  relocate(false);
  sky.update(0, flight.position, chase.forward);
  $('message').textContent = 'Glide over forests, mountains and lakes. There is nothing to lose and nowhere to be.';
  $('play').hidden = false;
  $('play').focus();
  renderer.setAnimationLoop(frame);

  Object.assign(Game, { renderer, scene, camera, flight, bird, controls, terrain, landmarks, rivers, roads, villages, city, traffic, people, trees, meadow, post, chase, audio, birdsong, effects, challenges, setQuality, picture: () => ({ quality, pixelRatio }) });   // handy for testing in the F12 console
};
