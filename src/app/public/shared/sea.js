// src/app/public/shared/sea.js - Sentinel's landing sits on a dot lattice that behaves like a shallow rectangular pool seen from above. A slow swell, new on each visit, whose
// peaks stand in different places, at different heights, and move at different paces (water() below), keeps the dots rising and falling; when the words of "engineering for" move (on their own, a swipe, a drag, a wheel, a key), the strip pushes the water the way it moves, so a
// wave runs out left or right, weakens as it goes, and comes back off the pool's edges. A finger, or a mouse with its button held, leaves a smaller wake as it moves, and a click or tap a ring; a pointer only passing over does nothing. Dots grow and brighten on a crest and turn greener toward the middle word, never opaque.
// The water is a damped 2D wave equation on a grid twice as fine as the dots (the two-buffer height field of Hugo Elias's water and jQuery Ripples), with mirrored edges so waves
// reflect. Steps run at a fixed 60 per second; the last frame holds off screen, in a hidden tab, and while something covers the page (js/frame.js, shared:cover). Under the Matrix look, or half a
// minute into a hidden tab, the canvas gives its memory back, and it is drawn again before it shows. Reduced motion and the site's motion setting draw it once, still
// The landing (js/hero-sea.js) and every sign-in page (shared/site-frame.js) draw it from here. `hero` is the box it covers, `strip` the row of moving words, `center` the element
// the dots turn greener toward where there is no strip, and `quiet` the elements whose words, logos, and icons the dots stay clear of, by their shape
export function sea({ hero, strip = null, center = () => null, quiet: words = () => [] }) {
  const cv = document.createElement("canvas");
  cv.className = "hero-sea"; cv.setAttribute("aria-hidden", "true");
  hero.prepend(cv);
  const root = document.documentElement, reduceQ = matchMedia("(prefers-reduced-motion: reduce)"), coarse = matchMedia("(pointer: coarse)").matches;

  const pool = water({ live: () => raf }), field = lattice(cv, pool);

  let W = 0, H = 0, dpr = 1;

  // The stylesheet puts the two tokens on the canvas (its color and its outline color), so a theme's own values and light-dark() are worked out by the browser. They are read back as
  // sRGB numbers off a one-pixel canvas, whatever color syntax they came in
  const probe = document.createElement("canvas"); probe.width = probe.height = 1;
  const pc = probe.getContext("2d", { willReadFrequently: true });
  const rgb = (v) => { pc.clearRect(0, 0, 1, 1); pc.fillStyle = v; pc.fillRect(0, 0, 1, 1); return [...pc.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  // Eight steps from the page's muted ink to its green: a dot takes the one for how near the middle word it is
  const LV = 8;
  const paint = () => {
    const cs = getComputedStyle(cv), ink = rgb(cs.outlineColor), green = rgb(cs.color);
    field.colors(Array.from({ length: LV }, (_, i) => ink.map((v, k) => Math.round(v + (green[k] - v) * i / (LV - 1)))));
  };

  // The lattice and the pool are as wide as the window (the hero stops at the page's width, so the canvas reaches past it on both sides) and as tall as the hero. A new size keeps the
  // water already there, so the box opening under the line or a phone's toolbar does not blank it
  const size = () => {
    const r = hero.getBoundingClientRect(), w = root.clientWidth, h = Math.round(r.height), d = Math.min(2, devicePixelRatio || 1);
    cv.style.left = -r.left + "px";
    if (w === W && h === H && d === dpr && cv.width) return false;
    W = w; H = h; dpr = d;
    cv.style.width = W + "px"; cv.style.height = H + "px";
    cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr));
    field.fit(W, H, dpr);
    return true;
  };

  // Where things are, read once a frame: the middle word's center, the strip's height, and where each turning word is
  let wx = 0, wy = 0, wh = 0, ox = 0, oy = 0, stood = "";
  const written = shape(), turning = strip ? stamps() : null;
  const place = () => {
    const o = cv.getBoundingClientRect(), r = (strip ?? center())?.getBoundingClientRect() ?? o;
    ox = o.left; oy = o.top;
    wx = r.left + r.width / 2 - o.left; wy = r.top + r.height / 2 - o.top; wh = r.height;
    const list = [...words()], now = list.map((el) => { const b = el.getBoundingClientRect(); return [b.left - ox, b.top - oy, b.width, b.height].map(Math.round); }).join("|") + [W, H, document.fonts.status];
    if (now !== stood) { stood = now; written.look(list); const m = written.lay(ox + scrollX, oy + down(), W, H); if (m) field.mask(m); }
    // The turning words keep the dots clear of their letters as everything else does, each by a stamp of its own shape that goes where the word goes
    if (turning) field.stamps(turning.at(strip.querySelectorAll(".pf-t"), strip, ox, oy));
  };

  // A frame: the dots are stronger, larger, and greener toward the middle word
  const draw = (now) => {
    const R2 = (Math.max(W, H) * .3) ** 2;
    field.draw(now / 1000, { near: (x, y) => { const dx = x - wx, dy = (y - wy) * 1.25; return R2 / (R2 + dx * dx + dy * dy); }, tone: (x, y, e, near) => Math.round(near ** .7 * (LV - 1)) });
  };

  // Running: steps at a fixed rate from an accumulator (at most four a frame, so a stalled tab does not race to catch up); a phone draws 30 frames a second,
  // which halves its work and is plenty for water this slow. That is a time, not every other frame: an iPhone saving power gives a page only 30, and half of those would stutter
  // The swell keeps its own time, which stops with the drawing, so it goes on from where it held
  let lastLeft = strip?.scrollLeft ?? 0, raf = 0, acc = 0, last = 0, seen = true, drawn = 0, on = false, clock = performance.now(), away = 0;
  const still = () => reduceQ.matches || root.dataset.motion === "off";
  const shown = () => getComputedStyle(cv).display !== "none" && W > 0 && H > 0;
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const since = Math.min(100, now - (last || now)); last = now;
    acc += since; clock += since;
    const n = Math.min(4, Math.floor(acc / WATER_STEP));
    if (n) {
      acc = n === 4 ? 0 : acc - n * WATER_STEP;
      // A jump of more than half the strip is the row being rewound to its middle copy, not motion
      const left = strip?.scrollLeft ?? 0, d = left - lastLeft; lastLeft = left;
      place();
      const v = strip && Math.abs(d) < strip.clientWidth / 2 ? d / n : 0;
      pool.stir(n, ox, oy, v);
      for (let i = 0; i < n; i++) { if (v) pool.push(wx, wy, wh, v); pool.step(); }
    } else return;
    if (coarse && now - drawn < 25) return;
    drawn = now;
    draw(clock);
  };
  const free = () => { cv.width = cv.height = 0; written.free(); turning?.free(); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; last = 0; acc = 0; pool.drop(); };
  const run = () => {
    stop(); clearTimeout(away);
    if (getComputedStyle(cv).display === "none") { free(); return; }
    if (document.hidden) away = setTimeout(free, 30000); else if (!cv.width) { size(); place(); draw(still() ? 0 : clock); }
    if (!shown()) return;
    if (still()) { pool.level(); place(); draw(0); reveal(); return; }
    if (!on && !document.hidden) { place(); draw(clock); reveal(); }
    if (!seen || document.hidden || window.n1Covered?.()) return;
    lastLeft = strip?.scrollLeft ?? 0;
    raf = requestAnimationFrame(loop);
  };
  // Shown only once a frame is drawn, by a fade, so the first screen never shows an empty or half-drawn lattice
  const reveal = () => { if (!on) { on = true; requestAnimationFrame(() => cv.classList.add("on")); } };

  paint(); size(); run();
  const resized = () => { if (document.hidden || getComputedStyle(cv).display === "none" || !size() || !shown()) return; place(); draw(still() ? 0 : clock); if (!raf) run(); };
  // stop() takes every listener, observer, and the canvas away
  const gone = new AbortController(), signal = gone.signal, eyes = [];
  const watching = (o, ...on) => { eyes.push(o); o.observe(...on); };
  watching(new ResizeObserver(resized), hero);
  addEventListener("resize", resized, { signal });
  watching(new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; run(); }), hero);
  // Dots that stand still under a page that scrolls (a sign-in's) keep clear of its words as they move
  addEventListener("scroll", () => { if (raf || !cv.width || !shown()) return; const was = stood; place(); if (was !== stood) draw(still() ? 0 : clock); }, { passive: true, signal });
  document.addEventListener("visibilitychange", run, { signal });
  document.addEventListener("n1:cover", run, { signal });
  reduceQ.addEventListener("change", run, { signal });
  // The look, the light or dark pair, and the motion setting all live on the root: a change repaints the colors (again once a theme's cross-fade has ended) and decides again
  // whether to run, restarting only if that answer changed
  let state = "", later = 0;
  const key = () => [shown(), still()].join();
  const repaint = () => { if (!raf && cv.width && shown() && (seen || still())) draw(still() ? 0 : clock); }; // a frame that stands takes the new colors too; one scrolled past gets them as it comes back
  const changed = () => {
    paint(); clearTimeout(later); later = setTimeout(() => { paint(); repaint(); }, 800);
    const k = key(); if (k !== state) { state = k; run(); } else repaint();
  };
  state = key();
  watching(new MutationObserver(changed), root, { attributes: true, attributeFilter: ["data-effects", "data-pair", "data-pair-mode", "data-motion", "class"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", changed, { signal });
  return { stop() { stop(); clearTimeout(away); clearTimeout(later); gone.abort(); pool.stop(); eyes.forEach((o) => o.disconnect()); free(); cv.remove(); } };
}

// The lattice of dots on water, for every surface that has one: sea() above, and bright's backdrop (neon1-bright apps/web/src/ui/backdrop.tsx). It alone says how far apart the dots
// are, how big one is, and how strong, and it reads the water under each, so a dot is the same dot on every product; nothing that uses it sets a spacing, a radius, or a strength.
//   spacing(width)      how far apart the dots are at that width: --dot-gap, three quarters of it under 720px
//   fit(w, h, dpr, row) lays the lattice over w by h pixels and fits the water to it; `row` is the row of a longer page it starts at. Gives { gap, cols, rows, padX }
//   colors(inks)        the colors a dot can take, each [red, green, blue]; the first is a dot at rest
//   mask(canvas)        keeps the dots out from under what is on it (shape() below)
//   stamps(list)        keeps them out from under words that move (stamps() below), set again as they move
//   draw(t, how)        a frame at `t` seconds. how.near(x, y), from 0 to 1, makes dots stronger and a little larger (the landing's middle word); without it every dot is as strong
//                       as the landing's are a third of a window from that word, so a page of them has the landing's weight; how.tone(x, y, e, near) picks a dot's
//                       color from colors() by its place, its height `e` from -1 to 1, and its nearness
const LATTICE = { radius: 1.55, touch: 1.3, rest: .2, near: .34, even: .65, crest: .7, rise: .75, light: .1, strengths: 16, most: .8 };
export function lattice(cv, pool) {
  const pen = dots(cv), coarse = matchMedia("(pointer: coarse)").matches, L = LATTICE, AL = L.strengths;
  let W = 0, H = 0, dpr = 1, gap = 24, cols = 0, rows = 0, padX = 0;
  const spacing = (width) => {
    cv.style.columnGap = "var(--dot-gap, var(--sp-5-0, 1.5rem))"; // read back in pixels, whatever unit the token is in
    return (parseFloat(getComputedStyle(cv).columnGap) || 24) * (width < 720 ? .75 : 1);
  };
  return {
    spacing, mask: (canvas) => pen.mask(canvas), stamps: (list) => pen.stamps(list),
    fit(w, h, d, row = 0) {
      W = w; H = h; dpr = d; gap = spacing(W);
      cols = Math.floor(W / gap) + 1; rows = Math.floor(H / gap) + 1; padX = (W - (cols - 1) * gap) / 2;
      pool.fit({ cols, rows, gap, padX, W, H, row });
      return { gap, cols, rows, padX };
    },
    // Each color in sixteen strengths, so a frame works out no new colors
    colors(inks) { pen.colors(inks.flatMap((c) => Array.from({ length: AL }, (_, j) => [...c, L.most * (j + 1) / AL]))); },
    // Each dot reads the water under it plus the swell, and grows and brightens on a crest (a little more on the side facing the light)
    draw(t, { near = null, tone = null } = {}) {
      const r0 = coarse ? L.touch : L.radius, heights = pool.heights(t);
      pen.start(W, H, dpr, cols * rows);
      for (let j = 0; j < rows; j++) {
        const y = (j + .5) * gap;
        for (let i = 0; i < cols; i++) {
          const x = i * gap + padX, e = Math.tanh(heights[j * cols + i]), slope = Math.tanh(2 * pool.slope(i, j)), by = near ? near(x, y) : L.even;
          const a = (L.rest + L.near * by) * (1 + L.crest * e) + L.light * Math.max(0, slope);
          pen.dot(x, y, r0 * (1 + L.rise * e) * (1 + .25 * by), (tone ? tone(x, y, e, by) : 0) * AL + Math.max(0, Math.min(AL - 1, Math.round(a / L.most * AL) - 1)));
        }
      }
      pen.end();
    },
  };
}

// Draws a frame of dots on a canvas, for lattice() above and nothing else. It is exported only for the bright release that is live now, which loads this file and still draws its own
// dots; take the export away once bright's release that draws through lattice() is live. Give it colors([[red, green, blue, strength], ...]) once, then for each frame start() with the
// size and how many dots, dot(x, y, radius, color) for each, and end(). mask(canvas) keeps them out from under what is on it, stretched to fit: a dot there shrinks away whole, so none is ever cut in half. The graphics chip draws them all in one call. As circles on a plain canvas the same frame held an Intel MacBook Pro to
// 8 frames a second, since the browser cuts every circle into triangles first; that is still how they are drawn where there is no WebGL, or only a slow software one
export function dots(cv) {
  // A dot is a square point a pixel wider than itself; its edge fades over that pixel
  const page = chip(cv, `attribute vec3 dot; attribute vec4 ink; uniform vec2 size; uniform float dpr; varying vec4 color; varying float rad;
    void main() { rad = dot.z * dpr; color = vec4(ink.rgb * ink.a, ink.a); gl_Position = vec4(dot.xy / size * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); gl_PointSize = 2. * rad + 2.; }`,
  `varying vec4 color; varying float rad;
    void main() { gl_FragColor = color * clamp(rad + .5 - length(gl_PointCoord - .5) * (2. * rad + 2.), 0., 1.); }`, ["dot", "ink"]);
  const pen = page ? onChip(page) : onCanvas(cv);
  let words = null, sx = 1, sy = 1, moving = [];
  return {
    ...pen,
    mask(canvas) { words = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height); },
    // Words that move: each a stamp from stamps().at(), set again whenever they have moved
    stamps(list) { moving = list; },
    start(w, h, d, most) { if (words) { sx = words.width / w; sy = words.height / h; } pen.start(w, h, d, most); },
    dot(x, y, r, color) {
      let left = words ? 1 - (words.data[4 * (Math.min(words.height - 1, Math.max(0, y * sy | 0)) * words.width + Math.min(words.width - 1, Math.max(0, x * sx | 0))) + 3] || 0) / 255 : 1;
      for (const m of moving) {
        const u = (x - m.x) * m.k | 0, v = (y - m.y) * m.k | 0; if (u < 0 || v < 0 || u >= m.w || v >= m.h || x < m.left || x > m.right) continue;
        left = Math.min(left, 1 - m.a[v * m.w + u] / 255);
      }
      if (left > .5) pen.dot(x, y, r * left, color); // less than half a dot reads as a stray period
    },
  };
}

// The graphics chip, ready to draw one kind of thing on a canvas: dots() above, and bright's contours. Null where there is no WebGL, or only a slow software one. draw(put) clears the canvas and
// calls put(gl, uniform) to draw on it; after the browser takes a drawing back and returns it, the last one is drawn again. mask(canvas) rubs the drawing out under whatever is on that canvas,
// stretched to fit (bright's contours, under its words): a fragment shader multiplies by clear()
export function chip(cv, vert, frag, attributes = []) {
  const gl = cv.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const HEAD = "precision highp float; uniform sampler2D words; uniform vec2 screen; float clear() { return 1. - texture2D(words, gl_FragCoord.xy / screen).a; }";
  let places = {}, last = null, words = null, fresh = true;
  const uniform = (name) => (places[name] ??= gl.getUniformLocation(gl.getParameter(gl.CURRENT_PROGRAM), name));
  const build = () => {
    const prog = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, "precision highp float; " + vert], [gl.FRAGMENT_SHADER, HEAD + frag]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(prog, s); }
    attributes.forEach((name, i) => gl.bindAttribLocation(prog, i, name));
    gl.linkProgram(prog); gl.useProgram(prog); places = {}; fresh = true;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [key, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  };
  build();
  const draw = (put) => {
    last = put;
    if (gl.isContextLost()) return;
    if (fresh) { fresh = false; if (words) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, words); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }
    gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(uniform("screen"), cv.width, cv.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    put(gl, uniform);
  };
  // The browser takes the oldest drawings back when a person has many open; one that is seen again is made again
  cv.addEventListener("webglcontextlost", (e) => e.preventDefault());
  cv.addEventListener("webglcontextrestored", () => { build(); if (last) draw(last); });
  return { draw, mask(canvas) { words = canvas; fresh = true; } };
}

