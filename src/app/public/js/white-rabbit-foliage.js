// src/app/public/js/white-rabbit-foliage.js - The yard's trees and plants, built of real leaves.
// Usage: const leaves = createFoliage({ rnd, uniforms, shaderMat, far }); leaves.tree(x, y, z, h, w, kind);
// leaves.plant(kind, x, y, z, w, h); const mesh = leaves.mesh(); leaves.wood(); leaves.shade()
//
// Imported by white-rabbit-world.js. Every leaf on screen is part of a sprig: a small cupped card from one atlas
// of scanned leaves (blender/leaf_atlas.py, Poly Haven, CC0), set in a clump of a crown or a bush and facing its
// own way. All of them are one instanced mesh: lit by the sun and the sky by where they sit in their clump, darker
// deep inside it, glowing when the sun is behind them, and stirred by the wind.

import * as T from "/js/vendor/three-0.187.0.rabbit.min.js";

// Atlas cells, four across and two down
const OVAL = 0, SERRATED = 1, NARROW = 2, GLOSSY = 3, BLOOM = 5, LEAF = 6, SPARSE = 7;

// Autumn crowns, as in the photos: turning orange, gold, red, russet, and a few still green
const CROWNS = [["#b4581a", "#c2741c", "#923a10"], ["#b88420", "#a06c18", "#a89030"], ["#86181c", "#9a2c1e", "#621018"], ["#7a461e", "#8e5622", "#5e3018"], ["#66721f", "#857620", "#4a5c22"]];

// Each yard plant: its sprig, leaf colors (tints of the scan), blossom colors, and how its mass is shaped
const PLANTS = {
  bush: { cell: GLOSSY, leaf: ["#c8e0b0", "#a8c890"] }, mint: { cell: SERRATED, leaf: ["#8fb070", "#769c5c"] },
  mintLow: { cell: SERRATED, leaf: ["#88a86a", "#6f9456"] }, flowersA: { cell: BLOOM, leaf: ["#a0c080"], bloom: ["#f08a1c", "#f5c21c", "#e0621c"] },
  flowersB: { cell: BLOOM, leaf: ["#90b478"], bloom: ["#e070b8", "#f0f0f4", "#c858c0", "#f5c21c"] }, rose: { cell: BLOOM, leaf: ["#5e7a48"], bloom: ["#c02440", "#d8486a"] },
  pinkrose: { cell: BLOOM, leaf: ["#6c8a54"], bloom: ["#f08cb0", "#e86a98"] }, daylily: { cell: NARROW, leaf: ["#a0d870", "#80c060"], upright: true },
  andromeda: { cell: OVAL, leaf: ["#8ca878", "#758f62"] }, andromedaXL: { cell: OVAL, leaf: ["#86a272", "#6c885a"] },
  branchy: { cell: SPARSE, leaf: ["#a8c088", "#8ea870"], stems: true }, crepe: { cell: OVAL, leaf: ["#e0c080", "#f09058"], bloom: ["#c8506a"], stems: true },
  pear: { cell: GLOSSY, leaf: ["#e0d070", "#c8a850", "#b8c870"], stems: true },
};

const VERT = /* glsl */`
  attribute vec3 aPos, aU, aV, aN, aTint, aBloom;
  attribute vec4 aMisc;   // atlas cell, depth in its clump (1 at the skin), a random, how far the wind moves it
  uniform float uPhase, uWind;
  varying vec2 vUv;
  varying vec3 vW, vN, vTint, vBloom;
  varying float vAo, vSeed;
  varying vec3 vSide, vUp;
  void main() {
    float s = aMisc.z * 6.283, t = uPhase, g = uWind;
    // The whole clump leans with the gusts; each sprig's tip also flutters on its own
    vec3 sway = vec3((0.012 + 0.07 * g) * sin(t * 0.8 + aPos.x * 0.5 + aPos.z * 0.3) + 0.05 * g * g, 0.0, (0.008 + 0.05 * g) * sin(t * 1.1 + aPos.z * 0.7 + 1.3)) * aMisc.w;
    float flutter = (position.y + 0.5) * (0.05 + 0.12 * g) * sin(t * (4.0 + 3.0 * aMisc.z) + s);
    vec3 face = cross(aU, aV);
    vec3 w = aPos + sway + aU * position.x + aV * position.y + face * (position.z / max(length(aU), 1e-4)) + normalize(face) * flutter * length(aU) * 0.5;
    float cell = aMisc.x;
    vUv = (vec2(mod(cell, 4.0), 1.0 - floor(cell / 4.0)) + position.xy + 0.5) / vec2(4.0, 2.0);
    vW = w; vN = aN; vTint = aTint; vBloom = aBloom; vAo = aMisc.y;
    vSeed = aMisc.z; vSide = normalize(aU); vUp = normalize(aV);
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }`;

