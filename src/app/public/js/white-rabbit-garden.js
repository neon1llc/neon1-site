// src/app/public/js/white-rabbit-garden.js - The garden along the back fence, standing in 3D.
// Usage: const garden = createGarden({ parent, at, uniforms, shaderMat, lighting, loader, textures, late }); await garden
//
// Imported by white-rabbit-world.js. The parts and where they stand come from the Blender yard
// (white-rabbit/blender/garden.py): sunflowers, caged tomatoes, two lattice trellises with squash vines on
// them and along the fence, long squash, and grass at the sunflowers' feet. Each kind is one instanced mesh.
// Nothing stretches: a plant leans from its foot, more the higher up (never the wood or wire), and each leaf
// and flower head rides rigidly where it joins its stem, the leaves turning a little on their own.

import * as T from "/js/vendor/three-0.187.0.rabbit.min.js";

// How each part looks and moves: its picture or color, how far its tip leans (radians at 2 m), how far its
// leaves turn, and how much sun comes through it
const PARTS = {
  sunflower: { map: "sunflower", color: "#d6c9a2", lean: 0.085, turn: 0.2, through: 0.3 },
  tomato: { map: "tomato", lean: 0.035, turn: 0.16, through: 0.5 },
  leaf: { map: "leaf", color: "#f4f0d0", turn: 0.24, through: 0.9, stem: 1 },
  flower: { color: "#e8a20c", through: 0.6 },
  squash: { map: "squash", through: 0 },
  tuft: { color: "#7d8a38", lean: 2.2, through: 0.7 },   // short, so the same curve needs more to show
  wood: { map: "wood", color: "#c9b199", through: 0 },
  wire: { color: "#8b8d88", through: 0 },
  vine: { color: "#3f5a22", through: 0 },
};