function onChip(page) {
  const BYTES = 16; // three numbers for the place and radius, and four bytes for the color
  let n = 0, at = new Float32Array(0), ink = new Uint32Array(0), palette = new Uint32Array(0), w = 1, h = 1, d = 1;
  const put = (gl, uniform) => {
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, BYTES, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, BYTES, 12);
    gl.bufferData(gl.ARRAY_BUFFER, at, gl.DYNAMIC_DRAW);
    gl.uniform2f(uniform("size"), w, h); gl.uniform1f(uniform("dpr"), d);
    gl.drawArrays(gl.POINTS, 0, n);
  };
  return {
    colors(list) { palette = new Uint32Array(Uint8Array.from(list.flatMap(([r, g, b, a]) => [r, g, b, a * 255])).buffer); },
    start(...to) { let most; [w, h, d, most] = to; n = 0; if (at.length !== most * 4) { at = new Float32Array(most * 4); ink = new Uint32Array(at.buffer); } },
    dot(x, y, r, color) { const k = 4 * n++; at[k] = x; at[k + 1] = y; at[k + 2] = r; ink[k + 3] = palette[color]; },
    end() { page.draw(put); },
  };
}

function onCanvas(cv) {
  const g = cv.getContext("2d", { alpha: true });
  let styles = [], paths = [];
  return {
    colors(list) { styles = list.map(([r, g, b, a]) => `rgba(${r},${g},${b},${a.toFixed(3)})`); },
    start(w, h, d) { g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); paths = []; },
    dot(x, y, r, color) { const path = paths[color] ||= new Path2D(); path.moveTo(x + r, y); path.arc(x, y, r, 0, 6.2832); },
    // Dots of one color go down in one fill, a few dozen a frame in place of one for each dot
    end() { paths.forEach((path, color) => { g.fillStyle = styles[color]; g.fill(path); }); },
  };
}

