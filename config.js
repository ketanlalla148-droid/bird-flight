// Every number that changes how the game feels lives here. Safe to experiment with:
// change a value, save, then press F5 in the browser.
Game.config = {
  birdSize: 0.42,          // 1 = a 4.5 m wingspan. 0.42 = 1.9 m, a real eagle, so people, cars and houses are in true proportion

  flight: {
    gravity: 9.81,
    startSpeed: 30,        // metres per second (30 is about 108 km/h)
    maxSpeed: 120,

    // cruise speed: the bird holds this by itself. E / Q or two-finger scroll change it
    cruise: 29,            // where it starts
    cruiseMin: 14,         // slow, floaty glide
    cruiseMax: 62,
    cruiseRate: 15,        // how fast E / Q change it (metres per second, per second)
    cruisePush: 9,         // how hard the bird works to reach it
    cruiseDrag: 0.30,      // how quickly extra speed bleeds off again. 0 = never

    // wings
    liftFactor: 0.0579,    // how strongly the wings grip the air. Bigger = floatier, turns tighter
    liftSlope: 4.46,       // lift gained per radian of attack angle
    stallAngle: 0.31,      // attack angle where the wings let go of the air (0.31 = 18 degrees)
    dragBase: 0.022,       // air resistance. Bigger = slower dives
    dragLift: 0.062,       // the cost of making lift. Bigger = turns and loops cost more speed
    dragFlare: 0.34,       // extra air resistance while holding S
    sideForce: 1.2,        // how strongly the body resists sliding sideways
    maxForce: 7.5,         // strongest total air force, in g

    // Shift: tucked wings
    tuckArea: 0.4,         // how much wing is left
    dragTuck: 0.0105,
    tuckDive: 0.75,        // steepness of the dive with a centred stick (radians, 0.75 = 43 degrees)
    burst: 26,             // extra push at the moment you tuck
    burstTime: 0.9,        // seconds until the burst has faded
    burstRest: 2.0,        // seconds before you can burst again

    // W / Space: flapping
    flapPower: 13,         // forward push
    flapLift: 0.30,        // share of the push that also goes upward
    flapTopSpeed: 72,      // flapping stops helping at this speed
    flapClimb: 0.26,       // climb while flapping with the stick centred (radians)
    flapBeat: 11,          // wing beat speed

    // steering
    edge: 0.84,            // stick beyond this = aerobatics (full rolls and loops). Inside it = easy flying
    easyBank: 1.13,        // steepest bank in easy flying (radians, 1.13 = 65 degrees)
    easyClimb: 0.80,       // steepest climb or dive in easy flying (0.80 = 46 degrees)
    bankFirmness: 3.4,     // bigger = goes to the bank angle you ask for more quickly
    maxLoad: 5.2,          // hardest pull in g
    maxLoadFast: 7,        // hardest pull at very high speed
    maxPush: 2.5,
    pitchStiffness: 7,     // bigger = snappier nose
    rollRate: 4.4,         // full-stick roll speed (radians per second, 4.4 = 250 degrees)
    rollSnap: 8,           // how quickly a roll starts and stops
    rudderAngle: 0.26,     // how far A / D hold the nose to the side
    cobraRate: 3.8,        // how fast S + hard pull flips the nose

    // touching things
    skimSpeed: 11,         // sliding over ground or water never drops you below this, unless you hold S
    bounce: 0.45,          // how springy rock is. 0 = just slide along it
    waterDrag: 0.9,        // how much water slows you
    buoyancy: 17,          // how strongly water pushes you back up
    diveDepth: 3.2,        // you can't go deeper than this
  },

  controls: {
    deadZone: 0.07,        // small area in the middle where the stick does nothing
    reach: 0.50,           // finger or mouse travel for full stick (share of half the screen height). Smaller = less swiping
    smoothing: 11,         // bigger = more direct, smaller = softer
    restZone: 0.30,        // inside this the stick drifts back to the centre when you stop moving
    restWait: 0.35,        // seconds without movement before it does
    scrollStep: 0.035,     // cruise speed change per scrolled pixel
    scrollFlip: false,     // true = scroll the other way
  },

  // wet feathers: how much a soaked bird loses, until it shakes itself dry (R)
  wet: {
    lift: 0.16, push: 0.40, drag: 0.030, climb: 0.35, weight: 1.6,      // weight: extra pull downwards in m/s^2
    dryTime: 70,           // seconds to dry by itself
    shakeTime: 0.95,
  },

  peopleSize: 1.28,        // 1 = true to life next to the bird. A bit bigger is easier to see from the air
  carSize: 1.16,

  // help with flying through the city: slower and tighter turns between the walls, and a soft pull along the street
  // when you let go of the stick. 0 = none
  cityHelp: 1,
  cityPace: 0.62,          // share of your cruise speed between the buildings

  // hitting people
  hit: {
    help: 0.30,            // metres of extra reach at speed, so near misses count
    launch: 1.12,          // share of the bird's speed they fly off with. Above 1 they fly ahead of you, so you can hit them again
    slide: 0.40,           // friction of the street: smaller = they tumble and slide further
    lift: 4.2,             // upward kick in m/s, plus a share of the speed
    slow: 0.16,            // how slow time runs at the moment of a hit (1 = no slow motion)
    slowTime: 0.15,        // for how long, in real seconds
  },

  camera: {
    distances: [5.4, 9, 3.4],   // C steps through these
    height: 1.15,
    fov: 62,
    fovFast: 94,           // field of view at top speed
    turnSpring: 7,         // bigger = camera follows turns more tightly
    rollFollow: 0.62,      // how much the camera rolls along. Keep above 0.5 for clean loops
    shake: 1,              // 0 = no shaking
  },

  day: {
    start: 17.7,           // the hour the game starts at (17.7 = golden hour)
    minutes: 24,           // real minutes for one whole day and night
    fastForward: 3.0,      // hours per second while you hold T
  },

  sound: {
    volume: 0.7,
    // birdsong: volume 0 = none, most = how many birds can sing around you, range = how far you hear them (metres)
    // quiet = how many times longer than normal they rest between songs
    birds: { volume: 0.13, most: 2, range: 190, quiet: 3.5 },
    music: 0.95,           // the soundtrack (B switches it on and off). 0 = none
  },
  world: {
    tileSize: 480,         // the ground is built from square tiles; far ones are 2, 4 and 8 times bigger
    tileCells: 64,         // detail per tile. Must be even
    detailRange: 900,      // the sharpest ground reaches this far
    viewDistance: 7200,    // everything has faded into the haze by here
    cloudBase: 620,        // clouds float between these two heights
    cloudTop: 1240,
    landmarkSpacing: 1450, // one waterfall, cave or arch per square this big. Smaller = more of them (min 1100)
    landmarkDistance: 2700,
    villageSpacing: 820,   // one village, lookout tower, bridge or aqueduct per square this big (min 600)
    citySpacing: 9000,     // one city per square this big (min 6000)
    treeSpacing: 12.5,     // metres between ordinary trees. Smaller = denser forests (and slower)
    redwoodSpacing: 26,    // metres between giant redwoods. Bigger = wider lanes to fly through
    treeDistance: 2800,    // beyond this, forests are painted on the ground
    buildTime: 3.5,        // milliseconds per frame spent building new land
  },
  // The four picture qualities (menu buttons, or G while flying).
  //   sharpness    most pixels per screen point (a Retina screen has 2). Drops by itself if slow
  //   shadowSize   sun shadow detail
  //   reflections  lake mirror size, clouds: cloud drawing size, both as a share of the screen
  //   cloudSteps   how carefully clouds are drawn
  //   smoothEdges  2 or 4 samples per pixel
  //   treeDetail   trees closer than this many metres show every bough
  quality: {
    low:    { sharpness: 0.8, shadowSize: 1536, reflections: 0.30, clouds: 0.33, cloudSteps: 18, smoothEdges: 2, treeDetail: 60 },
    medium: { sharpness: 1.0, shadowSize: 2048, reflections: 0.40, clouds: 0.40, cloudSteps: 24, smoothEdges: 4, treeDetail: 85 },
    high:   { sharpness: 1.3, shadowSize: 3072, reflections: 0.58, clouds: 0.42, cloudSteps: 28, smoothEdges: 2, treeDetail: 115 },
    ultra:  { sharpness: 1.5, shadowSize: 4096, reflections: 0.60, clouds: 0.45, cloudSteps: 32, smoothEdges: 4, treeDetail: 160 },
  },
  graphics: {
    quality: 'high',       // used until the player picks another one
    shadowRange: 260,      // sun shadows of trees reach this far
    exposure: 1.0,        // overall brightness
    bloom: 0.08,           // glow around bright things
    rays: 0.20,            // beams of light from the sun
  },
};
