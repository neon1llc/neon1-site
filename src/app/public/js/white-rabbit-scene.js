// src/app/public/js/white-rabbit-scene.js - The white rabbit's 3D scene: out of the TV and up to the window.
// Usage: const scene = createScene({ onLost }); await scene.compose(); scene.render(p)
//
// Imported by white-rabbit.js only after a catch, with three.js behind it. The
// still landing becomes the picture on an old CRT. Progress 0 frames that picture
// exactly as the page showed it, so the hand-off has no jump; progress 1 is the
// window, through it, and a white-out over the lakefront below.
//
// A fade that falls as its input grows is written 1.0 - smoothstep(lo, hi, x): GLSL leaves smoothstep
// undefined when its first edge is the larger, so a driver may return anything there.

import * as T from "/js/vendor/three-0.187.0.rabbit.min.js";
import { createSky, createShafts, LIGHT } from "/js/white-rabbit-sky.js";
import { furnish } from "/js/white-rabbit-room.js";
import { createCar, unpacked } from "/js/white-rabbit-car.js";
import { createWorld, SUNDIR } from "/js/white-rabbit-world.js";


// The white-out, the floor's bounce light, the landing's void, and where the screen sits
// (meters; the floor is y 0, the TV faces +z; the room itself is built in white-rabbit-room.js)
// Media is immutable once deployed: a changed file gets a new path (README, Deploy). The release query is older than
// that rule and stays so browsers never reuse a copy cached before it
const VER = document.querySelector('meta[name="version"]')?.content || "0";
T.DefaultLoadingManager.setURLModifier((u) => (u.startsWith("/media/") ? `${u}?v=${VER}` : u));
const PAPER = "#F2F4F2", FLOOR = "#D9CDB8", VOID = "#0D0208";
const SW = 0.48, SH = 0.36;                  // screen size
const SC = new T.Vector3(0, 0.51, -1.775);  // screen center
const WINDOW = { z: 0.6, y: 1.45, w: 1.2, h: 1.3 };

// Beats, as a person would take them: out of the TV, then straight out and back from the set, drifting a little
// right, low on the floor and looking at it, until the set and both chairs are in view; still sitting, one smooth
// turn left to the window, the gaze rising slowly at first and more toward the end, into the sun and the dust, and a
// moment there; getting up (the view dips and tilts, then rights itself); walking slowly over with the bob of each
// step, a quick glance at the car on the sill, then squaring up to the window; a step closer as the sash goes up; a
// pause with it open; then slowly out through the opening, looking straight out the same way, to the square view of
// the yard (the deck's stair rail, the lawn, the bed, the greenhouse, the trees, and the water), held there before the
// white. Each is [progress, camera position, look target, vertical fov]; the first two positions are filled in from
// the picture's fit. Pauses are pairs of beats with the same view
const BEATS = [
  [0, null, SC, 40], [0.035, null, SC, 44],                                                               // face right at the screen, hunched
  // then straight out and back from the set, drifting a little right, low on the floor and looking at it the whole way,
  // until both chairs and the set are in view (path() keeps this always moving back, never forward again)
  [0.13, [0.03, 0.53, -1.32], [0, 0.53, -1.9], 48], [0.25, [0.47, 0.55, 0.14], [0.01, 0.55, -1.9], 51],
  [0.37, [0.91, 0.56, 1.6], [0.02, 0.56, -1.9], 54],
  // one smooth turn left to the window, the gaze rising until it meets the sun itself, then easing down to the
  // window in the sun and the dust, and a moment there before getting up, so the view has settled when it dips
  [0.388, [0.92, 0.56, 1.6], [-0.12, 0.60, -1.64], 54],
  [0.406, [0.92, 0.56, 1.6], [-0.62, 0.72, -1.43], 54],
  [0.424, [0.92, 0.56, 1.6], [-1.27, 0.90, -0.99], 54],
  [0.430, [0.92, 0.56, 1.6], [-1.47, 0.99, -0.80], 54],
  [0.442, [0.92, 0.56, 1.6], [-1.83, 1.27, -0.37], 54],
  [0.460, [0.92, 0.56, 1.6], [-2.13, 1.70, 0.35], 54],          // straight into the sun, on the way past
  [0.478, [0.92, 0.56, 1.6], [-2.25, 1.53, 0.66], 54],
  [0.490, [0.92, 0.56, 1.6], [-2.27, 1.41, 0.78], 54],
  [0.510, [0.92, 0.56, 1.6], [-2.27, 1.41, 0.78], 54],           // watching the light and the dust
  [0.55, [0.85, 1.05, 1.55], [-1.9, 0.95, 0.9], 54],             // getting up: the view dips
  [0.59, [0.78, 1.6, 1.5], [-1.95, 1.4, 0.8], 52],               // up
  [0.64, [-0.3, 1.58, 1.62], [-1.87, 0.92, 0.9], 50],            // walking slowly over, a quick glance at the car
  [0.68, [-0.62, 1.56, 1.05], [-1.95, 1.25, 0.72], 50],          // eyes back to the window
  [0.72, [-0.7, 1.55, 0.62], [-1.95, 1.2, 0.6], 62],             // square to it, the whole window in view
  [0.79, [-0.72, 1.55, 0.6], [-1.95, 1.18, 0.6], 62],            // looking out and down through it
  [0.85, [-0.95, 1.5, 0.6], [-2.4, 1.0, 0.6], 62],               // a step closer, the sash going up (see OPEN)
  [0.88, [-0.95, 1.5, 0.6], [-2.4, 1.0, 0.6], 62],               // a pause with it open
  // then slowly out through the opening, looking straight out the same way the whole time, to the square view of the yard
  [0.955, [-2.25, 1.35, 0.6], [-4.6, 0.55, 0.6], 60],
  [0.985, [-2.25, 1.35, 0.6], [-4.6, 0.55, 0.6], 60],            // held, before the white
  [1, [-2.25, 1.35, 0.6], [-4.6, 0.55, 0.6], 60],
];
const KEYS = BEATS.map((b) => b[0]), FOV = BEATS.map((b) => b[3]), LOOK = BEATS.map((b) => b[2]);
// The sash starts a little up and goes the rest of the way as the camera steps closer
const OPEN = [[0.79, 0.3], [0.85, 1]];
// Getting up tilts the view (counterclockwise, in radians), and the walk bobs with each step
// How far a drag may turn the view at each point of the walk, in degrees: [progress, to either side, up, down].
// Nothing before the room is there to look round, and never past where it or the yard is built
const TURN = [[0.14, 0, 0, 0], [0.3, 110, 45, 45], [0.985, 110, 45, 45], [0.999, 0, 0, 0]];
const ROLL = [[0.51, 0], [0.55, 0.07], [0.58, -0.015], [0.6, 0]];
const WALK = [0.59, 0.72], STEPS = 7;
// How much of the sun an eye behind the window sees: the share of nine lines, spread over a few centimeters,
// that pass the opening and miss the rails of both sashes (the lower one up by `open`), as room.js builds them
function sunThrough(eye, open) {
  const y0 = WINDOW.y - WINDOW.h / 2, y1 = WINDOW.y + WINDOW.h / 2, z0 = WINDOW.z - WINDOW.w / 2, z1 = WINDOW.z + WINDOW.w / 2;
  const meet = WINDOW.y + 0.018, up = Math.min(1, Math.max(0, open)) * (meet - (y0 + 0.028) - 0.07), k = (-2 - eye.x) / SUNDIR.x;
  let n = 0;
  for (const dy of [-0.05, 0, 0.05]) for (const dz of [-0.05, 0, 0.05]) {
    const y = eye.y + dy + SUNDIR.y * k, z = eye.z + dz + SUNDIR.z * k;
    const rail = (y > meet - 0.03 && y < meet) || (y > meet - 0.05 + up && y < meet + up) || (y > y0 + 0.028 + up && y < y0 + 0.103 + up);
    if (y > y0 && y < y1 && z > z0 + 0.03 && z < z1 - 0.03 && !rail) n++;
  }
  return n / 9;
}

// The lighting, screen, and grade below were timed on an earlier, shorter walk; this maps progress (the screen
// part is kept short, so the first scrolls already move the view and never feel stuck)
// onto that timeline (the room appearing, the window coming into view, the white-out)
const LEGACY = [[0, 0], [0.035, 0.28], [0.17, 0.4], [0.33, 0.6], [0.64, 0.82], [0.89, 0.94], [0.985, 0.95], [1, 1]];
// How much scrolling each stretch takes: the scroll's whole span (q) is spent in proportion to how much the view
// changes, so a fast turn or a long move takes more scroll and a calm glide less, and every scroll moves the view
// about the same amount. Each stretch of progress costs BASE (so nothing rushes by, even the screen's own effects),
// plus its turning in degrees (the look, the roll of getting up, and the zoom), plus METER for each meter moved. The
// pauses cost their DWELL on top, as they change nothing: [from, to, cost]. path() adds it up into PACE
const BASE = 100, METER = 12;
const DWELL = [[0, 0.035, 8], [0.457, 0.463, 14], [0.49, 0.51, 12], [0.85, 0.88, 24], [0.955, 0.985, 40], [0.985, 1, 14]];
// "go back" has its own count, with no pauses: a stretch where nothing moves costs next to nothing, so the walk plays
// back as one move. Only the end's white keeps a little (BACK_END), so it fades and doesn't snap off
const BACK_BASE = 30, BACK_END = [0.985, 15];
const PACE_STEPS = 1000;
let PACE = null;  // PACE[i]: the share of the scroll spent by progress i / PACE_STEPS
let BACK = null;  // BACK[i]: the share of "go back" spent by progress i / PACE_STEPS
// A share read off a table at a progress, and the progress at which the table reaches a share
function share(table, pr) {
  const x = Math.min(1, Math.max(0, pr)) * PACE_STEPS, i = Math.min(PACE_STEPS - 1, Math.floor(x));
  return table[i] + (table[i + 1] - table[i]) * (x - i);
}
function progress(q, table = PACE) {
  if (!table || q <= 0) return Math.max(0, q);
  if (q >= 1) return 1;
  let lo = 0, hi = PACE_STEPS;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (table[mid] <= q) lo = mid; else hi = mid; }
  return (lo + (q - table[lo]) / (table[hi] - table[lo] || 1)) / PACE_STEPS;
}