// The water itself, for anything that draws it: sea() above, and bright's backdrop (neon1-bright apps/web/src/ui/backdrop.tsx). Fit it to a lattice, then on each frame stir() it with the
// steps that are due, step() it that many times, and read heights() and slope(). `live` says whether it is being drawn, so a press while it rests is not saved up for later. `seed` fixes
// the swell, which is otherwise new on every visit (a test gives one)
export const WATER_STEP = 1000 / 60;
export function water({ live = () => true, seed = Math.random() * 2 ** 32 } = {}) {
  // Tuning: wave speed (grid cells a step, squared, under the 0.5 stability bound), how much of its motion the water keeps a step, and how fast its level evens out
  const C2 = .35, KEEP = .982, LEVEL = 1e-4;
  // How strong each thing is that moves it: a moving row's push, a pressed mouse's or finger's wake, a tap's ring, and the swell
  const FORCE = { push: .07, wake: .085, tap: 3, swell: .275 };
  // The swell is a rough sea seen from above, made new on each visit: SWELL.waves trains of waves that come from every side, spread evenly round the whole circle, each with its own
  // length (in dot spacings) and start. Waves that meet from all sides don't make bands: they make separate peaks and hollows that rise, merge, split, and sink, and no heading rules
  // (a field of waves from every direction is the standard picture of a confused sea, and of M. V. Berry's random waves). A wave's pace follows its length the way deep water's does
  // (the rate is `pace` times the square root of the wavenumber), so the trains slide through each other at different speeds and the pattern never comes round again. Each train is
  // strong in some places and all but flat in others: slow noise, `patch` spacings across, that rides along at the train's group speed (half a crest's) and changes shape at `turn` a
  // second. So where the peaks stand, how high they are, and how fast that part of the water moves all differ from place to place and moment to moment, with no drift one way.
  // Over all of it lies the weather: slower, wider noise (`weather` spacings across) that takes a part of the water from `calm`, a fine even chop, to `rough`, and back. And a crest is
  // narrower and higher than a trough is deep, as on real water (`peak` bends the height that way and leaves its average alone).
  // Prior art: sums of sines for open water (Fournier and Reeves; Tessendorf's "Simulating Ocean Water" for the dispersion and wave groups) and Ken Perlin's lattice noise with his
  // fifth-degree fade; no code is taken from them
  const SWELL = { waves: 13, short: 4, long: 20, pace: .66, patch: 10, turn: .07, every: 3, weather: 15, change: .04, calm: .45, rough: 1.8, peak: .9, top: .9, long_first: .9 };
  const rnd = dice(seed), TAU = 2 * Math.PI, turn0 = rnd() * TAU, salt = rnd() * 2 ** 32 | 0;
  // Which slice of the circle each length heads into: shuffled, so the long waves don't all come from one side
  const slice = Array.from({ length: SWELL.waves }, (_, i) => i);
  for (let i = slice.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [slice[i], slice[j]] = [slice[j], slice[i]]; }
  const SEA = slice.map((at, i) => {
    const len = SWELL.short * (SWELL.long / SWELL.short) ** ((i + rnd()) / SWELL.waves), dir = turn0 + TAU * (at + .15 + .7 * rnd()) / SWELL.waves;
    const k = TAU / len, w = SWELL.pace * Math.sqrt(k), ux = Math.cos(dir), uy = Math.sin(dir), run = w / k / 2 / SWELL.patch;
    return { kx: ux * k, ky: uy * k, w, a: len ** SWELL.long_first, p: rnd() * TAU, ox: rnd() * 512, oy: rnd() * 512, oz: rnd() * 512, rx: ux * run, ry: uy * run };
  });
  { const all = Math.hypot(...SEA.map((w) => w.a)); for (const w of SEA) w.a /= all; }
  // Smooth noise from 0 to 1 at a point in space and time: a number for every corner of a lattice of cubes, blended by Perlin's fade
  const corner = (x, y, z) => { let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1) ^ salt; h = Math.imul(h ^ h >>> 15, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return ((h ^ h >>> 16) >>> 0) / 2 ** 32; };
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), mix = (a, b, t) => a + (b - a) * t;
  const noise = (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = fade(x - xi), v = fade(y - yi), t = fade(z - zi);
    return mix(mix(mix(corner(xi, yi, zi), corner(xi + 1, yi, zi), u), mix(corner(xi, yi + 1, zi), corner(xi + 1, yi + 1, zi), u), v),
      mix(mix(corner(xi, yi, zi + 1), corner(xi + 1, yi, zi + 1), u), mix(corner(xi, yi + 1, zi + 1), corner(xi + 1, yi + 1, zi + 1), u), v), t);
  };
  // How strong a train is at a place, from nothing to SWELL_TOP: flat over about a third of the water, full over another third
  // The swell's own average of height squared, which `peak` takes back out
  const MEAN = .055;
  const SWELL_TOP = 1.7, strength = (n) => { const t = Math.min(1, Math.max(0, (n - .32) / .36)); return SWELL_TOP * t * t * (3 - 2 * t); };
  let cols = 0, rows = 0, gap = 1, padX = 0, W = 0, H = 0, row = 0, sw = 0, sh = 0, cur = null, prev = null, nxt = null, quiet = true, sum = new Float32Array(0);
  let gw = 0, gh = 0, patch = [], across = new Float32Array(0), sky = new Float32Array(0), over = new Float32Array(0);

  // The water has half the lattice's spacing and a cell of margin all round for the mirrored edge. A new size keeps the water already there. `row` says which row of a longer page the
  // lattice starts at (bright's covers the window and some way past it): when that changes, the water and the swell keep their places on the page
  const fit = (to) => {
    const down = 2 * ((to.row ?? 0) - row);
    ({ cols, rows, gap, padX, W, H, row = 0 } = to);
    const ow = sw, oh = sh, oc = cur, op = prev;
    sw = 2 * cols + 2; sh = 2 * rows + 2; sum = new Float32Array(cols * rows);
    gw = Math.ceil((cols - 1) / SWELL.every) + 2; gh = Math.ceil((rows - 1) / SWELL.every) + 2; patch = SEA.map(() => new Float32Array(gw * gh)); across = new Float32Array(SEA.length * gw); sky = new Float32Array(gw * gh); over = new Float32Array(gw);
    cur = new Float32Array(sw * sh); prev = new Float32Array(sw * sh); nxt = new Float32Array(sw * sh);
    if (oc) for (let y = Math.max(0, -down); y < Math.min(oh - down, sh); y++) for (let x = 0; x < Math.min(ow, sw); x++) { cur[y * sw + x] = oc[(y + down) * ow + x]; prev[y * sw + x] = op[(y + down) * ow + x]; }
  };
  const level = () => { cur?.fill(0); prev?.fill(0); quiet = true; };

  // One step of the water. Interior cells take the wave equation; the margin copies its inner neighbor first, so the slope at the edge is zero and a wave reflects upright
  const step = () => {
    if (quiet) return;
    for (let x = 1; x < sw - 1; x++) { cur[x] = cur[sw + x]; cur[(sh - 1) * sw + x] = cur[(sh - 2) * sw + x]; }
    for (let y = 0; y < sh; y++) { cur[y * sw] = cur[y * sw + 1]; cur[y * sw + sw - 1] = cur[y * sw + sw - 2]; }
    let peak = 0;
    for (let y = 1; y < sh - 1; y++) {
      for (let x = 1, i = y * sw + 1; x < sw - 1; x++, i++) {
        const h = cur[i], v = h + KEEP * (h - prev[i]) + C2 * (cur[i - 1] + cur[i + 1] + cur[i - sw] + cur[i + sw] - 4 * h) - LEVEL * h;
        nxt[i] = v; const a = v < 0 ? -v : v; if (a > peak) peak = a;
      }
    }
    const t = prev; prev = cur; cur = nxt; nxt = t;
    if (peak < 6e-3) level();
  };

  // The height at every dot, row by row: the water plus the swell at `t` seconds. Each swell wave splits into a part by column and a part by row (the sine of a sum), so a dot costs two
  // products a wave, not a sine. A train's strength is worked out at every third dot each way and read between them, which the eye can't tell from the noise itself
  const heights = (t) => {
    const G = SWELL.every, col = SEA.map((w) => Array.from({ length: cols }, (_, i) => [w.a * Math.sin(w.kx * i - w.w * t + w.p), w.a * Math.cos(w.kx * i - w.w * t + w.p)]));
    SEA.forEach((w, q) => {
      const z = w.oz + t * SWELL.turn, dx = w.ox - w.rx * t, dy = w.oy - w.ry * t + row / SWELL.patch;
      for (let y = 0, n = 0; y < gh; y++) for (let x = 0; x < gw; x++) patch[q][n++] = strength(noise(x * G / SWELL.patch + dx, y * G / SWELL.patch + dy, z));
    });
    for (let y = 0, n = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const v = noise(x * G / SWELL.weather + SEA[0].oz, (y * G + row) / SWELL.weather + SEA[1].oz, SEA[2].oz + t * SWELL.change), f = Math.min(1, Math.max(0, (v - .3) / .4)); sky[n++] = SWELL.calm + (SWELL.rough - SWELL.calm) * f * f * (3 - 2 * f); }
    for (let j = 0, n = 0; j < rows; j++) {
      const at = SEA.map((w) => [Math.cos(w.ky * (row + j)), Math.sin(w.ky * (row + j))]), gy = j / G | 0, ty = j / G - gy;
      for (let x = 0, k = gy * gw; x < gw; x++, k++) over[x] = sky[k] + (sky[k + gw] - sky[k]) * ty;
      for (let q = 0; q < at.length; q++) for (let x = 0, k = gy * gw; x < gw; x++, k++) across[q * gw + x] = patch[q][k] + (patch[q][k + gw] - patch[q][k]) * ty;
      for (let i = 0; i < cols; i++, n++) {
        const gx = i / G | 0, tx = i / G - gx;
        let s = 0;
        for (let q = 0; q < at.length; q++) { const k = q * gw + gx; s += (across[k] + (across[k + 1] - across[k]) * tx) * (col[q][i][0] * at[q][0] + col[q][i][1] * at[q][1]); }
        const v = SWELL.top * Math.tanh(FORCE.swell * s * (over[gx] + (over[gx + 1] - over[gx]) * tx) / SWELL.top); // never past `top`, however many trains meet
        sum[n] = cur[(2 * j + 1) * sw + 2 * i + 1] + v + SWELL.peak * (v * v - MEAN);
      }
    }
    return sum;
  };
  const slope = (i, j) => { const k = (2 * j + 1) * sw + 2 * i + 1; return cur[k + 1] - cur[k - 1]; };

  // A wave sent one way, the way a paddle works: water piles up ahead and runs off that way as a crest, and a shallower dip runs off behind. A bump put in this step and, one step back
  // along its way, in the last one is a wave already traveling, so each half goes in its own direction. (x, y) is on the canvas in pixels, (ux, uy) the unit heading, and the last three
  // are in cells of the water: its size along the heading and across it, and how far ahead and behind the two halves start. With no heading it is a drop, which spreads as a ring
  const wave = (x, y, ux, uy, amp, along, across, off) => {
    const cx = (x - padX) / gap * 2 + 1, cy = y / gap * 2, c = Math.sqrt(C2), R = off + 2.6 * Math.max(along, across), ring = !ux && !uy;
    const x0 = Math.max(1, Math.floor(cx - R)), x1 = Math.min(sw - 2, Math.ceil(cx + R)), y0 = Math.max(1, Math.floor(cy - R)), y1 = Math.min(sh - 2, Math.ceil(cy + R));
    const bump = (p, at) => Math.exp(-((p - at) ** 2) / (2 * along * along));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const dx = i - cx, dy = j - cy, k = j * sw + i;
      if (ring) { const h = amp * bump(Math.hypot(dx, dy), 0); cur[k] += h; prev[k] += h; continue; }
      const p = dx * ux + dy * uy, q = dy * ux - dx * uy, a = amp * Math.exp(-(q * q) / (2 * across * across));
      cur[k] += a * (bump(p, off) - .5 * bump(p, -off)); prev[k] += a * (bump(p, off - c) - .5 * bump(p, c - off));
    }
    quiet = false;
  };

  // The push of a row of words `tall` pixels high around (x, y). It grows with the row's speed (d, in pixels a step), less than in proportion, so a slow turn still shows and a hard fling does
  // not swamp the pool
  const push = (x, y, tall, d) => wave(x, y, d > 0 ? -1 : 1, 0, FORCE.push * Math.min(Math.abs(d), 80) ** .7, 2.4, Math.max(2, tall / gap), 2.6);

  // The pressed mouse or finger: where it is in the window, where the water last felt it, and a tap waiting for the next frame. The listeners only take notes, and are passive, so scrolling, the
  // strip's swipe and the links behave as if they were not there. A finger is followed by its touch events, since its pointer events stop once the browser takes the move as a scroll
  let at = null, felt = null, held = false, tap = null, down = null;
  const note = (e) => { at = [e.clientX, e.clientY]; if (!felt) felt = at; };
  const lift = () => { at = felt = null; };
  // (ox, oy) is where the water starts in the window, and `moving` says that something else already pushes the water while it is held
  const stir = (n, ox, oy, moving = 0) => {
    if (tap) { const [x, y] = tap; tap = null; if (y > oy && y < oy + H) wave(x - ox, y - oy, 0, 0, FORCE.tap, 2, 2, 0); }
    if (!at) return;
    const [x0, y0] = felt, dx = at[0] - x0, dy = at[1] - y0, far = Math.hypot(dx, dy); felt = at;
    // While a hand is moving the words, their own push is the wave
    if (far < 1 || (held && moving)) return;
    // One small wave for each cell and a half or so of the path (at most eight), sharing the strength of the whole move, so a quick stroke leaves a line and not a row of blobs.
    // Water already high there takes less: a hand moving just as fast as the waves would otherwise ride its own crest and pile it up past the words' waves
    const m = Math.min(8, Math.ceil(far / gap)), amp = FORCE.wake * Math.min(far / n, 60) ** .9 * n / m;
    for (let i = 1; i <= m; i++) {
      const x = x0 + dx * i / m - ox, y = y0 + dy * i / m - oy;
      if (y <= 0 || y >= H || x <= 0 || x >= W) continue;
      const high = Math.abs(cur[Math.round(y / gap * 2) * sw + Math.round((x - padX) / gap * 2 + 1)]) || 0;
      if (high < 1.2) wave(x, y, dx / far, dy / far, amp * (1 - high / 1.2), 1.5, 1.7, 1.3);
    }
  };
  const gone = new AbortController(), signal = gone.signal;
  const heed = (type, f) => addEventListener(type, (e) => { if (live()) f(e); }, { passive: true, signal });
  heed("pointermove", (e) => { if (e.pointerType !== "touch" && down && e.buttons & 1) note(e); });
  heed("pointerdown", (e) => { if (!e.isPrimary) return; held = true; down = [e.clientX, e.clientY, e.timeStamp]; if (e.pointerType !== "touch") { lift(); if (!e.button) note(e); } });
  heed("pointerup", (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 10 && e.timeStamp - down[2] < 500) tap = down; });
  for (const type of ["pointerup", "pointercancel"]) addEventListener(type, (e) => { down = null; if (e.pointerType !== "touch") { held = false; lift(); } }, { signal });
  heed("touchstart", (e) => { lift(); note(e.touches[0]); });
  heed("touchmove", (e) => note(e.touches[0]));
  for (const type of ["touchend", "touchcancel"]) addEventListener(type, (e) => { if (!e.touches.length) { held = false; lift(); } }, { passive: true, signal });
  document.documentElement.addEventListener("pointerleave", lift, { signal });

  return {
    fit, level, step, heights, slope, push, stir,
    // The pressed place in the window, or null
    get at() { return at; },
    // Forget what is pressed, when the drawing rests; and take the listeners away
    drop() { tap = null; lift(); },
    stop() { gone.abort(); },
  };
}