const FRAG = /* glsl */`
  uniform sampler2D uMap, uShadeMap;
  uniform vec3 uSunDir, uHaze;
  uniform float uSun;
  varying vec2 vUv;
  varying vec3 vW, vN, vTint, vBloom;
  varying float vAo, vSeed;
  varying vec3 vSide, vUp;
  void main() {
    vec4 c = texture2D(uMap, vUv);
    // Far off, the small mips thin the leaves away; put their cover back
    vec2 d = fwidth(vUv * vec2(1024.0, 512.0));
    float a = c.a * (1.0 + 0.25 * max(0.0, log2(max(d.x, d.y))));
    a = clamp((a - 0.45) / max(fwidth(a) * 1.7, 0.22) + 0.5, 0.0, 1.0);
    if (a < 0.05) discard;
    // Blossoms (the pale parts) take the plant's flower color, leaves its leaf color
    float petal = vBloom.r < 0.0 ? 0.0 : smoothstep(0.35, 0.55, min(c.r, c.g));
    float lum = dot(c.rgb, vec3(0.3, 0.6, 0.1));
    vec3 leaf = vTint.r < 0.0 ? -vTint * (lum * 6.0 + 0.06) : c.rgb * vTint * 1.6;   // an autumn leaf is all new color
    // No two sprigs quite one color: some turned yellower, some duller, the veins and edges picked out
    leaf *= mix(vec3(0.84, 0.92, 1.04), vec3(1.2, 1.06, 0.78), fract(vSeed * 7.31)) * (0.55 + 0.45 * smoothstep(0.02, 0.3, lum) + 0.5 * smoothstep(0.2, 0.45, lum));
    vec3 base = mix(leaf, vBloom * (0.5 + 0.7 * lum), petal);
    // Each leaf cups its own way: the sprig's picture, taken as a height, bends the light across it
    vec2 bump = vec2(dFdx(lum), dFdy(lum)) * 3.0;
    vec3 view = normalize(vW - cameraPosition);
    vec3 n = normalize(vN + vSide * ((vUv.x * 4.0 - floor(vUv.x * 4.0) - 0.5) * 0.9 - bump.x) + vUp * ((fract(vUv.y * 2.0) - 0.5) * 0.9 - bump.y));
    float wrap = clamp(dot(n, uSunDir) * 0.65 + 0.35, 0.0, 1.0);
    float ao = 0.18 + 0.87 * vAo * vAo;   // deep inside a crown it is dim
    vec3 sky = mix(vec3(0.2, 0.19, 0.14), vec3(0.5, 0.6, 0.78), n.y * 0.5 + 0.5);
    vec3 sun = vec3(1.55, 1.3, 1.0) * (0.25 + 0.75 * uSun);
    // A crown shades itself: looked up a little toward the sun, so a sprig is not dimmed by its own card
    float open = sunlit(vW + uSunDir * 0.3);
    sun *= 0.3 + 0.9 * open;
    sky *= 0.9;
    float behind = pow(max(dot(view, uSunDir), 0.0), 3.0);
    vec3 col = base * (sky * ao + sun * wrap * wrap * mix(ao, 1.0, 0.25));
    col += base * base * vec3(4.2, 3.6, 1.4) * sun * (0.08 + 1.1 * behind) * ao * (1.0 - petal);   // the light through the leaf
    // The waxy skin glints where it catches the sun
    float glint = pow(max(dot(reflect(view, n), uSunDir), 0.0), 14.0);
    col += sun * glint * 0.11 * ao * (1.0 - petal);
    float dist = distance(vW, cameraPosition);
    gl_FragColor = vec4(mix(col, uHaze, 1.0 - exp(-dist / 900.0)), a);
  }`;