const VERT = /* glsl */`
  attribute float _bend, _amp;
  attribute vec3 _anchor, _axis;
  uniform float uPhase, uWind, uLean, uTurn, uStem;
  varying vec3 vW, vN;
  varying vec2 vUv;
  varying float vHigh, vSeed;
  vec3 turned(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a)); }
  void main() {
    mat4 m = modelMatrix * instanceMatrix;
    vec3 foot = m[3].xyz;
    float seed = fract(sin(dot(foot.xz + foot.y, vec2(12.9898, 78.233))) * 43758.5453);
    vec4 w = m * vec4(position, 1.0);
    vec3 n = normalize(mat3(m) * normal);
    // A leaf turns as one stiff blade about its midrib and nods on its stalk, each to its own beat
    if (uStem > 0.5 || _amp > 0.0) {
      vec3 joint = uStem > 0.5 ? foot : (m * vec4(_anchor, 1.0)).xyz;
      vec3 rib = normalize(mat3(m) * (uStem > 0.5 ? vec3(1.0, 0.0, 0.0) : _axis));
      vec3 side = cross(rib, vec3(0.0, 1.0, 0.0));
      side = dot(side, side) < 0.001 ? vec3(1.0, 0.0, 0.0) : normalize(side);
      float s = seed * 40.0 + dot(_anchor, vec3(19.0, 23.0, 17.0)), g = 0.3 + uWind;
      float roll = uTurn * g * (0.7 * sin(uPhase * (2.3 + 1.6 * seed) + s) + 0.3 * sin(uPhase * 5.1 + s * 2.0));
      float nod = uTurn * 0.55 * g * sin(uPhase * (1.5 + seed) + s * 1.7);
      w.xyz = joint + turned(turned(w.xyz - joint, rib, roll), side, nod);
      n = turned(turned(n, rib, roll), side, nod);
    }
    // The whole plant leans from its foot. Turning about the foot keeps every length
    float h = _bend * length(m[1].xyz) * 0.5;
    float gust = 0.6 * sin(uPhase * 0.9 + seed * 6.3) + 0.3 * sin(uPhase * 1.9 + seed * 11.0);
    float lean = uLean * h * h * (0.3 * gust + uWind * (1.0 + 0.5 * gust));
    vec3 over = normalize(vec3(-1.0, 0.0, -0.3));   // across the wind, which blows along the fence
    w.xyz = foot + turned(w.xyz - foot, over, lean);
    vW = w.xyz; vN = turned(n, over, lean); vUv = uv; vHigh = position.y; vSeed = seed;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

// The yard's own leaf light (white-rabbit-foliage.js): sky from above, the sun where it reaches, and the glow
// through a leaf or petal with the sun behind it
const FRAG = /* glsl */`
  uniform sampler2D uMap;
  uniform float uHasMap, uThrough, uLow, uStem;
  uniform vec3 uColor;
  varying vec3 vW, vN;
  varying vec2 vUv;
  varying float vHigh, vSeed;
  void main() {
    vec4 c = uHasMap > 0.5 ? texture2D(uMap, vUv) : vec4(1.0);
    float a = clamp((c.a - 0.45) / max(fwidth(c.a) * 1.7, 0.2) + 0.5, 0.0, 1.0);
    if (a < 0.05) discard;
    vec3 base = c.rgb * uColor * mix(vec3(0.9, 0.95, 1.06), vec3(1.14, 1.05, 0.82), fract(vSeed * 7.31) * step(0.01, uThrough));
    // No two squash leaves one age: most green, some paler, a few gone yellow with the season
    if (uStem > 0.5) base *= fract(vSeed * 13.7) > 0.9 ? vec3(2.3, 1.55, 0.6) : vec3(0.6 + 1.0 * fract(vSeed * 3.9)) * mix(vec3(1.0), vec3(1.25, 1.12, 0.8), fract(vSeed * 5.3));
    vec3 view = normalize(vW - cameraPosition);
    vec3 n = normalize(vN);
    if (dot(n, view) > 0.0) n = -n;
    float ao = mix(1.0, 0.45 + 0.55 * smoothstep(0.0, 0.9, vHigh), uLow);
    float open = sunlit(vW + uSunDir * 0.14);
    vec3 sun = vec3(1.55, 1.3, 1.0) * (0.25 + 0.75 * uSun) * (0.3 + 0.9 * open);
    float wrap = clamp(dot(n, uSunDir) * 0.65 + 0.35, 0.0, 1.0);
    vec3 col = base * (mix(vec3(0.2, 0.19, 0.14), vec3(0.5, 0.6, 0.78), n.y * 0.5 + 0.5) * 0.95 * ao + sun * wrap * wrap * mix(ao, 1.0, 0.25));
    float behind = pow(max(dot(view, uSunDir), 0.0), 3.0);
    col += base * base * vec3(4.2, 3.6, 1.4) * sun * (0.08 + 0.9 * behind) * ao * uThrough;
    float d = distance(vW, cameraPosition);
    gl_FragColor = vec4(mix(col, uHaze, 1.0 - exp(-d / 900.0)), a);
  }`;

export function createGarden({ parent, at, uniforms, shaderMat, lighting, loader, textures, late }) {
  const group = new T.Group();
  group.position.set(...at);
  parent.add(group);
  const picture = (url) => new Promise((done) => loader.load(url, (t) => {
    if (late(t)) { done(null); return; }
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.flipY = url.endsWith("walnut-color.webp"); textures.push(t); done(t);
  }, undefined, () => done(null)));
  const maps = {
    sunflower: picture("/media/white-rabbit/garden/sunflower.webp"), tomato: picture("/media/white-rabbit/garden/tomato.webp"), squash: picture("/media/white-rabbit/garden/squash.webp"),
    leaf: picture("/media/white-rabbit/garden/leaf.webp"), wood: picture("/media/white-rabbit/tex/walnut-color.webp"),
  };
  const build = async ([glb, places]) => {
    for (const node of glb.scene.children) {
      const name = node.name.replace(/^gd_/, ""), part = PARTS[name], copies = places[name];
      const map = part.map ? await maps[part.map] : null;
      if (late(node.geometry)) return;
      const material = shaderMat({
        uniforms: {
          ...uniforms, uMap: { value: map }, uHasMap: { value: map ? 1 : 0 }, uColor: { value: new T.Color(part.color || "#ffffff") },
          uLean: { value: part.lean || 0 }, uTurn: { value: part.turn || 0 }, uStem: { value: part.stem || 0 },
          uThrough: { value: part.through }, uLow: { value: part.lean || part.stem ? 1 : 0 },
        },
        vertexShader: VERT, fragmentShader: lighting + FRAG, side: T.DoubleSide, alphaToCoverage: name === "leaf",
      });
      const mesh = new T.InstancedMesh(node.geometry, material, copies.length), m = new T.Matrix4();
      copies.forEach((e, i) => mesh.setMatrixAt(i, m.set(...e, 0, 0, 0, 1)));
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  };
  return Promise.all([new T.GLTFLoader().loadAsync("/media/white-rabbit/garden/garden.glb"), fetch("/media/white-rabbit/garden/garden.json").then((r) => r.json())])
    .then(build).catch((error) => console.warn("garden", error));
}
