// Turns trackpad, mouse and keyboard into one simple object that the flight code reads:
//   pitch -1..1 (nose up is +), roll -1..1 (right is +), yaw -1..1, throttle -1..1,
//   flap / brake / tuck, and how much was scrolled.
//
// Your finger or mouse moves a virtual flight stick around the middle of the screen. The browser
// hides and holds the pointer ("pointer lock"), and the stick stays where you leave it, so a
// trackpad needs only small nudges. Near the middle it drifts back to the centre by itself.
Game.createControls = (canvas) => {
  const cfg = Game.config.controls, { edge } = Game.config.flight;
  const keys = new Set(), lastTap = new Map(), hard = new Set();
  const stick = { x: 0, y: 0 };       // where the pointer has put the stick. y: up is +
  const shown = { x: 0, y: 0 };       // smoothed position, used for flying and for the display
  const input = { pitch: 0, roll: 0, yaw: 0, throttle: 0, scroll: 0, flap: false, brake: false, tuck: false };
  const flightKeys = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  let wasLocked = false, still = 0;

  const controls = {
    input,
    stick: shown,
    active: false,
    inverted: false,
    onKey: null,              // called once per key press
    onUnlock: null,           // called when Esc releases the mouse
    begin() {
      controls.center();
      controls.active = true;
      controls.grabMouse();
    },
    end() {
      controls.active = false;
      keys.clear(); hard.clear();
      input.scroll = 0;
      wasLocked = false;
      if (document.pointerLockElement) document.exitPointerLock();
    },
    center() { stick.x = stick.y = 0; },
    // the stick's full travel in screen pixels, also used to draw it
    reach: () => (innerHeight / 2) * cfg.reach,
    grabMouse() {
      if (document.pointerLockElement || !canvas.requestPointerLock) return;
      // May be refused (for example right after Esc). Then the plain mouse position is used.
      try {
        const wait = canvas.requestPointerLock();
        if (wait && wait.catch) wait.catch(() => {});
      } catch (e) { /* plain mouse position it is */ }
    },
  };

  addEventListener('mousemove', (e) => {
    if (!controls.active) return;
    const reach = controls.reach();
    if (document.pointerLockElement) {
      // Browsers sometimes report one huge false jump; ignore those.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      stick.x += e.movementX / reach;
      stick.y -= e.movementY / reach;
    } else {
      stick.x = (e.clientX - innerWidth / 2) / reach;
      stick.y = -(e.clientY - innerHeight / 2) / reach;
    }
    // Never winds up past the rim, so moving back always answers at once.
    const len = Math.hypot(stick.x, stick.y);
    if (len > 1) { stick.x /= len; stick.y /= len; }
    still = 0;
  });
  // A click or tap centres the stick: instant level flight.
  canvas.addEventListener('mousedown', () => {
    if (!controls.active) return;
    if (document.pointerLockElement) controls.center(); else controls.grabMouse();
  });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) { wasLocked = true; return; }
    if (wasLocked && controls.active && controls.onUnlock) controls.onUnlock();
    wasLocked = false;
  });
  // Without pointer lock: if the mouse leaves the window, let go of the stick.
  document.documentElement.addEventListener('mouseleave', () => {
    if (!document.pointerLockElement) controls.center();
  });
  addEventListener('blur', () => { keys.clear(); hard.clear(); controls.center(); });

  // Two fingers up (or wheel forward) = faster. Macs scroll "naturally", so their numbers run the other way.
  const mac = /Mac/.test(navigator.platform || '');
  addEventListener('wheel', (e) => {
    if (!controls.active) return;
    e.preventDefault();
    const natural = typeof e.webkitDirectionInvertedFromDevice === 'boolean' ? e.webkitDirectionInvertedFromDevice : mac;
    const pixels = e.deltaY * (e.deltaMode === 1 ? 30 : 1) * (natural ? 1 : -1) * (cfg.scrollFlip ? -1 : 1);
    input.scroll += Math.max(-60, Math.min(60, pixels)) * cfg.scrollStep;
  }, { passive: false });

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (controls.active && flightKeys.includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    // tap an arrow twice and hold it: full stick, for rolls and loops
    if (e.code.startsWith('Arrow')) {
      if (e.timeStamp - (lastTap.get(e.code) || -1e9) < 320) hard.add(e.code);
      lastTap.set(e.code, e.timeStamp);
    }
    if (controls.onKey) controls.onKey(e.code);
  });
  addEventListener('keyup', (e) => { keys.delete(e.code); hard.delete(e.code); });

  const held = (...codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);
  const arrow = (code) => (keys.has(code) ? (hard.has(code) || (keys.has('KeyS') && (code === 'ArrowUp' || code === 'ArrowDown')) ? 1 : edge * 0.88) : 0);
  const curve = (v) => {      // nothing in the dead zone, then gentle, then strong; no jump anywhere
    const a = Math.max(0, Math.abs(v) - cfg.deadZone) / (1 - cfg.deadZone);
    return Math.sign(v) * Math.pow(a, 1.35);
  };

  controls.update = (dt) => {
    if (!controls.active) return;
    const { damp } = Game;
    still += dt;
    if (document.pointerLockElement && still > cfg.restWait && Math.hypot(stick.x, stick.y) < cfg.restZone) {
      stick.x = damp(stick.x, 0, 2.2, dt);
      stick.y = damp(stick.y, 0, 2.2, dt);
    }
    const keyX = arrow('ArrowRight') - arrow('ArrowLeft'), keyY = arrow('ArrowUp') - arrow('ArrowDown');
    shown.x = damp(shown.x, keyX || stick.x, keyX ? cfg.smoothing * 0.5 : cfg.smoothing, dt);
    shown.y = damp(shown.y, keyY || stick.y, keyY ? cfg.smoothing * 0.5 : cfg.smoothing, dt);
    input.roll = curve(shown.x);
    input.pitch = curve(shown.y) * (controls.inverted ? -1 : 1);
    input.yaw = damp(input.yaw, held('KeyD') - held('KeyA'), 5, dt);
    input.throttle = held('KeyE') - held('KeyQ');
    input.flap = !!held('KeyW', 'Space');
    input.brake = !!held('KeyS');
    input.tuck = !!held('ShiftLeft', 'ShiftRight');
  };
  return controls;
};
