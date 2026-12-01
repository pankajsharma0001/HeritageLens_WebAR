/**
 * HeritageLens — Virtual Tour configuration
 * =========================================
 * ALL tunable settings for the (optional) Virtual Tour mode live here, isolated
 * from the AR experience. If you ever drop the tour feature, this whole folder
 * (`js/tour/`) can be deleted — see js/tour/README.md for the 3-step removal.
 *
 * The tour REUSES the main project's shared modules read-only:
 *   • ../config.js        → asset paths, quality tiers, weather coords, env presets
 *   • ../weather.js       → live Open-Meteo lighting
 *   • ../spatial-audio.js → distance-attenuated ambience
 * It does NOT touch ar-controller.js and builds its own Three.js scene, so the
 * marker-AR path is completely independent.
 */

export const TOUR_CONFIG = Object.freeze({
  /* --------------------------------------------------------------- Scene */
  scene: {
    // WEATHER MODE — the SAME set as the WebAR path (js/config.js › environment.mode):
    //   'none' | 'day' | 'night' | 'dawn' | 'day-rain' | 'night-rain' | 'dawn-rain' | 'realtime'
    // The tour renders this IDENTICALLY to WebAR (same procedural sky, clouds,
    // sun/moon/stars, rain, lightning, thunder + rain/night ambience).
    //
    //   null (default) → FOLLOW the WebAR mode (CONFIG.environment.mode), so the
    //                    tour weather always matches WebAR out of the box.
    //   any value      → give the tour its OWN weather, WITHOUT affecting WebAR
    //                    (the two paths are completely independent).
    // 'realtime' pulls live Patan weather (Open-Meteo) exactly like WebAR.
    mode: "night-rain",

    // World units for the temple's TALLEST dimension (~metres). The model is
    // auto-fitted to this on load, so you don't guess a raw export scale.
    templeHeight: 12,

    // Extra yaw (degrees) applied to the model so its FRONT faces +Z (toward the
    // opening "Front approach" waypoint). The glb front faces +X (see ../config.js
    // model note), so -90 rotates the entrance to +Z. Adjust in 90° steps.
    modelYawDeg: -90,

    fogEnabled: true,

    // ── NIGHT SKY (tour-only; does NOT affect the WebAR path) ─────────────────
    // The WebAR night preset puts the moon on the horizon and its stars on a
    // regular grid. These override the moon + stars for the TOUR only so the moon
    // sits high in the sky BEHIND the temple and the stars look naturally
    // scattered. Only take effect in night / night-rain mode.
    //   nightMoonDir : WORLD-space direction to the moon [x, y, z]. The viewer
    //                  starts at +Z looking toward the temple (−Z), so a negative
    //                  Z with a positive Y puts the moon UP and BEHIND the temple.
    nightMoonDir: [0, 0.3, -1],
    nightMoonRadius: 0.14,   // angular size of the moon disc (bigger = larger moon)
    nightMoonGlow: 0.3,      // soft halo strength around the moon
    nightStarDensity: 0.4,   // 0..1 fraction of sky cells with a star (gaps between)
    nightStarIntensity: 1.0, // overall star brightness

    // ── DAWN SUN (tour-only; does NOT affect the WebAR path) ──────────────────
    // WebAR's dawn puts the sun right on the horizon behind the temple. This
    // overrides the sun's WORLD-space direction for the TOUR only (it drives both
    // the visible sun AND the sunlight, so shading matches). Only takes effect in
    // dawn / dawn-rain mode. [x, y, z]: raise +Y to lift the sun higher in the
    // sky, use −Z to keep it behind the temple from the starting viewpoint.
    dawnSunDir: [-0.2, 0.15, -1],

    // ── SUN & MOON SIZE (tour-only; does NOT affect the WebAR path) ───────────
    //   sunSize : sun-disc size multiplier — 1 = default, 2 = twice as big, etc.
    //             Applies in any mode that shows the sun (day / dawn / *-rain).
    //   MOON size is `nightMoonRadius` above (its angular radius; bigger = larger).
    sunSize: 1.5,
  },

  /* -------------------------------------------------------------- Camera */
  camera: {
    fov: 62,
    eyeHeight: 1.6, // metres — human standing eye height, for a real walk-up feel
    near: 0.05,
    far: 400,
  },

  /* ---------------------------------------------------------------- Look */
  // How the user turns their view. Tilt ("magic window") is used when the device
  // has orientation sensors AND the user grants permission; drag always works as
  // a fallback and on desktop.
  look: {
    tiltEnabled: true,
    dragSensitivity: 0.0032, // radians of turn per pixel dragged
    pitchLimit: 1.15,        // clamp how far up/down you can look (~66°)
    smoothing: 0.16,         // 0..1 ease toward the target look each frame

    // TILT "hold still" — the phone's orientation sensor is noisy, so without
    // these the view creeps/jitters when the phone is held static. Together they
    // give a rock-steady image at rest that still follows real movement smoothly.
    tiltDeadbandDeg: 0.7,    // ignore orientation changes smaller than this (jitter)
    tiltSmoothing: 0.28,     // 0..1 low-pass toward the sensor each frame (lower = steadier, more lag)
  },

  /* ---------------------------------------------------------------- Move */
  // TWO movement styles, switchable live from the on-screen "Move" button:
  //   'waypoint' → Google-Street-View style: glide between fixed viewpoints.
  //   'walk'     → real free-walking: an on-screen joystick (or WASD keys) moves
  //                you continuously in the direction you're facing.
  // Both are frame-rate-independent, so they feel identical on low- and high-end
  // devices. This is the touch/joystick "walking feel" — NOT physical-legs WebXR
  // walking (that's Android-only + heavy, deliberately out of scope here).
  move: {
    mode: 'waypoint', // starting mode: 'waypoint' | 'walk'

    // --- 'waypoint' (Street View) settings ---
    glideSeconds: 1.15, // travel time between viewpoints (smooth, no snap)
    startIndex: 0,
    // `position` is [x, y, z] in world units on the ground (eye-height auto-added).
    waypoints: [
      { name: 'Front approach', position: [0, 0, 20] },
      { name: 'The steps',      position: [0, 0, 11] },
      { name: 'North corner',   position: [15, 0, 13] },
      { name: 'East side',      position: [20, 0, 0] },
      { name: 'South corner',   position: [14, 0, -15] },
    ],

    // --- 'walk' (real physical walking) settings ---
    walk: {
      // WHICH walk engine drives movement:
      //   'auto'     → step-sensing on phones (has motion sensors), joystick on desktop
      //   'step'     → real footstep detection: you physically walk, Patan moves toward you
      //   'joystick' → on-screen thumbstick (fallback / desktop / no-sensor testing)
      // Override live for testing with ?walk=step|joystick|ar.
      engine: 'auto',

      // Shared bounds so you can't walk through the temple or off the plaza.
      minTempleDist: 8,
      maxRadius: 40,

      // step-sensing engine ------------------------------------------------
      // Each real footstep moves you this many metres in the scene. This is the
      // knob to make walking feel faster/slower — raise it if steps feel too small.
      strideLength: 1.6,      // metres moved per detected footstep (was 0.7 — felt small)
      stepThreshold: 11.5,    // accel-magnitude peak (m/s²) that counts as a step (~9.8 g + bounce)
      stepMinIntervalMs: 300, // ignore bounces closer together than this (debounce)
      stepGlide: 6,           // how fast each step eases in (higher = snappier, lower = floatier)

      // EXPERIMENTAL forward/backward detection. A plain pedometer only COUNTS
      // steps — it can't tell if you walked forward or backward, so by default
      // every step moves you in the direction you're FACING (turn around to go
      // back — see README). Set true to try inferring direction from the motion
      // sensor; it's best-effort and can misfire. Only works in tilt-look mode.
      // For 100%-reliable backward walking, use the AR engine or just turn your
      // body around and walk. Set false if it misbehaves on your phone.
      directional: true,
      dirDeadzone: 0.05,      // forward-velocity magnitude below this counts as "forward"

      // joystick engine ----------------------------------------------------
      speed: 6,               // metres/sec
      accel: 9,               // input easing
      joystickSize: 120,      // thumbstick diameter (px)
    },
  },

  /* ------------------------------------------------ AR walk (WebXR, opt-in) */
  // TRUE physical walking via the camera (WebXR / ARCore). The temple is placed in
  // YOUR real space and gets closer as you walk to it. Offered ONLY on devices that
  // support immersive-AR (Android Chrome + ARCore) — never iPhone. Force an attempt
  // for testing with ?walk=ar. This is see-through AR, not the virtual Patan scene.
  ar: {
    enabled: true,
    placeDistance: 4,   // metres in front of you the temple is anchored at start
    templeHeight: 2.4,  // metres tall in AR (room scale, so a few steps reach it)
  },

  /* --------------------------------------------------------------- Audio */
  audio: {
    // Reuse the project's SpatialAudio ambience, attenuated by how close the tour
    // camera is to the temple. Silently no-ops if the audio files are absent.
    enabled: true,
  },

  /* -------------------------------------------------- Living scene (tour-only) */
  // Low-poly pigeons + people that make the square feel alive. Pigeons scatter
  // when you walk near or tap them; people stroll and give way. Counts are
  // tier-gated so weak phones stay smooth. Toggle each type here for testing, or
  // via the URL: ?life=0 (all off) · ?pigeons=0 · ?people=0.
  life: {
    enabled: true,
    innerRadius: 9,   // creatures keep this far from the temple centre
    areaRadius: 34,   // ...and stay within this radius of the plaza

    pigeons: {
      enabled: true,
      count: { low: 5, mid: 10, high: 16 }, // per performance tier
      fleeRadius: 6,          // metres — scatter when the viewer gets this close
      fleeSpeed: 12,          // how fast they fly off (m/s)
      scatterHeight: [6, 12], // how high they fly [min, max] metres
      groundSpeed: 0.6,       // walking/pecking wander speed on the ground (m/s)
      sizeScale: 2.35,        // overall pigeon size (applies to BOTH procedural & model) — raise to enlarge

      // REAL 3D pigeon (populated flock). Drop a rigged, animated pigeon .glb here
      // and it's loaded once and cloned into the whole flock, with its baked
      // animations played per-bird. If the file is missing, it falls back to the
      // built-in procedural pigeon automatically (nothing breaks).
      model: './assets/models/pigeon.glb',
      modelTargetSize: 0.35,  // auto-fit: the model's longest dimension → this many metres
      modelScale: 1.0,        // extra multiplier on top of the auto-fit (usually leave 1)
      modelYawDeg: 0,         // extra yaw so the model faces its walking direction
      // Which baked clip to use for each behaviour — matched by NAME (substring,
      // case-insensitive). Comma-separated fallbacks; empty → first clip found.
      clips: { idle: 'idle,peck,stand,eat', walk: 'walk,ground,strut', fly: 'fly,flap,takeoff' },
    },
    people: {
      enabled: false,
      count: { low: 2, mid: 4, high: 7 },
      walkSpeed: 1.1,         // strolling speed (m/s)
    },
  },

  /* ------------------------------------ Surrounding temples (tour-only, optional) */
  // Extra temples/buildings placed AROUND the main Krishna Mandir so the square
  // feels populated. VIRTUAL TOUR ONLY — the marker-AR path never loads this.
  // Fully isolated + removable: see the header of js/tour/tour-surroundings.js.
  //
  // NON-REDUNDANT by design: shared settings (model, defaultSize,
  // defaultRotationDeg) are written ONCE here. Use `rings` for the easy case
  // (N evenly-spaced copies — just set a count) and `instances` for exact
  // one-off spots. Toggle everything off with `enabled:false`, or, for quick
  // testing, the URL param ?surroundings=0.
  surroundings: {
    // MASTER SWITCH — false hides every surrounding temple (nothing loads).
    enabled: true,

    // DEFAULT model for every instance (a single .glb reused/cloned per entry).
    // A per-instance `model` can override this to place a different building.
    // Safe if the file is missing — those instances are just skipped, no error.
    model: './assets/models/surrounding.glb',

    // SHARED DEFAULTS (used by any ring/instance that doesn't set its own):
    defaultSize: 8,          // tallest dimension in metres (the temple's height)
    defaultRotationDeg: 0,   // yaw in degrees (0 = model's exported facing)

    // COLLISION — the viewer and the pigeons can't walk through a temple. Each
    // temple gets a circular no-go footprint from its ground plan; this scales it.
    //   1.0 = the model's own footprint · <1 lets you get closer · >1 keeps clear.
    collisionScale: 1.0,

    // ── AUTO-RINGS ────────────────────────────────────────────────────────────
    // The EASY way to control HOW MANY temples: each ring drops `count` copies of
    // a model evenly around a circle of `radius`, all auto-faced toward the
    // Krishna Mandir. Change the number of temples by changing `count` — no need
    // to hand-place anything.
    //
    // ADD ANOTHER TEMPLE TYPE later: just add a second ring object with its own
    // `model` (e.g. a pagoda ring further out). Each ring is independent.
    //
    // Per-ring fields (all optional except count):
    //   count          : how many temples in this ring        ← change this number.
    //                    Can be a NUMBER, or a {low, mid, high} map to show FEWER
    //                    temples on weak phones, e.g. count: { low: 4, mid: 6, high: 8 }.
    //   radius         : distance from the Krishna Mandir at [0,0]
    //   model          : .glb for this ring (omit → shared `model` above)
    //   size           : height in metres    (omit → `defaultSize`)
    //   startAngleDeg  : where the arc begins; 0° = FRONT/approach side (+z)
    //   spreadDeg      : arc span in degrees; < 360 leaves a GAP at the front so
    //                    the opening view stays clear (no temple on top of you)
    //   faceCenter     : true (default) auto-rotates each temple to face inward
    //   facingOffsetDeg: nudge if the model's front isn't the side that faces in
    //   enabled        : set false to switch a whole ring off
    rings: [
      {
        // Tier-gated count: fewer temples on weak phones, more on strong ones.
        // (A plain number like `8` also works — same count on every device.)
        count: { low: 4, mid: 6, high: 8 },
        radius: 26,
        // model: omitted → uses the shared surrounding.glb above
        // size:  omitted → uses defaultSize (8 m)
        startAngleDeg: 40,  // start past the front so the approach stays open
        spreadDeg: 280,     // 280° of temples + an 80° open gap facing the viewer
        faceCenter: true,
        facingOffsetDeg: 0, // if temples face the wrong way, try 90 / -90 / 180
      },

      // EXAMPLE — a second ring of a DIFFERENT temple, further out (uncomment +
      // drop the .glb in assets/models/ to use it):
      // {
      //   model: './assets/models/pagoda.glb',
      //   count: 5, radius: 36, size: 12, spreadDeg: 300, startAngleDeg: 30,
      // },
    ],

    // ── MANUAL PLACEMENTS (optional) ───────────────────────────────────────────
    // For one-off temples you want in an EXACT spot (rings handle the rest). Each
    // entry: position [x, z] required; name / size / rotationDeg / model optional.
    // A per-instance `model` is the other easy way to mix in a different .glb.
    instances: [
      // { name: 'Gate shrine', position: [12, -32], model: './assets/models/gate.glb', size: 5, rotationDeg: 90 },
    ],
  },
});
