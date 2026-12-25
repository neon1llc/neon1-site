// src/app/public/js/white-rabbit-film.js - DRAFT: the walk out from the window as pre-rendered pictures.
// Usage: const film = createFilm({ renderer, scene, camera, live, car }); film.draw(pr, sun, white)
// The pictures (sun out and clouded) follow one camera move; the car, dust, and rays stay live on top.

import * as T from "/js/vendor/three-0.187.0.rabbit.min.js";

const FROM = 0;  // where the earliest pictures begin, known before their index arrives
const DIR = "/media/white-rabbit/film/v2/";
const P0 = [-0.95, 1.5, 0.6], L0 = [-2.4, 1.0, 0.6], P1 = [-2.25, 1.35, 0.6], L1 = [-4.6, 0.55, 0.6];
const TV = -1.775, ASPECT = 1.6, LAST = 39, CYCLE = 5200;  // ms for one turn of the wind
const ROLL = [[0.51, 0], [0.55, 0.07], [0.58, -0.015], [0.6, 0]], WALK = [0.59, 0.72], STEPS = 7;  // as the walk tilts and bobs

const two = (n) => String(n).padStart(2, "0");
const get = (u) => fetch(u).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`${r.status} ${u}`))));
const list_ = (name) => fetch(DIR + name, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
// The small soft set that stands in until the sharp ones are decoded: every other picture, all on one sheet
// for each light (small.json says which cell holds which), so it is two files and no decoding while scrolling
const SHEETS = ["small-sun.webp", "small-cloud.webp"];
const every2 = (keys) => keys.filter((f, i) => (f < 0 ? !(i % 2) : !(f % 2)) || i === keys.length - 1);
// Keys below zero are the walk up to the window (files "in-..."), counting up to the yard's first picture
const files = (lead, k, prefix) => {
  const at = k < 0 ? "in-" + prefix : prefix, n = k < 0 ? k + lead.cams.length - 1 : k;
  return ["sun", "cloud"].map((w) => `${DIR}${at}${w}-${two(n)}.webp`);
};
async function index() {
  const [yard, cars, wind, lead] = await Promise.all([list_("frames.json"), list_("car.json"), list_("wind.json"), list_("in.json")]);
  const n = lead ? lead.cams.length - 1 : 0, frames = [...Array(n).keys()].map((j) => j - n).concat(yard || []);
  return { frames, cars: cars || [], wind, lead, n };
}

// Brings the small set into the browser's cache before any click. Resolves to the bytes a second it came at
export async function warmFilm() {
  const t0 = performance.now();
  let bytes = 0;
  await Promise.all(["small.json", ...SHEETS].map((u) => get(DIR + u).then((b) => { bytes += b.size; }).catch(() => {})));
  return bytes / Math.max(0.001, (performance.now() - t0) / 1000);
}

export function createFilm({ renderer, scene, camera, live, car }) {
  // Every picture's bytes come down once. Only the ones near the walk's place are held decoded (off the
  // main thread), and a small soft copy of every other one stands in until the sharp one is ready, so a
  // fast scroll softens for a moment and never waits or shows a blank
  const touch = matchMedia("(pointer: coarse)").matches, AHEAD = touch ? 3 : 6;
  const sets = { plate: new Map(), car: new Map(), wind: new Map() };  // key -> { blobs, tex, busy }
  // off: the walk reached the pictures' stretch before they had come, so this visit keeps the live look throughout
  let was = null, off = false, lastF = 0, lean = false;  // lean: a slow device, so every other sharp picture
  let list = [], gone = false, poses = 0, since = 0, parked = false, lead = null;  // lead: the walk up to the open window
  const blank = document.createElement("canvas"); blank.width = blank.height = 1;
  const none = new T.CanvasTexture(blank);
  // A phone held upright shows only a middle strip of each picture, so only that part is decoded. CUT is the
  // strip's left edge and width, which holds the strip, its look to the left, and the blend's lean
  let narrow = touch && camera.aspect < 0.75;  // until it is turned
  const CUT = narrow ? [0.16, 0.6] : [0, 1], WHOLE = new T.Vector4(1, 1, 0, 0);
  const PART = new T.Vector4(1 / CUT[1], 1, -CUT[0] / CUT[1], 0);  // picture place -> place in the cut texture
  const small = new Map();  // key -> { tex, m }: cells of the two sheets
  let sheets = [];
  // A picture that fails to come is skipped: its neighbour stands in
  async function keep(set, k, prefix) {
    const blobs = await Promise.all(files(lead, k, prefix).map(get)).catch(() => null);
    if (blobs && !gone) sets[set].set(k, { blobs, tex: null, busy: false });
  }

  // Only a couple decode at once: a fast scroll shows the small
  // pictures and never pays for sharp ones it has already passed
  let decoding = 0, asked = 0;
  // A phone hands its sharp pictures to a worker; one that can't start or answer leaves them to the page
  let worker = null;
  const waiting = new Map();
  const here_ = (blobs, rect, how) => Promise.all(blobs.map((x) => (rect ? createImageBitmap(x, ...rect, how) : createImageBitmap(x, how))));
  if (touch) try {
    worker = new Worker("/js/white-rabbit-decode.js");
    worker.onmessage = ({ data: { id, bits } }) => { const w = waiting.get(id); waiting.delete(id); if (w) bits ? w.done(bits) : w.fail(); };
    worker.onerror = () => { worker = null; waiting.forEach((w) => w.fail()); waiting.clear(); };
  } catch { worker = null; }
  const bitmaps = (blobs, rect, how) => (worker ? new Promise((done, fail) => { const id = ++asked; waiting.set(id, { done, fail }); worker.postMessage({ id, blobs, rect, how }); }) : here_(blobs, rect, how));
  function decode(e) {
    if (e.tex || e.busy) return Promise.resolve();
    e.busy = true; decoding++;
    const how = { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" };
    const rect = narrow ? [Math.round(960 * CUT[0]), 0, Math.round(960 * CUT[1]), 600] : null;
    return bitmaps(e.blobs, rect, how).then((bits) => {
      e.busy = false; decoding--;
      if (gone || !e.wanted) return bits.forEach((i) => i.close());
      e.tex = bits.map((i) => { const t = new T.CanvasTexture(i); t.flipY = false; t.generateMipmaps = false; t.minFilter = T.LinearFilter; return t; });
    }).catch(() => { e.busy = false; decoding--; });
  }

  const release = (e) => { if (e.tex) { e.tex.forEach((t) => { t.image.close(); t.dispose(); }); e.tex = null; } };

  // Holds decoded what `near` says, the closest to `at` first, and lets the rest go. Every frame asks again
  function hold(set, near, at = 0) {
    const want = [];
    sets[set].forEach((e, k) => { e.wanted = near(k); if (!e.wanted) release(e); else if (!e.tex && !e.busy) want.push([Math.abs(k - at), e]); });
    want.sort((x, y) => x[0] - y[0]);
    for (const [, e] of want) { if (decoding >= 2) break;
      decode(e); }
  }

  const inBatches = async (keys, n, each) => { for (let i = 0; i < keys.length && !gone; i += n) await Promise.all(keys.slice(i, i + n).map(each)); };
  const inFours = (keys, each) => inBatches(keys, 4, each);

  // The small set comes first, and the scene waits a little for it (soon). The sharp pictures wait until the
  // scene has been drawing for a moment, so a click costs little more than the scene itself
  let go = null, here = null;
  const drawing = new Promise((r) => { go = r; }), soft = new Promise((r) => { here = r; });
  const ready = (async () => {
    const { frames, cars, wind, lead: before, n } = await index();
    lead = before;
    const [plan, ...blobs] = await Promise.all([list_("small.json"), ...SHEETS.map((u) => get(DIR + u))]);
    const bits = await Promise.all(blobs.map((x) => createImageBitmap(x, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" })));
    if (gone) return bits.forEach((i) => i.close());
    sheets = bits.map((i) => { const t = new T.CanvasTexture(i); t.flipY = false; t.generateMipmaps = false; t.minFilter = T.LinearFilter; return t; });
    const rows = Math.ceil(plan.keys.length / plan.cols);
    plan.keys.forEach((k, c) => small.set(k, { tex: sheets, m: new T.Vector4(1 / plan.cols, 1 / rows, (c % plan.cols) / plan.cols, (rows - 1 - Math.floor(c / plan.cols)) / rows) }));
    list = frames; here();
    await drawing;
    await inFours(touch ? every2(frames) : frames, (f) => keep("plate", f, ""));  // a phone takes every other sharp one
    await inFours([...(lead ? lead.cars.filter((j) => j < n).map((j) => j - n) : []), ...cars], (f) => keep("car", f, "car-"));
    if (wind && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      await inFours([...Array(wind).keys()], (k) => keep("wind", k, "wind-"));
      poses = wind;
    }
  })().catch((e) => console.info("[white rabbit] film pictures failed", e)).finally(() => here());

  // The sharp picture for frame k, or the nearest one that is ready, sharp or small: its two textures, where
  // the picture sits in them (m), and which frame it is (k)
  function best(k) {
    const at = sets.plate.get(k);
    if (at && at.tex) return { tex: at.tex, m: PART, k };
    let pick = null, far = 1e9;
    for (const [set, m] of [[sets.plate, PART], [small, null]]) set.forEach((e, j) => { if (e.tex && Math.abs(j - k) < far) { far = Math.abs(j - k); pick = { tex: e.tex, m: m || e.m, k: j }; } });
    return pick;
  }

  const u = { e: { value: none }, f: { value: none }, g: { value: none }, h: { value: none }, parked: { value: 0 }, a: { value: null }, b: { value: null }, c: { value: null }, d: { value: null }, mixF: { value: 0 }, sun: { value: 1 }, white: { value: 0 }, alpha: { value: 1 }, crop: { value: new T.Vector2(1, 1) }, pan: { value: 0 }, wa: { value: new T.Matrix4() }, wb: { value: new T.Matrix4() }, wc: { value: new T.Matrix4() }, ma: { value: WHOLE.clone() }, mb: { value: WHOLE.clone() }, mc: { value: PART.clone() } };
  const plate = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms: u, depthTest: false, depthWrite: false, transparent: true,
    vertexShader: "varying vec2 v; uniform vec2 crop; uniform float pan; void main() { v = (uv - 0.5) * crop + 0.5 + vec2(pan, 0.0); gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `varying vec2 v; uniform sampler2D a, b, c, d; uniform sampler2D e, f, g, h; uniform float mixF, sun, white, alpha, parked; uniform mat4 wa, wb, wc; uniform vec4 ma, mb, mc;
      // a place in the picture to the same place in the texture that holds it: a cell of a sheet, or a cut strip
      vec2 in2(vec4 m, vec2 p) { return clamp(p, 0.002, 0.998) * m.xy + m.zw; }
      // where this pixel sits in a picture taken from a slightly different place
      vec2 at(mat4 m) { vec3 p = (m * vec4(v, 1.0, 0.0)).xyz; return p.xy / p.z; }
      void main() {
        vec2 va = at(wa), vb = at(wb), vc = at(wc);
        vec2 in_ = smoothstep(vec2(0.0), vec2(0.05), vb) * smoothstep(vec2(0.0), vec2(0.05), 1.0 - vb);
        float m = mixF * in_.x * in_.y;  // the nearer picture does not reach the edges yet
        vec2 ta = in2(ma, va), tb = in2(mb, vb), tc = in2(mc, vc);
        vec3 lit = mix(texture2D(a, ta).rgb, texture2D(b, tb).rgb, m), dim = mix(texture2D(c, ta).rgb, texture2D(d, tb).rgb, m);
        vec3 pic = mix(dim, lit, sun);
        vec4 se = texture2D(e, tc), sf = texture2D(f, tc), sg = texture2D(g, tc), sh = texture2D(h, tc);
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
  const amount = (pr) => (off || !list.length ? 0 : lead ? (lead.from < 0.01 ? T.MathUtils.smoothstep(pr, 0.012, 0.045) : T.MathUtils.smoothstep(pr, lead.from - 0.02, lead.from)) : T.MathUtils.smoothstep(pr, 0.83, 0.86));

  // The camera picture k was taken from, the same way the live one is placed below
  const smooth = (x) => x * x * (3 - 2 * x), eye = new T.Vector3(), to = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  // Where the walk is among the cameras before the window, as a picture number with a fraction
  function among(pr) {
    const c = lead.cams;
    let i = 0;
    while (i < c.length - 2 && pr > c[i + 1].pr) i++;
    return i + T.MathUtils.clamp((pr - c[i].pr) / (c[i + 1].pr - c[i].pr), 0, 1);
  }
  const roll = (pr) => {
    let i = 0;
    while (i < ROLL.length - 2 && pr > ROLL[i + 1][0]) i++;
    const t = T.MathUtils.smoothstep(pr, ROLL[i][0], ROLL[i + 1][0]);
    return ROLL[i][1] + (ROLL[i + 1][1] - ROLL[i][1]) * t;
  };
  function pose(k) {
    const m = new T.Matrix4();
    let fov, tilt = 0;
    if (k < 0) { const one = lead.cams[k + lead.cams.length - 1]; eye.set(...one.p); to.set(...one.l); fov = one.fov; tilt = one.roll || 0; }
    else { const e = smooth(k / LAST); eye.set(...P0).lerp(b.set(...P1), e); to.set(...L0).lerp(a.set(...L1), e); fov = 62 - 2 * e; }
    m.lookAt(eye, to, up).multiply(new T.Matrix4().makeRotationZ(tilt)).setPosition(eye);
    return { m, p: eye.clone(), half: Math.tan(T.MathUtils.degToRad(fov / 2)) };
  }
  // Maps a point of the picture seen from `now` to the same point in the one taken from `then`, holding the window's
  // wall still (and, once through it, the near garden), so neighbouring pictures lie on each other
  function warp(out, now, then, set) {
    // on the way out of the TV the camera faces the set, so its plane (z) is held still instead
    const D = set ? TV - now.p.z : (now.p.x > -1.75 ? -2 : now.p.x - 5) - now.p.x;
    const lens = (h) => new T.Matrix4().set(2 * h * ASPECT, 0, -h * ASPECT, 0, 0, 2 * h, -h, 0, 0, 0, -1, 0, 0, 0, 0, 1);
    const dx = (now.p.x - then.p.x) / D, dy = (now.p.y - then.p.y) / D, dz = (now.p.z - then.p.z) / D;
    const shift = set ? new T.Matrix4().set(1, 0, dx, 0, 0, 1, dy, 0, 0, 0, 1 + dz, 0, 0, 0, 0, 1) : new T.Matrix4().set(1 + dx, 0, 0, 0, dy, 1, 0, 0, dz, 0, 1, 0, 0, 0, 0, 1);
    const turn = (m) => new T.Matrix4().extractRotation(m);
    return out.copy(lens(then.half).invert()).multiply(turn(then.m).transpose()).multiply(shift).multiply(turn(now.m)).multiply(lens(now.half));
  }

  // Puts the camera on the picture's own move, as far along as the walk's camera is, and draws
  function draw(pr, sun, white) {
    // turned on its side, a phone needs the whole picture: the cut ones are let go and decoded again
    if (narrow && camera.aspect >= 0.75) { narrow = false; PART.copy(WHOLE); u.mc.value.copy(WHOLE); Object.values(sets).forEach((set) => set.forEach(release)); }
    if (go) { setTimeout(go, 800); go = null; }
    const alpha = amount(pr);
    const start = Math.max(0.02, (lead ? lead.from : FROM) - 0.02);
    if (!list.length && was !== null && was <= start && pr > start) off = true;
    was = pr;
    camera.clearViewOffset();
    if (!alpha) return false;
    const e = T.MathUtils.clamp((camera.position.x - P0[0]) / (P1[0] - P0[0]), 0, 1);
    const t = pr > 0.955 ? 1 : pr < 0.88 ? 0 : e;
    // before the window the pictures follow the scroll; after it they were spaced by smoothstep: invert it
    const early = lead && pr < lead.to ? among(pr) : null;
    const f = early !== null ? early - (lead.cams.length - 1) : LAST * (0.5 - Math.sin(Math.asin(1 - 2 * t) / 3));
    let lo = list[0], hi = list[list.length - 1];
    for (const k of list) { if (k <= f) lo = k; if (k >= f) { hi = k; break; } }
    const fast = Math.abs(f - lastF) > 1;  // more than a picture a frame: the small ones serve
    lastF = f;
    if (!fast) { hold("car", (k) => Math.abs(k - f) <= AHEAD, f); hold("plate", (k) => Math.abs(k - f) <= AHEAD && (!lean || small.has(k)), f); }
    const first = best(lo), second = best(hi);
    if (!first || !second) { camera.updateProjectionMatrix(); return false; }
    let [s0, c0] = first.tex, [s1, c1] = second.tex, m0 = first.m, m1 = second.m, mix = hi === lo ? 0 : T.MathUtils.smoothstep((f - lo) / (hi - lo), pr < 0.37 ? 0.45 : 0.3, pr < 0.37 ? 0.55 : 0.7), stirring = false;  // out of the set, near things shift against far ones: a short blend doubles less
    // standing at the end, the leaves stir; the cycle starts from the walk's last picture
    if (poses && t === 1) {
      since ||= performance.now();
      const at = ((performance.now() - since) / CYCLE) % 1 * poses, k = Math.floor(at);
      hold("wind", (j) => (j - k + poses) % poses <= 3);
      const now = sets.wind.get(k).tex, next = sets.wind.get((k + 1) % poses).tex;
      if (now && next) { [s0, c0] = now; [s1, c1] = next; m0 = m1 = PART; mix = at - k; stirring = true; }
    } else { since = 0; hold("wind", (j) => j <= 2); }
    u.ma.value.copy(m0); u.mb.value.copy(m1); u.a.value = s0; u.b.value = s1; u.c.value = c0; u.d.value = c1; u.mixF.value = mix;
    u.alpha.value = alpha;
    // the car between two pictures takes the nearer one, so its edges never double
    const car_ = sets.car.get(f - lo < hi - f ? lo : hi), near = car_ && car_.tex;  // the same one the warp wc takes
    parked = !car.on && !!near;
    u.e.value = u.f.value = near ? near[0] : none; u.g.value = u.h.value = near ? near[1] : none; u.parked.value = parked ? 1 : 0;
    u.sun.value = sun; u.white.value = white;
    // the same camera as the pictures; a screen wider than they are shows less top and bottom
    let fov = 62 - 2 * t;
    camera.position.set(...P0).lerp(b.set(...P1), t); look.set(...L0).lerp(a.set(...L1), t);
    if (early !== null) {
      const j = Math.floor(early), one = lead.cams[j], two_ = lead.cams[Math.min(j + 1, lead.cams.length - 1)], m = early - j;
      camera.position.set(...one.p).lerp(b.set(...two_.p), m); look.set(...one.l).lerp(a.set(...two_.l), m);
      fov = one.fov + (two_.fov - one.fov) * m;
    }
    // the walk's bob: the pictures are taken without it, and the warp carries it
    if (pr > WALK[0] && pr < WALK[1]) {
      const w = (pr - WALK[0]) / (WALK[1] - WALK[0]), fade = Math.sin(w * Math.PI), ph = w * STEPS * Math.PI * 2;
      camera.position.y -= (0.5 - 0.5 * Math.cos(ph)) * 0.028 * fade; camera.position.z += Math.sin(ph / 2) * 0.012 * fade;
    }
    camera.lookAt(look);
    camera.rotateZ(roll(pr));
    const near_ = f - lo < hi - f ? lo : hi;
    if (stirring) [u.wa, u.wb, u.wc].forEach((w) => w.value.identity());
    else {
      camera.updateMatrixWorld(); const now = { p: camera.position.clone(), m: camera.matrixWorld.clone(), half: Math.tan(T.MathUtils.degToRad(fov / 2)) };
      const set = pr < 0.37;
      warp(u.wa.value, now, pose(first.k), set); warp(u.wb.value, now, pose(second.k), set); warp(u.wc.value, now, pose(near_), set);
    }
    const half = Math.tan(T.MathUtils.degToRad(fov / 2)), wider = camera.aspect > ASPECT;
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(wider ? (half * ASPECT) / camera.aspect : half));
    const w = wider ? 1 : camera.aspect / ASPECT;
    // a phone held upright looks a little left at the window, so the whole car is on screen
    const pan = w < 0.6 ? -0.095 * (1 - t) * T.MathUtils.smoothstep(pr, 0.37, 0.51) : 0;  // not on the way out of the set, which is centred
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
    if (worker) worker.terminate();
    Object.values(sets).forEach((set) => set.forEach(release));
    sheets.forEach((t) => { t.image.close(); t.dispose(); });
    none.dispose();
    plate.geometry.dispose(); plate.material.dispose();
  }

  return { draw, show, amount, dispose, ready, soon: (ms) => Promise.race([small, new Promise((r) => setTimeout(r, ms))]), ease: () => { lean = true; } };
}