// Random numbers from 0 to 1 that a seed fixes (mulberry32)
const dice = (seed) => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };

// How far down the page is. Where an iPhone's body scrolls in place of the window (html.body-scrolls, shared/ui/scroll.js), scrollY stays 0
const down = () => document.documentElement.classList.contains("body-scrolls") ? document.body.scrollTop : scrollY;

// The shape of what is written on a background, for anything that moves behind words: every letter, logo, and icon with the same room around it, and that room run together between letters, words, and lines, with
// no box. Map labels do the same with a halo (Mapbox's text-halo). shape() gives it as a mask for dots() and chip() above, solid where the background should be out:
//   look(elements, skip) notes what is written in them, wherever the page is scrolled to, but not in what matches `skip` (what stays put as the page scrolls); call it again when the words or their places change. True when something did
//   free()               gives its memory back while the page is out of sight
//   lay(x, y, w, h)      the mask for that part of the page, w by h pixels of the page at half that size, or null when it is the one given last
// Letters are drawn in the page's own fonts and grown by `room` and `join`; what that closes up (a gap between words, a notch at a line's end) is kept when the edge is taken back in by `join`, which leaves round corners.
// Both need how far each spot is from the edge, worked out by Felzenszwalb and Huttenlocher's distance transform, as in Mapbox's tiny-sdf. (A wide canvas stroke would be shorter, but Chrome leaves holes in small round letters.)
// The page is done in bands, each kept until its words change, and the next ones are made while the browser is idle, so a scroll finds them ready
const SHAPE = { room: 9, join: 8, soft: 1.5, scale: .5, band: 256, hole: 28 }; // in pixels of the page: clear around a letter, the widest notch closed (as a radius), how soft the edge is, and the widest hole filled
export function shape({ room = SHAPE.room, join = SHAPE.join, soft = SHAPE.soft } = {}) {
  const { scale: s, band } = SHAPE, reach = room + join, pad = Math.ceil((reach + join + soft + 2 + SHAPE.hole) * s) / s;
  // Kept in plain memory: on the graphics chip, drawing text here would hold tens of MB there for good
  const sheet = () => { const c = document.createElement("canvas"); return [c, c.getContext("2d", { willReadFrequently: true })]; };
  const [out, og] = sheet(), [pen, pg] = sheet();
  const seen = (el) => !el.checkVisibility || el.checkVisibility({ visibilityProperty: true }) || getComputedStyle(el).display === "contents"; // which has no box, though what is in it has
  const unseen = (el) => (el.offsetWidth === 1 && el.offsetHeight === 1) || (el.localName === "a" && /^inset\((50|100)%/.test(getComputedStyle(el).clipPath)); // words for screen readers alone, and a skip link at rest
  let bits = [], marks = "", bands = new Map(), wide = 0, given = "", view = [0, 0];

  // What is written: each piece's box on the page, and how to draw it there. Words are only split up once their band is drawn
  const look = (elements, skip = "script, style") => {
    const range = document.createRange(), found = [], X = scrollX, Y = down(), styles = new Map();
    const style = (el) => { let c = styles.get(el); if (!c) { const v = getComputedStyle(el); styles.set(el, c = { font: `${v.fontStyle} ${v.fontWeight} ${v.fontSize} ${v.fontFamily}`, gap: v.letterSpacing === "normal" ? "0px" : v.letterSpacing, turn: v.textTransform, line: v.textDecorationLine.includes("underline") ? parseFloat(v.fontSize) * .25 : 0 }); } return c; };
    // What a box around it cuts off isn't on the page: a closed fold is no height at all, yet the field in it keeps its own, and would clear a blank block under the fold.
    // Only hidden and clip count, since what a scroller holds comes into view. An absolute box is cut only from its containing block up
    const cuts = new Map(), OPEN = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
    const cutBy = (el) => {
      if (!el || el === document.body || el === document.documentElement) return OPEN;
      let c = cuts.get(el); if (c) return c;
      const v = getComputedStyle(el), x = /hidden|clip/.test(v.overflowX), y = /hidden|clip/.test(v.overflowY), r = (x || y) && el.getBoundingClientRect();
      c = { ...within(el) };
      if (x) { c.left = Math.max(c.left, r.left); c.right = Math.min(c.right, r.right); }
      if (y) { c.top = Math.max(c.top, r.top); c.bottom = Math.min(c.bottom, r.bottom); }
      cuts.set(el, c); return c;
    };
    const within = (el) => {
      let up = el.parentElement; const at = getComputedStyle(el).position;
      if (at === "fixed") return OPEN;
      if (at === "absolute") while (up && getComputedStyle(up).position === "static") up = up.parentElement;
      return cutBy(up);
    };
    const add = (b, kind, node, more) => {
      if (kind !== "line" && !(b.width > 1 && b.height > 1)) return;
      const c = node.nodeType === 3 ? cutBy(node.parentElement) : within(node);
      const left = Math.max(b.left, c.left), top = Math.max(b.top, c.top), w = Math.min(b.right, c.right) - left, h = Math.min(b.bottom, c.bottom) - top, cut = w < b.width || h < b.height;
      if (cut && !(w > 1 && h > 1)) return;
      found.push({ x: left + X, y: top + Y, w, h, kind, node, more, cut });
    };
    for (const root of elements) {
      if (!seen(root)) continue;
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) => n.nodeType === 1 && (n.matches(skip) || (n.localName === "canvas" && n.closest("[aria-hidden=true]")) || unseen(n) || !seen(n)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
      for (let n = root; n; n = walk.nextNode()) {
        if (n.nodeType === 3) { if (!n.data.trim()) continue; range.selectNodeContents(n); add(range.getBoundingClientRect(), "text", n, style(n.parentElement)); continue; }
        if (n instanceof SVGGeometryElement) { if (!n.closest("defs, mask, clipPath, symbol, pattern")) add(n.getBoundingClientRect(), "line", n); continue; }
        // A picture, or something small on a ground or in a frame of its own (a button, a tag, a mark), is its box
        const b = n.getBoundingClientRect(), picture = /^(img|video|canvas|iframe)$/.test(n.localName);
        if (picture || (b.width > 2 && b.width < 480 && b.height > 2 && b.height < 96 && !(n instanceof SVGElement))) {
          const cs = getComputedStyle(n), bare = (c) => /^(rgba\(.*, 0\)|transparent)$/.test(c) || / \/ 0\)$/.test(c);
          if (picture || !bare(cs.backgroundColor) || cs.backgroundImage !== "none" || (parseFloat(cs.borderTopWidth) && parseFloat(cs.borderLeftWidth) && !bare(cs.borderTopColor))) add(b, "box", n, Math.min(parseFloat(cs.borderTopLeftRadius) || 0, b.height / 2));
        }
        // Nor has a mark written before an item's words (a breadcrumb's "‹" or "/"): it starts where the item does
        if (n.localName === "li" && n.firstElementChild) { const cs = getComputedStyle(n, "::before"), size = parseFloat(cs.fontSize), mark = /^"(.+)"$/.exec(cs.content), at = n.firstElementChild.getBoundingClientRect(), from = b.left + parseFloat(getComputedStyle(n).paddingLeft); if (mark?.[1].trim() && at.left - from > size * .3) add(new DOMRect(from, at.top + (at.height - size * .7) / 2, Math.min(at.left - from, size * .6 * mark[1].length), size * .7), "box", n, 0); }
        // An arrow drawn after a link's words has no box of its own to ask for: it is what is left of the link past them
        if (n.localName === "a" && n.lastChild?.nodeType === 3) { const cs = getComputedStyle(n, "::after"), size = parseFloat(cs.width); if (cs.content === '""' && size > 2) { range.selectNodeContents(n.lastChild); const w = [...range.getClientRects()].at(-1), b = [...n.getClientRects()].at(-1); if (w && b && b.right - w.right > size * .6) add(new DOMRect(b.right - size, w.top + (w.height - size) / 2, size, size), "box", n, 0); } }
      }
    }
    const now = found.map((b) => [b.x, b.y, b.w, b.h].map((v) => Math.round(v * 2)) + (b.kind === "text" ? b.node.data + b.more.font : b.kind)).join("|");
    if (now === marks) return false;
    marks = now; bits = found; bands = new Map(); given = "";
    return true;
  };

  // One piece on the pen's sheet, which is in the page's pixels
  const draw = {
    text({ node, more: { font, gap, turn, line } }) {
      pg.font = font; if ("letterSpacing" in pg) pg.letterSpacing = gap;
      const range = document.createRange(), m = pg.measureText("x"), up = m.fontBoundingBoxAscent, tall = up + m.fontBoundingBoxDescent;
      const put = (from, to) => {
        range.setStart(node, from); range.setEnd(node, to);
        const rects = range.getClientRects(); if (!rects.length) return;
        // A word broken over two lines goes down a letter at a time, and so does a spaced one where a canvas can't space letters (Safari)
        if ((rects.length > 1 || (gap !== "0px" && !("letterSpacing" in pg))) && to - from > 1) { for (let i = from; i < to; i++) put(i, i + 1); return; }
        const b = rects[0], k = Math.abs(b.height / tall - 1) > .06 ? b.height / tall : 1; let t = node.data.slice(from, to);
        if (turn === "uppercase") t = t.toUpperCase(); else if (turn === "lowercase") t = t.toLowerCase(); else if (turn === "capitalize") t = t[0].toUpperCase() + t.slice(1);
        pg.save(); pg.translate(b.left + scrollX, b.top + down() + up * k); pg.scale(k, k); pg.fillText(t, 0, 0); if (line) pg.fillRect(0, line, b.width / k, 2); pg.restore();
      };
      for (const word of node.data.matchAll(/\S+/g)) put(word.index, word.index + word[0].length);
    },
    line({ node }) {
      const at = node.getScreenCTM(); if (!at) return;
      const n = (name) => parseFloat(node.getAttribute(name)) || 0, path = new Path2D(node.getAttribute("d") ?? undefined), cs = getComputedStyle(node), wide = cs.stroke === "none" ? 0 : parseFloat(cs.strokeWidth) || 0;
      if (node.localName === "circle" || node.localName === "ellipse") path.ellipse(n("cx"), n("cy"), n("r") || n("rx"), n("r") || n("ry"), 0, 0, 6.2832);
      else if (node.localName === "rect") path.rect(n("x"), n("y"), n("width"), n("height"));
      else if (node.localName === "line") { path.moveTo(n("x1"), n("y1")); path.lineTo(n("x2"), n("y2")); }
      else if (/^poly/.test(node.localName)) { const p = (node.getAttribute("points") ?? "").trim().split(/[\s,]+/).map(Number); for (let i = 0; i + 1 < p.length; i += 2) path.lineTo(p[i], p[i + 1]); if (node.localName === "polygon") path.closePath(); }
      pg.save(); pg.translate(scrollX, down()); pg.transform(at.a, at.b, at.c, at.d, at.e, at.f);
      if (wide) { pg.lineWidth = wide; pg.stroke(path); } if (cs.fill !== "none") pg.fill(path);
      pg.restore();
    },
    box({ x, y, w, h, more }) { pg.beginPath(); pg.roundRect(x, y, w, h, more); pg.fill(); },
  };

  // A band of the page: its pieces, grown, then the edge taken back in by `join`. Only as wide as what is on it
  const make = (n) => {
    const top = n * band - pad, near = bits.filter((b) => b.y - pad < top + band + 2 * pad && b.y + b.h + pad > top);
    if (!near.length) return null;
    const left = Math.max(-pad, Math.floor((Math.min(...near.map((b) => b.x)) - pad) * s) / s), right = Math.min(wide + pad, Math.max(...near.map((b) => b.x + b.w)) + pad);
    const w = Math.ceil((right - left) * s), h = Math.ceil((band + 2 * pad) * s); if (w < 2) return null;
    pen.width = w; pen.height = h; pg.setTransform(s, 0, 0, s, -left * s, -top * s); pg.lineJoin = pg.lineCap = "round";
    for (const b of near) {
      if (!b.cut) { draw[b.kind](b); continue; }
      pg.save(); pg.beginPath(); pg.rect(b.x, b.y, b.w, b.h); pg.clip(); draw[b.kind](b); pg.restore();
    }
    const img = pg.getImageData(0, 0, w, h), px = img.data;
    grow(px, w, h, s, reach, join, soft);
    const [c, cg] = sheet(), cut = Math.round(pad * s); c.width = w; c.height = Math.round(band * s);
    cg.putImageData(img, 0, -cut, 0, cut, w, c.height);
    return { c, left };
  };
  const get = (n) => { if (!bands.has(n)) bands.set(n, make(n)); return bands.get(n); };
  // The bands just past the window, one at a time, while the browser has nothing better to do
  const idle = window.requestIdleCallback ?? ((f) => setTimeout(f, 60));
  let ahead = 0;
  const next = () => { ahead = 0; const [y, h] = view, first = Math.floor(y / band), last = Math.floor((y + h) / band), n = [last + 1, first - 1, last + 2].find((k) => k >= 0 && !bands.has(k)); if (n !== undefined && bits.length) { get(n); ahead = idle(next); } };

  const lay = (x, y, w, h) => {
    const width = Math.max(wide, x + w); if (width !== wide) { wide = width; bands = new Map(); given = ""; }
    const key = [x, y, w, h].join(); if (key === given) return null;
    given = key;
    out.width = Math.max(1, Math.round(w * s)); out.height = Math.max(1, Math.round(h * s));
    for (let n = Math.floor(y / band); n * band < y + h; n++) { const b = get(n); if (b) og.drawImage(b.c, (b.left - x) * s, (n * band - y) * s); }
    view = [y, h]; ahead ||= idle(next);
    return out;
  };
  // Give the memory back; what was given last stays good, and the next look() starts over
  const free = () => { marks = given = ""; bits = []; for (const b of bands.values()) if (b) b.c.width = b.c.height = 0; bands = new Map(); for (const c of [out, pen]) c.width = c.height = 0; };
  return { look, lay, free };
}

