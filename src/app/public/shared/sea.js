// src/app/public/shared/sea.js - Sentinel's landing sits on a dot lattice that behaves like a shallow rectangular pool seen from above. A slow swell of a few crossing waves
// keeps the dots rising and falling; when the words of "engineering for" move (on their own, a swipe, a drag, a wheel, a key), the strip pushes the water the way it moves, so a
// wave runs out left or right, weakens as it goes, and comes back off the pool's edges. A finger, or a mouse with its button held, leaves a smaller wake as it moves, and a click or tap a ring; a pointer only passing over does nothing. Dots grow and brighten on a crest and turn greener toward the middle word, never opaque.
// The water is a damped 2D wave equation on a grid twice as fine as the dots (the two-buffer height field of Hugo Elias's water and jQuery Ripples), with mirrored edges so waves
// reflect. Steps run at a fixed 60 per second; the last frame holds off screen, in a hidden tab, and while something covers the page (js/frame.js, shared:cover). Under the Matrix look, or half a
// minute into a hidden tab, the canvas gives its memory back, and it is drawn again before it shows. Reduced motion and the site's motion setting draw it once, still
// The landing (js/hero-sea.js) and every sign-in page (shared/site-frame.js) draw it from here. `hero` is the box it covers, `strip` the row of moving words, `center` the element
// the dots turn greener toward where there is no strip, and `quiet` the elements whose text the dots stay faint under
export function sea({ hero, strip = null, center = () => null, quiet: words = () => [] }) {
  const cv = document.createElement("canvas");
  cv.className = "hero-sea"; cv.setAttribute("aria-hidden", "true");
  hero.prepend(cv);
  const root = document.documentElement, reduceQ = matchMedia("(prefers-reduced-motion: reduce)"), coarse = matchMedia("(pointer: coarse)").matches;

  const pool = water({ live: () => raf });

  let W = 0, H = 0, dpr = 1, gap = 24, padX = 0, cols = 0, rows = 0;

  let ink = [0, 0, 0], green = [0, 0, 0];

  // The stylesheet puts the two tokens on the canvas (its color and its outline color), so a theme's own values and light-dark() are worked out by the browser. They are read back as
  // sRGB numbers off a one-pixel canvas, whatever color syntax they came in
  const probe = document.createElement("canvas"); probe.width = probe.height = 1;
  const pc = probe.getContext("2d", { willReadFrequently: true });
  const rgb = (v) => { pc.clearRect(0, 0, 1, 1); pc.fillStyle = v; pc.fillRect(0, 0, 1, 1); return [...pc.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const paint = () => { const cs = getComputedStyle(cv); ink = rgb(cs.outlineColor); green = rgb(cs.color); };

  // The lattice and the pool are as wide as the window (the hero stops at the page's width, so the canvas reaches past it on both sides) and as tall as the hero. Dots sit one --sp-5
  // apart, three quarters of it on a phone; the water has half that spacing and a cell of margin all round for the mirrored edge. A new size keeps the water already there, so
  // the box opening under the line or a phone's toolbar does not blank it
  const size = () => {
    const r = hero.getBoundingClientRect(), w = root.clientWidth, h = Math.round(r.height), d = Math.min(2, devicePixelRatio || 1);
    cv.style.left = -r.left + "px";
    if (w === W && h === H && d === dpr && cv.width) return false;
    W = w; H = h; dpr = d;
    cv.style.width = W + "px"; cv.style.height = H + "px";
    cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr));
    cv.style.columnGap = "var(--sp-5-0)"; // read back in pixels, whatever unit the token is in
    gap = (parseFloat(getComputedStyle(cv).columnGap) || 24) * (W < 720 ? .75 : 1);
    cols = Math.floor(W / gap) + 1; rows = Math.floor(H / gap) + 1; padX = (W - (cols - 1) * gap) / 2;
    pool.fit({ cols, rows, gap, padX, W, H });
    return true;
  };

  // Where things are, read once a frame: the middle word's center, the strip's height, and the words that the dots stay faint under so they read
  // cleanly: the small text most, the strip's own band (its letters, without the box's room above and below) less
  let wx = 0, wy = 0, wh = 0, ox = 0, oy = 0, calm = [];
  const place = () => {
    const o = cv.getBoundingClientRect(), r = (strip ?? center())?.getBoundingClientRect() ?? o;
    ox = o.left; oy = o.top;
    wx = r.left + r.width / 2 - o.left; wy = r.top + r.height / 2 - o.top; wh = r.height;
    calm = [...words()].map((el) => { const b = el.getBoundingClientRect(); return [b.left - o.left - 8, b.top - o.top - 8, b.right - o.left + 8, b.bottom - o.top + 8, .3]; }).filter((b) => b[3] - b[1] > 16);
    if (strip) calm.push([r.left - o.left, wy - wh * .3, r.right - o.left, wy + wh * .3, .5]);
  };

  // A frame. The graphics chip draws the dots (below) where the browser gives it to the page, in one call; a plain canvas draws the same picture where it doesn't
  const chip = onChip(cv, pool), plain = chip ? null : onCanvas(cv, pool);
  const draw = (now) => (chip || plain)({ W, H, dpr, gap, padX, cols, rows, wx, wy, calm, ink, green, t: now / 1000, r0: coarse ? 1.3 : 1.55 });

  // Running: steps at a fixed rate from an accumulator (at most four a frame, so a stalled tab does not race to catch up); a phone draws every other frame,
  // which halves its work and is plenty for water this slow
  // The swell keeps its own time, which stops with the drawing, so it goes on from where it held
  let lastLeft = strip?.scrollLeft ?? 0, raf = 0, acc = 0, last = 0, seen = true, odd = false, on = false, clock = performance.now(), away = 0;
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
    if (coarse && (odd = !odd)) return;
    draw(clock);
  };
  const free = () => { cv.width = cv.height = 0; };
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
  document.addEventListener("visibilitychange", run, { signal });
  document.addEventListener("n1:cover", run, { signal });
  reduceQ.addEventListener("change", run, { signal });
  // The look, the light or dark pair, and the motion setting all live on the root: a change repaints the colors (again once a theme's cross-fade has ended) and decides again
  // whether to run, restarting only if that answer changed
  let state = "", later = 0;
  const key = () => [shown(), still()].join();
  const repaint = () => { if (!raf && cv.width && shown()) draw(still() ? 0 : clock); }; // a frame that stands takes the new colors too
  const changed = () => {
    paint(); clearTimeout(later); later = setTimeout(() => { paint(); repaint(); }, 800);
    const k = key(); if (k !== state) { state = k; run(); } else repaint();
  };
  state = key();
  watching(new MutationObserver(changed), root, { attributes: true, attributeFilter: ["data-effects", "data-pair", "data-pair-mode", "data-motion", "class"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", changed, { signal });
  return { stop() { stop(); clearTimeout(away); clearTimeout(later); gone.abort(); pool.stop(); eyes.forEach((o) => o.disconnect()); free(); cv.remove(); } };
}

// How a dot looks, in both drawings below: it reads the water under it plus the swell, grows and brightens on a crest (a little more on the side facing the light), and greens toward the
// middle word. Its color is one of LV steps from the page's muted ink to its green, at one of AL strengths, never more than AMAX opaque
const LV = 8, AL = 16, AMAX = .8, BOXES = 16;

// The dots as points: the lattice is sent once, the water only while it moves, and each point works out its own size and color, so the page's own thread has next to nothing to do.
// Null where there is no WebGL, or only a slow software one
function onChip(cv, pool) {
  const gl = cv.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const VERT = `precision highp float;
    attribute vec2 cell, water;                       // column and row; the water's height and slope there
    uniform vec2 size, word, pad; uniform float dpr, gap, r0, t, calms; uniform vec3 ink, green; uniform vec4 waves[4], box[${BOXES}]; uniform vec2 phase[4]; uniform float faint[${BOXES}];
    varying vec4 color; varying float rad;
    float tanh1(float x) { float e = exp(clamp(2. * x, -20., 20.)); return (e - 1.) / (e + 1.); }
    void main() {
      vec2 at = vec2(cell.x * gap + pad.x, (cell.y + .5) * gap);
      float s = 0.;
      for (int i = 0; i < 4; i++) s += waves[i].w * sin(waves[i].x * cell.x + waves[i].y * cell.y - waves[i].z * t + phase[i].x);
      float e = tanh1(water.x + ${pool.swell.toFixed(3)} * s), slope = tanh1(2. * water.y), far = max(size.x, size.y) * .3;
      vec2 d = (at - word) * vec2(1., 1.25);
      float near = far * far / (far * far + dot(d, d)), a = (.2 + .34 * near) * (1. + .7 * e) + .1 * max(0., slope);
      for (int i = 0; i < ${BOXES}; i++) { if (float(i) >= calms) break; if (at.x > box[i].x && at.x < box[i].z && at.y > box[i].y && at.y < box[i].w) { a *= faint[i]; break; } }
      a = (clamp(floor(a / ${AMAX} * ${AL}. + .5) - 1., 0., ${AL - 1}.) + 1.) / ${AL}. * ${AMAX};
      color = vec4(mix(ink, green, floor(pow(near, .7) * ${LV - 1}. + .5) / ${LV - 1}.), 1.) * a;
      rad = r0 * (1. + .75 * e) * (1. + .25 * near) * dpr;
      gl_Position = vec4(at / size * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
      gl_PointSize = 2. * rad + 2.;
    }`;
  const FRAG = `precision highp float; varying vec4 color; varying float rad;
    void main() { gl_FragColor = color * clamp(rad + .5 - length(gl_PointCoord - .5) * (2. * rad + 2.), 0., 1.); }`;
  let at = null, cells = null, water = null, data = null, had = "", flat = false;
  const build = () => {
    const prog = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(prog, s); }
    gl.bindAttribLocation(prog, 0, "cell"); gl.bindAttribLocation(prog, 1, "water");
    gl.linkProgram(prog); gl.useProgram(prog);
    at = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(prog, k))) });
    cells = gl.createBuffer(); water = gl.createBuffer(); had = "";
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4fv(at.waves, pool.waves.flatMap((w) => [w.kx, w.ky, w.w, w.a])); gl.uniform2fv(at.phase, pool.waves.flatMap((w) => [w.p, 0]));
  };
  build();
  // The browser takes the oldest drawings back when a person has many open; one that is seen again is made again
  cv.addEventListener("webglcontextlost", (e) => e.preventDefault());
  let last = null;
  cv.addEventListener("webglcontextrestored", () => { build(); if (last) draw(last); });
  const draw = (f) => {
    last = f;
    if (gl.isContextLost()) return;
    const n = f.cols * f.rows, key = `${f.cols} ${f.rows}`;
    if (key !== had) {
      had = key; flat = false; data = new Float32Array(2 * n);
      const list = new Float32Array(2 * n);
      for (let j = 0, k = 0; j < f.rows; j++) for (let i = 0; i < f.cols; i++) { list[k++] = i; list[k++] = j; }
      gl.bindBuffer(gl.ARRAY_BUFFER, cells); gl.bufferData(gl.ARRAY_BUFFER, list, gl.STATIC_DRAW); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, water); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    }
    // Still water is sent once
    if (!pool.quiet || !flat) {
      for (let j = 0, q = 0; j < f.rows; j++) for (let i = 0; i < f.cols; i++) { data[q++] = pool.height(i, j); data[q++] = pool.slope(i, j); }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      flat = pool.quiet;
    }
    const calm = f.calm.slice(0, BOXES);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(at.size, f.W, f.H); gl.uniform2f(at.word, f.wx, f.wy); gl.uniform2f(at.pad, f.padX, 0);
    gl.uniform1f(at.dpr, f.dpr); gl.uniform1f(at.gap, f.gap); gl.uniform1f(at.r0, f.r0); gl.uniform1f(at.t, f.t); gl.uniform1f(at.calms, calm.length);
    gl.uniform3fv(at.ink, f.ink.map((v) => v / 255)); gl.uniform3fv(at.green, f.green.map((v) => v / 255));
    if (calm.length) { gl.uniform4fv(at.box, calm.flatMap((b) => b.slice(0, 4))); gl.uniform1fv(at.faint, calm.map((b) => b[4])); }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, n);
  };
  return draw;
}