// Monotone cubic through [key, value] pairs (Fritsch and Carlson): it passes through every beat, never swings past
// one and comes back (so nothing moves forward, then back), stays still between two equal beats, and its speed
// changes smoothly across each beat instead of stopping at it. Returns a function of progress, flat outside the keys
function monotone(xs, ys) {
  const n = xs.length, d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) { m[i] = 0; continue; }
    const h0 = xs[i] - xs[i - 1], h1 = xs[i + 1] - xs[i], w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
    m[i] = (w0 + w1) / (w0 / d[i - 1] + w1 / d[i]);
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
function linear(p, pts) {
  if (p <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (p <= pts[i][0]) { const [a, x] = pts[i - 1], [b, y] = pts[i]; return x + ((y - x) * (p - a)) / (b - a); }
  return pts[pts.length - 1][1];
}

// Piecewise smooth interpolation through [progress, value] pairs, flat outside them
function ramp(p, pts) {
  if (p <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [p1, v1] = pts[i];
    if (p <= p1) {
      const [p0, v0] = pts[i - 1], t = (p - p0) / (p1 - p0 || 1);
      return v0 + (v1 - v0) * t * t * (3 - 2 * t);
    }
  }
  return pts[pts.length - 1][1];
}


// ---- Shaders ----
// Screen: the CRT look in the screen's own UVs, so it holds up close and across the room
const SCREEN_VERT = /* glsl */`
  uniform float uGeoBulge;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec2 c = position.xy / vec2(${SW / 2}, ${SH / 2});
    vec3 p = position;
    p.z += uGeoBulge * 0.025 * max(0.0, 1.0 - 0.5 * dot(c, c));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;

const SCREEN_FRAG = /* glsl */`
  uniform sampler2D uMap;
  uniform float uBulge, uRipple, uRippleT, uAberr, uScan, uScanCount, uRoll, uSnow, uCorner, uVignette, uPower, uTime;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 spectral(float x) { return 0.5 + 0.5 * cos(6.2832 * (x + vec3(0.0, 0.33, 0.67))); }
  void main() {
    // Convex bulge, then ripple rings spreading from the center
    vec2 c = vUv * 2.0 - 1.0;
    vec2 s = c;
    c *= 1.0 + uBulge * dot(c, c);
    float d = length(c);
    c += normalize(c + 1e-5) * sin(d * 38.0 - uRippleT * 6.0) * uRipple * (1.0 - min(d, 1.0));
    vec2 uv = c * 0.5 + 0.5;

    // One rolling tear band, then the color fringe
    uv.x += uRoll * step(abs(uv.y - fract(1.0 - uTime * 0.35)), 0.04) * 0.02;
    vec2 o = (uv - 0.5) * uAberr;
    vec3 col = vec3(texture2D(uMap, uv + o).r, texture2D(uMap, uv).g, texture2D(uMap, uv - o).b);
    col *= step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);

    // Scanlines fade out once a line is thinner than about a pixel, so they never shimmer
    float line = 0.5 + 0.5 * sin(uv.y * uScanCount * 6.2832);
    float fade = 1.0 - smoothstep(0.4, 1.0, fwidth(uv.y * uScanCount));
    col *= 1.0 - uScan * fade * (1.0 - line);

    // Ripple rainbow, snow, inner vignette, and brightness
    col += uRipple * 18.0 * spectral(d * 3.0 - uRippleT * 0.2) * max(0.0, sin(d * 38.0 - uRippleT * 6.0)) * col;
    float n = hash(floor(vUv * vec2(320.0, 240.0)) + fract(uTime * 7.0) * 91.0);
    col = mix(col, vec3(n * 0.8), uSnow);
    col *= 1.0 - uVignette * smoothstep(0.5, 1.45, length(s));
    col *= uPower;

    // Rounded corners of the tube: dark glass outside them
    vec2 q = abs(s * vec2(${SW / 2}, ${SH / 2})) - vec2(${SW / 2}, ${SH / 2}) + uCorner;
    float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uCorner;
    col = mix(col, vec3(0.006, 0.007, 0.005), smoothstep(-0.003, 0.0, sd) * step(0.0001, uCorner));
    gl_FragColor = vec4(col, 1.0);
  }`;

// Glass: the tube's convex face reflecting the room. Its normal bows outward toward the rim (the face is
// a shallow dome, more curved than the bulge the picture takes), and each point reflects the view
// direction off it into a simple room: the window as a soft bright pane with its sash bars, a pale
// ceiling and walls, and a darker floor, weighted by Fresnel so the glare is faint face on and stronger
// at a slant. So the window's reflection is a small curved highlight that slides and stretches across
// the screen as the camera moves, never a fixed blotch
const GLASS_VERT = /* glsl */`
  uniform float uGeoBulge;
  varying vec3 vWorld, vNormal;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec2 c = position.xy / vec2(${SW / 2}, ${SH / 2});
    vec3 p = position;
    p.z += uGeoBulge * 0.025 * max(0.0, 1.0 - 0.5 * dot(c, c));
    vNormal = normalize(mat3(modelMatrix) * vec3(c.x * 0.3, c.y * 0.24, 1.0));
    vec4 w = modelMatrix * vec4(p, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const GLASS_FRAG = /* glsl */`
  uniform float uStrength;
  uniform vec3 uWin, uWinSize;
  varying vec3 vWorld, vNormal;
  varying vec2 vUv;
  void main() {
    vec3 n = normalize(vNormal), v = normalize(vWorld - cameraPosition), r = reflect(v, n);
    // Where the reflected ray meets the window wall (x = uWin.x), in the window's own across and up
    float t = (uWin.x - vWorld.x) / min(r.x, -1e-3);
    vec3 hit = vWorld + r * t;
    vec2 q = vec2((hit.z - uWin.z) / uWinSize.x, (hit.y - uWin.y) / uWinSize.y);
    float pane = (r.x < -0.05) ? (1.0 - smoothstep(0.42, 0.62, abs(q.x))) * (1.0 - smoothstep(0.42, 0.62, abs(q.y))) : 0.0;
    pane *= 1.0 - 0.55 * (1.0 - smoothstep(0.0, 0.05, abs(q.y - 0.2)));   // the meeting rail, raised with the lower sash
    // The room around it: brighter above, dim below
    float room = 0.07 + 0.08 * smoothstep(-0.3, 0.8, r.y);
    // A broad, soft glow around the window's reflection, as the tube's glass is never a perfect mirror
    float halo = (r.x < -0.05) ? exp(-dot(q, q) * 1.6) * 0.32 : 0.0;
    float fres = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(n, -v)), 5.0);
    float edge = smoothstep(0.75, 1.0, length(vUv * 2.0 - 1.0)) * 0.25;
    vec3 col = vec3(0.92, 0.96, 1.0) * (pane * 1.3 + halo + room + edge) * mix(0.35, 1.0, fres);
    gl_FragColor = vec4(col * uStrength * 2.2, 1.0);
  }`;

// Grade: grain, outer vignette, exposure, the room's warm or cool tint, a filmic curve for the lit room, and the white-out
const GRADE = {
  uniforms: {
    tDiffuse: { value: null }, uGrain: { value: 0 }, uVignette: { value: 0 }, uExposure: { value: 1 },
    uTone: { value: 0 }, uPop: { value: 0 }, uWhite: { value: 0 }, uTime: { value: 0 }, uPaper: { value: new T.Color(PAPER) },
    uTint: { value: new T.Vector3(1, 1, 1) }, uFlare: { value: new T.Vector3(0.5, 0.5, 0) }, uAspect: { value: 1 }, uPeak: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uGrain, uVignette, uExposure, uPop, uTone, uWhite, uTime, uAspect, uPeak;
    uniform vec3 uPaper, uTint, uFlare;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main() {
      vec4 t = texture2D(tDiffuse, vUv);
      vec3 c = t.rgb * uExposure * uTint;
      c = mix(c, aces(c * 0.9), uTone);
      // Out in the yard the film curve leaves everything pale: give back a photograph's contrast and color
      vec3 g = pow(max(c, 0.0), vec3(1.0 / 2.2));
      g = mix(g, g * g * (3.0 - 2.0 * g), 0.3 * uPop);
      c = pow(max(g, 0.0), vec3(2.2));
      c += (hash(vUv * 1000.0 + fract(uTime) * 100.0) - 0.5) * uGrain;
      c *= 1.0 - uVignette * smoothstep(0.35, 0.95, distance(vUv, vec2(0.5)));
      // The sun in your eyes. uFlare.z is how much of it reaches the eye; uPeak is how squarely the eye is on it.
      // A hot core and a glow that softens outward, thin uneven rays, faint tinted circles of the lens trailing
      // down and across, and a veil of light over everything, all much stronger when looking straight in
      if (uFlare.z > 0.001) {
        vec2 a = vec2(uAspect, 1.0), d = (vUv - uFlare.xy) * a;
        float r = length(d), ang = atan(d.y, d.x), k = uFlare.z, pk = uPeak;
        vec3 warm = vec3(1.0, 0.9, 0.72);
        vec3 f = warm * (exp(-r * mix(30.0, 19.0, pk)) * 2.1 + exp(-r * 7.0) * (0.45 + 0.25 * pk) + exp(-r * 3.0) * (0.09 + 0.03 * pk));
        // broad soft wedges of light, not lines
        float rays = pow(abs(sin(ang * 2.0 + 0.4)), 6.0) * 0.5 + pow(abs(sin(ang * 3.5 + 2.1)), 8.0) * 0.35;
        // seen from the side the rays run long; head on they shorten into one soft light over everything
        f += warm * rays * exp(-r * mix(2.8, 6.0, pk)) * mix(0.3, 0.16, pk);
        // Each circle: a soft disc, a little brighter at its rim, its own color, breathing very slightly
        vec2 axis = (vec2(0.5) - uFlare.xy) + vec2(-0.20, -0.30);
        for (int i = 0; i < 6; i++) {
          float n = float(i);
          float at = 0.30 + 0.27 * n + 0.07 * sin(n * 4.1);
          float rad = 0.028 + 0.062 * fract(n * 0.618 + 0.2);
          float x = length((vUv - uFlare.xy - axis * at) * a) / rad;
          float disc = (1.0 - smoothstep(0.86, 1.0, x)) * (0.45 + 0.55 * smoothstep(0.35, 0.92, x));
          vec3 tint = 0.5 + 0.5 * cos(6.2832 * (n * 0.37 + 0.55 + vec3(0.0, 0.33, 0.67)) + 0.35 * x);
          // added where the picture is darker, so the circles show on the pale wall without burning out
          f += tint * disc * (0.075 + 0.085 * pk) * (0.92 + 0.08 * sin(uTime * 1.7 + n * 2.3)) * (1.0 - 0.5 * clamp(dot(c, vec3(0.33)), 0.0, 1.0));
          c = mix(c, c * (0.6 + 0.8 * tint), disc * 0.34 * k);
        }
        // looking straight in, the eye closes down and the room falls away around the glare
        c = c * (1.0 - k * (0.1 + 0.22 * pk)) + f * k + warm * k * (0.02 + 0.03 * pk);
      }
      gl_FragColor = vec4(mix(c, uPaper, uWhite), t.a);
    }`,
};


// ---- The landing as a picture ----
// Opacity an element really shows with, through its ancestors
function opacity(el) {
  let a = 1;
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) a *= +getComputedStyle(e).opacity;
  return a;
}

// CSS text-shadow layers as [color, x, y, blur]
function shadows(cs) {
  const out = [], re = /(rgba?\([^)]*\)|#[0-9a-f]+)\s+(-?[\d.]+)px\s+(-?[\d.]+)px(?:\s+([\d.]+)px)?/gi;
  for (let m; (m = re.exec(cs.textShadow));) out.push([m[1], +m[2], +m[3], +(m[4] || 0)]);
  return out;
}

// Paints an element's box, SVG icons, and words where the page shows them; s is page px to picture px
async function paint(g, el, s, alpha) {
  const cs = getComputedStyle(el);
  if (cs.display === "none") return;
  alpha *= +cs.opacity;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height || alpha < 0.01) return;

  // Background and border on one rounded box
  const radius = parseFloat(cs.borderTopLeftRadius) || 0, bw = parseFloat(cs.borderTopWidth) || 0;
  g.globalAlpha = alpha;
  if (!/rgba\(.*, 0\)|transparent/.test(cs.backgroundColor)) {
    g.fillStyle = cs.backgroundColor; g.beginPath(); g.roundRect(r.left, r.top, r.width, r.height, radius); g.fill();
  }
  if (bw && cs.borderTopStyle !== "none" && !/rgba\(.*, 0\)/.test(cs.borderTopColor)) {
    g.strokeStyle = cs.borderTopColor; g.lineWidth = bw;
    g.beginPath(); g.roundRect(r.left + bw / 2, r.top + bw / 2, r.width - bw, r.height - bw, Math.max(0, radius - bw / 2)); g.stroke();
  }

  // An inline SVG becomes an image in its own color
  if (el instanceof SVGSVGElement) {
    const copy = el.cloneNode(true);
    copy.setAttribute("width", r.width); copy.setAttribute("height", r.height);
    copy.setAttribute("color", cs.color); copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(copy));
    try { await img.decode(); g.globalAlpha = alpha; g.drawImage(img, r.left, r.top, r.width, r.height); } catch { /* the icon is left out */ }
    return;
  }

  // Words: each placed by its own range, so wrapped lines land where the page put them
  for (const node of el.childNodes) {
    if (node.nodeType === 1) { await paint(g, node, s, alpha); continue; }
    if (node.nodeType !== 3 || !node.textContent.trim()) continue;
    g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if ("letterSpacing" in g) g.letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
    g.textBaseline = "alphabetic"; g.textAlign = "left";
    const range = document.createRange(), glow = shadows(cs);
    for (const m of node.textContent.matchAll(/\S+/g)) {
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      const box = range.getBoundingClientRect(), met = g.measureText(m[0]);
      const asc = met.fontBoundingBoxAscent, desc = met.fontBoundingBoxDescent;
      const y = box.top + (box.height - asc - desc) / 2 + asc;
      // Glow layers alone: the text is drawn far away and only its shadow lands here
      for (const [color, ox, oy, blur] of glow) {
        g.save(); g.globalAlpha = alpha; g.fillStyle = "#000";
        g.shadowColor = color; g.shadowBlur = blur * s; g.shadowOffsetX = 10000 * s + ox * s; g.shadowOffsetY = oy * s;
        g.fillText(m[0], box.left - 10000, y); g.restore();
      }
      g.globalAlpha = alpha; g.fillStyle = cs.color; g.fillText(m[0], box.left, y);
    }
  }
}

// Draws the landing into a 4:3 picture: rain, lens, veil, then the header, hero, and controls
// Bands around a viewport of another shape repeat the rain mirrored and darker; the bezel hides the seams
async function picture(out) {
  const W = innerWidth, H = innerHeight;
  const long = Math.min(2048, Math.round(Math.max(W, H) * (devicePixelRatio || 1)));
  out.width = long; out.height = Math.round(long * 0.75);
  const cw = out.width, ch = out.height, s = Math.min(cw / W, ch / H);
  const rw = W * s, rh = H * s, rx = (cw - rw) / 2, ry = (ch - rh) / 2;
  const g = out.getContext("2d");
  const rain = document.getElementById("rain"), lens = document.getElementById("lens"), veil = document.querySelector(".veil");
  const ra = +getComputedStyle(rain).opacity;
  g.fillStyle = VOID; g.fillRect(0, 0, cw, ch);

  // Mirrored bands on either side, or above and below
  g.globalAlpha = ra;
  for (const k of [-1, 1]) {
    g.save();
    if (rx > 0) { g.translate(k < 0 ? rx : rx + 2 * rw, ry); g.scale(-1, 1); }
    else { g.translate(rx, k < 0 ? ry : ry + 2 * rh); g.scale(1, -1); }
    g.drawImage(rain, 0, 0, rw, rh);
    g.restore();
  }
  g.globalAlpha = 1; g.fillStyle = "rgba(13, 2, 8, .3)"; g.fillRect(0, 0, cw, ch);

  // The viewport itself, in page px from here on
  g.save();
  g.beginPath(); g.rect(rx, ry, rw, rh); g.clip();
  g.setTransform(s, 0, 0, s, rx, ry);
  g.fillStyle = VOID; g.fillRect(0, 0, W, H);
  g.globalAlpha = ra; g.drawImage(rain, 0, 0, W, H);
  g.globalAlpha = +getComputedStyle(lens).opacity; g.drawImage(lens, 0, 0, W, H);

  // The veil: an ellipse 70% by 45% of the screen at 50% 48%, dark at the middle
  g.globalAlpha = +getComputedStyle(veil).opacity;
  g.save();
  g.translate(W * 0.5, H * 0.48); g.scale(W * 0.7, H * 0.45);
  const v = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  v.addColorStop(0, "rgba(13,2,8,.6)"); v.addColorStop(0.75, "rgba(13,2,8,.15)"); v.addColorStop(1, "rgba(13,2,8,.15)");
  g.fillStyle = v; g.fillRect(-W, -H, W * 3, H * 3);
  g.restore();

  // What sits on top of the rain
  for (const el of document.querySelectorAll("header, .hero, .rainctl")) await paint(g, el, s, opacity(el.parentElement));
  g.restore();
  return { cw, ch, rw, rh };
}


// A small blurred environment map of the room for reflections: pale walls, a darker floor, a soft
// ceiling, and the bright window on the left wall, seen from beside the TV. Drawn once
function environment(renderer) {
  const env = new T.Scene(), pm = new T.PMREMGenerator(renderer), stuff = [];
  // One unlit, untoned piece of the map, placed and kept for disposal
  const part = (geo, color, p, r = [0, 0, 0], back = false) => {
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: new T.Color(...color), side: back ? T.BackSide : T.DoubleSide, toneMapped: false }));
    m.position.set(...p); m.rotation.set(...r); env.add(m); stuff.push(m);
  };
  part(new T.BoxGeometry(5.2, 2.6, 5), [0.62, 0.61, 0.58], [0.6, 1.3, 0], [0, 0, 0], true);
  part(new T.PlaneGeometry(4, 5), [0.36, 0.3, 0.24], [0, 0.01, 0], [-Math.PI / 2, 0, 0]);
  part(new T.PlaneGeometry(1.2, 1.3), [7, 6.8, 6.2], [-1.98, 1.45, 0.6], [0, Math.PI / 2, 0]);
  part(new T.PlaneGeometry(1.6, 1.6), [1.1, 1.1, 1.08], [0, 2.58, 0], [Math.PI / 2, 0, 0]);
  const tex = pm.fromScene(env, 0.03, 0.05, 20, { size: 128, position: new T.Vector3(0, 0.6, -1.2) }).texture;
  stuff.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
  pm.dispose();
  return tex;
}


// The car's reflections: a deep blue dome over dark ground with a bright band at the horizon, and
// the window's glow, so the clear coat stays black but draws a crisp line along the shoulder
function outdoors(renderer) {
  const env = new T.Scene(), pm = new T.PMREMGenerator(renderer), stuff = [];
  // One unlit, untoned piece of the map, seen from inside, placed and kept for disposal
  const part = (geo, color, p, r = [0, 0, 0]) => {
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: new T.Color(...color), side: T.BackSide, toneMapped: false }));
    m.position.set(...p); m.rotation.set(...r); env.add(m); stuff.push(m);
  };
  part(new T.SphereGeometry(10, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), [0.22, 0.28, 0.4], [0, 0, 0]);
  part(new T.CylinderGeometry(9.8, 9.8, 1.6, 32, 1, true), [2.2, 2.3, 2.4], [0, 0.9, 0]);
  part(new T.SphereGeometry(10, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), [0.05, 0.045, 0.04], [0, 0, 0]);
  part(new T.PlaneGeometry(3, 3), [9, 8.6, 7.6], [-9.5, 2.5, -2], [0, Math.PI / 2, 0]);
  const tex = pm.fromScene(env, 0.01, 0.1, 30, { size: 128 }).texture;
  stuff.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
  pm.dispose();
  return tex;
}


/**
 * Builds the scene on a new canvas in #whiteRabbit; throws without WebGL. onLost() runs if the
 * context goes; onSound(kind) hears the car on the sill ("click", "crank", "fire", "stop")
 */
// walls, ceiling, floor, the wainscot's panels and its two greens
const BAKED = new Set(["room-0", "room-1", "room-2", "room-8"]);
// How strong the baked sky and sunlight are, set so the walk is as bright as it was with live light alone
const FULL = { sky: 19.1, sun: 1.415 };  // the ranges the gains were set against
const GAIN = { sky: 4.6, sun: 1.6, ceiling: 0.62 };  // the ceiling took the floor's colour before, not the window's light
// The room's light story, as GLSL after the baked light: brightest round the window and easing into the far
// corners, a cool sky tint on the ceiling, and the window's soft reflection on the floor at low angles
const STORY = `
  vec3 away_ = vAt - vec3(-1.9, 1.45, 0.6);
  reflectedLight.indirectDiffuse *= mix(0.68, 1.3, exp(-dot(away_, away_) / 5.5));`;
const SKY_TINT = `
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.94, 0.99, 1.08), exp(-dot(away_, away_) / 6.0));`;
const SHINE = `
  vec3 eye_ = normalize(vAt - cameraPosition), ray_ = reflect(eye_, vec3(0.0, 1.0, 0.0));
  if (ray_.x < -0.01) {
    float far_ = (-1.96 - vAt.x) / ray_.x;
    vec3 hit_ = vAt + ray_ * far_;
    float soft_ = 0.04 + 0.1 * far_;
    float pane_ = smoothstep(-soft_, soft_, 0.6 - abs(hit_.z - 0.6)) * smoothstep(-soft_, soft_, 0.65 - abs(hit_.y - 1.45))
      * (1.0 - 0.45 * (1.0 - smoothstep(0.0, soft_ + 0.04, abs(hit_.y - 1.47))));
    float fresnel_ = 0.05 + 0.95 * pow(1.0 - abs(eye_.y), 4.0);
    float grainShine_ = clamp(0.3 + 2.2 * diffuseColor.g, 0.4, 1.5);   // the wood's grain takes the varnish unevenly
    reflectedLight.indirectDiffuse += uSky * 0.085 * pane_ * fresnel_ * grainShine_;
  }`;
// White paint on the woodwork: the floor, ceiling, and walls hand light back to it, most where it has least
const BOUNCE = `
  reflectedLight.indirectDiffuse += diffuseColor.rgb * uSky * vec3(1.02, 1.0, 0.95) * 0.022 * max(vec3(0.0), 1.0 - light_ / 1.25);`;

export function createScene({ onLost, onSound = () => {} }) {
  const root = document.getElementById("whiteRabbit");
  const touch = matchMedia("(pointer: coarse)").matches;
  let ratio = Math.min(devicePixelRatio || 1, touch ? 1.5 : 2);
  let disposed = false, bloomOn = !touch;

  // Renderer on its own canvas, so a later catch can start a fresh context
  const canvas = document.createElement("canvas");
  canvas.className = "white-rabbit-gl";
  canvas.setAttribute("aria-hidden", "true");
  // The passes below smooth the edges themselves (samples), and only their finished picture reaches the page's canvas
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  root.prepend(canvas);
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); if (!disposed) onLost(); });
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight, false);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(40, innerWidth / innerHeight, 0.02, 5000);

  // ---- Sky, sun, and clouds, seen only through the window ----
  const sky = createSky({ scene, win: WINDOW, touch });
  const world = createWorld({ scene, touch });

  // ---- The room, the TV around its screen, the table, and the chairs ----
  const env = environment(renderer);
  const { glossy, ready: photos, pile, openWindow } = furnish(scene, { win: WINDOW, sc: SC, sw: SW, sh: SH, env, touch });

  // Baked light: the room's lit meshes take geometry with a second UV map from room.glb and a baked
  // occlusion map on it (baked from this same build in the owner's private planning folder; make models
  // checks the match); the painted stand-in contact shadows go once it is in. If it fails, the room simply
  // stays as built
  const bakedTextures = [];
  // The light each surface receives, worked out once in Blender in two parts, the window's sky and the sun
  // through it, so the sun still comes and goes with the clouds. The live lights keep lighting everything
  // that isn't baked (the chairs, the car)
  const uSky = { value: new T.Color() }, uSun = { value: new T.Color() }, uCool = { value: new T.Vector3(1, 1, 1) };
  const uOpen = { value: 0 };
  function lit(material, share, range, [sky, sunlit], cap = 0, open = null, extra = "") {
    material.lightMap = sky; material.lightMapIntensity = 0;  // gives the shader the second UV map
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uShare: { value: share }, uRange: { value: range }, uSky, uSun, uCool, uSunMap: { value: sunlit }, uToSun: { value: LIGHT } });
      if (open) Object.assign(shader.uniforms, { uOpen, uSkyUp: { value: open.maps[0] }, uSunUp: { value: open.maps[1] }, uRangeUp: { value: open.range } });
      const metal = material.isMeshStandardMaterial ? "(1.0 - metalnessFactor)" : "1.0";
      shader.vertexShader = "varying vec3 vAt;\n" + shader.vertexShader.replace("#include <fog_vertex>", "#include <fog_vertex>\n vAt = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      shader.fragmentShader = "varying vec3 vAt;\n" + (open ? "uniform float uOpen; uniform sampler2D uSkyUp, uSunUp; uniform vec2 uRangeUp;\n" : "") + "uniform float uShare; uniform vec2 uRange; uniform vec3 uSky, uSun, uCool, uToSun; uniform sampler2D uSunMap;\n" + shader.fragmentShader.replace("#include <aomap_fragment>", `
        vec3 skyAt = texture2D(lightMap, vLightMapUv).rgb, sunAt_ = texture2D(uSunMap, vLightMapUv).rgb;
        // the maps are flat per surface: the grain of plaster and boards still catches the window's light
        float grain_ = 1.0 + 0.7 * dot(normal - nonPerturbedNormal, normalize((viewMatrix * vec4(uToSun, 0.0)).xyz));
        vec3 skyL = skyAt * skyAt * uRange.x, sunL = sunAt_ * sunAt_ * uRange.y;
        ${open ? `vec3 a_ = texture2D(uSkyUp, vLightMapUv).rgb, b_ = texture2D(uSunUp, vLightMapUv).rgb; skyL = mix(skyL, a_ * a_ * uRangeUp.x, ${open.at}); sunL = mix(sunL, b_ * b_ * uRangeUp.y, ${open.at});` : ""}
        vec3 light_ = (skyL * uSky + sunL * uSun) * uShare * clamp(grain_, 0.5, 1.5) * uCool;
        // right beside the window the light runs far past the rest of the room: rolled off, so it never burns out
        ${cap ? `light_ = ${cap.toFixed(2)} * (1.0 - exp(-light_ / ${cap.toFixed(2)}));   // a soft shoulder: shade stays open, the sill never burns out` : "light_ = min(light_, vec3(1.9)) + 0.3 * (1.0 - exp(-max(light_ - 1.9, 0.0)));"}
        reflectedLight.directDiffuse = vec3(0.0);
        reflectedLight.indirectDiffuse = diffuseColor.rgb * ${metal} * light_;
        ${extra}`);
    };
    material.customProgramCacheKey = () => `baked-${material.type}-${cap}-${open && open.at}-${extra}`;
    material.needsUpdate = true;
    return material;
  }
  const baked = new Promise((done) => new T.GLTFLoader().load("/media/white-rabbit/room-3.glb", (gltf) => {
    // Arriving after dispose: free the model and make no textures for a scene that is gone
    if (disposed) { gltf.scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); done(); return; }
    gltf.scene.updateMatrixWorld(true);
    const byName = new Map();
    scene.traverse((o) => { if (o.isMesh && o.userData.bake) byName.set(o.name, o); });
    const loader = new T.TextureLoader();
    const found = [];
    gltf.scene.traverse((o) => {
      const target = o.isMesh && byName.get(o.name);
      if (!target) return;
      const g = unpacked(o.geometry).applyMatrix4(o.matrixWorld);
      o.geometry.dispose(); target.geometry.dispose(); target.geometry = g;
      // The carved sign's face keeps its full light, so the letters stay legible on the window wall
      if (target.material.alphaTest > 0) return;
      // Only the room's broad flat surfaces take the baked light. The set, the furniture, the rug's rim, and
      // the window's trim keep the live light and today's occlusion: their finer maps showed dark seams
      if (!BAKED.has(o.name) || !g.attributes.uv1) {
        const t = loader.load(`/media/white-rabbit/lm/${o.name}.webp`);
        t.channel = 1; t.flipY = false; bakedTextures.push(t);
        target.material.aoMap = t; target.material.aoMapIntensity = 0.8; target.material.needsUpdate = true;
        return;
      }
      found.push([o.name, target.material]);
    });
    // each map holds its own full range; scales.json says what that range is
    const lightIn = fetch("/media/white-rabbit/lm3/scales.json").then((r) => r.json()).then((scales) => Promise.all(found.map(async ([name, material]) => {
      const maps = await Promise.all([`${name}-sky`, `${name}-sun`].map((file) => loader.loadAsync(`/media/white-rabbit/lm3/${file}.webp`)));
      if (disposed) return maps.forEach((t) => t.dispose());
      for (const t of maps) { t.channel = 1; t.flipY = false; bakedTextures.push(t); }
      lit(material, name === "room-1" ? GAIN.ceiling : 1, new T.Vector2(scales[name].sky / FULL.sky, scales[name].sun / FULL.sun), maps, 0, null,
        STORY + (name === "room-1" ? SKY_TINT : name === "room-2" ? SHINE : ""));
      renderer.shadowMap.needsUpdate = true;
    }))).catch((e) => console.info("[white rabbit] baked light skipped", e));
    // The window's woodwork and sill take their own light, worked out with the leaf standing on them, so
    // corners, the sash's shade and the leaf's shadow all come from the one bake
    const windowIn = Promise.all([new T.GLTFLoader().loadAsync("/media/white-rabbit/lm-window-8/window.glb"), fetch("/media/white-rabbit/lm-window-8/scales.json").then((r) => r.json())]).then(([glb, scales]) => {
      const parts = new Map();
      scene.traverse((o) => { if (o.userData.window) parts.set(`window-${o.userData.window}`, o); });
      glb.scene.updateMatrixWorld(true);
      const found = [];
      glb.scene.traverse((o) => { if (o.isMesh && parts.has(o.name)) found.push([o, parts.get(o.name)]); });
      return Promise.all(found.map(async ([o, part]) => {
        const maps = await Promise.all([`${o.name}-sky`, `${o.name}-sun`].map((file) => loader.loadAsync(`/media/white-rabbit/lm-window-8/${file}.webp`)));
        if (disposed) return maps.forEach((t) => t.dispose());
        const g = unpacked(o.geometry).applyMatrix4(o.matrixWorld);
        // the sash is baked closed and slides: its geometry stays in its group's own space
        o.geometry.dispose(); part.geometry.dispose(); part.geometry = g;
        const range = (k) => new T.Vector2(1.0 * scales[o.name][k[0]] / FULL.sky, 5.5 * scales[o.name][k[1]] / FULL.sun);
        const up = scales[o.name]["sky-open"] && await Promise.all([`${o.name}-sky-open`, `${o.name}-sun-open`].map((file) => loader.loadAsync(`/media/white-rabbit/lm-window-8/${file}.webp`)));
        for (const t of [...maps, ...(up || [])]) { t.channel = 1; t.flipY = false; bakedTextures.push(t); }
        if (o.name === "window-wood" || o.name === "window-sash") part.material.color.set("#EDEEE6");   // white paint is never the whole of white
        lit(part.material, 1, range(["sky", "sun"]), maps, 1.25, up && { maps: up, range: range(["sky-open", "sun-open"]),
          at: o.name === "window-sash" ? "smoothstep(0.0, 0.18, uOpen)" : "uOpen" }, o.name === "window-wood" || o.name === "window-sash" ? BOUNCE : "");   // by the window the sun draws the shapes, over a softer sky   // the car shades the sash only while it is down
        renderer.shadowMap.needsUpdate = true;
      }));
    }).catch((e) => console.info("[white rabbit] window light skipped", e));
    scene.traverse((o) => { if (o.userData.standIn) o.visible = false; });
    renderer.shadowMap.needsUpdate = true;
    // The chairs are too dense to ship twice: their occlusion comes as one byte per vertex, in the
    // same order as their geometry, and darkens the vertex colors they already carry
    const dense = [...byName.values()].filter((m) => !m.geometry.attributes.uv1);
    Promise.all(dense.map((m) => fetch(`/media/white-rabbit/lm/${m.name}.ao?v=${VER}`).then((r) => (r.ok ? r.arrayBuffer() : null)).then((buf) => {
      if (disposed) return;
      const ao = buf && new Uint8Array(buf), col = m.geometry.attributes.color, n = m.geometry.attributes.position.count;
      if (!ao || ao.length !== n || !col) return;
      for (let i = 0; i < n; i++) col.setXYZ(i, col.getX(i) * ao[i] / 255, col.getY(i) * ao[i] / 255, col.getZ(i) * ao[i] / 255);
      col.needsUpdate = true;
    }).catch(() => {})).concat(lightIn, windowIn)).then(done);  // no frame before the light is in, so nothing changes under the eye
  }, undefined, () => done())).then(pile);

  // One fallen pear leaf on the sill with every stage on it at once: green still along the veins, then gold,
  // orange, and red out to the edge
  {
    const c = document.createElement("canvas"); c.width = 256; c.height = 384;
    const k = c.getContext("2d");
    const rim = [];   // the outline, finely and unevenly toothed
    for (const [p0, p1, p2, p3] of [[[128, 320], [10, 300], [6, 130], [128, 14]], [[128, 14], [250, 130], [246, 300], [128, 320]]]) for (let i = 0; i < 64; i++) {
      const t = i / 64, m = 1 - t, at = (d) => m * m * m * p0[d] + 3 * m * m * t * p1[d] + 3 * m * t * t * p2[d] + t * t * t * p3[d], x = at(0), y = at(1);
      const tooth = (i % 4 === 1 ? 2.2 : i % 4 === 3 ? -1.3 : 0) * (0.6 + 0.6 * Math.abs(Math.sin(i * 7.3))) * Math.min(1, 6 * t * m), l = Math.hypot(x - 128, y - 190) || 1;
      rim.push([x + (x - 128) / l * tooth, y + (y - 190) / l * tooth]);
    }
    const blade = () => { k.beginPath(); rim.forEach(([x, y], i) => (i ? k.lineTo(x, y) : k.moveTo(x, y))); k.closePath(); };
    const veins = [[128, 320, 128, 30, 0]];
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) veins.push([128, 285 - i * 48 + s * 5, 128 + s * (88 - i * 10), 235 - i * 48, s]);
    // The color, spot by spot: green held along the veins, then gold, orange, and red as it gets farther from them
    // and nearer the edge, blotched unevenly the way a real one turns; the right edge has dried brown
    blade(); k.fillStyle = "#000"; k.fill();
    const img = k.getImageData(0, 0, 256, 384), px = img.data;
    const RAMP = [[62, 98, 36], [112, 134, 36], [198, 170, 34], [224, 150, 30], [198, 80, 26], [148, 36, 24]];
    const rand = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
    const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = (x - i) * (x - i) * (3 - 2 * (x - i)), v = (y - j) * (y - j) * (3 - 2 * (y - j)); return (rand(i, j) * (1 - u) + rand(i + 1, j) * u) * (1 - v) + (rand(i, j + 1) * (1 - u) + rand(i + 1, j + 1) * u) * v; };
    const segs = veins.flatMap(([x0, y0, x1, y1, side]) => { const pts = []; for (let i = 0; i <= 6; i++) { const t = i / 6, m = 1 - t; pts.push([m * m * x0 + 2 * m * t * (x0 + side * 30) + t * t * x1, m * m * y0 + 2 * m * t * (y0 - 22) + t * t * y1]); } return pts.slice(1).map((p, i) => [pts[i], p, side ? 0.5 * (1 - i / 7) : 1 - i / 9]); });
    for (let y = 0; y < 384; y++) for (let x = 0; x < 256; x++) {
      const o = (y * 256 + x) * 4; if (!px[o + 3]) continue;
      let vein = 1e9;
      for (const [[ax, ay], [bx, by], w] of segs) { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); vein = Math.min(vein, Math.hypot(x - ax - t * dx, y - ay - t * dy) + (1 - w) * 12); }
      const out = Math.hypot((x - 128) / 92, (y - 180) / 158), blot = noise(x / 34, y / 34) - 0.5, fine = noise(x / 9, y / 9) - 0.5;
      const t = Math.max(0, Math.min(1, 0.26 * Math.min(1, vein / 30) + 0.95 * out * out - 0.04 + 0.62 * blot + 0.18 * fine - 0.3 * Math.max(0, 1 - vein / 9))) * (RAMP.length - 1);
      const i = Math.min(RAMP.length - 2, Math.floor(t)), f = t - i, dry = Math.max(0, Math.min(1, (x - 195 + (y - 230) * 0.2 + 26 * blot + 14 * fine) / 14));
      const grain = 1 + 0.16 * (noise(x / 3, y / 3) - 0.5);
      for (let c = 0; c < 3; c++) px[o + c] = ((RAMP[i][c] * (1 - f) + RAMP[i + 1][c] * f) * (1 - dry) + [108, 68, 30][c] * dry) * grain;
    }
    k.putImageData(img, 0, 0);
    k.save(); blade(); k.clip();   // the veins end at the edge
    k.lineCap = "round"; k.strokeStyle = "rgba(196, 190, 104, 0.7)";
    for (const [x0, y0, x1, y1, side] of veins) { k.lineWidth = side ? 1.4 : 3.4; k.beginPath(); k.moveTo(x0, y0); k.quadraticCurveTo(x0 + side * 30, y0 - 22, x1, y1); k.stroke(); }
    for (const [x, y, r] of [[82, 190, 5.5], [164, 108, 3.4], [150, 244, 3], [96, 120, 2.2], [176, 196, 1.8], [70, 236, 1.6], [138, 70, 1.4]]) {
      k.fillStyle = "rgba(150, 110, 30, 0.55)"; k.beginPath(); k.ellipse(x, y, r * 1.7, r * 1.4, 0.6, 0, 6.3); k.fill(); k.fillStyle = "rgba(66, 36, 16, 0.85)"; k.beginPath(); k.ellipse(x, y, r, r * 0.75, 0.6, 0, 6.3); k.fill();
    }
    k.globalCompositeOperation = "destination-out"; k.beginPath(); k.moveTo(8, 168); k.lineTo(50, 184); k.lineTo(10, 196); k.closePath(); k.fill(); k.globalCompositeOperation = "source-over";   // a nick
    const relief = document.createElement("canvas"); relief.width = 256; relief.height = 384;
    const h = relief.getContext("2d"); h.fillStyle = "#808080"; h.fillRect(0, 0, 256, 384); h.strokeStyle = "rgba(255,255,255,0.8)"; h.lineCap = "round";
    for (const [x0, y0, x1, y1, s] of veins) { h.lineWidth = s ? 3 : 6; h.beginPath(); h.moveTo(x0, y0); h.quadraticCurveTo(x0 + s * 30, y0 - 22, x1, y1); h.stroke(); }
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
    // Cupped along the midrib and twisted, so one half takes the light and the other turns from it; the tip and
    // the dried edge stand clear of the sill, and it rests on two or three points
    const lift = (x, y) => 24 * x * x + 11 * Math.max(0, y) ** 2 + 4 * Math.min(0, y + 0.02) ** 2 + 10 * x * y + 1.5 * Math.max(0, x - 0.017) + 0.0009 * Math.sin(y * 190) * (Math.abs(x) / 0.032);
    const geo = new T.PlaneGeometry(0.064, 0.096, 18, 28), at = geo.attributes.position;
    let low = 1; for (let i = 0; i < at.count; i++) { const z = lift(at.getX(i), at.getY(i)); at.setZ(i, z); low = Math.min(low, z); }
    for (let i = 0; i < at.count; i++) at.setZ(i, at.getZ(i) - low);
    geo.computeVertexNormals();
    const leaf = new T.Group(), y0 = WINDOW.y - WINDOW.h / 2 + 0.0294;
    leaf.rotation.order = "YXZ"; leaf.rotation.set(-Math.PI / 2, 0.9, 0); leaf.scale.setScalar(1.18);
    leaf.position.set(-1.893, y0, WINDOW.z - WINDOW.w / 2 + 0.13); leaf.updateMatrixWorld();
    // The low sun through the window, the same one that lies across the yard, shades it by how each part turns
    const sun = new T.Vector3(-30.2, 11.3, -12.4).normalize(), nrm = geo.attributes.normal, lit = new Float32Array(at.count * 3), v = new T.Vector3();
    for (let i = 0; i < at.count; i++) { v.set(nrm.getX(i), nrm.getY(i), nrm.getZ(i)).applyQuaternion(leaf.quaternion); const l = Math.max(0.85, Math.min(1.45, 1.15 + 0.8 * (v.dot(sun) - sun.y))); lit.set([l, l, l * 0.96], i * 3); }
    geo.setAttribute("color", new T.Float32BufferAttribute(lit, 3));
    // (a little of its own color back: sunlight coming through where it is thin)
    const skin = new T.MeshStandardMaterial({ map, vertexColors: true, bumpMap: new T.CanvasTexture(relief), bumpScale: 1.4, roughness: 0.55, emissive: 0x343434, emissiveMap: map, alphaTest: 0.5, side: T.DoubleSide });
    leaf.add(new T.Mesh(geo, skin));
    // The stalk: one smooth round curve out of the midrib, tapering, with the little heel where it let go
    const base = lift(0, -0.031) - low, path = new T.CatmullRomCurve3([[0, -0.026, lift(0, -0.026) - low], [0.0004, -0.037, base * 0.8], [0.0028, -0.049, 0.0016], [0.0068, -0.057, 0.0017], [0.0108, -0.0608, 0.0026]].map((p) => new T.Vector3(...p)));
    const stalk = new T.TubeGeometry(path, 32, 1, 8, false), sp = stalk.attributes.position, shade = new Float32Array(sp.count * 3), from = new T.Color(0x8d8a34), to = new T.Color(0x5a3a1a), tone = new T.Color();
    for (let i = 0; i < sp.count; i++) {
      const t = Math.floor(i / 9) / 32, mid = path.getPointAt(t), r = 0.00095 - 0.0004 * Math.min(1, t * 1.4) + 0.0006 * Math.max(0, (t - 0.86) / 0.14);
      v.fromBufferAttribute(sp, i).sub(mid).setLength(r).add(mid); sp.setXYZ(i, v.x, v.y, v.z);
      tone.copy(from).lerp(to, Math.min(1, t * 1.7)); shade.set([tone.r, tone.g, tone.b], i * 3);
    }
    stalk.setAttribute("color", new T.Float32BufferAttribute(shade, 3)); stalk.computeVertexNormals();
    leaf.add(new T.Mesh(stalk, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })));
    leaf.userData.occluder = true; scene.add(leaf); leaf.updateMatrixWorld(true);
  }
  // The frame shades this part of the sill, so what stands on it gets a soft, dark contact shadow of its own
  {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, a] of [[0, 0.82], [0.55, 0.66], [0.8, 0.26], [1, 0]]) r.addColorStop(at, `rgba(20,16,10,${a})`);
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    const skin = new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false });
    const y = WINDOW.y - WINDOW.h / 2 + 0.0292, z = WINDOW.z - WINDOW.w / 2 + 0.13;
    for (const [x, at, wide, long, turn] of [[-1.884, z + 0.008, 0.11, 0.14, 0.9], [-1.866, 0.9, 0.17, 0.34, 0.1]]) {
      const m = new T.Mesh(new T.PlaneGeometry(wide, long), skin);
      m.rotation.order = "YXZ"; m.rotation.set(-Math.PI / 2, turn, 0); m.position.set(x, y, at); scene.add(m);
    }
  }
  // The model car on the sill, nose turned a little toward the room, kept inside the glass
  const carEnv = outdoors(renderer);
  const car = createCar({ scene, env: carEnv, at: { p: [-1.872, WINDOW.y - WINDOW.h / 2 + 0.028, 0.9], turn: 0.1, scale: 1.25, lite: touch }, onSound });
  sky.block(...car.box);

  // Screen and glass, both curved by the same bulge
  const screenU = {
    uMap: { value: null }, uBulge: { value: 0 }, uGeoBulge: { value: 0 }, uRipple: { value: 0 }, uRippleT: { value: 0 },
    uAberr: { value: 0 }, uScan: { value: 0 }, uScanCount: { value: 480 }, uRoll: { value: 0 }, uSnow: { value: 0 },
    uCorner: { value: 0 }, uVignette: { value: 0 }, uPower: { value: 1 }, uTime: { value: 0 },
  };
  const screenGeo = new T.PlaneGeometry(SW, SH, 48, 36);
  const screen = new T.Mesh(screenGeo, new T.ShaderMaterial({ uniforms: screenU, vertexShader: SCREEN_VERT, fragmentShader: SCREEN_FRAG }));
  screen.position.copy(SC); scene.add(screen);
  const glassU = {
    uGeoBulge: screenU.uGeoBulge, uStrength: { value: 0 },
    uWin: { value: new T.Vector3(-1.99, WINDOW.y, WINDOW.z) }, uWinSize: { value: new T.Vector3(WINDOW.w, WINDOW.h, 0) },
  };
  const glass = new T.Mesh(screenGeo, new T.ShaderMaterial({
    uniforms: glassU, vertexShader: GLASS_VERT, fragmentShader: GLASS_FRAG,
    transparent: true, blending: T.AdditiveBlending, depthWrite: false,
  }));
  glass.position.copy(SC).add(new T.Vector3(0, 0, 0.002)); scene.add(glass);

  // ---- Lights, and the colors the room shifts between as the sun comes and goes ----
  const COOL = new T.Color("#D8E2F0"), WARM = new T.Color("#F6EEE2");
  const WHITE = new T.Vector3(1, 1, 1), TINT_COOL = new T.Vector3(0.95, 0.98, 1.03), TINT_WARM = new T.Vector3(1.05, 1.0, 0.93);
  const hemi = new T.HemisphereLight("#E6F0F8", FLOOR, 0);
  const sun = new T.DirectionalLight("#FFE2B0", 0);
  // The sun casts the room's one set of shadows; the room doesn't move, so they're drawn once
  sun.position.set(0, 1, 0.5).addScaledVector(LIGHT, 8);
  sun.target.position.set(0, 1, 0.5);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(touch ? 512 : 1024);
  Object.assign(sun.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 18 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025;
  renderer.debug.checkShaderErrors = false; // the check waits on every program as it links
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = 1; // PCF, which this three.js uses for PCFSoft anyway; named here so programs built early match
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  scene.add(sun.target);
  // Skylight from the window falls across the set from the front left, so the knobs, bezel, and
  // feet throw small shadows to the right; its own small shadow map covers only the TV and table
  const fill = new T.DirectionalLight("#EEF3FA", 0);
  fill.target.position.set(SC.x + 0.06, 0.4, SC.z - 0.1);
  fill.position.copy(fill.target.position).add(new T.Vector3(-1.95, 0.95, 2.2).normalize().multiplyScalar(3));
  fill.castShadow = true;
  fill.shadow.mapSize.setScalar(touch ? 512 : 1024);
  Object.assign(fill.shadow.camera, { left: -1.1, right: 1.1, top: 1, bottom: -0.7, near: 1, far: 6 });
  fill.shadow.camera.updateProjectionMatrix();
  fill.shadow.bias = -0.0001; fill.shadow.normalBias = 0.001; fill.shadow.radius = 2;
  scene.add(fill, fill.target);
  const glow = new T.PointLight("#6CFFA8", 0, 2.5, 2);
  glow.position.set(0, SC.y, -1.55);
  scene.add(hemi, sun, glow);

  // ---- Postprocessing: the scene, light shafts, bloom on desktops, the grade, then sRGB output ----
  const composer = new T.EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 }));
  composer.addPass(new T.RenderPass(scene, camera));
  const shafts = createShafts({ touch });
  composer.addPass(shafts);
  const bloom = new T.UnrealBloomPass(new T.Vector2(innerWidth / 2, innerHeight / 2), 0, 0.2, 2.5);
  bloom.enabled = false;
  composer.addPass(bloom);
  const grade = new T.ShaderPass(GRADE);
  composer.addPass(grade);
  composer.addPass(new T.OutputPass());

  // ---- The picture and its fit ----
  // fit: the viewport's share of the picture, and the distance that fills the view with it
  const pic = document.createElement("canvas");
  let tex = null, fit = { h: SH, d0: 0.5 };
  async function compose() {
    const [{ cw, ch, rh }] = await Promise.all([picture(pic), sky.ready, car.ready, baked, photos, world.ready]);
    if (disposed) return;
    if (!tex || tex.image.width !== cw || tex.image.height !== ch) {
      if (tex) tex.dispose();
      tex = new T.CanvasTexture(pic);
      tex.colorSpace = T.SRGBColorSpace; tex.minFilter = tex.magFilter = T.LinearFilter; tex.generateMipmaps = false;
      screenU.uMap.value = tex;
    }
    tex.needsUpdate = true;
    const h = (SH * rh) / ch;
    fit = { h, d0: h / 2 / Math.tan(T.MathUtils.degToRad(20)), lines: (innerHeight * ratio * ch) / rh };
    path();
    await (warmed = warmed || warm());
  }

  // What the first frame would otherwise stop for is done while the landing still shows: the programs are
  // built off the main thread where the browser can, and the textures go up a few per frame
  let warmed = null;
  async function warm() {
    world.bake(renderer);
    renderer.setRenderTarget(composer.readBuffer);
    const built = renderer.compileAsync(scene, camera);
    // The shadow pass draws with a material of its own, so its programs are built here too. The materials are
    // kept: letting one go would let its program go with it
    const own = [];
    if (T.MeshDepthMaterial) scene.traverse((o) => {
      if (!o.isMesh || !o.castShadow) return;
      const m = [o.material].flat()[0];
      own.push([o, o.material]);
      o.material = new T.MeshDepthMaterial({ side: m.side === T.DoubleSide ? T.DoubleSide : m.side === T.BackSide ? 0 : T.BackSide, map: m.map || null, alphaMap: m.alphaMap || null, alphaTest: m.alphaTest || 0 });
      bakedTextures.push(o.material); // freed with the baked maps
    });
    const shadows = renderer.compileAsync(scene, camera);
    for (const [o, m] of own) o.material = m;
    renderer.setRenderTarget(null);
    await Promise.all([built, shadows]).catch(() => {});
    const maps = new Set();
    scene.traverse((o) => {
      for (const m of [o.material].flat()) {
        if (m) for (const v of [...Object.values(m), ...Object.values(m.uniforms || {}).map((u) => u.value)]) if (v && v.isTexture && v.image && !v.isRenderTargetTexture) maps.add(v);
      }
    });
    let at = 0;
    for (const t of maps) {  // as many as fit in 12 ms, then let a frame by
      if (performance.now() - at > 12) { await new Promise(requestAnimationFrame); at = performance.now(); }
      if (disposed) return;
      renderer.initTexture(t);
    }
    // One frame nobody sees, drawing everything: some browsers only finish a program when it first draws, which
    // would otherwise be at the first scroll
    const culled = [];
    scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    bloom.enabled = true;
    // A share of the meshes at a time, letting a frame by between, so no one draw holds the page for long
    const shown = [];
    scene.traverse((o) => { if ((o.isMesh || o.isPoints) && o.visible) shown.push(o); });
    for (let part = 0; part < 6; part++) {
      shown.forEach((o, i) => { o.visible = i % 6 === part; });
      composer.render();
      await new Promise(requestAnimationFrame);
      if (disposed) return;
    }
    for (const o of shown) o.visible = true;
    composer.render();
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // wait here for that frame, not at the first scroll
    bloom.enabled = false;
    for (const o of culled) o.frustumCulled = true;
    renderer.shadowMap.needsUpdate = true;
  }

  // Camera paths through the beats: where the camera is, and which way it looks (a unit direction, so a pause holds the
  // view still and a straight move out keeps the same look), each eased with monotone() on the beats' own progress
  let posAt = null, dirAt = null, fovAt = null;
  function path() {
    const sz = SC.z, d0 = fit.d0;
    const v = (a) => (a.isVector3 ? a.clone() : new T.Vector3(...a));
    // Off the screen: a small step back from the fit, and the next beat always further back, never forward again
    const near = sz + d0 + 0.06;
    const second = v(BEATS[2][1]); second.z = Math.max(second.z, near + 0.26);
    const pos = [new T.Vector3(0, SC.y, sz + d0), new T.Vector3(0, SC.y, near), second, ...BEATS.slice(3).map((b) => v(b[1]))];
    const dir = LOOK.map((l, i) => v(l).sub(pos[i]).normalize());
    const track = (pts) => ["x", "y", "z"].map((k) => monotone(KEYS, pts.map((p) => p[k])));
    const [px, py, pz] = track(pos), [dx, dy, dz] = track(dir);
    posAt = (pr, out) => out.set(px(pr), py(pr), pz(pr));
    dirAt = (pr, out) => out.set(dx(pr), dy(pr), dz(pr)).normalize();
    fovAt = monotone(KEYS, FOV);
    pace();
    screenU.uScanCount.value = Math.round(fit.lines / 3);
  }

  // Adds up how much the view changes along the walk into PACE and BACK (see BASE), once per fit
  function pace() {
    const p0 = new T.Vector3(), p1 = new T.Vector3(), d0 = new T.Vector3(), d1 = new T.Vector3(), cost = [0], home = [0];
    posAt(0, p0); dirAt(0, d0);
    let f0 = fovAt(0), r0 = 0, total = 0, back = 0;
    for (let i = 1; i <= PACE_STEPS; i++) {
      const pr = i / PACE_STEPS, f1 = fovAt(pr), r1 = ramp(pr, ROLL);
      posAt(pr, p1); dirAt(pr, d1);
      const turn = T.MathUtils.radToDeg(d0.angleTo(d1) + Math.abs(r1 - r0)) + Math.abs(f1 - f0);
      const moved = turn + METER * p0.distanceTo(p1);
      back += BACK_BASE / PACE_STEPS + moved + (pr > BACK_END[0] ? BACK_END[1] / ((1 - BACK_END[0]) * PACE_STEPS) : 0);
      home.push(back);
      let step = BASE / PACE_STEPS + moved;
      for (const [a, b, c] of DWELL) if (pr > a && pr <= b) step += (c * (1 / PACE_STEPS)) / (b - a);
      total += step; cost.push(total);
      p0.copy(p1); d0.copy(d1); f0 = f1; r0 = r1;
    }
    PACE = cost.map((c) => c / total);
    BACK = home.map((c) => c / back);
  }

  // The way home for "go back", from scroll position q0: takes the share of the way covered (0 to 1) and gives the
  // scroll position to show, moving the view evenly with none of the forward walk's pauses
  function glide(q0) {
    const from = BACK ? share(BACK, progress(q0)) : q0;
    return (s) => (BACK && s < 1 ? share(PACE, progress(from * (1 - s), BACK)) : q0 * (1 - s));
  }

  // ---- Looking around ----
  // A drag turns the head from wherever the walk has it looking; walking on eases it back
  const UP = new T.Vector3(0, 1, 0), lookTo = new T.Vector2(), looking = new T.Vector2();
  let lookAtPr = 0, most = [0, 0, 0];
  const rad = T.MathUtils.degToRad;
  function hold(v) { v.x = T.MathUtils.clamp(v.x, -most[0], most[0]); v.y = T.MathUtils.clamp(v.y, -most[2], most[1]); }
  function lookBy(dx, dy) {
    const k = rad(camera.fov) / innerHeight;   // the picture follows the finger
    lookTo.x += dx * k; lookTo.y += dy * k; hold(lookTo);
  }
  function turn(pr, dt) {
    most = [1, 2, 3].map((i) => rad(ramp(pr, TURN.map((b) => [b[0], b[i]]))));
    // out through the window there is nothing built behind the house's wall: no edge of the view turns past it
    const halfAcross = Math.atan(Math.tan(rad(camera.fov) / 2) * camera.aspect);
    most[0] = T.MathUtils.lerp(most[0], Math.min(most[0], Math.max(0, rad(86) - halfAcross)), 1 - T.MathUtils.smoothstep(camera.position.x, -2.0, -1.4));
    most[2] = T.MathUtils.lerp(most[2], Math.min(most[2], rad(28)), 1 - T.MathUtils.smoothstep(camera.position.x, -2.0, -1.4));   // nor down past the deck to the house's foot
    lookTo.multiplyScalar(Math.exp(-Math.abs(pr - lookAtPr) * 22)); lookAtPr = pr;
    hold(lookTo);
    looking.lerp(lookTo, dt > 0 ? 1 - Math.exp(-dt / 0.07) : 1); hold(looking);
    camera.rotateOnWorldAxis(UP, looking.x); camera.rotateX(looking.y);
  }

  // ---- One frame ----
  const P = new T.Vector3(), L = new T.Vector3(), D = new T.Vector3(), sunAt = new T.Vector3();
  let frames = 0, spent = 0, lastFrame = 0, prev = 0, facing = 1, beat = 0, open = 0, flare = 0;
  function render(q, { speed = 0, still = false } = {}) {
    if (disposed || !posAt) return;
    const pr = progress(q);
    const now = performance.now(), time = now / 1000, dt = prev ? (now - prev) / 1000 : 0;
    prev = now;
    // pr is the walk's progress; p is the same moment on the lighting's timeline (see LEGACY)
    const aspect = innerWidth / innerHeight, p = linear(pr, LEGACY);
    beat = p;

    // Camera: curve, portrait widening and pull-back, a little handheld sway, and the room's walls
    // (only until the camera goes out through the window)
    posAt(pr, P); L.copy(P).addScaledVector(dirAt(pr, D), 3);
    let fov = fovAt(pr);
    const wide = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(19)) / aspect));
    fov += (Math.max(fov, wide) - fov) * ramp(p, [[0.28, 0], [0.45, 1]]);
    // Wide screens: the view across is held to about 72 degrees, past which a flat picture stretches
    // whatever sits near its sides, like looking through a fishbowl. At the window it opens to about 92 degrees, as
    // the phone photo of it shows the whole window and more of the yard through it; out through the opening, about
    // 100 degrees, like the wide phone photo from this window, so the deck below and the water beyond both fit
    const half = 36 + 10 * ramp(pr, [[0.62, 0], [0.72, 1]]) + 4 * ramp(pr, [[0.88, 0], [0.955, 1]]);
    const across = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(half)) / aspect));
    fov += (Math.min(fov, across) - fov) * ramp(p, [[0.12, 0], [0.28, 1]]);
    const back = Math.max(0, 0.9 / aspect - 0.9) * ramp(p, [[0.3, 0], [0.5, 1]]) * ramp(pr, [[0.8, 1], [0.86, 0]]);
    D.subVectors(P, L).normalize();
    P.addScaledVector(D, back);
    if (!still) {
      const sway = Math.min(1, speed * 3);
      P.x += Math.sin(time * 1.3) * 0.003 * sway; P.y += Math.sin(time * 0.9 + 1) * 0.002 * sway;
      L.x += Math.sin(time * 0.7) * 0.0026 * P.distanceTo(L) * sway;
    }
    // The walk's bob: down at each footfall, with a little sway side to side, in step with the scroll
    if (pr > WALK[0] && pr < WALK[1]) {
      const w = (pr - WALK[0]) / (WALK[1] - WALK[0]), fade = Math.sin(w * Math.PI), ph = w * STEPS * Math.PI * 2;
      P.y -= (0.5 - 0.5 * Math.cos(ph)) * 0.028 * fade; P.z += Math.sin(ph / 2) * 0.012 * fade;
    }
    if (pr < 0.88) P.set(T.MathUtils.clamp(P.x, -1.85, 3.05), T.MathUtils.clamp(P.y, 0.2, 2.4), T.MathUtils.clamp(P.z, -2.35, 2.35));
    camera.position.copy(P); camera.lookAt(L);
    camera.rotateZ(ramp(pr, ROLL));
    camera.fov = fov; camera.aspect = aspect; camera.updateProjectionMatrix();
    turn(pr, dt);
    // How squarely and closely the camera faces the set, for the sound of its hum
    camera.getWorldDirection(D);
    const toSet = L.copy(SC).sub(camera.position), far = toSet.length();
    facing = Math.max(0, D.dot(toSet.divideScalar(far))) ** 2 * Math.min(1, 1.1 / (0.3 + far));

    // Screen: still at 0, then ripples, bulge and scanlines, the tube, and a little snow as the room appears
    screenU.uTime.value = time; screenU.uRippleT.value = time;
    screenU.uRipple.value = ramp(p, [[0, 0], [0.06, 0.012], [0.12, 0.004], [0.4, 0]]);
    screenU.uAberr.value = ramp(p, [[0, 0], [0.12, 0.004], [0.4, 0.004], [0.6, 0.002]]);
    screenU.uScan.value = ramp(p, [[0, 0], [0.12, 0.25], [0.28, 0.35]]);
    screenU.uBulge.value = ramp(p, [[0.12, 0], [0.28, 0.12]]);
    screenU.uGeoBulge.value = ramp(p, [[0.12, 0], [0.28, 1]]);
    screenU.uCorner.value = ramp(p, [[0.12, 0], [0.28, 0.035]]);
    screenU.uVignette.value = ramp(p, [[0.12, 0], [0.28, 0.5]]);
    screenU.uRoll.value = ramp(p, [[0.3, 0], [0.33, 1], [0.37, 0]]);
    screenU.uSnow.value = ramp(p, [[0.36, 0], [0.4, 0.15], [0.46, 0]]);
    screenU.uPower.value = ramp(p, [[0.28, 1], [0.6, 0.85]]);
    glassU.uStrength.value = ramp(p, [[0.12, 0], [0.4, 0.08], [0.6, 0.16], [0.82, 0.12]]);

    // Room light comes up as the room appears; then the sun, as the clouds let it, warms the room
    // and lays the window's panes on the floor, and the room cools again when a cloud covers it
    const light = ramp(p, [[0.12, 0], [0.28, 0.14], [0.4, 0.42], [0.6, 0.75], [0.82, 1]]);
    const room = ramp(p, [[0.4, 0], [0.6, 1]]);
    sky.update(dt, ramp(p, [[0.5, 0], [0.7, 1]]), ratio);
    const s = sky.sun;
    world.update(time, sky.wind, sky.phase, s);
    hemi.intensity = light * (0.62 + 0.15 * s) * ramp(p, [[0.55, 3.5], [0.86, 1.3]]); // the room dims a little as the window takes over
    hemi.color.copy(COOL).lerp(WARM, s);
    sun.intensity = light * (0.15 + 1.2 * s);
    fill.intensity = light * (0.55 + 0.35 * s);
    uSky.value.copy(hemi.color).multiplyScalar(light * ramp(p, [[0.55, 3.5], [0.86, 1.3]]) * GAIN.sky);
    uSun.value.copy(WARM).multiplyScalar(light * s * GAIN.sun * (1 + 1.4 * T.MathUtils.smoothstep(s, 0.5, 1)));   // a little richer in full sun
    // In sun the warm bounce off the floor turns the white walls yellow, so the baked light leans cool;
    // under cloud it is already neutral
    uCool.value.set(1 - 0.04 * s, 1, 1 + 0.2 * s);
    for (const [m, k] of glossy) m.envMapIntensity = k * light;
    car.update(time, light);
    // The lower sash goes up with the scroll; moving it redraws the shadows it throws
    open = ramp(pr, OPEN);
    uOpen.value = Math.min(1, Math.max(0, open));
    if (openWindow(open)) renderer.shadowMap.needsUpdate = true;
    glow.intensity = ramp(p, [[0, 0], [0.28, 0.6], [0.6, 0.3], [0.82, 0.2]]) * 0.02;
    grade.uniforms.uTint.value.copy(WHITE).lerp(TINT_COOL.clone().lerp(TINT_WARM, s), room);

    // Grade and bloom; both are off at 0 so the first frame matches the page
    grade.uniforms.uTime.value = time;
    grade.uniforms.uGrain.value = ramp(p, [[0, 0], [0.12, 0.015]]);
    grade.uniforms.uVignette.value = ramp(p, [[0.28, 0], [0.6, 0.25], [0.94, 0.1]]);
    grade.uniforms.uTone.value = ramp(p, [[0.12, 0], [0.4, 1]]);
    grade.uniforms.uPop.value = ramp(p, [[0.6, 0], [0.9, 1]]);
    grade.uniforms.uExposure.value = ramp(p, [[0.4, 1], [0.58, 1.15], [0.82, 1.15], [0.94, 1.25], [1, 1.6]]); // brighter once out of the TV
    grade.uniforms.uWhite.value = ramp(pr, [[0.985, 0], [0.999, 1]]);  // after the long look outside
    bloom.strength = bloomOn ? ramp(p, [[0.6, 0], [0.94, 0.12]]) : 0;
    bloom.enabled = bloom.strength > 0.001;
    sky.aim(camera, shafts, ramp(p, [[0.55, 0], [0.75, 1]]) * 0.3);
    sky.open = open;
    // The camera's own movement stirs the dust it moves through
    if (!still) sky.walk(camera.position, dt);
    // The sun in the eyes, only for a viewer who is in its path: the sun in view, and a clear line to it past the
    // window frame, the sash rails, and the clouds. It comes and goes over a few frames, never in one step
    sunAt.copy(camera.position).addScaledVector(SUNDIR, 1000);
    const sp = sunAt.clone().project(camera);
    const inView = sp.z < 1 ? 1 - T.MathUtils.smoothstep(Math.max(Math.abs(sp.x), Math.abs(sp.y)), 0.45, 1.1) : 0;
    const clear = inView && (camera.position.x < -1.97 ? 1 : sunThrough(camera.position, open));
    camera.getWorldDirection(D);
    const facingSun = Math.max(0, D.dot(SUNDIR)) ** 3;
    const straight = 1 - T.MathUtils.smoothstep(D.angleTo(SUNDIR), 0.03, 0.34);  // radians off the sun
    // any sliver past a rail or a cloud dazzles nearly as much as the whole disc
    const glare = inView * (1 - (1 - clear) ** 3) * sky.blaze * facingSun * 0.68 * ramp(p, [[0.5, 0], [0.62, 1]]);
    flare = still ? glare : flare + (glare - flare) * (1 - Math.exp(-dt / 0.12));
    grade.uniforms.uPeak.value = straight * straight;
    sky.dazzle = [Math.min(1, flare / 0.6), straight * straight];
    grade.uniforms.uFlare.value.set((sp.x + 1) / 2, (sp.y + 1) / 2, flare);
    grade.uniforms.uAspect.value = aspect;
    composer.render();

    // Slow frames step the pixel ratio down, and bloom goes first. A gap over a second is time spent in a
    // hidden tab (animation frames stop there) or a stall, not a slow frame, so it isn't counted
    if (!still && lastFrame && now - lastFrame < 1000) {
      spent += now - lastFrame; frames++;
      if (frames === 30) {
        if (spent / frames > 20 && ratio > 1) {
          ratio = ratio > 1.25 ? 1.25 : 1; bloomOn = false;
          renderer.setPixelRatio(ratio); composer.setPixelRatio(ratio); resize();
        }
        frames = 0; spent = 0;
      }
    }
    lastFrame = still ? 0 : now;
  }

  // True when the point (client px) lands on the car, which then starts or stops unless only looking
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  function pick(x, y, look = false) {
    if (disposed || !posAt) return false;
    const b = canvas.getBoundingClientRect();
    ndc.set(((x - b.left) / b.width) * 2 - 1, -((y - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return car.pick(ray, look);
  }

  // Fits the renderer to the window; the picture is redrawn by the caller
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    composer.setSize(innerWidth, innerHeight);
    bloom.setSize(innerWidth / 2, innerHeight / 2);
  }
  resize();

  // Frees every GPU resource the scene made, then the context and its canvas; a second call does nothing,
  // and loads still in flight check disposed and free what they bring
  function dispose() {
    if (disposed) return;
    disposed = true;
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        for (const k of ["map", "normalMap", "alphaMap"]) if (o.material[k]) o.material[k].dispose();
        o.material.dispose();
      }
    });
    if (tex) tex.dispose();
    env.dispose(); carEnv.dispose(); sky.dispose(); world.dispose(); car.dispose(); bakedTextures.forEach((t) => t.dispose());
    composer.passes.forEach((pass) => pass.dispose && pass.dispose());
    composer.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }

  return { compose, render, resize, dispose, pick, lookBy, glide, over: (x, y) => pick(x, y, true), get facing() { return facing; }, get wind() { return sky.wind; }, get carRunning() { return car.running; }, get beat() { return beat; }, get open() { return open; } };
}
