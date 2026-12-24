// src/app/public/js/hero-sea.js - Sentinel's landing sits on a dot lattice that behaves like a shallow rectangular pool seen from above. A slow swell of a few crossing waves
// keeps the dots rising and falling; when the words of "engineering for" move (on their own, a swipe, a drag, a wheel, a key), the strip pushes the water the way it moves, so a
// wave runs out left or right, weakens as it goes, and comes back off the pool's edges. Dots grow and brighten on a crest and turn greener toward the middle word, never opaque.
// The water is a damped 2D wave equation on a grid twice as fine as the dots (the two-buffer height field of Hugo Elias's water and jQuery Ripples), with mirrored edges so waves
// reflect. Steps run at a fixed 60 per second; drawing pauses off screen, in a hidden tab, and under the Matrix look. Reduced motion and the site's motion setting draw it once, still
(() => {
  const hero = document.querySelector(".hero"), strip = document.getElementById("pfStrip");
  if (!hero || !strip) return;
  const cv = document.createElement("canvas");
  cv.className = "hero-sea"; cv.setAttribute("aria-hidden", "true");
  hero.prepend(cv);
  const g = cv.getContext("2d", { alpha: true });
  const root = document.documentElement, reduceQ = matchMedia("(prefers-reduced-motion: reduce)"), coarse = matchMedia("(pointer: coarse)").matches;

  // Tuning: wave speed (grid cells a step, squared, under the 0.5 stability bound), how much of its motion the water keeps a step, how fast its level evens out, the strength of the words' push
  // and of the swell
  const C2 = .35, KEEP = .982, LEVEL = 1e-4, PUSH = .1, SWELL = .4, STEP = 1000 / 60;
  // The swell: crossing waves of different length, heading and speed, so peaks build and fall where they meet. Lengths in dot spacings, speed in radians a second
  const SEA = [[9, .3, .55, .5], [6.5, 2.2, .8, .35], [14, -1.1, .38, .45], [4.3, 1.4, 1.05, .2]].map(([len, dir, w, a], i) => ({ kx: Math.cos(dir) * 2 * Math.PI / len, ky: Math.sin(dir) * 2 * Math.PI / len, w, a, p: i * 1.7 }));

  let W = 0, H = 0, dpr = 1, gap = 24, padX = 0, cols = 0, rows = 0, sw = 0, sh = 0, cur = null, prev = null, nxt = null;
  let styles = [];

  // The stylesheet puts the two tokens on the canvas (its color and its outline color), so a theme's own values and light-dark() are worked out by the browser. They are read back as
  // sRGB numbers off a one-pixel canvas, whatever color syntax they came in
  const probe = document.createElement("canvas"); probe.width = probe.height = 1;
  const pc = probe.getContext("2d", { willReadFrequently: true });
  const rgb = (v) => { pc.clearRect(0, 0, 1, 1); pc.fillStyle = v; pc.fillRect(0, 0, 1, 1); return [...pc.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  // Eight steps from the page's muted ink to its green, each with sixteen strengths: the dots pick from these, so a frame makes no new color strings
  const LV = 8, AL = 16, AMAX = .8;
  const paint = () => {
    const cs = getComputedStyle(cv), ink = rgb(cs.outlineColor), green = rgb(cs.color);
    styles = [];
    for (let i = 0; i < LV; i++) {
      const t = i / (LV - 1), c = ink.map((v, k) => Math.round(v + (green[k] - v) * t));
      for (let j = 0; j < AL; j++) styles.push(`rgba(${c[0]},${c[1]},${c[2]},${(AMAX * (j + 1) / AL).toFixed(3)})`);
    }
  };

  // The lattice and the pool are as wide as the window (the hero stops at the page's width, so the canvas reaches past it on both sides) and as tall as the hero. Dots sit one --sp-5
  // apart, three quarters of it on a phone; the water has half that spacing and a cell of margin all round for the mirrored edge. A new size keeps the water already there, so
  // the box opening under the line or a phone's toolbar does not blank it
  const size = () => {
    const r = hero.getBoundingClientRect(), w = root.clientWidth, h = Math.round(r.height), d = Math.min(2, devicePixelRatio || 1);
    cv.style.left = -r.left + "px";
    if (w === W && h === H && d === dpr) return false;
    W = w; H = h; dpr = d;
    cv.style.width = W + "px"; cv.style.height = H + "px";
    cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr));
    const s = getComputedStyle(root).getPropertyValue("--sp-5-0").trim(), rem = parseFloat(getComputedStyle(root).fontSize) || 16;
    gap = (s.endsWith("rem") ? parseFloat(s) * rem : 24) * (W < 720 ? .75 : 1);
    cols = Math.floor(W / gap) + 1; rows = Math.floor(H / gap) + 1; padX = (W - (cols - 1) * gap) / 2;
    const ow = sw, oh = sh, oc = cur, op = prev;
    sw = 2 * cols + 2; sh = 2 * rows + 2;
    cur = new Float32Array(sw * sh); prev = new Float32Array(sw * sh); nxt = new Float32Array(sw * sh);
    if (oc) for (let y = 0; y < Math.min(oh, sh); y++) for (let x = 0; x < Math.min(ow, sw); x++) { cur[y * sw + x] = oc[y * ow + x]; prev[y * sw + x] = op[y * ow + x]; }
    return true;
  };

  // One step of the water. Interior cells take the wave equation; the margin copies its inner neighbor first, so the slope at the edge is zero and a wave reflects upright
  let quiet = true;
  const step = () => {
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
    if (peak < 6e-3) { cur.fill(0); prev.fill(0); quiet = true; }
  };

  // Where things are, read once a frame: the middle word's center, the strip's height, and the words that the dots stay faint under so they read
  // cleanly: the small text most, the strip's own band (its letters, without the box's room above and below) less
  const quietText = [...hero.querySelectorAll(".brand > *, .pf-lead, .pitch-ask-wrap, .pitch-links > *")];
  let wx = 0, wy = 0, wh = 0, calm = [];
  const place = () => {
    const o = cv.getBoundingClientRect(), r = strip.getBoundingClientRect();
    wx = r.left + r.width / 2 - o.left; wy = r.top + r.height / 2 - o.top; wh = r.height;
    calm = quietText.map((el) => { const b = el.getBoundingClientRect(); return [b.left - o.left - 8, b.top - o.top - 8, b.right - o.left + 8, b.bottom - o.top + 8, .3]; }).filter((b) => b[3] - b[1] > 16);
    calm.push([r.left - o.left, wy - wh * .3, r.right - o.left, wy + wh * .3, .5]);
  };

  // The strip's push, the way a paddle works: water piles up ahead of the words and runs off that way as a crest, and a shallower dip runs off behind. A bump put in this step and, one
  // step back along its way, in the last one is a wave already traveling, so each half goes in its own direction. It grows with the speed (d, in pixels a step), less than in
  // proportion, so a slow turn still shows and a hard fling does not swamp the pool
  const push = (d) => {
    const dir = d > 0 ? -1 : 1, amp = PUSH * Math.min(Math.abs(d), 80) ** .7, c = Math.sqrt(C2);
    const cx = (wx - padX) / gap * 2 + 1, cy = wy / gap * 2, sx = 2.4, sy = Math.max(2, wh / gap), off = 2.6;
    const bump = (x, at) => Math.exp(-((x - at) ** 2) / (2 * sx * sx));
    const x0 = Math.max(1, Math.floor(cx - 10)), x1 = Math.min(sw - 2, Math.ceil(cx + 10)), y0 = Math.max(1, Math.floor(cy - 2.5 * sy)), y1 = Math.min(sh - 2, Math.ceil(cy + 2.5 * sy));
    for (let x = x0; x <= x1; x++) {
      const ahead = cx + dir * off, behind = cx - dir * off;
      const now = bump(x, ahead) - .5 * bump(x, behind), before = bump(x, ahead - dir * c) - .5 * bump(x, behind + dir * c);
      for (let y = y0; y <= y1; y++) { const k = amp * Math.exp(-((y - cy) ** 2) / (2 * sy * sy)), i = y * sw + x; cur[i] += k * now; prev[i] += k * before; }
    }
    quiet = false;
  };

  // A frame: each dot reads the water under it plus the swell, grows and brightens on a crest (a little more on the side facing the light), and greens toward the middle word
  const draw = (now) => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const R2 = (Math.max(W, H) * .3) ** 2, t = now / 1000, r0 = coarse ? 1.3 : 1.55;
    const paths = [];
    // Each swell wave splits into a part by column and a part by row (the sine of a sum), so a dot costs two products a wave, not a sine
    const col = SEA.map((w) => Array.from({ length: cols }, (_, i) => [w.a * Math.sin(w.kx * i - w.w * t + w.p), w.a * Math.cos(w.kx * i - w.w * t + w.p)]));
    for (let j = 0; j < rows; j++) {
      const y = (j + .5) * gap, row = SEA.map((w) => [Math.cos(w.ky * j), Math.sin(w.ky * j)]);
      for (let i = 0; i < cols; i++) {
        const x = i * gap + padX, k = (2 * j + 1) * sw + 2 * i + 1;
        let s = 0;
        for (let q = 0; q < row.length; q++) s += col[q][i][0] * row[q][0] + col[q][i][1] * row[q][1];
        const e = Math.tanh(cur[k] + SWELL * s), slope = Math.tanh(2 * (cur[k + 1] - cur[k - 1]));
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

  // Running: steps at a fixed rate from an accumulator (at most four a frame, so a stalled tab does not race to catch up); a phone draws every other frame,
  // which halves its work and is plenty for water this slow
  let lastLeft = strip.scrollLeft, raf = 0, acc = 0, last = 0, seen = true, odd = false, on = false;
  const still = () => reduceQ.matches || root.dataset.motion === "off";
  const shown = () => getComputedStyle(cv).display !== "none" && W > 0 && H > 0;
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    acc += Math.min(100, now - (last || now)); last = now;
    const n = Math.min(4, Math.floor(acc / STEP));
    if (n) {
      acc = n === 4 ? 0 : acc - n * STEP;
      // A jump of more than half the strip is the row being rewound to its middle copy, not motion
      const left = strip.scrollLeft, d = left - lastLeft; lastLeft = left;
      place();
      const v = Math.abs(d) < strip.clientWidth / 2 ? d / n : 0;
      for (let i = 0; i < n; i++) { if (v) push(v); if (!quiet) step(); }
    } else return;
    if (coarse && (odd = !odd)) return;
    draw(now);
  };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; last = 0; acc = 0; };
  const run = () => {
    stop();
    if (!shown()) return;
    if (still()) { cur.fill(0); prev.fill(0); quiet = true; place(); draw(0); reveal(); return; }
    if (!seen || document.hidden) return;
    lastLeft = strip.scrollLeft;
    raf = requestAnimationFrame((t) => { place(); draw(t); reveal(); loop(t); });
  };
  // Shown only once a frame is drawn, by a fade, so the first screen never shows an empty or half-drawn lattice
  const reveal = () => { if (!on) { on = true; requestAnimationFrame(() => cv.classList.add("on")); } };

  paint(); size(); run();
  const resized = () => { if (!size() || !shown()) return; place(); draw(still() ? 0 : performance.now()); if (!raf) run(); };
  new ResizeObserver(resized).observe(hero);
  addEventListener("resize", resized);
  new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; run(); }).observe(hero);
  document.addEventListener("visibilitychange", run);
  reduceQ.addEventListener("change", run);
  // The look, the light or dark pair, and the motion setting all live on the root: a change repaints the colors (again once a theme's cross-fade has ended) and decides again
  // whether to run, restarting only if that answer changed
  let state = "", later = 0;
  const key = () => [shown(), still()].join();
  const changed = () => {
    paint(); clearTimeout(later); later = setTimeout(() => { paint(); if (still() && shown()) draw(0); }, 800);
    const k = key(); if (k !== state) { state = k; run(); } else if (still() && shown()) draw(0);
  };
  state = key();
  new MutationObserver(changed).observe(root, { attributes: true, attributeFilter: ["data-effects", "data-pair", "data-pair-mode", "data-motion", "class"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", changed);
})();