// The same dots on a plain canvas
function onCanvas(cv, pool) {
  const g = cv.getContext("2d", { alpha: true });
  let styles = [], from = "";
  return ({ W, H, dpr, gap, padX, cols, rows, wx, wy, calm, ink, green, t, r0 }) => {
    if (from !== `${ink} ${green}`) {
      from = `${ink} ${green}`; styles = [];
      for (let i = 0; i < LV; i++) {
        const c = ink.map((v, k) => Math.round(v + (green[k] - v) * i / (LV - 1)));
        for (let j = 0; j < AL; j++) styles.push(`rgba(${c[0]},${c[1]},${c[2]},${(AMAX * (j + 1) / AL).toFixed(3)})`);
      }
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const R2 = (Math.max(W, H) * .3) ** 2, paths = [];
    const heights = pool.heights(t);
    for (let j = 0; j < rows; j++) {
      const y = (j + .5) * gap;
      for (let i = 0; i < cols; i++) {
        const x = i * gap + padX, e = Math.tanh(heights[j * cols + i]), slope = Math.tanh(2 * pool.slope(i, j));
        const dx = x - wx, dy = (y - wy) * 1.25, near = R2 / (R2 + dx * dx + dy * dy);
        let a = (.2 + .34 * near) * (1 + .7 * e) + .1 * Math.max(0, slope);
        for (const b of calm) if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) { a *= b[4]; break; }
        const ai = Math.max(0, Math.min(AL - 1, Math.round(a / AMAX * AL) - 1)), li = Math.round(near ** .7 * (LV - 1));
        const q = li * AL + ai, rad = r0 * (1 + .75 * e) * (1 + .25 * near);
        const path = paths[q] || (paths[q] = new Path2D());
        path.moveTo(x + rad, y); path.arc(x, y, rad, 0, 6.2832);
      }
    }
    // Dots of one color go down in one fill, a few dozen a frame in place of one for each dot
    paths.forEach((path, q) => { g.fillStyle = styles[q]; g.fill(path); });
  };
}