// The same room cut out of a background that isn't drawn here, such as Matrix's rain: a still sheet of the background's own flat color in `hero`, over the background and under the words, by their shape. `quiet` lists the
// elements that hold them, and `shown` says whether that background is up. The page scrolls it along with the words, so it is drawn only when they change
export function clearing({ hero, quiet, color, shown = () => true }) {
  // Rain is letters itself, so it fades out over a few pixels: a hard edge would slice them
  const cv = document.createElement("canvas"), g = cv.getContext("2d", { willReadFrequently: true }), written = shape({ room: 12, soft: 6 }), eyes = [], watched = new Set();
  cv.className = "word-clearing"; cv.setAttribute("aria-hidden", "true"); cv.style.cssText = "position:absolute;z-index:-1;top:0;pointer-events:none"; hero.prepend(cv);
  let soon = 0;
  const draw = () => {
    soon = 0;
    if (!shown()) { cv.width = cv.height = 0; cv.style.display = "none"; return; }
    const list = [...quiet()]; for (const el of list) if (!watched.has(el)) { watched.add(el); sizes.observe(el); }
    const r = hero.getBoundingClientRect(), w = document.documentElement.clientWidth, h = Math.round(r.height);
    Object.assign(cv.style, { display: "block", left: -r.left + "px", width: w + "px", height: h + "px" });
    const news = written.look(list), m = written.lay(scrollX, r.top + down(), w, h);
    if (!m && !news && cv.width) return;
    if (m) { cv.width = m.width; cv.height = m.height; g.drawImage(m, 0, 0); g.globalCompositeOperation = "source-in"; g.fillStyle = color; g.fillRect(0, 0, cv.width, cv.height); }
  };
  const again = () => { soon ||= requestAnimationFrame(draw); };
  const sizes = new ResizeObserver(again); sizes.observe(hero); eyes.push(sizes);
  const looks = new MutationObserver(again); looks.observe(document.documentElement, { attributes: true, attributeFilter: ["data-effects", "data-content-scale", "data-ctl-scale", "class"] }); eyes.push(looks);
  document.fonts.addEventListener("loadingdone", again); again();
  return { stop() { cancelAnimationFrame(soon); eyes.forEach((o) => o.disconnect()); document.fonts.removeEventListener("loadingdone", again); cv.remove(); } };
}

