// Time of day: where the sun and moon are, and the colours of the light, sky and haze at each hour.
// Every material reads the shared values in Game.air, so the whole world changes colour together.
(() => {
  const V = (r, g, b) => new THREE.Vector3(r, g, b);
  // The sun rises on one side of the map and sets on the other. Hills only need to remember how high
  // the skyline is on those two sides (Game.horizonAt), and their shadows are right at any hour.
  const WEST = V(0.6656, 0, -0.7463), TILT = V(-0.7463, 0, -0.6656).multiplyScalar(0.42).add(V(0, 0.9, 0)).normalize();
  Game.west = WEST;
  const SUNRISE = 6, SUNSET = 19;

  // Light amounts, not screen colours. Columns:
  //   high = overhead, mid / low = halfway and horizon, ...Sun = the same towards the sun, glow = around the sun
  //   hazeA / hazeB = far-off things first turn into A, then into B: this makes the layered ridges
  //   lamp = sunlight or moonlight, sky / earth = soft light from above and below
  const HOURS = [
    { at: 0, high: [.010, .024, .095], mid: [.024, .058, .185], midSun: [.026, .06, .19], low: [.060, .120, .300], lowSun: [.066, .126, .31], glow: [0, 0, 0],
      hazeA: [.015, .040, .145], hazeB: [.042, .088, .250], lamp: [.27, .39, .68], sky: [.150, .235, .52], earth: [.050, .078, .150], stars: 1, night: 1, rich: 0.92 },
    { at: 4.6, high: [.014, .030, .115], mid: [.036, .064, .20], midSun: [.07, .07, .21], low: [.080, .115, .30], lowSun: [.17, .14, .30], glow: [.02, .01, .01],
      hazeA: [.018, .042, .145], hazeB: [.055, .088, .25], lamp: [.10, .15, .28], sky: [.17, .24, .52], earth: [.06, .075, .15], stars: .85, night: 1, rich: 0.95 },
    { at: 5.6, high: [.040, .065, .20], mid: [.19, .15, .35], midSun: [.62, .28, .34], low: [.46, .27, .41], lowSun: [1.45, .55, .30], glow: [.55, .20, .12],
      hazeA: [.050, .065, .21], hazeB: [.24, .17, .37], lamp: [0, 0, 0], sky: [.32, .32, .60], earth: [.17, .14, .20], stars: .2, night: .6, rich: 1.22 },
    { at: 6.7, high: [.13, .22, .50], mid: [.62, .42, .55], midSun: [1.25, .62, .46], low: [1.02, .52, .48], lowSun: [2.3, .98, .42], glow: [1.05, .44, .20],
      hazeA: [.13, .17, .43], hazeB: [.60, .37, .52], lamp: [.96, .56, .35], sky: [.50, .54, .86], earth: [.42, .32, .29], stars: 0, night: .05, rich: 1.22 },
    { at: 9, high: [.075, .22, .62], mid: [.34, .54, .88], midSun: [.72, .74, .86], low: [.76, .76, .82], lowSun: [1.35, 1.08, .80], glow: [.50, .36, .20],
      hazeA: [.15, .31, .64], hazeB: [.52, .64, .86], lamp: [1.0, .84, .62], sky: [.56, .74, 1.02], earth: [.46, .42, .31], stars: 0, night: 0, rich: 1.22 },
    { at: 13, high: [.065, .22, .66], mid: [.30, .56, .94], midSun: [.46, .66, .96], low: [.72, .80, .92], lowSun: [.95, .92, .90], glow: [.35, .30, .22],
      hazeA: [.15, .33, .68], hazeB: [.52, .68, .92], lamp: [1.02, .92, .76], sky: [.56, .76, 1.05], earth: [.46, .44, .33], stars: 0, night: 0, rich: 1.22 },
    { at: 16.2, high: [.085, .20, .56], mid: [.44, .45, .68], midSun: [1.0, .68, .46], low: [.90, .60, .50], lowSun: [1.75, .98, .42], glow: [.85, .46, .18],
      hazeA: [.15, .22, .54], hazeB: [.56, .44, .60], lamp: [1.05, .76, .46], sky: [.56, .64, .94], earth: [.48, .38, .28], stars: 0, night: 0, rich: 1.25 },
    { at: 17.7, high: [.11, .145, .44], mid: [.62, .33, .46], midSun: [1.35, .60, .28], low: [1.12, .46, .32], lowSun: [2.6, .98, .22], glow: [1.25, .50, .13],
      hazeA: [.085, .115, .42], hazeB: [.50, .24, .47], lamp: [1.08, .60, .27], sky: [.52, .54, .92], earth: [.46, .31, .25], stars: 0, night: .1, rich: 1.28 },
    { at: 18.6, high: [.085, .085, .33], mid: [.56, .19, .43], midSun: [1.4, .42, .26], low: [1.15, .29, .34], lowSun: [2.9, .74, .14], glow: [1.35, .34, .09],
      hazeA: [.050, .060, .31], hazeB: [.40, .14, .45], lamp: [1.0, .40, .14], sky: [.47, .39, .80], earth: [.33, .20, .22], stars: 0, night: .4, rich: 1.3 },
    { at: 19.3, high: [.042, .050, .23], mid: [.29, .115, .38], midSun: [.95, .25, .30], low: [.62, .17, .37], lowSun: [2.0, .48, .17], glow: [.65, .14, .08],
      hazeA: [.032, .043, .23], hazeB: [.23, .10, .37], lamp: [0, 0, 0], sky: [.35, .30, .68], earth: [.18, .12, .20], stars: .12, night: .75, rich: 1.28 },
    { at: 20.2, high: [.018, .034, .155], mid: [.065, .075, .28], midSun: [.19, .10, .30], low: [.15, .11, .33], lowSun: [.55, .20, .33], glow: [.10, .03, .05],
      hazeA: [.014, .029, .135], hazeB: [.070, .065, .24], lamp: [.10, .15, .28], sky: [.22, .27, .60], earth: [.09, .09, .17], stars: .6, night: 1, rich: 1.08 },
    { at: 21.6, high: [.010, .024, .095], mid: [.024, .058, .185], midSun: [.026, .06, .19], low: [.060, .120, .300], lowSun: [.066, .126, .31], glow: [0, 0, 0],
      hazeA: [.015, .040, .145], hazeB: [.042, .088, .250], lamp: [.27, .39, .68], sky: [.150, .235, .52], earth: [.050, .078, .150], stars: 1, night: 1, rich: 0.92 },
  ];
  // Where T stops
  const STOPS = [['Sunrise', 6.75], ['Morning', 9.5], ['Golden hour', 17.7], ['Sunset', 18.65], ['Twilight', 19.75], ['Starry night', 23.3]];

  // Shared by the sky, haze, water, clouds, trees, rock: everything.
  const u = (v) => ({ value: v });
  const air = Game.air = {
    SUN: u(V(0, 1, 0)), MOON: u(V(0, 1, 0)), LIGHT: u(V(0, 1, 0)),       // LIGHT = whichever of the two is lighting the land
    lamp: u(V(1, 1, 1)), skyLight: u(V(1, 1, 1)),
    skyHigh: u(V(0, 0, 0)), skyMid: u(V(0, 0, 0)), skyMidSun: u(V(0, 0, 0)), skyLow: u(V(0, 0, 0)), skyLowSun: u(V(0, 0, 0)), skyGlow: u(V(0, 0, 0)),
    hazeA: u(V(0, 0, 0)), hazeB: u(V(0, 0, 0)), cloudLit: u(V(0, 0, 0)), cloudDark: u(V(0, 0, 0)),
    stars: u(0), night: u(0),
    sunPath: u(new THREE.Vector2(1, 0)),        // steepness of the light, and which skyline it has to clear
    time: Game.shared.time, tValue: Game.shared.tValue, tSlope: Game.shared.tSlope,
  };
  // The direction of the light, for JavaScript (it changes all the time)
  Game.sunDirection = air.LIGHT.value;

  const earth = V(0, 0, 0), smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const cfg = Game.config.day;
  const clock = Game.clock = {
    hour: cfg.start, running: true, rich: 1.2, earth,
    held: false, goal: null,
    // tap T: glide on to the next stop
    next() {
      const now = clock.goal === null ? clock.hour : clock.goal % 24;
      const stop = STOPS.find(([, at]) => at > now + 0.2) || STOPS[0];
      clock.goal = stop[1] > clock.hour ? stop[1] : stop[1] + 24;
      return stop[0];
    },
    toggle() { clock.running = !clock.running; clock.goal = null; return clock.running; },
    set(hour) { clock.hour = ((hour % 24) + 24) % 24; clock.goal = null; apply(); },
    label() { const h = Math.floor(clock.hour), m = Math.floor((clock.hour - h) * 60); return h + ':' + String(m).padStart(2, '0'); },
    update(dt) {
      if (clock.held) { clock.goal = null; clock.hour += dt * cfg.fastForward; }
      else if (clock.goal !== null) {
        const left = clock.goal - clock.hour;
        clock.hour += Math.min(left, Math.max(0.12, Math.min(left * 2.2, 7)) * dt);
        if (left < 0.01) clock.goal = null;
      } else if (clock.running) clock.hour += dt * 24 / (cfg.minutes * 60);
      if (clock.hour >= 24) { clock.hour -= 24; if (clock.goal !== null) clock.goal -= 24; }
      apply();
    },
  };

  const CITY = {
    skyHigh: V(.030, .018, .150), skyMid: V(.110, .040, .330), skyMidSun: V(.170, .050, .350), skyLow: V(.420, .110, .480), skyLowSun: V(.620, .150, .440),
    hazeA: V(.050, .026, .210), hazeB: V(.250, .075, .390), skyLight: V(.270, .215, .680),
  };
  function apply() {
    const h = clock.hour;
    let k = HOURS.length - 1;
    while (HOURS[k].at > h) k--;
    const a = HOURS[k], b = HOURS[(k + 1) % HOURS.length], end = b.at > a.at ? b.at : b.at + 24;
    const t = smooth(0, 1, (h - a.at) / (end - a.at)) * 0.5 + 0.5 * (h - a.at) / (end - a.at);
    const blend = (v, name) => v.set(...[0, 1, 2].map((i) => a[name][i] + (b[name][i] - a[name][i]) * t));
    const number = (name) => a[name] + (b[name] - a[name]) * t;
    blend(air.skyHigh.value, 'high'); blend(air.skyMid.value, 'mid'); blend(air.skyMidSun.value, 'midSun');
    blend(air.skyLow.value, 'low'); blend(air.skyLowSun.value, 'lowSun'); blend(air.skyGlow.value, 'glow');
    blend(air.hazeA.value, 'hazeA'); blend(air.hazeB.value, 'hazeB');
    blend(air.lamp.value, 'lamp'); blend(air.skyLight.value, 'sky'); blend(earth, 'earth');
    air.stars.value = number('stars'); air.night.value = number('night'); clock.rich = number('rich');

    // City nights: deep violet and indigo overhead, magenta glow on the horizon
    const mood = (Game.cityMood || 0) * air.night.value;
    if (mood > 0.001) for (const name in CITY) air[name].value.lerp(CITY[name], mood * 0.85);

    // the sun goes from east to west over the day; the moon does the same at night
    const along = (out, angle) => out.copy(WEST).multiplyScalar(-Math.cos(angle)).addScaledVector(TILT, Math.sin(angle)).normalize();
    along(air.SUN.value, (h - SUNRISE) / (SUNSET - SUNRISE) * Math.PI);
    const late = h < 12 ? h + 24 : h;
    along(air.MOON.value, 0.16 + (late - 19.6) / 10.2 * (Math.PI - 0.3));
    // the light changes over from sun to moon while neither shines
    const day = h > 5.3 && h < 19.7, light = air.LIGHT.value.copy(day ? air.SUN.value : air.MOON.value);
    if (light.y < 0.055) { light.y = 0.055; light.normalize(); }
    if (day) air.lamp.value.multiplyScalar(smooth(0.0, 0.05, air.SUN.value.y));
    air.sunPath.value.set(light.y / Math.max(0.02, Math.hypot(light.x, light.z)), smooth(0.12, -0.12, light.dot(WEST)));

    air.cloudLit.value.copy(air.lamp.value).multiplyScalar(day ? 2.0 : 1.3).addScaledVector(air.skyGlow.value, 0.95).addScaledVector(air.skyLowSun.value, 0.10);
    air.cloudDark.value.copy(air.skyMid.value).multiplyScalar(0.50).addScaledVector(air.skyLight.value, 0.22);
  }
  clock.set(cfg.start);
})();
