// Flight physics: a free-flying body with real lift, drag and gravity.
// See "How flight works" in CLAUDE.md for the ideas behind it. No graphics code in here.
//
// The bird's own axes: right = +X, up = +Y, forward = -Z.
// "Attack" (angle of attack) is how far the nose points above the direction of travel.
Game.createFlight = () => {
  const c = Game.config.flight;
  const { clamp, lerp } = THREE.MathUtils;
  const smooth = Game.smooth;
  const STEP = 1 / 120;      // physics always advances in tiny equal steps
  const SIZE = Game.config.birdSize;
  const BODY = 0.35 + 0.95 * SIZE;          // height of the bird's centre when it touches the ground
  const WADE = 0.2 + 0.55 * SIZE;         // below this height above a lake, the belly and wings are in the water
  const TIP = 2.15 * SIZE;          // from the middle of the bird to a wing tip
  let leftover = 0;

  const f = {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(0, 0, -c.startSpeed),
    quaternion: new THREE.Quaternion(),     // which way the bird points: no gimbal lock
    forward: new THREE.Vector3(0, 0, -1),   // direction of travel
    nose: new THREE.Vector3(0, 0, -1),      // direction the beak points
    up: new THREE.Vector3(0, 1, 0),         // out of the bird's back
    right: new THREE.Vector3(1, 0, 0),
    speed: c.startSpeed,
    attack: 0, sideslip: 0,                 // radians
    pitchRate: 0, yawRate: 0, rollRate: 0,  // radians per second: nose up, nose right, roll right
    bank: 0, pitch: 0, climb: 0,            // angles against the horizon, for display and animation
    load: 1,                                // g-force felt through the wings
    flap: 0, flare: 0, tuck: 0,             // 0..1, how far each wing shape has been taken up
    flapPhase: 0,
    stalled: 0,                             // 0..1
    clearance: 100,                         // height above ground or water
    overWater: false, skimming: false,
    wade: 0,                                // 0..1, how deep the bird is in the water
    cruise: c.cruise,                       // the speed it holds by itself
    work: 0,                                // 0..1, how hard it is flapping to get there
    burst: 0,                               // 0..1, strength of the dive burst
    resting: 0,                             // 0..1, sitting still on the ground
    tipWet: [0, 0],                         // right and left wing tip in the water
    squeeze: 0,                             // 0..1, how close rock is all around
    nearRock: 99, graze: 0,                 // metres to the closest rock, and how thrillingly close (0..1)
    acceleration: 0,
    dive: 0,                                // 0..1, wings folded in a steep fast dive
    snap: 0,                                // 1 at the moment the wings snap open out of a dive, then fading
    slow: 0, fast: 0,                       // 0..1, which posture: hovering and soaring, or sprinting
    soaked: 0, shake: 0,                    // 0..1 wet feathers; shake runs 1 to 0 while it shakes them dry
    events: [],                             // things that just happened: { kind, strength, x, y, z }
    trees: null,                            // set by main.js, to feel branches
  };

  const force = new THREE.Vector3(), airUp = new THREE.Vector3(), airDir = new THREE.Vector3();
  const local = new THREE.Vector3(), normal = new THREE.Vector3(), level = new THREE.Vector3();
  const spin = new THREE.Quaternion(), inverse = new THREE.Quaternion(), target = new THREE.Quaternion();
  const basis = new THREE.Matrix4(), side = new THREE.Vector3(), back = new THREE.Vector3();
  const surface = (x, z) => Math.max(0, Game.heightAt(x, z));
  const ease = Game.damp, tip = new THREE.Vector3(), out = new THREE.Vector3();
  const W = Game.config.wet;
  let diveTime = 0, wiggles = [], wiggleSide = 0, clock = 0;
  // drenched: by a plunge, or by a waterfall (main.js calls this)
  f.drench = (much) => { if (f.shake > 0.2) return; if (f.soaked < 0.5 && much > 0.5) happen('soaked', 1, f.position); f.soaked = Math.max(f.soaked, Math.min(1, much)); };
  f.shakeOff = () => { if (f.shake > 0 || f.resting > 0.5 && f.soaked < 0.05) return; f.shake = 1; f.wetBefore = f.soaked; happen('shake', f.soaked, f.position); };
  function mood(dt, input) {
    clock += dt;
    const steep = smooth(-0.30, -0.72, f.climb), was = f.dive;
    f.dive = ease(f.dive, f.tuck * steep * smooth(24, 38, f.speed), f.tuck > 0.5 ? 5 : 9, dt);
    diveTime = f.dive > 0.55 ? diveTime + dt : Math.max(0, diveTime - dt * 1.5);
    // out of a real dive: the wings snap open
    if (was > 0.5 && f.dive <= 0.5 && diveTime > 0.25 && f.speed > 34) { f.snap = 1; diveTime = 0; happen('snap', smooth(34, 80, f.speed), f.position); }
    f.snap = Math.max(0, f.snap - dt / 0.75);
    f.slow = ease(f.slow, 1 - smooth(14, 23, f.speed), 3, dt); f.fast = ease(f.fast, smooth(38, 56, f.speed) * (1 - f.tuck), 3, dt);
    f.soaked = Math.max(0, f.soaked - dt / W.dryTime); if (f.soaked < 0.02) f.soaked = 0;
    if (f.shake > 0) { f.shake = Math.max(0, f.shake - dt / W.shakeTime); f.soaked = Math.min(f.soaked, (f.wetBefore || 0) * smooth(0.25, 0.8, f.shake)); }
    // a quick left-right-left-right wiggle shakes too
    const side = input.roll > 0.45 ? 1 : input.roll < -0.45 ? -1 : 0;
    if (side && side !== wiggleSide) { wiggleSide = side; wiggles.push(clock); while (wiggles.length && clock - wiggles[0] > 1.7) wiggles.shift(); if (wiggles.length >= 4 && f.soaked > 0.1) { wiggles.length = 0; f.shakeOff(); } }
  }
  let burstWait = 0, wasTucked = false, bumpWait = 0, leafWait = 0, wasWet = false, launch = 0;
  function happen(kind, strength, p) {
    if (f.events.length < 24) f.events.push({ kind, strength, x: p.x, y: p.y, z: p.z });
  }

  function readAxes() {
    f.right.set(1, 0, 0).applyQuaternion(f.quaternion);
    f.up.set(0, 1, 0).applyQuaternion(f.quaternion);
    f.nose.set(0, 0, -1).applyQuaternion(f.quaternion);
  }

  // How much lift (in g) keeps the present path: more in a banked turn, negative when upside down.
  function holdLoad() {
    const flat = 1 - f.forward.y * f.forward.y;
    const u = f.up.y, a = Math.abs(u);
    return Math.sign(u) * Math.min(flat / Math.max(a, 0.05), 2.7) * smooth(0, 0.35, a);
  }
  // Easy flying: the stick asks for a climb angle, and the bird works out the lift by itself.
  function easyLoad(pitch) {
    const upright = smooth(0.05, 0.4, f.up.y);
    let wantClimb = clamp(pitch / c.edge, -1, 1) * c.easyClimb;
    if (wantClimb > 0) wantClimb *= 1 - W.climb * f.soaked;
    wantClimb = lerp(wantClimb, wantClimb * 0.5 - c.tuckDive, f.tuck);
    wantClimb = Math.max(wantClimb, lerp(-2, c.flapClimb + wantClimb * 0.5, f.flap * (pitch > -0.1 ? 1 : 0)));
    if (f.wade > 0.05 && pitch > -0.12) wantClimb = Math.max(wantClimb, 0.16);      // floats up and flies on
    // too slow to climb: lower the nose instead of stalling
    wantClimb = Math.min(wantClimb, lerp(-0.35, 1.2, smooth(9, 17, f.speed)));
    return holdLoad() + upright * clamp((wantClimb - f.climb) * 3.2, -1.9, 2.6);
  }

  // Help in the city: let go of the stick and the bird follows the street, in the middle of it. It also leans away
  // from a wall it is about to hit. Your own steering always wins.
  const wall = new THREE.Vector3();
  function streetHelp(input) {
    if (f.town < 0.05) return 0;
    const P = Game.cityPlan, city = Game.cityAt(f.position.x, f.position.z), v = f.velocity, V = Math.max(Math.hypot(v.x, v.z), 1), u = f.position.x - city.x, w = f.position.z - city.z;
    let lean = 0; const free = 1 - smooth(0.10, 0.45, Math.abs(input.roll));
    if (free > 0) {
      const along = Math.abs(v.z) > Math.abs(v.x), i = clamp(Math.round((u + 345) / P.PX), 0, P.NX), j = clamp(Math.round((w + 462) / P.PZ), 0, P.NZ);
      const off = along ? u - P.avenue(i) : w - P.street(j), half = along ? P.AW : P.SW;
      if (Math.abs(off) < half + 2) {
        // the way to look: down the street, a little towards its middle
        const aim = clamp(-off / 26, -0.4, 0.4), dx = along ? aim : Math.sign(v.x), dz = along ? Math.sign(v.z) : aim, turn = (v.x * dz - v.z * dx) / (V * Math.hypot(dx, dz));
        lean += clamp(turn * 1.5, -0.75, 0.75) * free;
      }
    }
    const s = Math.min(26, V * 0.75) / V, x = f.position.x + v.x * s, y = f.position.y, z = f.position.z + v.z * s, d = Game.rockAt(x, y, z);
    if (d < 6) {
      wall.set(Game.rockAt(x + 1, y, z) - Game.rockAt(x - 1, y, z), 0, Game.rockAt(x, y, z + 1) - Game.rockAt(x, y, z - 1));
      const side = (wall.z * v.x - wall.x * v.z) / V / Math.max(wall.length(), 0.01), way = Math.abs(side) > 0.12 ? Math.sign(side) : Math.sign(input.roll || side || 1);
      lean += way * (6 - Math.max(d, 0)) / 6 * 0.95;
    }
    return lean * f.town * Game.config.cityHelp;
  }

  function step(dt, input) {
    readAxes();
    const v = f.velocity, V = Math.max(v.length(), 0.01);
    f.speed = V;
    airDir.copy(v).divideScalar(V);
    f.forward.copy(airDir);
    f.climb = Math.asin(clamp(airDir.y, -1, 1));

    // --- cruise speed ---
    f.cruise = clamp(f.cruise + (input.throttle || 0) * c.cruiseRate * dt, c.cruiseMin, c.cruiseMax);
    // Shift pressed: a burst of speed
    burstWait -= dt;
    if (input.tuck && !wasTucked && burstWait <= 0) { f.burst = 1; burstWait = c.burstRest; happen('burst', 1, f.position); }
    wasTucked = input.tuck;
    f.burst = input.tuck ? Math.max(0, f.burst - dt / c.burstTime) : ease(f.burst, 0, 6, dt);

    mood(dt, input);
    // --- wing shape ---
    f.flap = ease(f.flap, input.flap ? 1 : 0, input.flap ? 9 : 5, dt);
    f.flare = ease(f.flare, input.brake ? 1 : 0, 9, dt);
    f.tuck = ease(f.tuck, input.tuck && !input.brake && !input.flap ? 1 : 0, 5, dt);
    // the bird also flaps gently by itself when it needs to work to hold its speed
    // between the walls of the city it flies slower by itself, so there is time to turn
    f.town = ease(f.town || 0, Game.config.cityHelp * smooth(15, -15, Game.cityEdge(f.position.x, f.position.z)) * smooth(95, 60, f.position.y), 2, dt);
    const pace = Math.max(c.cruiseMin, f.cruise * lerp(1, Game.config.cityPace, f.town));
    const want = f.flare > 0.3 || f.tuck > 0.3 || f.skimming && f.resting > 0.2 ? 0 : clamp((pace - V) * 0.9 + 0.6 + c.liftFactor * c.dragBase * pace * pace, 0, c.cruisePush);
    f.work = ease(f.work, want / c.cruisePush, 3, dt);
    f.flapPhase += c.flapBeat * (0.62 + 0.38 * Math.max(f.flap, f.work)) * (1 - 0.30 * f.slow + 0.55 * f.fast) * (1 - 0.22 * f.soaked) * dt;

    // --- airflow as the bird feels it ---
    local.copy(v).applyQuaternion(inverse.copy(f.quaternion).invert());
    f.attack = Math.atan2(-local.y, -local.z);
    f.sideslip = Math.asin(clamp(local.x / V, -1, 1));
    const a = f.attack, sinA = Math.sin(a);
    const stalled = smooth(c.stallAngle, c.stallAngle + 0.22, Math.abs(a));
    f.stalled = stalled;

    // --- lift and drag ---
    // Attached flow: lift grows with attack. Stalled: the wing is just a flat plate in the wind.
    const area = lerp(1, c.tuckArea, f.tuck) * (1 + 0.2 * f.flare) * (1 - W.lift * f.soaked);
    const pressure = c.liftFactor * V * V;                // m/s^2 per unit of coefficient
    const liftC = lerp(c.liftSlope * a, 1.1 * Math.sin(2 * a), stalled) * area;
    const dragC = lerp(c.dragBase, c.dragTuck, f.tuck)
      + lerp(c.dragLift * liftC * liftC, 1.9 * sinA * sinA * area, stalled)
      + f.flare * c.dragFlare + Math.abs(Math.sin(f.sideslip)) * 0.05 + W.drag * f.soaked;
    airUp.crossVectors(f.right, airDir);
    const airUpLength = airUp.length();
    if (airUpLength > 0.001) airUp.divideScalar(airUpLength); else airUp.copy(f.up);

    force.copy(airUp).multiplyScalar(pressure * liftC * airUpLength);
    force.addScaledVector(airDir, -pressure * dragC);
    force.addScaledVector(f.right, -pressure * c.sideForce * Math.sin(f.sideslip));
    const strongest = c.maxForce * c.gravity;             // keeps very fast moments believable
    if (force.length() > strongest) force.setLength(strongest);
    f.load = ease(f.load, force.dot(f.up) / c.gravity, 12, dt);

    // --- flapping: each downstroke pushes forward and a little up ---
    if (f.flap > 0.01) {
      const stroke = 1 + 0.55 * Math.cos(f.flapPhase + Math.PI);
      const push = c.flapPower * (1 - W.push * f.soaked) * f.flap * stroke * Math.max(0, 1 - V / c.flapTopSpeed);
      force.addScaledVector(f.nose, push).addScaledVector(f.up, push * c.flapLift);
    }

    force.addScaledVector(f.nose, f.work * c.cruisePush * (1 - f.flap * 0.5) * (1 - W.push * 0.6 * f.soaked));
    force.addScaledVector(airDir, -Math.max(0, V - pace) * c.cruiseDrag * (1 + f.town) * (1 - f.tuck) * (1 - f.flap));
    force.addScaledVector(f.nose, f.burst * f.tuck * c.burst);

    // --- steering ---
    const grip = smooth(2, 18, V);                         // wings need airflow to steer with
    // Pitch: the stick asks for lift, which sets the attack angle to hold.
    const strongPull = lerp(c.maxLoad, c.maxLoadFast, smooth(40, 80, V));
    // inside the edge: easy flying. Past the edge: raw g, for loops
    const wild = smooth(c.edge, 0.97, Math.abs(input.pitch));
    const wantLoad = lerp(easyLoad(input.pitch), input.pitch >= 0 ? strongPull : -c.maxPush, wild);
    const wantAttack = clamp((wantLoad * c.gravity) / Math.max(pressure * c.liftSlope * area, 0.5), -0.2, c.stallAngle - 0.02);
    // The flight path itself is curving; a steady nose has to turn along with it.
    const pathRate = (force.dot(airUp) - c.gravity * airUp.y) / Math.max(V, 9);
    // (on the ground or water, the surface carries the bird, so its path isn't curving down)
    const curving = f.skimming ? Math.max(0, pathRate) : pathRate;
    const stiff = Math.min(1.6 + 0.17 * V, c.pitchStiffness);
    const error = clamp(wantAttack - a, -0.7, 0.7);
    let pitchPush = stiff * stiff * error - 1.7 * stiff * (f.pitchRate - curving);
    // Cobra: wings flared + hard pull (or push) overrides the stall protection and flips the nose.
    const cobra = f.flare * smooth(0.8, 0.95, Math.abs(input.pitch));
    pitchPush = lerp(pitchPush, (Math.sign(input.pitch) * c.cobraRate - f.pitchRate) * 7, cobra);
    f.pitchRate = clamp(f.pitchRate + pitchPush * dt, -5, 5);

    // Roll. Easy flying: the stick asks for a bank angle, and centred means wings level.
    // Past the edge it asks for a rolling speed instead, so holding it gives full barrel rolls.
    const rollEdge = smooth(c.edge, 0.97, Math.abs(input.roll));
    const bank = Math.atan2(-f.right.y, f.up.y), wantBank = clamp(clamp(input.roll / c.edge, -1, 1) * (c.easyBank + 0.10 * f.town) + streetHelp(input), -1.3, 1.3);
    // "Level" means nothing when pointing straight up or down, or halfway through a loop.
    const sense = smooth(0.12, 0.5, Math.hypot(f.nose.x, f.nose.z)) * (1 - wild);
    const easyRoll = clamp((wantBank - bank) * c.bankFirmness * (1 + 0.4 * f.town), -c.rollRate * 0.8, c.rollRate * 0.8) * sense;
    const wantRoll = lerp(easyRoll, Math.sign(input.roll) * c.rollRate, rollEdge) * lerp(0.35, 1, grip);
    f.rollRate += (wantRoll - f.rollRate) * Math.min(1, c.rollSnap * dt);

    // Yaw: the rudder holds the nose off to one side; the tail swings it back like a weathervane.
    const slipError = clamp(f.sideslip + input.yaw * c.rudderAngle, -0.8, 0.8) * (1 - stalled * 0.6);
    const wantYaw = slipError * lerp(0.6, 5, grip) + input.yaw * (0.25 + 0.9 * (1 - grip) + 0.9 * stalled)
      + (force.dot(f.right) - c.gravity * f.right.y) / Math.max(V, 9) * (1 - stalled);
    f.yawRate += (clamp(wantYaw, -3, 3) - f.yawRate) * Math.min(1, 7 * dt);

    // --- turn the body ---
    local.set(f.pitchRate, -f.yawRate, -f.rollRate);
    const turn = local.length() * dt;
    if (turn > 1e-7) {
      spin.setFromAxisAngle(local.normalize(), turn);
      f.quaternion.multiply(spin).normalize();
    }

    // --- move ---
    force.y -= c.gravity + W.weight * f.soaked * (f.skimming ? 0 : 1);
    v.addScaledVector(force, dt);
    if (v.length() > c.maxSpeed) v.setLength(c.maxSpeed);
    f.position.addScaledVector(v, dt);
    f.nearRock = 99;
    f.acceleration = ease(f.acceleration, force.dot(airDir), 6, dt);
    launch = Math.max(0, launch - dt);
    bumpWait -= dt; leafWait -= dt;
    hitRock(dt);
    brushTrees(dt);
    closeCall(dt);
    touchDown(dt, input);
  }

  // Push the bird out of something solid and turn its speed away from it. Returns how hard it hit.
  function deflect(depth, bounce) {
    const v = f.velocity;
    f.position.addScaledVector(normal, depth);
    const into = -v.dot(normal);
    if (into <= 0) return 0;
    v.addScaledVector(normal, into * (1 + bounce * smooth(2, 12, into)));
    v.multiplyScalar(1 - 0.10 * smooth(3, 25, into));           // a hard knock costs a little speed
    return into;
  }

  // 3D rock: caves, arches and waterfall cliffs. Body and both wing tips can touch.
  let pressed = 0;                          // seconds spent pushing against a wall without getting anywhere
  function hitRock(dt) {
    const p = f.position;
    pressed = Math.max(0, pressed - dt * 0.5);
    const middle = f.nearRock = Game.rockAt(p.x, p.y, p.z);
    if (middle > 8) return;
    for (let k = 0; k < 3; k++) {
      const s = k === 0 ? 0 : k === 1 ? TIP : -TIP, size = k ? 0.15 + 0.2 * SIZE : 0.3 + 0.95 * SIZE;
      tip.copy(p).addScaledVector(f.right, s * (1 - f.tuck * 0.6)).addScaledVector(f.up, k ? 0.2 : 0);
      const d = k ? Game.rockAt(tip.x, tip.y, tip.z) : middle;
      if (d >= size) continue;
      const e = 0.5;
      normal.set(Game.rockAt(tip.x + e, tip.y, tip.z) - Game.rockAt(tip.x - e, tip.y, tip.z),
        Game.rockAt(tip.x, tip.y + e, tip.z) - Game.rockAt(tip.x, tip.y - e, tip.z),
        Game.rockAt(tip.x, tip.y, tip.z + e) - Game.rockAt(tip.x, tip.y, tip.z - e));
      if (normal.lengthSq() < 1e-6) normal.set(0, 1, 0); else normal.normalize();
      const hard = deflect(Math.min(size - d, 1.5), c.bounce);
      if (k && hard > 0.5) f.rollRate -= Math.sign(s) * normal.dot(f.up) * Math.min(3, hard * 0.4);     // a wing tip knock rolls you away
      turnAlong(0.10);
      if (f.speed < 6 && (pressed += dt * 1.5) > 0.6) {      // hop off and turn around
        pressed = 0;
        f.velocity.addScaledVector(normal, 9).y += 3;
        turnAlong(1);
      }
      if (hard > 1.5 && bumpWait <= 0) { bumpWait = 0.18; happen('rock', Math.min(1, hard / 22), tip); }
    }
  }
  // Racing past something solid without touching it: a whoosh as you pass its closest point.
  let closest = 99, closeWait = 0, closeSide = 0;
  function closeCall(dt) {
    const p = f.position, gap = Math.min(f.nearRock, branch.gap), fast = smooth(18, 48, f.speed);
    f.graze = ease(f.graze, smooth(6.5, 1.6, gap) * fast, 9, dt);
    closeWait -= dt;
    if (bumpWait > 0) { closest = 99; closeWait = Math.max(closeWait, 0.3); return; }
    if (gap < closest) {
      closest = gap;
      if (gap < 6) {      // which ear hears it?
        if (branch.gap <= f.nearRock) closeSide = -(branch.tx * f.right.x + branch.tz * f.right.z);
        else closeSide = clamp((Game.rockAt(p.x - f.right.x * 2, p.y - f.right.y * 2, p.z - f.right.z * 2) - Game.rockAt(p.x + f.right.x * 2, p.y + f.right.y * 2, p.z + f.right.z * 2)) / 3, -1, 1);
      }
    } else if (gap > closest + 0.9) {
      if (closest < 5.2 && closeWait <= 0 && fast > 0.05) {
        closeWait = 0.28;
        happen('close', fast * (1 - closest / 6.5), p);
        f.events[f.events.length - 1].side = closeSide;
      }
      closest = gap > 7 ? 99 : gap;
    }
  }
  // Point the beak along the new direction of travel, a share at a time.
  function turnAlong(share) {
    const v = f.velocity;
    if (v.lengthSq() < 4) return;
    back.copy(v).normalize().negate();
    level.copy(f.up).addScaledVector(back, -f.up.dot(back));
    if (level.lengthSq() < 0.02) return;
    level.normalize();
    side.crossVectors(level, back);
    f.quaternion.slerp(target.setFromRotationMatrix(basis.makeBasis(side, level, back)), share);
  }

  // Tree tops: leaves fly, the bird is nudged aside and slowed a little, and keeps going.
  const branch = { x: 0, z: 0, deep: 0, gold: 0, gap: 99, tx: 0, tz: 0, key: 0 };
  function brushTrees(dt) {
    branch.gap = 99;
    if (!f.trees || f.clearance > 85) return;
    f.trees.feel(f.position, branch);
    // trunks are solid. Tipping the wings up makes you narrower, so you fit through smaller gaps
    const wide = 0.25 + 0.60 * SIZE + 1.15 * SIZE * Math.abs(branch.tx * f.right.x + branch.tz * f.right.z) * (1 - f.tuck * 0.6);
    if (branch.gap < wide) {
      normal.set(branch.tx, 0, branch.tz);
      const hard = deflect(wide - branch.gap, c.bounce);
      turnAlong(0.12);
      if (hard > 1.5 && bumpWait <= 0) {
        bumpWait = 0.18;
        tip.copy(f.position).addScaledVector(normal, -wide * 0.8);
        happen('trunk', Math.min(1, hard / 22), tip);
      }
    }
    if (branch.deep <= 0) return;
    const v = f.velocity, push = (6 + v.length() * 0.35) * branch.deep;
    v.x += branch.x * push * dt; v.z += branch.z * push * dt;
    v.y += (5 + push * 0.5) * branch.deep * dt;
    v.multiplyScalar(Math.exp(-0.55 * branch.deep * dt));
    f.rollRate += (branch.x * f.right.x + branch.z * f.right.z) * branch.deep * 9 * dt;
    if (leafWait <= 0) { leafWait = 0.07; happen(branch.gold ? 'gold leaves' : 'leaves', Math.min(1, 0.3 + branch.deep * v.length() / 30), f.position); }
  }

  function touchDown(dt, input) {
    const p = f.position, v = f.velocity;
    const ground = Game.heightAt(p.x, p.z);
    f.overWater = ground < -0.3;
    f.clearance = p.y - Math.max(0, ground);
    f.skimming = false;
    f.wade = 0;
    if (f.overWater) water(dt, input); else wasWet = false;
    for (let k = 0; k < 2; k++) {
      tip.copy(p).addScaledVector(f.right, k ? -TIP : TIP);
      f.tipWet[k] = f.overWater && p.y > -0.5 ? smooth(0.55, 0.0, tip.y) : 0;
    }
    if (!f.overWater || p.y < ground + BODY) land(dt, Math.max(ground, f.overWater ? -99 : 0) + BODY, input);
    else f.resting = ease(f.resting, 0, 8, dt);
  }

  // Lakes: wings drag, the body floats up, and hitting the surface fast throws up a splash.
  function water(dt, input) {
    const p = f.position, v = f.velocity, deep = WADE - p.y;
    if (deep <= 0) { if (p.y > WADE + 0.4) wasWet = false; return; }
    f.wade = clamp(deep / 1.1, 0, 1);
    if (f.wade > 0.75) f.drench(Math.min(1, f.soaked + dt * 3));
    f.skimming = true;
    if (!wasWet) {
      wasWet = true;
      const hard = -v.y;
      if (hard > 2.5) happen('splash', Math.min(1, hard / 24), p);
      if (hard > 6) f.drench(1);
    }
    // thicker the deeper you go, but always a soft push rather than a wall
    const V = v.length();
    v.multiplyScalar(Math.exp(-c.waterDrag * f.wade * (0.35 + deep * 0.55) * dt));
    v.y += (c.buoyancy * Math.min(deep, 1.6) * (input.brake ? 0.55 : 1) - v.y * (0.5 + deep * 0.9)) * dt;
    const bottom = -c.diveDepth;
    if (p.y < bottom) { p.y = ease(p.y, bottom, 12, dt); if (v.y < 0) v.y *= Math.exp(-14 * dt); }
    if (V > 1) turnAlong(1 - Math.exp(-3.5 * f.wade * dt));
    keepMoving(dt, normal.set(0, 1, 0), input);
    settle(dt, normal, 3 * f.wade, input);
  }

  // Ground: steep means bounce off, flat means slide, and holding S brings you to a stop.
  function land(dt, floor, input) {
    const p = f.position, v = f.velocity;
    if (p.y > floor + 0.03) { f.resting = ease(f.resting, 0, 8, dt); return; }
    const e = 3;
    normal.set(surface(p.x - e, p.z) - surface(p.x + e, p.z), 2 * e, surface(p.x, p.z - e) - surface(p.x, p.z + e)).normalize();
    const steep = 1 - smooth(0.62, 0.86, normal.y);
    const hard = deflect(0, c.bounce * steep + 0.05);
    p.y = Math.max(p.y, floor);
    f.skimming = true;
    if (hard > 2.5 && bumpWait <= 0) { bumpWait = 0.2; happen(steep > 0.4 ? 'rock' : 'ground', Math.min(1, hard / 22), p); }
    if (steep > 0.4) { turnAlong(0.12); return; }

    const flat = Math.hypot(v.x, v.z);
    v.multiplyScalar(Math.exp(-(input.brake ? 1.6 : 0.25) * dt));
    const stop = input.brake || f.resting > 0.5;
    if (stop && flat < 5 && !input.flap) {
      f.resting = ease(f.resting, 1, 3, dt);
      v.multiplyScalar(Math.exp(-5 * dt));
      v.y = Math.max(v.y, 0);
    } else f.resting = ease(f.resting, 0, 6, dt);
    if (input.flap && f.resting > 0.3 && launch <= 0) {         // jump off
      launch = 1;
      v.addScaledVector(f.nose, 9); v.y += 7;
      happen('jump', 0.6, p);
    }
    keepMoving(dt, normal, input);
    settle(dt, normal, 6, input);
  }
  function keepMoving(dt, n, input) {
    const v = f.velocity;
    if (input.brake || f.resting > 0.3) return;
    level.copy(v).addScaledVector(n, -v.dot(n));
    if (level.lengthSq() < 1) level.copy(f.nose).addScaledVector(n, -f.nose.dot(n));
    if (level.lengthSq() < 0.01) level.copy(f.up).addScaledVector(n, -f.up.dot(n));
    const along = level.length();
    if (along < c.skimSpeed) v.addScaledVector(level.divideScalar(along), (c.skimSpeed - along) * Math.min(1, 4 * dt));
  }
  // Roll upright and point along the surface, unless already flying away from it.
  function settle(dt, n, rate, input) {
    if (f.up.dot(n) > 0.5 && (f.nose.dot(n) > 0.05 || input.flap || input.pitch > 0.12)) return;
    level.copy(f.velocity).addScaledVector(n, -f.velocity.dot(n));
    if (level.lengthSq() < 1) level.copy(f.nose).addScaledVector(n, -f.nose.dot(n));
    if (level.lengthSq() < 0.01) return;
    back.copy(level).normalize().negate();
    side.crossVectors(n, back).normalize();
    basis.makeBasis(side, n, back);
    f.quaternion.slerp(target.setFromRotationMatrix(basis), 1 - Math.exp(-rate * dt));
    const calm = Math.exp(-rate * dt);
    f.pitchRate *= calm; f.rollRate *= calm; f.yawRate *= calm;
  }

  function describe() {
    readAxes();
    f.speed = f.velocity.length();
    f.pitch = Math.asin(clamp(f.nose.y, -1, 1));
    f.bank = Math.atan2(-f.right.y, f.up.y);       // -PI..PI, right is positive
  }

  f.update = (dt, input) => {
    if (input.scroll) { f.cruise = clamp(f.cruise + input.scroll, c.cruiseMin, c.cruiseMax); input.scroll = 0; }
    leftover += dt;
    while (leftover >= STEP) { step(STEP, input); leftover -= STEP; }
    describe();
    // rock on both sides or overhead? (for echo, dim light and the camera)
    const p = f.position;
    let near = 0;
    if (Game.rockAt(p.x, p.y, p.z) < 40) {
      const g = Math.max(0, Game.heightAt(p.x, p.z));
      for (let k = 0; k < 5; k++) {
        const a = k * 1.257;
        let hit = 0;
        for (let s = 9; s <= 27; s += 6) {
          const x = p.x + (k ? Math.cos(a) * s : 0), z = p.z + (k ? Math.sin(a) * s : 0), y = p.y + (k ? s * 0.25 : s);
          if (Game.rockAt(x, y, z) < 0) { hit = 1; break; }
        }
        near += hit * (k ? 0.15 : 0.55);
      }
    }
    f.squeeze = ease(f.squeeze, Math.min(1, near), 5, dt);
  };

  f.reset = (x, y, z) => {
    f.position.set(x, y, z);
    f.velocity.set(0, 0, -c.startSpeed);
    f.quaternion.identity();
    f.forward.copy(f.velocity).normalize();
    Object.assign(f, {
      pitchRate: 0, yawRate: 0, rollRate: 0, load: 1, flap: 0, flare: 0, tuck: 0,
      flapPhase: 0, stalled: 0, skimming: false, wade: 0, clearance: 85,
      cruise: c.cruise, work: 0, burst: 0, resting: 0, squeeze: 0, acceleration: 0, graze: 0, nearRock: 99, dive: 0, snap: 0, slow: 0, fast: 0, soaked: 0, shake: 0,
    });
    f.events.length = 0;
    burstWait = bumpWait = leafWait = launch = 0;
    wasTucked = wasWet = false;
    leftover = 0;
    describe();
  };

  // Over the water, with the skyline ahead
  f.placeAtCity = () => {
    const at = Game.cityAt(f.position.x, f.position.z), plan = Game.cityPlan;
    f.reset(at.x + plan.avenue(3), 30, at.z + plan.HZ + 330);
  };

  // Start in a scenic place: over open land or water, with a waterfall, cave or arch straight ahead
  // and mountains behind it if possible. `random` picks among good ones.
  const visited = [];
  f.placeSomewhere = (random) => {
    const size = Game.config.world.landmarkSpacing;
    const ox = random ? (Math.random() - 0.5) * 60000 : 0, oz = random ? (Math.random() - 0.5) * 60000 : 0;
    let best = -Infinity, bx = ox, bz = oz, turn = 0, kind = '';
    const sites = [], near = Game.config.world.villageSpacing;
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
      const a = Game.siteAt(ox + i * size, oz + j * size), b = Game.placeAt(ox + i * near, oz + j * near);
      if (a) sites.push(a);
      if (b) sites.push({ kind: b.kind, gate: b.gate, f: b });
    }
    for (const site of sites) {
      const { dx, dz } = site.gate;
      for (const s of site.kind === 'waterfall' ? [1] : [1, -1]) {
        const away = 420, px = site.f.x - dx * s * away, pz = site.f.z - dz * s * away;
        let block = 0, far = 0;
        for (let d = 0; d <= 330; d += 55) block = Math.max(block, surface(px + dx * s * d, pz + dz * s * d));
        for (let d = 1200; d <= 3000; d += 450) far = Math.max(far, Game.heightAt(px + dx * s * d, pz + dz * s * d));
        const score = Math.min(far, 420) * 0.15 - Math.max(0, block - 30) - (visited.includes(site.kind) ? 60 : 0)
          + (surface(px, pz) === 0 ? 12 : 0) + dz * s * -8 + (site.kind === 'waterfall' ? 8 : 0);
        if (score > best) { best = score; bx = px; bz = pz; turn = Math.atan2(-dx * s, -dz * s); kind = site.kind; }
      }
    }
    visited.push(kind);
    if (visited.length > 5) visited.shift();       // show different kinds one after the other
    let high = 0;
    for (let d = 0; d <= 330; d += 55) high = Math.max(high, surface(bx - Math.sin(turn) * d, bz - Math.cos(turn) * d));
    f.reset(bx, high + 48, bz);
    f.quaternion.setFromAxisAngle(airUp.set(0, 1, 0), turn);
    f.velocity.applyQuaternion(f.quaternion);
    describe();
    f.forward.copy(f.velocity).normalize();
  };
  return f;
};