// The inside of an o is no place for one lone dot: each hole of at most `most` spots is filled, in place
function fill(px, w, h, most) {
  const been = new Uint8Array(w * h), list = new Int32Array(w * h);
  for (let from = 0; from < been.length; from++) {
    if (been[from] || px[4 * from + 3] === 255) continue;
    let n = 1, edge = false; list[0] = from; been[from] = 1;
    for (let k = 0; k < n; k++) {
      const i = list[k], x = i % w;
      if (!x || x === w - 1 || i < w || i >= w * (h - 1)) edge = true;
      for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < been.length && !been[j] && px[4 * j + 3] !== 255 && Math.abs(j % w - x) < 2) { been[j] = 1; list[n++] = j; }
    }
    if (!edge && n <= most) for (let k = 0; k < n; k++) px[4 * list[k] + 3] = 255;
  }
}

// How far, squared, each spot is from the nearest one that starts at 0, in place: down the columns, then along the rows
const FAR = 1e12;
// What is drawn in `px` (w by h, at `s` of the page's size), grown by `reach` and taken back in by `join`, with holes filled: the shape's own step, for a band of the page and for one word
function grow(px, w, h, s, reach, join, soft) {
  const d = new Float32Array(w * h), far = reach * s + .5;
  for (let i = 0; i < d.length; i++) { const a = px[4 * i + 3]; d[i] = a ? Math.max(0, .5 - a / 255) ** 2 : FAR; }
  distance(d, w, h);
  for (let i = 0; i < d.length; i++) { const a = far - Math.sqrt(d[i]); d[i] = a >= 1 ? FAR : Math.max(0, a - .5) ** 2; }
  distance(d, w, h);
  for (let i = 0; i < d.length; i++) px[4 * i + 3] = 255 * Math.max(0, Math.min(1, .5 + (Math.sqrt(d[i]) / s - join) / (2 * soft)));
  fill(px, w, h, 2 * (SHAPE.hole * s) ** 2);
}