// A sprig's card: a square cupped at its middle
function card() {
  const g = new T.InstancedBufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute([-0.5, -0.5, 0.1, 0.5, -0.5, -0.05, 0.5, 0.5, 0.1, -0.5, 0.5, -0.05], 3));   // two halves, folded on the diagonal
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

export function createFoliage({ rnd, uniforms, shaderMat, shadow, far, touch }) {
  const data = { aPos: [], aU: [], aV: [], aN: [], aTint: [], aBloom: [], aMisc: [] };
  const wood = [], shadows = [];
  const color = new T.Color(), dir = new T.Vector3(), u = new T.Vector3(), v = new T.Vector3(), up = new T.Vector3(0, 1, 0), tmp = new T.Vector3();
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const onBall = () => { const y = rnd() * 2 - 1, a = rnd() * 6.283, r = Math.sqrt(1 - y * y); return dir.set(Math.cos(a) * r, y, Math.sin(a) * r); };

  // One sprig at p, size s, facing about n (also its shading normal)
  function sprig(px, py, pz, s, n, cell, tint, bloom, depth, move, upright) {
    tmp.copy(n).multiplyScalar(0.8).add(onBall()).normalize();   // the card's own facing: out, and every which way
    if (upright) tmp.y *= 0.15;
    u.crossVectors(up, tmp); if (u.lengthSq() < 0.01) u.set(1, 0, 0);
    u.normalize(); v.crossVectors(tmp.normalize(), u).normalize();
    const turn = upright ? (rnd() - 0.5) * 0.5 : rnd() * 6.283, c = Math.cos(turn), si = Math.sin(turn);
    const ux = u.x * c + v.x * si, uy = u.y * c + v.y * si, uz = u.z * c + v.z * si;
    const vx = v.x * c - u.x * si, vy = v.y * c - u.y * si, vz = v.z * c - u.z * si;
    data.aPos.push(px, py, pz); data.aU.push(ux * s, uy * s, uz * s); data.aV.push(vx * s, vy * s, vz * s);
    data.aN.push(n.x, n.y, n.z); data.aTint.push(...tint); data.aBloom.push(...bloom);
    data.aMisc.push(cell, depth, rnd(), move);
  }

  const rgb = (hex, shade, sign = 1) => { color.set(hex); return [color.r * shade * sign, color.g * shade * sign, color.b * shade * sign]; };
  const NONE = [-1, -1, -1], normal = new T.Vector3();

  // A mass of leaves: clumps inside an ellipsoid, each a ball of sprigs
  function mass(cx, cy, cz, rx, ry, clumps, each, size, look, move) {
    for (let k = 0; k < clumps; k++) {
      onBall(); const f = 0.15 + 0.85 * Math.sqrt(rnd());
      const kx = cx + dir.x * rx * f, ky = cy + dir.y * ry * f, kz = cz + dir.z * rx * f;
      const out = f * (0.75 + 0.25 * Math.max(0, dir.y + 0.3)), r = Math.min(rx, ry) * (0.26 + rnd() * 0.16) * (look.loose || 1);
      const tint = pick(look.leaf), bloom = look.bloom && rnd() < 0.8 ? pick(look.bloom) : null, shade = 0.8 + rnd() * 0.35;
      for (let i = 0; i < each; i++) {
        onBall(); const g = 0.3 + 0.7 * Math.sqrt(rnd());
        const px = kx + dir.x * r * g, py = ky + dir.y * r * g * 0.8, pz = kz + dir.z * r * g;
        // Lit as part of the whole crown where there is one, so it reads as one mass rather than a heap of balls
        const [ox, oy, oz, ax, ay] = look.crown || [cx, cy, cz, rx, ry];
        normal.set((px - ox) / ax, (py - oy) / ay + 0.25, (pz - oz) / ax).normalize().multiplyScalar(0.7).addScaledVector(dir, 0.3).normalize();
        sprig(px, py, pz, size * (0.75 + rnd() * 0.5), normal, look.cell, rgb(look.autumn && rnd() < 0.2 ? pick(look.leaf) : tint, shade * (0.85 + rnd() * 0.3), look.autumn ? -1 : 1), bloom ? rgb(bloom, shade) : NONE,
          Math.min(1, out * (0.55 + 0.45 * g)), move, look.upright);
      }
    }
  }

  // A tapering limb from a to b
  const limb = (ax, ay, az, bx, by, bz, r0, r1) => wood.push([ax, ay, az, bx, by, bz, r0, r1]);

  // A tree: a leaning trunk that forks into limbs, each limb dividing into boughs, and a clump of leaves on
  // every bough, so the crown is as ragged and uneven as the limbs under it, with branches showing through
  function tree(x, y, z, h, w, kind, top) {   // top: other colors for the upper crown
    const distant = far(x, z), j = (k) => (rnd() - 0.5) * k;
    const hue = CROWNS[kind % CROWNS.length], fork = y + h * (0.22 + rnd() * 0.1), tx = x + j(h * 0.06), tz = z + j(h * 0.06);
    const look = { cell: rnd() < 0.5 ? SERRATED : OVAL, leaf: hue, autumn: true }, thin = touch ? 0.75 : 1;
    limb(x, y, z, tx, fork, tz, h * 0.032, h * 0.022);
    limb(x, y, z, x, y + h * 0.05, z, h * 0.048, h * 0.03);   // the flare at the foot
    look.crown = [tx, y + h * 0.63, tz, w * 0.52, h * 0.34]; look.loose = 1.15;
    const limbs = distant ? 5 : 6 + Math.floor(rnd() * 3), turn = rnd() * 6.283;
    for (let i = 0; i <= limbs; i++) {
      // The last one is the leader, carrying on upward; the others spread, each at its own height and reach
      const lead = i === limbs, a = turn + (i / limbs) * 6.283 + j(0.7), r = lead ? w * 0.08 : w * (0.18 + rnd() * 0.19);
      const ex = tx + Math.cos(a) * r, ez = tz + Math.sin(a) * r, ey = y + h * (lead ? 0.86 : 0.42 + rnd() * 0.38);
      const mx = (tx + ex) / 2 + j(w * 0.1), my = (fork + ey) / 2 + h * 0.06, mz = (tz + ez) / 2 + j(w * 0.1);
      limb(tx, fork - h * 0.02, tz, mx, my, mz, h * 0.019, h * 0.011); limb(mx, my, mz, ex, ey, ez, h * 0.011, h * 0.004);
      for (let b = 0; b < (distant ? 2 : 3); b++) {
        const t = b === 0 ? 1 : 0.35 + rnd() * 0.45;
        const bx = mx + (ex - mx) * t + (b ? j(w * 0.3) : 0), by = my + (ey - my) * t + (b ? j(h * 0.16) : 0), bz = mz + (ez - mz) * t + (b ? j(w * 0.3) : 0);
        if (b && !distant) limb(mx, my, mz, bx, by, bz, h * 0.004, h * 0.0012);
        const rx = w * (0.16 + rnd() * 0.11);
        if (top) look.leaf = by > y + h * (0.62 + j(0.1)) ? top : hue;
        if (distant) mass(bx, by, bz, rx * 1.2, rx, 7, Math.round(7 * thin), w * 0.1 / Math.sqrt(thin), look, 0.8);
        else {
          mass(bx, by, bz, rx, rx * (0.65 + rnd() * 0.3), 16, Math.round(9 * thin), w * 0.061 / Math.sqrt(thin), look, 1.0);
          mass(bx, by, bz, rx * 1.08, rx * 0.85, 9, Math.round(3 * thin), w * 0.056, { ...look, cell: SPARSE }, 1.3);   // the ragged edge
        }
      }
    }
    look.leaf = hue;
    // Loose sprays between the boughs, so the crown closes up with sky still showing through it
    mass(tx, y + h * 0.62, tz, w * 0.42, h * 0.27, Math.round((distant ? 46 : 80) * thin), Math.round((distant ? 5 : 4) * thin), w * (distant ? 0.092 : 0.055) / Math.sqrt(thin), { ...look, loose: 0.8 }, distant ? 0.8 : 1.1);
    // The heart of the crown: a few broad cards, so it is a mass with a lit edge and not scraps with sky between
    mass(tx, y + h * 0.64, tz, w * 0.34, h * 0.23, Math.round(30 * thin), 1, w * 0.15, look, 0.3);
    shadows.push([x, z, w * 0.5, 0.55, h * 0.45]);
  }

  // The yard's pear, as in the photos of it: a short rough trunk leaning a little and forking at knee height into
  // crooked limbs that spread like a vase, dividing again and again into twigs, under a loose rounded crown wider
  // than it is tall. Small oval leaves, turning: mostly green still, some yellow, some russet. Every clump of
  // leaves sits on a twig
  // Autumn comes over a leaf in order: the green goes, the gold under it shows, then orange and russet. So each
  // leaf takes its stage from where it hangs (further on at the top, the outside, and the sun's side), a little from
  // its bough, and hardly at all by chance, and neighbors stay a step apart. A common pear turns mostly gold
  const STAGES = ["#526a32", "#5a7235", "#647a38", "#768438", "#8e8e36", "#ae9a32", "#bc8e2c", "#a86e28", "#8a5828"];
  function pear(x, y, z, w, h) {
    const j = (k) => (rnd() - 0.5) * k;
    const top = [x + 0.08, y + h * 0.66, z - 0.1], rx = w * 0.5, ry = h * 0.34;
    const leaves = (cx, cy, cz, r, count) => {
      const bough = 0.07 * Math.sin(cx * 3.1 + cz * 2.3) + j(0.06);
      for (let i = 0; i < count; i++) {
        onBall(); const g = Math.sqrt(rnd()), px = cx + dir.x * r * g, py = cy + dir.y * r * g * 0.75, pz = cz + dir.z * r * g;
        const ox = (px - top[0]) / rx, oy = (py - top[1]) / ry, oz = (pz - top[2]) / rx, out = Math.min(1, Math.hypot(ox, oy, oz));
        const sunward = (-ox * 0.88 - oz * 0.36 + 1) / 2;
        const stage = Math.max(0, Math.min(1, 0.36 * (oy + 1) / 2 + 0.3 * out * out + 0.3 * sunward - 0.12 + bough + j(0.07)));
        normal.set(ox, oy + 0.5, oz).normalize().multiplyScalar(0.7).addScaledVector(dir, 0.3).normalize();
        sprig(px, py, pz, 0.13 * (0.75 + rnd() * 0.5), normal, OVAL, rgb(STAGES[Math.round(stage * (STAGES.length - 1))], 0.92 + rnd() * 0.22, -1), NONE, 0.55 + 0.45 * out, 0.8);
      }
    };
    // A branch from a to b in three crooked pieces, tapering
    const crooked = (a, b, r0, r1, bend) => {
      const pts = [a];
      for (let i = 1; i < 3; i++) pts.push([0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * (i / 3) + j(bend)));
      pts.push(b);
      for (let i = 0; i < 3; i++) limb(...pts[i], ...pts[i + 1], r0 + (r1 - r0) * (i / 3), r0 + (r1 - r0) * ((i + 1) / 3));
      return pts;
    };
    const along = (pts) => { const i = 1 + Math.floor(rnd() * (pts.length - 1)); return pts[i]; };
    const shell = (a, lift, f) => [top[0] + Math.cos(a) * rx * f, top[1] + lift * ry, top[2] + Math.sin(a) * rx * f];
    const fork = [x + 0.07, y + h * 0.2, z - 0.04];
    limb(x, y, z, ...fork, 0.11, 0.085); limb(x, y, z, x + 0.01, y + 0.16, z, 0.17, 0.11);
    const LIMBS = 5, turn = 0.4;
    for (let i = 0; i < LIMBS; i++) {
      // four reaching out, the lowest almost level, and one carrying on up through the middle
      const lead = i === LIMBS - 1, a = turn + (i / (LIMBS - 1)) * 6.283 + j(0.5);
      const main = crooked(fork, shell(a, lead ? 0.75 : [-0.25, 0.25, -0.5, 0.35][i], lead ? 0.12 : 0.68), 0.062, 0.018, 0.22);
      for (let k = 0; k < 4; k++) {
        const from = k === 0 ? main[3] : main[1 + (k % 2)], a2 = a + j(2.2);
        const bough = crooked(from, shell(a2, -0.55 + rnd() * 1.4, 0.45 + rnd() * 0.5), 0.022, 0.007, 0.18);
        for (let t = 0; t < 5; t++) {
          const at = t === 0 ? bough[3] : along(bough), end = [at[0] + j(0.7), at[1] + j(0.45) + 0.06, at[2] + j(0.7)];
          limb(...at, ...end, 0.006, 0.002);
          leaves(...end, 0.26, touch ? 24 : 32);
          leaves((at[0] + end[0]) / 2, (at[1] + end[1]) / 2, (at[2] + end[2]) / 2, 0.2, touch ? 10 : 14);
        }
      }
    }
    // Short leafy twigs through the middle and then evenly over the whole dome, so the crown closes into one
    // uneven, feathery outline: no scoop in the top, and every branch ends among leaves
    for (let t = 0; t < (touch ? 40 : 56); t++) {
      const a = rnd() * 6.283, at = shell(a, -0.4 + rnd() * 1.1, 0.15 + rnd() * 0.45), end = [at[0] + j(0.5), at[1] + j(0.3), at[2] + j(0.5)];
      limb(...at, ...end, 0.005, 0.002);
      leaves(...end, 0.27, touch ? 18 : 24);
    }
    const DOME = touch ? 90 : 120;
    for (let t = 0; t < DOME; t++) {
      const up_ = 1 - (t + 0.5) / DOME * 1.45, a = t * 2.39996, flat = Math.sqrt(1 - up_ * up_), f = 0.78 + rnd() * 0.18;
      const end = shell(a, up_ * f, flat * f), at = shell(a, up_ * f * 0.6, flat * f * 0.6);
      limb(...at, ...end, 0.005, 0.0015);
      leaves(...end, 0.25, touch ? 13 : 18);
      leaves((at[0] + end[0]) / 2, (at[1] + end[1]) / 2, (at[2] + end[2]) / 2, 0.22, touch ? 6 : 9);
    }
    for (let t = 0; t < 12; t++) { const end = shell(t * 2.39996, 0.82 + rnd() * 0.12, 0.34 * Math.sqrt((t + 0.5) / 12)); limb(...shell(t * 2.39996, 0.45, 0.15), ...end, 0.004, 0.0015); leaves(...end, 0.26, touch ? 13 : 18); }   // the crown of the dome
    shadows.push([x, z, w * 0.5, 0.55, h * 0.45]);
  }

  function plant(kind, x, y, z, w, h) {
    const look = PLANTS[kind];
    if (look.stems) for (let i = 0; i < 4; i++) limb(x + (rnd() - 0.5) * 0.15, y, z + (rnd() - 0.5) * 0.15, x + (rnd() - 0.5) * w * 0.6, y + h * (0.45 + rnd() * 0.3), z + (rnd() - 0.5) * w * 0.6, 0.02 + h * 0.008, 0.006);
    const size = Math.max(0.12, Math.min(0.42, Math.min(w, h) * 0.34)), area = w * h;
    const clumps = Math.round(Math.min(34, 6 + area * 3)), each = Math.round(Math.min(22, 8 + area * 3) * (touch ? 0.75 : 1));
    // Low plants stand on the ground; tall shrubs carry their mass higher, on their stems
    const lift = look.stems ? 0.64 : 0.48;
    mass(x, y + h * lift, z, w * 0.5, h * (look.stems ? 0.36 : 0.5), clumps, each, size, look, h > 1.5 ? 0.7 : 0.35);
    shadows.push([x, z, w * 0.55, 0.7, 0]);
  }

  // Fallen leaves, lying flat where they landed
  const FALLEN = ["#c9872a", "#a9601e", "#8c3a18", "#d0a838", "#7a5a2a"];
  function litter(x, y, z, size) {
    const a = rnd() * 6.283, c = Math.cos(a) * size, s = Math.sin(a) * size;
    data.aPos.push(x, y + rnd() * 0.02, z); data.aU.push(c, (rnd() - 0.5) * size * 0.3, s); data.aV.push(-s, (rnd() - 0.5) * size * 0.3, c);
    data.aN.push(0, 1, 0); data.aTint.push(...rgb(pick(FALLEN), 0.6 + rnd() * 0.5, -1)); data.aBloom.push(...NONE);
    data.aMisc.push(LEAF, 0.8, rnd(), 0);
  }

  // The leaves, as one mesh
  function mesh(map, shadeMap) {
    const g = card(), n = data.aPos.length / 3;
    for (const [name, list] of Object.entries(data)) g.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(list), name === "aMisc" ? 4 : 3));
    g.instanceCount = n;
    const m = new T.Mesh(g, shaderMat({ uniforms: { ...uniforms, uMap: map, uShadeMap: { value: shadeMap } }, vertexShader: VERT, fragmentShader: shadow + FRAG, side: T.DoubleSide, alphaToCoverage: true }));
    m.frustumCulled = false;
    return m;
  }

  // Trunks and limbs, merged: five-sided tapering sticks
  function sticks(material) {
    const pos = [], nor = [], SIDES = 6, a = new T.Vector3(), b = new T.Vector3(), d = new T.Vector3(), p = new T.Vector3(), q = new T.Vector3();
    for (const [ax, ay, az, bx, by, bz, r0, r1] of wood) {
      a.set(ax, ay, az); b.set(bx, by, bz); d.subVectors(b, a).normalize();
      p.crossVectors(d, Math.abs(d.y) < 0.9 ? up : tmp.set(1, 0, 0)).normalize(); q.crossVectors(d, p);
      for (let i = 0; i < SIDES; i++) {
        const corner = (k, end) => { const t = (k / SIDES) * 6.283, c = Math.cos(t), s = Math.sin(t), r = end ? r1 : r0, o = end ? b : a; const nx = p.x * c + q.x * s, ny = p.y * c + q.y * s, nz = p.z * c + q.z * s; return [[o.x + nx * r, o.y + ny * r, o.z + nz * r], [nx, ny, nz]]; };
        for (const [k, end] of [[i, 0], [i + 1, 0], [i + 1, 1], [i, 0], [i + 1, 1], [i, 1]]) { const [at, nn] = corner(k, end); pos.push(...at); nor.push(...nn); }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
    return new T.Mesh(g, material);
  }

  // Soft shade on the ground under every plant, painted once: red is how dark, over the yard's plan (SHADE)
  function shade(sunDir) {
    const c = document.createElement("canvas"); c.width = c.height = 512;
    const k = c.getContext("2d");
    k.fillStyle = "#000"; k.fillRect(0, 0, 512, 512);
    k.globalCompositeOperation = "lighter";
    for (const [x, z, r, dark, high] of shadows) {
      const sx = x - (sunDir.x / sunDir.y) * high * 0.6, sz = z - (sunDir.z / sunDir.y) * high * 0.6;
      const px = ((sx - SHADE.x) / SHADE.w) * 512, py = ((sz - SHADE.z) / SHADE.w) * 512, pr = Math.max(2, (r / SHADE.w) * 512 * 1.25);
      const g = k.createRadialGradient(px, py, 0, px, py, pr);
      g.addColorStop(0, `rgba(${Math.round(255 * dark)},0,0,1)`); g.addColorStop(0.5, `rgba(${Math.round(150 * dark)},0,0,1)`); g.addColorStop(1, "rgba(0,0,0,1)");
      k.fillStyle = g; k.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    }
    const t = new T.CanvasTexture(c); t.flipY = false; t.generateMipmaps = false; t.minFilter = T.LinearFilter;
    return t;
  }

  return { tree, pear, plant, litter, mesh, sticks, shade, get count() { return data.aPos.length / 3; } };
}

// The square of the yard's plan the ground shade covers
export const SHADE = { x: -40, z: -20, w: 40 };
