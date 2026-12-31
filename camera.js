// Chase camera: hangs behind the bird on soft springs, so it swings a little late into rolls, loops
// and dives, drops back when you speed up, shakes on knocks, and never goes inside rock.
Game.createChaseCamera = (camera) => {
  const cfg = Game.config.camera, { Spring, damp, smooth } = Game;
  const { clamp } = THREE.MathUtils;
  const lead = new THREE.Quaternion(), swing = new THREE.Quaternion(), target = new THREE.Quaternion();
  const forward = new THREE.Vector3(0, 0, -1), up = new THREE.Vector3(0, 1, 0), spot = new THREE.Vector3();
  const side = new THREE.Vector3(), back = new THREE.Vector3(), basis = new THREE.Matrix4();
  const distance = new Spring(cfg.distances[0], 5, 0.9), stretch = new Spring(0, 5, 0.75), fov = new Spring(cfg.fov, 6, 0.85);
  const sway = new Spring(0, 4.5, 0.8), rise = new Spring(0, 9, 0.45), pull = new Spring(1, 9, 1);
  let choice = 0, clock = 0, shaking = 0;

  return {
    forward,
    nextDistance() { choice = (choice + 1) % cfg.distances.length; },
    // a knock: strength 0..1
    jolt(strength) { shaking = Math.min(1.2, shaking + strength); rise.kick(-strength * 9); },

    update(dt, f, snap) {
      clock += dt;
      // Look where the bird is going. When it is almost stopped (cobra, stall) that direction
      // means little, so mix in where the beak points.
      back.copy(f.velocity).addScaledVector(f.nose, 7);
      if (back.lengthSq() < 0.5) back.copy(f.nose);
      back.normalize().negate();
      // Camera "up" is a mix of the bird's back and the sky. Pointing straight up or down, the
      // sky's share fades out by itself, so going over the top of a loop never flips the view.
      up.copy(f.up).multiplyScalar(cfg.rollFollow);
      up.y += 1 - cfg.rollFollow;
      up.addScaledVector(back, -up.dot(back));
      if (up.lengthSq() < 0.0025) up.set(0, 1, 0).applyQuaternion(swing).addScaledVector(back, -up.dot(back));
      up.normalize();
      side.crossVectors(up, back).normalize();
      up.crossVectors(back, side);
      target.setFromRotationMatrix(basis.makeBasis(side, up, back));

      // Two followers in a row give a smooth start as well as a smooth stop.
      const k = snap ? 1 : 1 - Math.exp(-cfg.turnSpring * 1.6 * dt);
      lead.slerp(target, k);
      swing.slerp(lead, k);

      // speed cues: fall back when speeding up, catch up when braking, wider view when fast
      const wantStretch = clamp((f.speed - 28) * 0.045 + f.acceleration * 0.09, -2.2, 4.2) * 0.8 - f.dive * 1.1;
      const wantFov = cfg.fov + (cfg.fovFast - cfg.fov) * smooth(22, 100, f.speed) * (1 - f.dive * 0.75) + f.burst * 5 - f.dive * 9 + f.snap * f.snap * 9;
      // slide outwards in turns, so you see into the bend
      const wantSway = clamp(Math.sin(f.bank), -1, 1) * smooth(0, 0.5, f.up.y) * 1.5;
      if (snap) {
        stretch.set(wantStretch); fov.set(wantFov); sway.set(wantSway); rise.set(0); pull.set(1); distance.set(cfg.distances[choice]);
        shaking = 0;
      } else {
        distance.to(cfg.distances[choice], dt);
        stretch.to(wantStretch, dt); fov.to(wantFov, dt); sway.to(wantSway, dt); rise.to(0, dt);
      }

      forward.set(0, 0, -1).applyQuaternion(swing);
      up.set(0, 1, 0).applyQuaternion(swing);
      side.set(1, 0, 0).applyQuaternion(swing);
      const behind = distance.value + stretch.value;
      const place = (s) => spot.copy(f.position).addScaledVector(forward, -behind * s)
        .addScaledVector(up, cfg.height * s * (distance.value / cfg.distances[0]) + 0.15 + rise.value * 0.25).addScaledVector(side, -sway.value * s);

      // rock between the bird and the camera: move closer
      let room = 1;
      if (Game.rockAt(f.position.x, f.position.y, f.position.z) < behind + 12) {
        for (let s = 0.2; s <= 1.001; s += 0.1) {
          place(s);
          if (Game.rockAt(spot.x, spot.y, spot.z) < 1.0) { room = Math.max(0.22, s - 0.1); break; }
        }
      }
      if (snap) pull.set(room); else pull.to(room, dt);
      if (pull.value > room + 0.08) pull.value = damp(pull.value, room, 14, dt);
      place(clamp(pull.value, 0.2, 1.1));
      camera.quaternion.copy(swing);
      camera.position.copy(spot);

      // knocks, and rushing air, shake the view
      shaking = damp(shaking, 0, 5.5, dt);
      const amount = (shaking * shaking * 0.9 + shaking * 0.12 + smooth(50, 110, f.speed) * 0.05 + f.burst * 0.05 + f.graze * 0.045 + f.dive * 0.03) * cfg.shake;
      if (amount > 0.001) {
        camera.position.addScaledVector(up, Math.sin(clock * 47) * Math.sin(clock * 13.7) * amount);
        camera.position.addScaledVector(side, Math.sin(clock * 41 + 2) * Math.sin(clock * 17.3) * amount);
        camera.rotateZ(Math.sin(clock * 37) * amount * 0.05);
      }
      const floor = Math.max(0, Game.heightAt(camera.position.x, camera.position.z)) + (f.wade > 0.3 ? 0.35 : 0.9);
      if (camera.position.y < floor) camera.position.y = floor;

      if (Math.abs(camera.fov - fov.value) > 0.01) {
        camera.fov = fov.value;
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld();
    },
  };
};
