// src/app/public/js/white-rabbit-sky.js - The sky behind the white rabbit's window: clouds, the sun, and its light.
// Usage: const sky = createSky({ scene, win, touch }); await sky.ready; sky.update(dt, level, ratio); sky.aim(camera, shafts, amount)
//
// Imported by white-rabbit-scene.js. The sky outside is two images rendered in Blender (see the
// planning folder's blender/outside.py): a sky and a layer of volumetric cumulus, each on a plane at
// its own depth, drawn behind the lakefront (white-rabbit-world.js), so the view shifts a little as
// the camera moves; the clouds drift and wrap, and the wind gusts now and then. The sun disc
// is drawn here, brighter than an image can hold, and the cloud layer's alpha at the sun is
// read on the CPU, so sun tells the room how much of it is showing. Light shafts are a screen
// pass that smears only the brightest pixels away from the sun, so they stream from the
// window, break at the sash rails, and fade by themselves when a cloud covers it. Beams from
// the panes to the floor, and dust glinting in them, follow the sun too.
//
// A fade that falls as its input grows is written 1.0 - smoothstep(lo, hi, x): GLSL leaves smoothstep
// undefined when its first edge is the larger, so a driver may return anything there.

import * as T from "/js/vendor/three-0.187.0.rabbit.min.js";


// The viewpoint the layers were rendered from, the reference plane their rects are given on,
// and the sun as a point and radius on it (meters; these match blender/outside.py)
const VIEW = new T.Vector3(0.2, 1.1, 1.0), REF = -30;
const SUN = { z: -11.4, y: 12.4, r: 1.3 };
const FAR = REF;
const SUNWARD = new T.Vector3(REF - VIEW.x, SUN.y - VIEW.y, SUN.z - VIEW.z).normalize();   // toward the painted sun

// Each layer: its image, rect on the reference plane (z0, z1, y0, y1), and the depth of its plane, far
// past the lakefront (white-rabbit-world.js), which stands in front of them
const LAYERS = {
  sky: ["/media/white-rabbit/sky-photo.webp", [-90, 70, -3, 37], -4000],
  clouds: ["/media/white-rabbit/clouds.webp", [-70, 60, 4, 24], -3500],
};

// Sunlight comes in steeper than the painted sun sits, so its patch lands on the floor
export const LIGHT = new T.Vector3(-1.6, 1.5, -0.7).normalize();

// Clouds drift toward the right of the window, in widths of their layer a second
const DRIFT = 0.006;

// A point on the reference plane, carried out along the view to a plane at depth x
function along(x, z, y) { const k = (VIEW.x - x) / (VIEW.x - REF); return [VIEW.z + (z - VIEW.z) * k, VIEW.y + (y - VIEW.y) * k]; }

// The layers share one vertex shader; each fragment shader adds its own touch
const LAYER_VERT = /* glsl */`
  varying vec2 vUv, vQ;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vQ = w.zy;
    gl_Position = projectionMatrix * viewMatrix * w;
    gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9999999);   // the high sky lies past the camera's reach, and still shows
  }`;
// The sky, and the sun disc and halo over it, far brighter than the image so the shafts and bloom catch it
const SKY_FRAG = /* glsl */`
  uniform sampler2D uMap;
  uniform vec3 uSun;
  varying vec2 vUv, vQ;
  void main() {
    vec3 col = texture2D(uMap, vUv).rgb;
    col *= vec3(0.72, 0.82, 0.98);   // the grade lifts it again
    // A clear autumn sky deepens toward the top of the window, as in the photos from it
    col = mix(col, vec3(0.17, 0.38, 0.74), 0.75 * smoothstep(0.015, 0.22, (vQ.y - 1.3) / 4000.0));
    // Down to the horizon (the plane is 4 km out), the sky pales into the same haze the lakefront fades to
    col = mix(vec3(0.68, 0.78, 0.92), col, smoothstep(-0.01, 0.035, (vQ.y - 1.3) / 4000.0));
    float ds = length(vQ - uSun.xy);
    col += vec3(1.0, 0.86, 0.62) * exp(-ds / (uSun.z * 2.2)) * 1.1;
    col += vec3(16.0, 13.5, 9.5) * (1.0 - smoothstep(uSun.z * 0.8, uSun.z, ds));
    gl_FragColor = vec4(col, 1.0);
  }`;