// The shape of words that move, change size, and fade (the landing's turning words): each word's shape is made once, at its full size, as a stamp, and a frame only says where each
// stamp is and how large. So the clearing follows a word exactly and costs a frame a few numbers, where shape() above would be made again every frame.
//   at(elements)   the stamps for the words in sight, for dots().stamps(): each element holds one line of text and may be scaled, moved, and faded by its own style. `inside` is the
//                  box that cuts them off (the strip). The faint words to the sides are cleared as the middle one is, up to the strip's ends, where they fade to nothing
export function stamps({ room = SHAPE.room, join = SHAPE.join, soft = SHAPE.soft } = {}) {
  const s = SHAPE.scale, reach = room + join, pad = Math.ceil((reach + soft + 2) * s) / s, made = new Map();
  const cv = document.createElement("canvas"), g = cv.getContext("2d", { willReadFrequently: true });
  const make = (el) => {
    const v = getComputedStyle(el), font = `${v.fontStyle} ${v.fontWeight} ${v.fontSize} ${v.fontFamily}`, gap = v.letterSpacing === "normal" ? "0px" : v.letterSpacing, text = el.textContent, key = text + font + gap + document.fonts.status;
    let m = made.get(key); if (m) return m;
    // The word's own box before its style scales it, and where its letters start in it
    const node = el.firstChild, range = document.createRange(); range.selectNodeContents(node);
    const e = el.getBoundingClientRect(), r = range.getBoundingClientRect(), k = e.width / el.offsetWidth || 1, wide = r.width / k, tall = r.height / k;
    g.font = font; const fm = g.measureText("x"), up = fm.fontBoundingBoxAscent, line = up + fm.fontBoundingBoxDescent, fit = Math.abs(tall / line - 1) > .06 ? tall / line : 1;
    const w = Math.ceil((wide + 2 * pad) * s), h = Math.ceil((tall + 2 * pad) * s);
    cv.width = w; cv.height = h; g.setTransform(s, 0, 0, s, pad * s, pad * s); g.font = font; if ("letterSpacing" in g) g.letterSpacing = gap;
    g.save(); g.translate(0, up * fit); g.scale(fit, fit); g.fillText(text, 0, 0); g.restore();
    const img = g.getImageData(0, 0, w, h); grow(img.data, w, h, s, reach, join, soft);
    const a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = img.data[4 * i + 3];
    made.set(key, m = { a, w, h, dx: (r.left - e.left) / k - pad, dy: (r.top - e.top) / k - pad });
    if (made.size > 64) made.delete(made.keys().next().value);
    return m;
  };
  return {
    at(elements, inside, ox, oy) {
      const box = inside.getBoundingClientRect(), list = [], edge = box.width * .04; // the strip's ends, where its words fade to nothing and the dots stand
      for (const el of elements) {
        const e = el.getBoundingClientRect(); if (e.right < box.left + edge || e.left > box.right - edge || !e.width) continue;
        const m = make(el), k = e.width / el.offsetWidth || 1;
        // In pixels of the canvas: where the stamp starts, how many of its pixels make one of the canvas's, and the part of the strip it may show in
        list.push({ ...m, x: e.left + m.dx * k - ox, y: e.top + m.dy * k - oy, k: s / k, left: box.left + edge - ox, right: box.right - edge - ox });
      }
      return list;
    },
    free() { made.clear(); cv.width = cv.height = 0; },
  };
}

function distance(d, w, h) {
  const most = Math.max(w, h), f = new Float64Array(most), v = new Uint16Array(most), z = new Float64Array(most + 1);
  const pass = (from, step, n) => {
    let same = true; for (let q = 0; q < n; q++) { f[q] = d[from + q * step]; same &&= f[q] === f[0]; }
    if (same) return;
    let k = 0; v[0] = 0; z[0] = -FAR * 10; z[1] = FAR * 10;
    for (let q = 1; q < n; q++) {
      let r, at; do { r = v[k]; at = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (at <= z[k] && --k > -1);
      v[++k] = q; z[k] = at; z[k + 1] = FAR * 10;
    }
    for (let q = 0, i = 0; q < n; q++) { while (z[i + 1] < q) i++; const r = v[i]; d[from + q * step] = f[r] + (q - r) ** 2; }
  };
  for (let x = 0; x < w; x++) pass(x, w, h);
  for (let y = 0; y < h; y++) pass(y * w, 1, w);
}