// The water itself, for anything that draws it: sea() above, and bright's backdrop (neon1-bright apps/web/src/ui/backdrop.tsx). Fit it to a lattice, then on each frame stir() it with the
// steps that are due, step() it that many times, and read heights() and slope(). `live` says whether it is being drawn, so a press while it rests is not saved up for later
export const WATER_STEP = 1000 / 60;
export function water({ live = () => true } = {}) {
  // Tuning: wave speed (grid cells a step, squared, under the 0.5 stability bound), how much of its motion the water keeps a step, how fast its level evens out, the strength of a moving
  // row's push, of a pressed mouse's or finger's wake, of a tap's ring, and of the swell
  const C2 = .35, KEEP = .982, LEVEL = 1e-4, PUSH = .1, WAKE = .085, TAP = 3, SWELL = .4;
  // The swell: crossing waves of different length, heading and speed, so peaks build and fall where they meet. Lengths in dot spacings, speed in radians a second
  const SEA = [[9, .3, .55, .5], [6.5, 2.2, .8, .35], [14, -1.1, .38, .45], [4.3, 1.4, 1.05, .2]].map(([len, dir, w, a], i) => ({ kx: Math.cos(dir) * 2 * Math.PI / len, ky: Math.sin(dir) * 2 * Math.PI / len, w, a, p: i * 1.7 }));
  let cols = 0, rows = 0, gap = 1, padX = 0, W = 0, H = 0, sw = 0, sh = 0, cur = null, prev = null, nxt = null, quiet = true, sum = new Float32Array(0);

  // The water has half the lattice's spacing and a cell of margin all round for the mirrored edge. A new size keeps the water already there
  const fit = (to) => {
    ({ cols, rows, gap, padX, W, H } = to);
    const ow = sw, oh = sh, oc = cur, op = prev;
    sw = 2 * cols + 2; sh = 2 * rows + 2; sum = new Float32Array(cols * rows);
    cur = new Float32Array(sw * sh); prev = new Float32Array(sw * sh); nxt = new Float32Array(sw * sh);
    if (oc) for (let y = 0; y < Math.min(oh, sh); y++) for (let x = 0; x < Math.min(ow, sw); x++) { cur[y * sw + x] = oc[y * ow + x]; prev[y * sw + x] = op[y * ow + x]; }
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
  // products a wave, not a sine
  const heights = (t) => {
    const col = SEA.map((w) => Array.from({ length: cols }, (_, i) => [w.a * Math.sin(w.kx * i - w.w * t + w.p), w.a * Math.cos(w.kx * i - w.w * t + w.p)]));
    for (let j = 0, n = 0; j < rows; j++) {
      const row = SEA.map((w) => [Math.cos(w.ky * j), Math.sin(w.ky * j)]);
      for (let i = 0; i < cols; i++, n++) {
        let s = 0;
        for (let q = 0; q < row.length; q++) s += col[q][i][0] * row[q][0] + col[q][i][1] * row[q][1];
        sum[n] = cur[(2 * j + 1) * sw + 2 * i + 1] + SWELL * s;
      }
    }
    return sum;
  };
  const height = (i, j) => cur[(2 * j + 1) * sw + 2 * i + 1];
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
  const push = (x, y, tall, d) => wave(x, y, d > 0 ? -1 : 1, 0, PUSH * Math.min(Math.abs(d), 80) ** .7, 2.4, Math.max(2, tall / gap), 2.6);

  // The pressed mouse or finger: where it is in the window, where the water last felt it, and a tap waiting for the next frame. The listeners only take notes, and are passive, so scrolling, the
  // strip's swipe and the links behave as if they were not there. A finger is followed by its touch events, since its pointer events stop once the browser takes the move as a scroll
  let at = null, felt = null, held = false, tap = null, down = null;
  const note = (e) => { at = [e.clientX, e.clientY]; if (!felt) felt = at; };
  const lift = () => { at = felt = null; };
  // (ox, oy) is where the water starts in the window, and `moving` says that something else already pushes the water while it is held
  const stir = (n, ox, oy, moving = 0) => {
    if (tap) { const [x, y] = tap; tap = null; if (y > oy && y < oy + H) wave(x - ox, y - oy, 0, 0, TAP, 2, 2, 0); }
    if (!at) return;
    const [x0, y0] = felt, dx = at[0] - x0, dy = at[1] - y0, far = Math.hypot(dx, dy); felt = at;
    // While a hand is moving the words, their own push is the wave
    if (far < 1 || (held && moving)) return;
    // One small wave for each cell and a half or so of the path (at most eight), sharing the strength of the whole move, so a quick stroke leaves a line and not a row of blobs.
    // Water already high there takes less: a hand moving just as fast as the waves would otherwise ride its own crest and pile it up past the words' waves
    const m = Math.min(8, Math.ceil(far / gap)), amp = WAKE * Math.min(far / n, 60) ** .9 * n / m;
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
    fit, level, step, heights, height, slope, push, stir,
    // For a drawing that works out the swell itself, on the graphics chip: its waves, its strength, and whether the water under it lies still
    waves: SEA, swell: SWELL,
    get quiet() { return quiet; },
    // The pressed place in the window, or null
    get at() { return at; },
    // Forget what is pressed, when the drawing rests; and take the listeners away
    drop() { tap = null; lift(); },
    stop() { gone.abort(); },
  };
}