// The clouds, drifting and wrapping
const CLOUD_FRAG = /* glsl */`
  uniform sampler2D uMap;
  uniform float uDrift;
  varying vec2 vUv, vQ;
  void main() {
    // The layer is drawn 3.25 times its rendered width (it tiles), and fades out at its edges
    vec4 c = texture2D(uMap, vec2(vUv.x * 3.25 + uDrift, vUv.y));
    float edge = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x)) * smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.88, 1.0, vUv.y));
    // Sunlit tops, cool shaded bellies (more cloud just above means less sun gets here), and a finer grain
    // in the texture so no cloud is one flat patch
    vec2 at = vec2(vUv.x * 3.25 + uDrift, vUv.y);
    float above = texture2D(uMap, at + vec2(0.006, 0.07)).a, grain = texture2D(uMap, at * vec2(3.7, 2.9) + 0.37).a;
    vec3 tone = mix(vec3(1.2, 1.17, 1.12), vec3(0.86, 0.91, 1.02), above * c.a) * (0.92 + 0.14 * grain);
    gl_FragColor = vec4(mix(c.rgb, vec3(1.0, 0.99, 0.97), 0.25) * tone, c.a * edge);
  }`;
// A point on the window opening, by its across (u, from the left as seen inside) and up (v) fractions
function onWindow(win, u, v) { return new T.Vector3(-1.95, win.y - win.h / 2 + v * win.h, win.z + win.w / 2 - u * win.w); }

// How far a point travels along the light before it reaches the floor
const toFloor = (p) => p.y / LIGHT.y;

