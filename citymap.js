// The little map at the bottom right while you are in or near the city. It turns with you: up is where you are flying.
Game.createCityMap = (canvas) => {
  const C = Game.cityPlan, S = 0.5, PAD = 150, g = canvas.getContext('2d'), SIZE = 168, R = Math.min(2, devicePixelRatio || 1);
  canvas.width = canvas.height = SIZE * R;
  let drawn = null, sheet = null, wait = 0, shown = false;
  // the whole city from above, drawn once
  function draw(city) {
    const W = (C.HX + PAD) * 2 * S, top = C.HZ + 260, H = (top + C.HZ + PAD) * S, p = document.createElement('canvas'); p.width = W; p.height = H;
    const c = p.getContext('2d'), X = (u) => (u + C.HX + PAD) * S, Y = (v) => (v + top) * S, box = (u, v, w, d) => c.fillRect(X(u - w / 2), Y(v - d / 2), w * S, d * S);
    c.fillStyle = '#5d5470'; c.fillRect(X(-C.HX), Y(-C.HZ - 240), C.HX * 2 * S, (C.HZ * 2 + 240) * S);
    c.fillStyle = '#f3dcc0';      // streets
    for (let i = 0; i <= C.NX; i++) for (let j = 0; j < C.NZ; j++) if (C.avenueOpen(i, j)) box(C.avenue(i), (C.street(j) + C.street(j + 1)) / 2, 22, C.PZ + 18);
    for (let j = 0; j <= C.NZ; j++) for (let i = 0; i < C.NX; i++) if (C.streetOpen(j, i)) box((C.avenue(i) + C.avenue(i + 1)) / 2, C.street(j), C.PX + 18, 17);
    c.fillStyle = '#7fb069'; box(C.avenue(3), (C.street(1) + C.street(4)) / 2, C.PX * 2 - 30, C.PZ * 3 - 26);
    for (const b of city.plan.buildings) { c.fillStyle = b.pagoda ? '#ff5a3c' : b.neo ? '#25e0c8' : b.h > 90 ? '#2b2140' : '#43385a'; box(b.u, b.v, b.w, b.d); }
    c.fillStyle = '#ff3b2a'; box(city.plan.gate.u, city.plan.gate.v, 26, 9);
    sheet = { p, X, Y }; drawn = city;
  }
  return {
    get shown() { return shown; },
    update(dt, f) {
      if ((wait -= dt) > 0) return; wait = 0.07;
      const city = Game.city.here, near = city && city.plan && Game.cityEdge(f.position.x, f.position.z) < 420;
      if (!!near !== shown) { shown = !!near; canvas.classList.toggle('show', shown); }
      if (!near) return;
      if (drawn !== city) draw(city);
      const M = SIZE * R / 2, k = R * 0.92, turn = Math.atan2(f.velocity.x, -f.velocity.z);
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, M * 2, M * 2); g.save(); g.beginPath(); g.arc(M, M, M - 2 * R, 0, 7); g.clip();
      g.fillStyle = 'rgba(38, 58, 92, 0.86)'; g.fillRect(0, 0, M * 2, M * 2);
      g.translate(M, M * 1.22); g.rotate(-turn); g.scale(k, k); g.drawImage(sheet.p, -sheet.X(f.position.x - city.x), -sheet.Y(f.position.z - city.z)); g.restore();
      g.strokeStyle = 'rgba(255, 243, 226, 0.75)'; g.lineWidth = 2 * R; g.beginPath(); g.arc(M, M, M - 2 * R, 0, 7); g.stroke();
      // you
      g.translate(M, M * 1.22); g.scale(R, R); g.fillStyle = '#ffb65c'; g.strokeStyle = '#33283f'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -9); g.lineTo(7, 7); g.lineTo(0, 3.5); g.lineTo(-7, 7); g.closePath(); g.fill(); g.stroke();
    },
  };
};
