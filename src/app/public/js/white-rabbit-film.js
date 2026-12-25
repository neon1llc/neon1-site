// src/app/public/js/white-rabbit-film.js - DRAFT: the walk out from the window as pre-rendered pictures.
// Usage: const film = createFilm({ renderer, scene, camera, live, car }); film.draw(pr, sun, white)
// The pictures (sun out and clouded) follow one camera move; the car, dust, and rays stay live on top.

import * as T from "/js/vendor/three-0.187.0.rabbit.min.js";

const DIR = "/media/white-rabbit/film/v2/";
const P0 = [-0.95, 1.5, 0.6], L0 = [-2.4, 1.0, 0.6], P1 = [-2.25, 1.35, 0.6], L1 = [-4.6, 0.55, 0.6];
const ASPECT = 1.6, LAST = 39, CYCLE = 5200;  // ms for one turn of the wind

export function createFilm({ renderer, scene, camera, live, car }) {
  const have = new Map();  // frame -> [sun, cloud]
  let list = [], gone = false, loop = [], since = 0;
  const carPics = new Map(); let parked = false;  // frame -> [sun, cloud] of the car alone, on clear
  const blank = document.createElement("canvas"); blank.width = blank.height = 1;
  const none = new T.CanvasTexture(blank);
  const loader = new T.TextureLoader();
  const load = (u) => loader.loadAsync(u).then((t) => { t.generateMipmaps = false; t.minFilter = T.LinearFilter; return t; });
  const ready = fetch(DIR + "frames.json", { cache: "no-store" }).then((r) => r.json()).then(async (frames) => {
    const one = async (f) => {
      const n = String(f).padStart(2, "0"), pair = await Promise.all([load(`${DIR}sun-${n}.webp`), load(`${DIR}cloud-${n}.webp`)]);
      if (gone) return pair.forEach((t) => t.dispose());
      have.set(f, pair); list = [...have.keys()].sort((a, b) => a - b);
    };
    await one(frames[0]); await one(frames[frames.length - 1]);
    for (let i = 1; i < frames.length - 1; i += 4) await Promise.all(frames.slice(i, Math.min(i + 4, frames.length - 1)).map(one));
    // the parked car, rendered with the pictures; the live model stands in once it is started
    const cars = await fetch(DIR + "car.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const got = new Map();
    await Promise.all(cars.map(async (f) => {
      const n = String(f).padStart(2, "0"), pair = await Promise.all([load(`${DIR}car-sun-${n}.webp`), load(`${DIR}car-cloud-${n}.webp`)]);
      if (gone) pair.forEach((t) => t.dispose()); else got.set(f, pair);
    }));
    got.forEach((pair, f) => carPics.set(f, pair));
    // the wind at the walk's end: the last view posed around one cycle
    if (!gone && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const poses = await fetch(DIR + "wind.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : 0)).catch(() => 0);
      const got = [];
      for (let k = 0; k < poses; k += 4) await Promise.all(Array.from({ length: Math.min(4, poses - k) }, async (_, j) => {
        const n = String(k + j).padStart(2, "0"), pair = await Promise.all([load(`${DIR}wind-sun-${n}.webp`), load(`${DIR}wind-cloud-${n}.webp`)]);
        if (gone) pair.forEach((t) => t.dispose()); else got[k + j] = pair;
      }));
      if (!gone) loop = got;
    }
  }).catch((e) => console.info("[white rabbit] film pictures failed", e));

  const u = { e: { value: none }, f: { value: none }, g: { value: none }, h: { value: none }, parked: { value: 0 }, a: { value: null }, b: { value: null }, c: { value: null }, d: { value: null }, mixF: { value: 0 }, sun: { value: 1 }, white: { value: 0 }, alpha: { value: 1 }, crop: { value: new T.Vector2(1, 1) }, pan: { value: 0 } };
  const plate = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms: u, depthTest: false, depthWrite: false, transparent: true,
    vertexShader: "varying vec2 v; uniform vec2 crop; uniform float pan; void main() { v = (uv - 0.5) * crop + 0.5 + vec2(pan, 0.0); gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `varying vec2 v; uniform sampler2D a, b, c, d; uniform sampler2D e, f, g, h; uniform float mixF, sun, white, alpha, parked;
      void main() {
        vec3 lit = mix(texture2D(a, v).rgb, texture2D(b, v).rgb, mixF), dim = mix(texture2D(c, v).rgb, texture2D(d, v).rgb, mixF);
        vec3 pic = mix(dim, lit, sun);
        vec4 se = texture2D(e, v), sf = texture2D(f, v), sg = texture2D(g, v), sh = texture2D(h, v);
        se.rgb *= se.a; sf.rgb *= sf.a; sg.rgb *= sg.a; sh.rgb *= sh.a;
        vec4 k = mix(mix(sg, sh, mixF), mix(se, sf, mixF), sun) * parked;
        pic = pic * (1.0 - k.a) + k.rgb;
        gl_FragColor = vec4(mix(pic, vec3(1.0), white), alpha);
      }`,
  }));
  plate.frustumCulled = false;
  const back = new T.Scene(); back.add(plate);

  // The live things over the picture go on layer 1, with the lights that shine on them
  live.forEach((o) => o.traverse((m) => m.layers.enable(1)));
  scene.traverse((o) => { if (o.isLight) o.layers.enable(1); });

  const look = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3();

  // How much of the picture shows at this point of the walk
  const amount = (pr) => (have.has(0) ? T.MathUtils.smoothstep(pr, 0.83, 0.86) : 0);

  // Puts the camera on the picture's own move, as far along as the walk's camera is, and draws
  function draw(pr, sun, white) {
    const alpha = amount(pr);
    camera.clearViewOffset();
    if (!alpha) return false;
    const e = T.MathUtils.clamp((camera.position.x - P0[0]) / (P1[0] - P0[0]), 0, 1);
    const t = pr > 0.955 ? 1 : pr < 0.88 ? 0 : e;
    // the pictures were spaced by smoothstep: invert it to find the frame
    const f = LAST * (0.5 - Math.sin(Math.asin(1 - 2 * t) / 3));
    let lo = list[0], hi = list[list.length - 1];
    for (const k of list) { if (k <= f) lo = k; if (k >= f) { hi = k; break; } }
    const [s0, c0] = have.get(lo), [s1, c1] = have.get(hi);
    u.a.value = s0; u.b.value = s1; u.c.value = c0; u.d.value = c1;
    u.mixF.value = hi === lo ? 0 : T.MathUtils.smoothstep((f - lo) / (hi - lo), 0.25, 0.75);
    // standing at the end, the leaves stir; the cycle starts from the walk's last picture
    if (loop.length && t === 1) {
      since ||= performance.now();
      const at = ((performance.now() - since) / CYCLE) % 1 * loop.length, k = Math.floor(at), next = loop[(k + 1) % loop.length];
      u.a.value = loop[k][0]; u.b.value = next[0]; u.c.value = loop[k][1]; u.d.value = next[1];
      u.mixF.value = at - k;
    } else since = 0;
    // the car between two pictures takes the nearer one, so its edges never double
    const near = carPics.size ? carPics.get(u.mixF.value < 0.5 ? lo : hi) : null;
    parked = !car.on && carPics.size > 0;
    u.e.value = u.f.value = near ? near[0] : none; u.g.value = u.h.value = near ? near[1] : none; u.parked.value = parked ? 1 : 0;
    u.sun.value = sun; u.white.value = white; u.alpha.value = alpha;
    // the same camera as the pictures; a screen wider than they are shows less top and bottom
    camera.position.set(...P0).lerp(b.set(...P1), t); look.set(...L0).lerp(a.set(...L1), t);
    camera.lookAt(look);
    const half = Math.tan(T.MathUtils.degToRad((62 - 2 * t) / 2)), wider = camera.aspect > ASPECT;
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(wider ? (half * ASPECT) / camera.aspect : half));
    const w = wider ? 1 : camera.aspect / ASPECT;
    // a phone held upright looks a little left at the window, so the whole car is on screen
    const pan = w < 0.6 ? -0.095 * (1 - t) : 0;
    if (pan) camera.setViewOffset(camera.aspect, 1, (pan / w) * camera.aspect, 0, camera.aspect, 1); else camera.updateProjectionMatrix();
    u.crop.value.set(w, wider ? ASPECT / camera.aspect : 1); u.pan.value = pan;
    return true;
  }

  function show() {
    const auto = renderer.autoClear, bg = scene.background;
    // the car takes a film-like curve so its black paint sits with the pictures' blacks
    const tone = renderer.toneMapping, exposure = renderer.toneMappingExposure;
    renderer.toneMapping = 4; renderer.toneMappingExposure = 0.75; // 4: ACES filmic
    renderer.autoClear = false; scene.background = null;
    renderer.setRenderTarget(null);
    renderer.render(back, camera);
    if (u.white.value < 1) {
      const shown = car.group.visible;
      if (parked) car.group.visible = false;  // never two cars: the picture's while parked, the live one while it runs
      renderer.clearDepth(); camera.layers.set(1); renderer.render(scene, camera); camera.layers.set(0);
      car.group.visible = shown;
    }
    renderer.autoClear = auto; scene.background = bg;
    renderer.toneMapping = tone; renderer.toneMappingExposure = exposure;
  }

  function dispose() {
    gone = true;
    [...have.values(), ...carPics.values(), ...loop].forEach((p) => p.forEach((t) => t.dispose()));
    none.dispose();
    plate.geometry.dispose(); plate.material.dispose();
  }

  return { draw, show, amount, dispose, ready };
}