// The light in the air: one solid body of it, the shape of whatever of the window lets the sun through. Each
// pixel walks its line of sight through the room and, at every step, looks back toward the sun: through the glass
// it is lit, behind a sash rail or the sill's car it is not. So the rails and the car cut their own shapes out of
// it, and its edges soften with the distance it has travelled
const BEAM_VERT = /* glsl */`
  varying vec3 vW;
  void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BEAM_FRAG = (n) => /* glsl */`
  uniform float uLevel, uTime, uOpen;
  uniform vec3 uLight, uBlockMin, uBlockMax, uLow, uHigh;
  uniform vec4 uWin;   // the opening: z from, z to, y from, y to
  varying vec3 vW;
  // True when the way back toward the sun from here crosses the box: this point is in its shadow
  float blocked(vec3 p) {
    vec3 t0 = (uBlockMin - p) / uLight, t1 = (uBlockMax - p) / uLight;
    vec3 lo = min(t0, t1), hi = max(t0, t1);
    float a = max(max(lo.x, lo.y), lo.z), b = min(min(hi.x, hi.y), hi.z);
    return step(max(a, 0.0), b);
  }
  float band(float x, float a, float b, float soft) { return smoothstep(a - soft, a + soft, x) * (1.0 - smoothstep(b - soft, b + soft, x)); }
  float lit(vec3 p) {
    float t = (-1.95 - p.x) / uLight.x;
    if (t <= 0.0) return 0.0;
    // straight back to the window: the same bounds as the sun's patch on the floor
    vec2 q = p.zy + uLight.zy * t;
    float soft = 0.008 + 0.022 * t;
    float open = band(q.x, uWin.x, uWin.y, soft) * band(q.y, uWin.z, uWin.w, soft);
    if (open <= 0.0) return 0.0;
    // the sashes' rails, as sunThrough() in the scene has them; the lower sash rides up by uOpen
    float meet = (uWin.z + uWin.w) * 0.5 + 0.018, up = uOpen * (meet - (uWin.z + 0.028) - 0.07);
    float rails = max(max(band(q.y, meet - 0.03, meet, soft), band(q.y, meet - 0.05 + up, meet + up, soft)), band(q.y, uWin.z + 0.028 + up, uWin.z + 0.103 + up, soft));
    return open * (1.0 - 0.85 * rails) * (1.0 - 0.9 * blocked(p)) * (1.0 - 0.5 * smoothstep(0.3, 3.2, t));
  }
  void main() {
    vec3 ray = normalize(vW - cameraPosition);
    vec3 t0 = (uLow - cameraPosition) / ray, t1 = (uHigh - cameraPosition) / ray;
    vec3 lo = min(t0, t1), hi = max(t0, t1);
    float from = max(max(max(lo.x, lo.y), lo.z), 0.0), to = min(min(hi.x, hi.y), hi.z);
    if (to <= from) discard;
    float ds = (to - from) / ${n}.0, jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    float sum = 0.0;
    for (int i = 0; i < ${n}; i++) {
      vec3 p = cameraPosition + ray * (from + ds * (float(i) + jitter));
      // thicker near the glass, thinning as it nears the floor; the air in it is never quite even
      float air = 0.9 + 0.1 * sin(p.x * 4.0 + uTime * 0.21) * sin(p.z * 5.0 - uTime * 0.17 + p.y * 3.0);
      sum += lit(p) * air * smoothstep(0.02, 0.3, p.x + 1.95) * (0.25 + 0.75 * smoothstep(0.0, 1.7, p.y));
    }
    // thin air barely shows, so the body of the light keeps its shape; seen head on it softens
    float a = pow(1.0 - exp(-sum * ds * 1.4), 1.8) * mix(1.0, 0.55, smoothstep(0.6, 0.97, dot(ray, uLight)));
    gl_FragColor = vec4(vec3(1.0, 0.8, 0.52) * a * uLevel, 1.0);
  }`;

function beams(win, touch) {
  const low = new T.Vector3(-1.93, 0.005, -0.3), high = new T.Vector3(0.7, win.y + win.h / 2 + 0.05, 2.7);
  const size = high.clone().sub(low), geo = new T.BoxGeometry(size.x, size.y, size.z);
  geo.translate((low.x + high.x) / 2, (low.y + high.y) / 2, (low.z + high.z) / 2);
  const mesh = new T.Mesh(geo, new T.ShaderMaterial({
    uniforms: { uLevel: { value: 0 }, uTime: { value: 0 }, uOpen: { value: 0 }, uLight: { value: LIGHT.clone() }, uLow: { value: low }, uHigh: { value: high },
      uWin: { value: new T.Vector4(win.z - win.w / 2 + 0.03, win.z + win.w / 2 - 0.03, win.y - win.h / 2, win.y + win.h / 2) },
      uBlockMin: { value: new T.Vector3(99, 99, 99) }, uBlockMax: { value: new T.Vector3(99, 99, 99) } },
    vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG(touch ? 12 : 24),
    transparent: true, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, side: T.BackSide,
  }));
  return mesh;
}

// Dust: motes through the room, seen mostly where they cross the sunbeams. Each point is lit only if the
// way back toward the sun from it passes through the window opening, and glints more when the light comes
// toward the viewer. Motes drift together in slow eddies of the room's air (nearby motes share a phase),
// each with a little wander of its own; the wind through the open sash stirs them, hardest near the
// window and later and softer across the room. Close ones are bigger, softer, and sparkle more; a share
// are tiny fibres, straight or bent, that turn as they float
const DUST_VERT = /* glsl */`
  uniform float uLevel, uTime, uSize, uGust, uGustLate, uOpen, uGlare, uBlaze;
  uniform vec3 uSunDir;
  uniform vec3 uLight;
  uniform vec4 uPuffAt[PUFFS];   // where the viewer passed, and how long ago
  uniform vec3 uPuffBy[PUFFS];   // and how far they moved there
  attribute vec4 aSeed;
  attribute float aExtra;
  varying vec3 vTint;
  varying float vA, vShape, vTurn, vSoft, vFlip, vFlash;
  void main() {
    vec3 home = position, s = aSeed.xyz;
    // The room's slow eddies, shared by neighbours, and each mote's own wander
    vec3 p = home + vec3(sin(uTime * 0.07 + home.z * 1.3 + home.y * 0.6), sin(uTime * 0.05 + home.x * 0.9) * 0.5, cos(uTime * 0.06 + home.x * 1.1 - home.y * 0.4)) * 0.16;
    p += vec3(sin(uTime * 0.31 + s.x * 40.0), sin(uTime * 0.23 + s.y * 40.0), sin(uTime * 0.27 + s.z * 40.0)) * 0.012;
    // The wind: in through the window (+x), gusty and erratic near it, arriving later and gentler farther in
    float near = (1.0 - smoothstep(0.2, 2.4, distance(home, vec3(-1.95, 1.4, 0.6))));
    float g = mix(uGustLate, uGust, near) * (0.25 + 0.75 * uOpen);
    p += vec3(0.22 * near + 0.08, sin(uTime * 1.1 + s.x * 30.0) * 0.05, sin(uTime * 1.4 + s.z * 30.0) * 0.08 * near) * g;
    // Moving through the room drags its air: each stretch of the viewer's path pushes the motes beside it along
    // and aside, then rolls them round in the wake, and lets them settle. It works the same going back
    vec3 wake = vec3(0.0);
    for (int i = 0; i < PUFFS; i++) {
      float far = length(uPuffBy[i]), age = uPuffAt[i].w;
      if (far < 1e-4) continue;
      vec3 d = p - uPuffAt[i].xyz;
      float f = 1.0 - smoothstep(0.2, 1.5, length(d));
      if (f <= 0.0) continue;
      vec3 dir = uPuffBy[i] / far, side = d - dir * dot(d, dir);
      side = normalize(side + (s - 0.5) * 0.3 + 1e-4);
      float env = (1.0 - exp(-age / 0.18)) * exp(-age / 1.7) * (1.0 - smoothstep(2.4, 3.2, age));
      float roll = (1.0 - exp(-age / 0.9)) * (3.5 + 2.0 * s.x);
      wake += (dir * (0.55 + 0.45 * cos(roll)) + side * sin(roll) * 0.6 + cross(dir, side) * sin(roll * 0.8 + s.y * 6.28) * 0.3) * far * f * env * 1.6;
    }
    wake *= min(1.0, 0.3 / max(length(wake), 1e-4));   // never a gale
    p += wake;
    float stirred = min(1.0, length(wake) * 7.0);
    vec4 w = modelMatrix * vec4(p, 1.0);
    // In a beam? Trace toward the sun to the window wall and check the opening
    float t = (-1.95 - w.x) / min(uLight.x, -1e-3);
    vec3 hit = w.xyz + uLight * max(t, 0.0);
    float lit = step(0.0, t) * (1.0 - smoothstep(0.55, 0.62, abs(hit.z - 0.6))) * (1.0 - smoothstep(0.6, 0.68, abs(hit.y - 1.45)));
    vec3 view = normalize(w.xyz - cameraPosition);
    float toward = pow(max(dot(view, uLight), 0.0), 2.0);
    vec4 mv = viewMatrix * w;
    float depth = -mv.z;
    float glint = pow(0.5 + 0.5 * sin(uTime * (0.6 + s.z * 2.2) + s.x * 40.0), 8.0);
    float close = (1.0 - smoothstep(0.25, 0.9, depth));
    vA = uLevel * (0.04 + lit * (0.45 + 1.7 * toward)) * (0.35 + 0.65 * glint * (1.5 + 2.0 * close));
    // Looking toward the sun, the whole room's dust lights up, most around the line to it, near motes most of all;
    // the extra motes are only ever seen this way. A few throw a little color
    float ahead = pow(max(dot(view, uSunDir), 0.0), 3.0);
    float blaze = uGlare * uBlaze * (0.25 + 0.75 * ahead) * (0.4 + 0.6 * glint + 0.35 * close) * smoothstep(0.12, 0.45, depth);
    vA = vA * (1.0 - min(aExtra, 1.0)) + uLevel * blaze * (0.16 + 0.55 * s.z * s.z) * (1.0 - step(1.5, aExtra));
    // Depth reads in the light as well as in the size: far motes a touch fainter but still there, near ones clearer
    float nearness = 1.0 - smoothstep(0.35, 3.2, depth);
    vA *= mix(0.75, 1.3, nearness);
    // The few right by the viewer: seen one by one, turning over and catching the light as they do
    float mine = step(1.5, aExtra);
    float turn = uTime * (0.7 + 1.8 * s.z) + s.x * 40.0;
    vFlash = mine * pow(max(0.0, sin(turn * 1.7)), 10.0);
    vA += mine * uLevel * (0.09 + 0.16 * lit + 0.22 * uGlare * uBlaze) * (0.7 + 1.9 * vFlash) * (0.55 + 0.45 * nearness) * smoothstep(0.18, 0.4, depth);
    vA *= 1.0 + 0.5 * stirred;   // turned over by the stir, they catch the light
    vTint = mix(vec3(1.0, 0.86, 0.58), 0.55 + 0.75 * (0.5 + 0.5 * cos(6.2832 * (s.x * 3.0 + vec3(0.0, 0.33, 0.67)))), step(0.82, s.z) * 0.7);
    vShape = mine > 0.5 ? 4.0 : aExtra > 0.5 ? step(0.65, aSeed.w) : floor(aSeed.w * 4.0); vTurn = s.y * 6.28 + uTime * (s.x - 0.5) * (0.6 + 2.4 * mine) + stirred * (s.z - 0.5) * 5.0;
    vFlip = 1.0 + 1.6 * abs(cos(turn));
    vSoft = (1.0 - mine) * max(close, aExtra * (1.0 - smoothstep(0.5, 1.8, depth)));
    float size = uSize * (0.5 + s.y) * (vShape > 1.5 && vShape < 3.5 ? 1.6 : 1.0) * (1.0 + 1.1 * nearness * nearness + mine * 0.6) / depth;
    gl_PointSize = min(size * (1.0 + 0.3 * uGlare * min(aExtra, 1.0)), uSize * (3.0 + 2.5 * mine));
    gl_Position = projectionMatrix * mv;
  }`;
const DUST_FRAG = /* glsl */`
  varying float vA, vShape, vTurn, vSoft, vFlip, vFlash;
  varying vec3 vTint;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    c = mat2(cos(vTurn), -sin(vTurn), sin(vTurn), cos(vTurn)) * c;
    float a;
    if (vShape > 3.5) {                                        // a near flake, rolling over, with a fine sparkle as it catches
      float body = 1.0 - smoothstep(0.1, 0.42, length(c * vec2(1.0, vFlip)));
      float star = exp(-abs(c.x) * 38.0 - abs(c.y) * 7.0) + exp(-abs(c.y) * 38.0 - abs(c.x) * 7.0);
      a = body * 0.85 + star * vFlash * 0.7 + exp(-dot(c, c) * 14.0) * 0.18;
    }
    else if (vShape < 0.5) a = exp(-dot(c, c) * 40.0);                                                   // a speck
    else if (vShape < 1.5) a = (1.0 - smoothstep(0.1, 0.5, length(c * vec2(1.0, 1.3)))) * 0.8;              // a soft flake
    else if (vShape < 2.5) a = (1.0 - smoothstep(0.0, 0.06, abs(c.y))) * (1.0 - smoothstep(0.3, 0.42, abs(c.x)));    // a straight fibre
    else { float bend = c.y - 0.6 * c.x * c.x; a = (1.0 - smoothstep(0.0, 0.05, abs(bend))) * (1.0 - smoothstep(0.28, 0.4, abs(c.x))); } // a bent one
    a = mix(a, (1.0 - smoothstep(0.0, 0.5, length(c))) * 0.5, vSoft * 0.6);                                 // close ones blur
    gl_FragColor = vec4(vTint * a * vA * 2.0, 1.0);
  }`;

const PUFFS = 14;   // stretches of the path still moving the air, a quarter second each

// Motes: half strung along the beams from the window toward the floor, half anywhere in the room
function dust(win, count, extra, mine) {
  const pos = [], seed = [], more = [];
  // The air between where the viewer sits and the window, close by
  const eye = new T.Vector3(0.92, 0.56, 1.6), toward = new T.Vector3(-3.1, 0.95, -0.95).normalize();
  for (let i = 0; i < count + extra + mine; i++) {
    more.push(i < count ? 0 : i < count + extra ? 1 : 2);
    let a;
    if (i >= count + extra) {
      const d = 0.4 + Math.random() * 1.3;
      a = eye.clone().addScaledVector(toward, d);
      a.x += (Math.random() - 0.5) * 0.6 * d; a.y = Math.max(0.08, a.y + (Math.random() - 0.5) * 1.2 * d); a.z += (Math.random() - 0.5) * 1.1 * d;
    } else if (i % 2) {
      a = onWindow(win, 0.05 + Math.random() * 0.9, 0.05 + Math.random() * 0.9);
      a.addScaledVector(LIGHT, -toFloor(a) * (0.05 + Math.random() * 0.85));
    } else a = new T.Vector3(-1.9 + Math.random() * 3.8, 0.15 + Math.random() * 2.3, -2.3 + Math.random() * 4.6);
    pos.push(a.x, a.y, a.z); seed.push(Math.random(), Math.random(), Math.random(), Math.random() < 0.7 ? Math.random() * 0.5 : 0.5 + Math.random() * 0.5);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aSeed", new T.Float32BufferAttribute(seed, 4));
  geo.setAttribute("aExtra", new T.Float32BufferAttribute(more, 1));
  const mat = new T.ShaderMaterial({
    uniforms: { uLevel: { value: 0 }, uTime: { value: 0 }, uSize: { value: 4 }, uLight: { value: LIGHT }, uGust: { value: 0 }, uGustLate: { value: 0 }, uOpen: { value: 0 }, uGlare: { value: 0 }, uBlaze: { value: 1 }, uSunDir: { value: SUNWARD },
      uPuffAt: { value: Array.from({ length: PUFFS }, () => new T.Vector4()) }, uPuffBy: { value: Array.from({ length: PUFFS }, () => new T.Vector3()) } },
    defines: { PUFFS }, vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, transparent: true, blending: T.AdditiveBlending, depthWrite: false,
  });
  const points = new T.Points(geo, mat);
  points.frustumCulled = false;
  return points;
}


// Shafts: march from each pixel toward the sun, adding up only what is brighter than the room
const SHAFT_FRAG = (n) => /* glsl */`
  uniform sampler2D tDiffuse;
  uniform vec2 uSun;
  uniform float uAmount;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec4 base = texture2D(tDiffuse, vUv);
    vec2 d = (vUv - uSun) * (0.85 / ${n}.0);
    vec2 uv = vUv - d * hash(vUv * 913.0);
    vec3 sum = vec3(0.0);
    float w = 1.0;
    for (int i = 0; i < ${n}; i++) {
      uv -= d;
      vec3 c = texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).rgb;
      sum += min(c, vec3(3.0)) * min(max(dot(c, vec3(0.3, 0.5, 0.2)) - 1.2, 0.0), 1.0) * w;
      w *= 0.97;
    }
    // Light falls into the room, so shafts below the sun count more than those climbing the wall
    float down = 0.35 + 0.65 * (1.0 - smoothstep(-0.4, 0.2, normalize(vUv - uSun + 1e-5).y));
    gl_FragColor = vec4(base.rgb + sum * vec3(1.0, 0.8, 0.52) * (uAmount * down / ${n}.0), base.a);
  }`;

/** A postprocessing pass for light shafts; fewer samples on phones */
export function createShafts({ touch }) {
  const pass = new T.ShaderPass({
    uniforms: { tDiffuse: { value: null }, uSun: { value: new T.Vector2(0.5, 0.5) }, uAmount: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: SHAFT_FRAG(touch ? 16 : 24),
  });
  pass.enabled = false;
  return pass;
}


/**
 * Puts the outside layers behind the window `win`; ready resolves once their images are in.
 * update(dt, level) drifts the clouds, blows the wind, and lights the floor; sun is 0 (hidden) to 1 (out), and wind is the gust level (0 to 1) the trees and the sound share
 */
export function createSky({ scene, win, touch }) {
  const loader = new T.TextureLoader(), textures = [], uniforms = {};
  let cover = null; // the cloud layer's alpha, small, for measuring the sun
  let headOn = 0; // how squarely the eye is on the sun
  let gone = false; // set by dispose; an image that lands later is freed, not kept

  // One plane per layer, sized to its rect carried out to its depth; drawn back to front
  const loads = Object.entries(LAYERS).map(([name, [url, [z0, z1, y0, y1], x]], order) => {
    const [za, ya] = along(x, z0, y0), [zb, yb] = along(x, z1, y1);
    const u = { uMap: { value: null }, uSun: { value: new T.Vector3() }, uDrift: { value: 0 }, uTime: { value: 0 }, uGust: { value: 0 }, uPhase: { value: 0 } };
    uniforms[name] = u;
    if (name === "sky") { const [sz, sy] = along(x, SUN.z, SUN.y), [rz] = along(x, SUN.z + SUN.r, SUN.y); u.uSun.value.set(sz, sy, rz - sz); }
    // The sky runs on far above its image (whose top row is stretched there), so looking up never finds its edge
    const over = name === "sky" ? 3 * (yb - ya) : 0, shape = new T.PlaneGeometry(zb - za, yb - ya + over);
    for (let i = 0; i < shape.attributes.uv.count; i++) shape.attributes.uv.setY(i, (shape.attributes.position.getY(i) + (yb - ya + over) / 2) / (yb - ya));
    const mesh = new T.Mesh(shape, new T.ShaderMaterial({
      uniforms: u, vertexShader: LAYER_VERT, fragmentShader: name === "sky" ? SKY_FRAG : CLOUD_FRAG,
      transparent: name === "clouds", depthWrite: false,   // drawn first, in order: depth this far out is too coarse to sort them
    }));
    mesh.rotation.y = Math.PI / 2;
    mesh.position.set(x, (ya + yb + over) / 2, (za + zb) / 2);
    mesh.renderOrder = order - 10;
    scene.add(mesh);
    return new Promise((done) => loader.load(url, (tex) => {
      if (gone) { tex.dispose(); done(); return; }
      tex.colorSpace = T.SRGBColorSpace;
      if (name === "clouds") {
        tex.wrapS = T.RepeatWrapping;
        const c = document.createElement("canvas"); c.width = 256; c.height = 128;
        const g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(tex.image, 0, 0, 256, 128);
        const d = g.getImageData(0, 0, 256, 128).data;
        cover = { d, rect: [za, zb, ya, yb] };
      }
      u.uMap.value = tex; textures.push(tex); done();
    }, undefined, () => done()));
  });
  const ready = Promise.all(loads);
  // Past the layers' edges, at the steepest views up through the glass, the sky stays blue
  scene.background = new T.Color(0.2, 0.36, 0.72);
  const beam = beams(win, touch), motes = dust(win, touch ? 700 : 1600, touch ? 1800 : 3500, touch ? 70 : 120);
  scene.add(beam, motes);

  // How much cloud covers a point on the reference plane, from the cloud layer's alpha as it has drifted
  function cloudAt(z, y) {
    if (!cover) return 0;
    const [za, zb, ya, yb] = cover.rect, [cz, cy] = along(LAYERS.clouds[2], z, y);
    const u = (((zb - cz) / (zb - za)) * 3.25 + uniforms.clouds.uDrift.value) % 1, v = (cy - ya) / (yb - ya);
    if (v < 0 || v > 1) return 0;
    // blended between the four nearest texels, so a drifting cloud changes the light smoothly, never in steps
    const x = (((u + 1) % 1) * 256) % 256, y2 = Math.min(127, Math.max(0, (1 - v) * 127));
    const x0 = Math.floor(x), y0 = Math.floor(y2), fx = x - x0, fy = y2 - y0;
    const at = (i, j) => cover.d[(Math.min(127, j) * 256 + (i % 256)) * 4 + 3] / 255;
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  }

  // The wind: a gust every so often, rising, holding, and dying away; its level drives the trees and swings outside
  // and the rustle in the sound
  let gust = { start: 4 + Math.random() * 6, rise: 2, hold: 1, fall: 2.5 }, wind = 0, phase = 0;
  function blow(t) {
    const g = gust, x = t - g.start;
    if (x > g.rise + g.hold + g.fall) gust = { start: t + 6 + Math.random() * 14, rise: 1 + Math.random() * 2, hold: Math.random() * 1.5, fall: 1.5 + Math.random() * 2 };
    if (x < 0) return 0;
    if (x < g.rise) return Math.sin((x / g.rise) * Math.PI / 2) ** 2;
    if (x < g.rise + g.hold) return 1;
    return Math.max(0, 1 - (x - g.rise - g.hold) / g.fall) ** 2;
  }

  // Drifts the clouds and sways the leaves on their own clock, measures the sun through the clouds,
  // and lights the floor to match
  let time = 0, sun = 1, blaze = 1, open = 0;
  function update(dt, level = 0, ratio = 1) {
    const step = Math.min(dt, 0.1);
    time += step;
    wind = blow(time);
    phase += step * (1 + 1.3 * wind);
    uniforms.clouds.uDrift.value = (time * DRIFT) % 1;
    let seen = 0;
    const was = [sun, blaze];
    for (const [oz, oy] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) seen += 1 - 0.9 * cloudAt(SUN.z + oz * SUN.r, SUN.y + oy * SUN.r);
    sun = seen / 5;
    // What the eye gets: the disc is far brighter than the cloud in front of it, so any sliver that shows, even
    // through thin cloud, already dazzles. 1 centre point and two rings out to the disc's edge
    let bare = 1 - T.MathUtils.smoothstep(cloudAt(SUN.z, SUN.y), 0.75, 0.97);
    for (let i = 0; i < 16; i++) {
      const a = (i % 8) * Math.PI / 4, r = SUN.r * (i < 8 ? 0.5 : 0.95);
      bare += 1 - T.MathUtils.smoothstep(cloudAt(SUN.z + Math.cos(a) * r, SUN.y + Math.sin(a) * r), 0.75, 0.97);
    }
    blaze = 1 - Math.exp(-9 * bare / 17);
    // eased, so neither the room's light nor the glare ever jumps (the first reading is taken as it is)
    if (dt > 0) { const k = 1 - Math.exp(-step / 0.5); sun = was[0] + (sun - was[0]) * k; blaze = was[1] + (blaze - was[1]) * k; }
    beam.material.uniforms.uLevel.value = level * sun * 0.3 * (1 - 0.75 * headOn);   // faint by itself: the dust is what shows it   // head on, rays melt into soft light
    beam.material.uniforms.uTime.value = time; beam.material.uniforms.uOpen.value = Math.min(1, Math.max(0, open));
    const m = motes.material.uniforms;
    m.uLevel.value = level * 0.5 * (sun + blaze); m.uBlaze.value = blaze; m.uTime.value = time; m.uSize.value = 7 * ratio;
    // The gust as it reaches the far side of the room, about a second and a half late
    late.push([time, wind]); while (late.length > 2 && late[1][0] < time - 1.5) late.shift();
    m.uGust.value = wind; m.uGustLate.value = late[0][1] * 0.7; m.uOpen.value = open;
  }
  const late = [];
  update(0);

  // Points the shafts at the sun on screen; none while it is behind the camera
  const at = new T.Vector3();
  function aim(camera, shafts, amount) {
    at.set(FAR, SUN.y, SUN.z).project(camera);
    shafts.uniforms.uSun.value.set((at.x + 1) / 2, (at.y + 1) / 2);
    shafts.uniforms.uAmount.value = at.z < 1 ? amount : 0;
    shafts.enabled = shafts.uniforms.uAmount.value > 0.001;
  }

  // Something standing in the window's light, as a world box [min, max]: the beams behind it go dark
  function block(min, max) { beam.material.uniforms.uBlockMin.value.copy(min); beam.material.uniforms.uBlockMax.value.copy(max); }

  // The viewer's own movement, one frame of it: kept as the last few stretches of path, which the dust reads
  const last = new T.Vector3(), moved = new T.Vector3();
  let puff = 0, since = 1, begun = false;
  function walk(at, dt) {
    const u = motes.material.uniforms, step = Math.min(dt, 0.1);
    moved.subVectors(at, last); last.copy(at);
    for (const p of u.uPuffAt.value) p.w += step;
    since += step;
    // a first frame or a jump is not a walk, and a drift too slow to feel stirs nothing
    if (!begun || !(dt > 0) || moved.length() > 0.6 || moved.length() < 0.04 * step) { begun = true; return; }
    if (since > 0.25) {
      puff = (puff + 1) % PUFFS; since = 0;
      u.uPuffAt.value[puff].set(at.x, at.y, at.z, 0); u.uPuffBy.value[puff].set(0, 0, 0);
    }
    u.uPuffBy.value[puff].add(moved).clampLength(0, 0.3);
  }

  // Frees the layers' images; the meshes go with the scene
  function dispose() { gone = true; textures.forEach((t) => t.dispose()); }

  return { update, aim, block, dispose, ready, get sun() { return sun; }, get blaze() { return blaze; }, set dazzle([glare, on]) { headOn = on; motes.material.uniforms.uGlare.value = glare; }, get wind() { return wind; }, get phase() { return phase; }, set open(v) { open = v; }, walk };
}
