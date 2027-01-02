// src/app/public/js/hero-for.js - The landing's "engineering for" line: a strip of the people neon1 works for, a looping row that turns by itself, leftward, round and round; the first time it
// reaches "you" a line opens to say what you need, and stays open. You can swipe it, drag it with a mouse, or move it with the arrow keys, and it settles with a word in the middle. The middle word is
// larger and black; the others are today's size and faded, and size and fade follow the distance from the middle. Native horizontal overflow with scroll snapping does the swipe and
// its momentum and the settling (the CSS Scroll Snap carousel pattern); this only repeats the words, sets each word's look from where it is, and moves the strip on its own.
// Enter on the line takes the words to the contact form's message, scrolled to; a mouse and keyboard also get it focused. Reduced motion shows "you", does not move by itself, and still swipes.
(() => {
  const line = document.querySelector(".pitch-for"), strip = document.getElementById("pfStrip"), wrap = document.getElementById("pitchAskWrap"), ask = document.getElementById("pitchAsk"), input = document.getElementById("pitchAskIn");
  if (!line || !strip || !wrap || !ask || !input) return;
  const track = strip.querySelector(".pf-track"), lead = line.querySelector(".pf-lead");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const base = [...track.children], N = base.length, last = N - 1;
  base.forEach((w) => { const t = document.createElement("span"); t.className = "pf-t"; t.textContent = w.textContent; w.textContent = ""; w.appendChild(t); });
  // The words three times over: scrolling rests in the middle copy and is moved back to it from the others, so the row has no end
  for (let k = 0; k < 2; k++) base.forEach((w) => track.appendChild(w.cloneNode(true)));
  const items = [...track.children];
  // The copies are for the eye alone: the sentence above says the words once
  track.setAttribute("aria-hidden", "true");
  line.classList.add("on");
  const open = () => { wrap.classList.add("is-open"); line.classList.add("landed"); };
  // The site's own motion setting (Controls > Motion) counts like the system's: data-motion="off" on the root
  const reduced = () => reduce.matches || document.documentElement.dataset.motion === "off";

  // Geometry, measured: where a word's middle is in the strip, and the width of one copy of the words
  const mid = (i) => items[i].offsetLeft + items[i].offsetWidth / 2;
  const leftFor = (i) => mid(i) - strip.clientWidth / 2;
  const setW = () => items[N].offsetLeft - items[0].offsetLeft;
  const nearest = () => { const c = strip.scrollLeft + strip.clientWidth / 2; let b = 0, d = Infinity; items.forEach((_, i) => { const e = Math.abs(mid(i) - c); if (e < d) { d = e; b = i; } }); return b; };
  const go = (i, smooth) => strip.scrollTo({ left: leftFor(i), behavior: smooth && !reduced() ? "smooth" : "instant" });

  // Each word's size and fade follow its distance from the middle: the middle word is --L and black, and the farther a word is the smaller (down to today's size, --f, at the
  // next word's distance) and the fainter, to a fifth of full at the strip's ends. How many words show is the strip's width
  let small = 0.77, reach = 1;
  // Where each word's letters start and end inside its box, and the middle word's type size. Set by fit()
  let bears = null, big = 0;
  const look = () => {
    const half = strip.clientWidth / 2, c = strip.scrollLeft + half;
    // Every word is measured before any is changed, so the browser lays the row out once and not once a word
    const at = items.map((w) => [w.offsetLeft, w.offsetWidth]);
    items.forEach((w, i) => {
      const [left, wide] = at[i], mid_ = left + wide / 2, off = Math.abs(mid_ - c);
      // Both follow a smoothstep of the distance (no slope at the middle or at the far end), so a word eases into the middle's size and black. The ramp ends at the nearest a neighbor
      // ever rests (reach), so every neighbor of the middle word is at today's size, and the gap between the middle word's letters and a neighbor's is the same on both sides for every
      // word. A scaled word shrinks about its own middle, which would leave its near edge away from the middle word by the part it lost: it is moved in by that part, so the near edges stay where the boxes put them
      const ease = (x) => x * x * (3 - 2 * x);
      const t = ease(Math.min(1, off / reach)), sc = 1 - (1 - small) * t;
      // The margins take a pair's two bearings at the size halfway between the middle word's and a neighbor's, but the middle one's is at full size and the neighbor's at the small one: the
      // neighbor makes up the difference, or the two gaps can differ by most of a pixel
      const n = bears ? bears.length : 0, side = mid_ < c ? 1 : -1, own = n ? bears[i % n] : null, next = n ? bears[(i + side + n) % n] : null;
      const even = n ? t * (1 - small) / 2 * big * (side > 0 ? next.l - own.r : next.r - own.l) : 0;
      w.firstChild.style.transform = `translateX(${(side * ((1 - sc) * wide / 2 + even)).toFixed(2)}px) scale(${sc.toFixed(4)})`;
      w.firstChild.style.opacity = String(+(1 - 0.8 * ease(Math.min(1, off / half))).toFixed(3));
    });
  };
  let raf = 0;
  strip.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; look(); }); }, { passive: true });

  // The strip's width: a phone's line is the full width, on the line after "engineering for"; where the line has room it is the same line, in a box as wide as the longest word and a
  // neighbor's worth either side. The room is the hero pane's content box (the line is as wide as its text, so it cannot say)
  const room = () => { const pane = line.closest(".hero-pane"), cs = getComputedStyle(pane); return pane.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); };
  // Read once for each face: the same fonts finish loading in several steps, and every resize asks again
  let bearsFor = "";
  const readBears = (cs0, SZ, track) => {
    const cv = document.createElement("canvas"), cx = cv.getContext("2d", { willReadFrequently: true }), pad = 40, near = pad + SZ * 0.3, words = items.slice(0, N).map((w) => w.textContent.trim());
    const setFace = () => { cx.font = `${cs0.fontWeight} ${SZ}px ${cs0.fontFamily}`; if ("letterSpacing" in cx) cx.letterSpacing = track + "px"; cx.fillStyle = "#000"; cx.textBaseline = "alphabetic"; };
    setFace();
    const advs = words.map((t) => cx.measureText(t).width);
    cv.width = Math.ceil(Math.max(...advs)) + 2 * pad; cv.height = 2 * SZ;
    setFace();
    // The first inked column of a strip of the canvas, from its left or its right; only the ends of a word are read back, not all of it
    const edge = (from, to, back) => {
      const w = to - from, d = cx.getImageData(from, 0, w, cv.height).data;
      for (let k = 0; k < w; k++) { const x = back ? w - 1 - k : k; for (let y = 0; y < cv.height; y++) if (d[(y * w + x) * 4 + 3] > 96) return from + x; }
      return -1;
    };
    return words.map((text, i) => {
      const end = Math.ceil(advs[i]) + 2 * pad;
      cx.clearRect(0, 0, cv.width, cv.height);
      cx.fillText(text, pad, SZ * 1.3);
      let lo = edge(0, Math.min(end, near), false), hi = edge(Math.max(0, end - near), end, true);
      if (lo < 0) lo = edge(0, end, false);
      if (hi < 0) hi = edge(0, end, true);
      return lo < 0 ? { l: 0, r: 0 } : { l: Math.max(0, lo - pad) / SZ, r: Math.max(0, pad + advs[i] - hi - 1) / SZ };
    });
  };
  const fit = () => {
    const at = nearest() % N, was = strip.scrollLeft;
    line.classList.remove("inline");
    strip.style.removeProperty("--strip-w");
    const f = parseFloat(getComputedStyle(line).fontSize), L = parseFloat(getComputedStyle(strip).fontSize);
    small = f / L;
    big = L;
    // The gap between two words' letters is the same for every pair, not the gap between their boxes: each word's letters start and end a little inside its box (the side bearings of its first and
    // last letter), so each word's left margin makes up the difference. The bearings are read off the drawn letters (a canvas does not say where a glyph's ink is, in every engine), at a size
    // between the middle word's and a neighbor's
    const cs0 = getComputedStyle(items[0]), SZ = 200;
    // The line's letter-spacing (negative, in em) moves every letter and the end of the box, so the scan has it too, at the scan's size
    const track = (parseFloat(cs0.letterSpacing) || 0) / (parseFloat(cs0.fontSize) || 1) * SZ;
    const face = `${cs0.fontWeight} ${SZ}px ${cs0.fontFamily}`, key = [face, track, document.fonts?.check?.(face, "engineering")].join();
    if (key !== bearsFor) { bears = readBears(cs0, SZ, track); bearsFor = key; }
    const bear = bears;
    strip.dataset.bear = bear.map((b, k) => `${items[k].textContent.trim()} ${b.l.toFixed(4)} ${b.r.toFixed(4)}`).join("; "); // read by the checks
    const mean = (1 + small) / 2, inkAvg = bear.reduce((a, b) => a + b.l + b.r, 0) / N * mean;
    items.forEach((w, i) => { const a = bear[(i + N - 1) % N], b = bear[i % N]; w.style.marginLeft = ((inkAvg - (a.r + b.l) * mean) * L).toFixed(2) + "px"; });
    const widths = items.slice(0, N).map((w) => w.offsetWidth);
    reach = 0.9 * Math.min(...items.slice(0, N + 1).map((w, i, all) => (i < N ? (w.offsetWidth + all[i + 1].offsetWidth) / 2 : Infinity)));
    const peek = 1.6 * L * small, want = Math.max(...widths) + 2 * peek, gap = 0.3 * f;
    if (lead.offsetWidth + gap + want <= room()) { line.classList.add("inline"); strip.style.setProperty("--strip-w", Math.round(want) + "px"); }
    else strip.style.setProperty("--strip-w", Math.floor(room()) + "px");
    go(N + at, false);
    look();
    return was;
  };
  fit();
  addEventListener("resize", fit);
  // The word measures (widths, and the letters' side bearings read off a canvas) are of the loaded face, not of the face shown while it loads: a canvas does not wait for a web font, and
  // "ready" can come before the font was asked for. So the face is asked for here, and the strip is measured again whenever fonts finish loading
  if (document.fonts) {
    const cs = getComputedStyle(items[0]);
    if (document.fonts.load) document.fonts.load(`${cs.fontWeight} 200px ${cs.fontFamily}`, "engineering").then(fit, () => {});
    if (document.fonts.ready) document.fonts.ready.then(fit);
    document.fonts.addEventListener && document.fonts.addEventListener("loadingdone", fit);
  }

  // Rest in the middle copy: when it has stopped moving and nothing is holding it, a word in the first or last copy is moved to the same word in the middle (the picture is the same)
  let held = false, timer = 0, auto = 0, landed = false, resume = 0;
  const recenter = () => {
    if (held) return;
    const i = nearest();
    if (i < N) strip.scrollLeft += setW(); else if (i >= 2 * N) strip.scrollLeft -= setW();
    look();
  };
  strip.addEventListener("scroll", () => { clearTimeout(timer); timer = setTimeout(recenter, 140); }, { passive: true });

  // On its own: one word at a time, a pause on each, round and round (the first time it reaches "you" the box to say what you need opens, and stays open). It waits while a finger or a
  // pointer is down, and while someone is typing in the box, and takes up again about a second after they let go or stop
  const DWELL = 1900, GLIDE = 1200, BACK = 1000, YOU_DWELL = 3 * DWELL; // the strip holds on "you" three times as long as on the others, then goes on
  let typed = 0;
  const stopAuto = () => { clearTimeout(auto); auto = 0; };
  const busy = () => held || (document.activeElement === input && performance.now() - typed < BACK);
  // The glide between words is ours, not the platform's smooth scroll (which has no duration to set): scrollLeft follows an ease-in-out over GLIDE, with snapping off meanwhile
  let glideId = 0;
  const glide = (i, done) => {
    cancelAnimationFrame(glideId);
    const from = strip.scrollLeft, to = leftFor(i), t0 = performance.now();
    strip.classList.add("dragging");
    const step = (now) => {
      const x = Math.min(1, (now - t0) / GLIDE), e = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
      strip.scrollLeft = from + (to - from) * e;
      if (x < 1) glideId = requestAnimationFrame(step);
      else { glideId = 0; strip.classList.remove("dragging"); if (done) done(); }
    };
    glideId = requestAnimationFrame(step);
  };
  const stopGlide = () => { if (glideId) { cancelAnimationFrame(glideId); glideId = 0; strip.classList.remove("dragging"); } };
  const tick = () => {
    auto = 0;
    if (resting()) return;
    if (busy()) { auto = setTimeout(tick, 300); return; }
    const i = nearest();
    if (reduced()) return;
    glide(i + 1, () => { if (!landed && (nearest() % N) === last) { landed = true; open(); } });
    auto = setTimeout(tick, GLIDE + ((i + 1) % N === last ? YOU_DWELL : DWELL));
  };
  // Nobody sees it turn: scrolled past, not displayed, in a hidden tab, or covered (js/frame.js, shared:cover). It stops at the next word and takes up again when it is seen
  let inView = true;
  const resting = () => !inView || document.hidden || !!window.n1Covered?.();
  const again = () => { if (!auto && !held && !resting()) begin(1200); };
  if (typeof IntersectionObserver === "function") new IntersectionObserver((es) => { inView = es[es.length - 1].isIntersecting; again(); }).observe(strip);
  for (const type of ["visibilitychange", "n1:cover"]) document.addEventListener(type, again);
  const begin = (ms) => { stopAuto(); if (!reduced()) auto = setTimeout(tick, ms); };
  const hold = () => { held = true; stopGlide(); stopAuto(); clearTimeout(resume); };
  const release = () => { held = false; clearTimeout(resume); resume = setTimeout(() => begin(0), BACK); };
  strip.addEventListener("touchstart", hold, { passive: true });
  strip.addEventListener("touchend", release, { passive: true });
  strip.addEventListener("touchcancel", release, { passive: true });
  strip.addEventListener("wheel", () => { hold(); release(); }, { passive: true });

  // A mouse drags it: the platform does not scroll by a mouse press, so the strip follows the pointer, and on release moves on by the speed of the throw to the word it would stop at
  let drag = null;
  strip.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    hold();
    drag = { x: e.clientX, left: strip.scrollLeft, t: performance.now(), v: 0, lx: e.clientX };
    strip.classList.add("dragging");
    strip.setPointerCapture(e.pointerId);
  });
  strip.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!(e.buttons & 1)) { drop(e); return; } // the button came up where no event reached the strip: the drag is over
    const now = performance.now(), dt = Math.max(1, now - drag.t);
    drag.v = 0.8 * drag.v + 0.2 * ((drag.lx - e.clientX) / dt);
    drag.lx = e.clientX; drag.t = now;
    strip.scrollLeft = drag.left + (drag.x - e.clientX);
  });
  const drop = (e) => {
    if (!drag) return;
    const v = drag.v; drag = null;
    strip.classList.remove("dragging");
    try { strip.releasePointerCapture(e.pointerId); } catch {}
    const c = strip.scrollLeft + v * 260 + strip.clientWidth / 2;
    let b = 0, d = Infinity;
    items.forEach((_, i) => { const e2 = Math.abs(mid(i) - c); if (e2 < d) { d = e2; b = i; } });
    go(b, true);
    release();
  };
  strip.addEventListener("pointerup", drop);
  strip.addEventListener("pointercancel", drop);
  // A release the strip never hears (outside the window, over a menu the system opened) still ends the drag
  strip.addEventListener("lostpointercapture", drop);
  addEventListener("pointerup", drop);
  addEventListener("blur", () => drop({}));

  // The arrow keys move it a word, and a key press stops it going on by itself
  strip.addEventListener("keydown", (e) => {
    const k = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!k) return;
    e.preventDefault();
    hold(); go(nearest() + k, true); release();
  });

  if (reduced()) { go(N + last, false); landed = true; open(); }
  else { go(N, false); look(); begin(1200); }
  reduce.addEventListener("change", () => { if (reduced()) stopAuto(); else begin(DWELL); });
  new MutationObserver(() => { if (reduced()) stopAuto(); else if (!auto) begin(DWELL); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });

  // The strip is measured where it is shown. Under the Matrix look the whole pitch is not displayed, so the strip has no size and a first measure there is empty: when it comes into view (a
  // switch to the business look, or a page restored from the browser's back-forward cache) it is measured again and the whole run starts over, as on a first visit: the words from the
  // start, the box shut, no word chosen, nothing held, the clock new
  let shown = strip.clientWidth > 0;
  const restart = () => {
    stopAuto(); stopGlide(); clearTimeout(resume); clearTimeout(timer);
    held = false; landed = false; typed = 0; drag = null;
    wrap.classList.remove("is-open"); line.classList.remove("landed");
    if (document.activeElement === input) input.blur();
    fit();
    if (reduced()) { go(N + last, false); landed = true; open(); }
    else { go(N, false); look(); begin(1200); }
  };
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(() => {
      const now = strip.clientWidth > 0;
      if (now && !shown) restart();
      shown = now;
    }).observe(strip);
  }
  addEventListener("pageshow", (e) => { if (e.persisted && strip.clientWidth > 0) restart(); });

  // Typing in the box holds it a moment; leaving the box lets it go on. A person who reaches the box before the words have come to "you" gets "you" and the box at once
  input.addEventListener("input", () => { typed = performance.now(); });
  input.addEventListener("blur", () => { if (!held) begin(BACK); });
  ask.addEventListener("focusin", () => { if (!landed) { landed = true; go(nearest() - (nearest() % N) + last, true); open(); } typed = performance.now(); });

  // Enter: the words go to the contact form's message, and the page scrolls there by its own way (a section link, with its history entry)
  // The landing on the form is the page's move, not the person's: once they touch, scroll by wheel or key, or go back up to the top (a tap
  // on the phone's top bar sends only scrolling), nothing of it runs any more, so it never pulls them back or takes the focus again
  let landing = null, msgRoom = null;
  const takeOver = () => {
    landing?.abort();
    const mine = (landing = new AbortController()), opts = { capture: true, passive: true, signal: mine.signal };
    for (const type of ["pointerdown", "touchstart", "wheel", "keydown"]) addEventListener(type, () => mine.abort(), opts);
    let last = scrollY;
    addEventListener("scroll", () => { if (scrollY < last && scrollY <= 8) mine.abort(); last = scrollY; }, opts);
    return mine.signal;
  };
  // The keyboard opening over the message centers it again, as long as it is still on screen. A toolbar sliding in or out changes the height
  // too, by far less, and is left alone: following it pulled a person back who was on the way up
  if (window.visualViewport) {
    let t = 0, tall = visualViewport.height;
    visualViewport.addEventListener("resize", () => {
      const shrank = tall - visualViewport.height;
      tall = visualViewport.height;
      const msg = document.querySelector('#cform textarea[name="today"]');
      if (!msgRoom || shrank < 120 || document.activeElement !== msg) return;
      clearTimeout(t);
      t = setTimeout(() => { const r = msg.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) msgRoom(); }, 120);
    });
  }

  ask.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    const link = document.querySelector('a[data-view="contact"]');
    const msg = document.querySelector('#cform textarea[name="today"]');
    // On a touch screen the keyboard closes with Return: left up, it covered the message the page had just brought into view. The words are
    // there to be seen, and a tap writes on. A hardware keyboard goes on typing, so there the field takes the focus
    const touch = matchMedia("(pointer: coarse)").matches;
    if (touch) input.blur();
    if (text && msg) { const had = msg.value.trimEnd(); msg.value = !had ? text : had.includes(text) ? had : `${had}\n${text}`; msg.dispatchEvent(new Event("input", { bubbles: true })); }
    if (link) link.click(); else location.hash = "#contact";
    // The section link took one step in history. The form's own open adds another, so it opens without one: the address is replaced
    // with the form's, the page is told, and the one Back that follows returns to the hero
    const sec = document.getElementById("contact"), began = performance.now(), left = takeOver();
    let rest = 0, prev = NaN;
    const focusMsg = () => {
      if (!msg || left.aborted) return;
      const fold = document.getElementById("cfold");
      if (fold && !fold.open) { history.replaceState(history.state, "", "#contact?message=1"); dispatchEvent(new Event("n1:entry")); }
      setTimeout(land, 450);
      // The fold opens and the page glides under it for a while yet: the field is placed for good once both have come to rest
      const t0 = performance.now();
      let last = NaN, still = 0;
      const settle = () => {
        still = Math.abs(scrollY - last) < 0.5 && !(fold && fold.style.height) ? still + 1 : 0; last = scrollY;
        if (left.aborted) return;
        if (still >= 8 || performance.now() - t0 > 4000) { land(); return; }
        requestAnimationFrame(settle);
      };
      setTimeout(settle, 600);
    };
    // The label and the field both sit in the room the keyboard leaves, below the bar: centered there, and again each time the keyboard moves
    // (the form's own opening focuses the field, so a touch screen lets go of it)
    const land = () => { if (left.aborted) return; if (!touch) msg.focus({ preventScroll: true }); else if (document.activeElement === msg) msg.blur(); place(); };
    const place = () => {
      const vv = window.visualViewport, top = (vv ? vv.offsetTop : 0) + 72;
      // The visit notice, while it shows, sits over the foot of the screen: the room ends where it begins
      const note = document.querySelector(".amplify-banner"), nr = note && !note.hidden ? note.getBoundingClientRect() : null;
      const bottom = Math.min(vv ? vv.offsetTop + vv.height : innerHeight, nr && nr.height > 0 && nr.top > top + 120 ? nr.top - 8 : Infinity);
      const label = msg.closest("label") || msg, a = label.getBoundingClientRect(), b = msg.getBoundingClientRect();
      const from = Math.min(a.top, b.top), to = Math.max(a.bottom, b.bottom) + 8;
      let by = 0;
      if (to - from >= bottom - top) by = from - top;                    // too tall for the room: the label first
      else if (from < top || to > bottom) by = (from + to) / 2 - (top + bottom) / 2;
      if (Math.abs(by) > 1) scrollBy({ top: by, behavior: reduce.matches ? "auto" : "smooth" });
    };
    msgRoom = msg ? place : null;
    const watch = () => {
      if (left.aborted) return;
      const top = sec ? sec.getBoundingClientRect().top : 0;
      rest = Math.abs(top - prev) < 0.5 ? rest + 1 : 0; prev = top;
      if ((rest >= 6 && Math.abs(top) < 140) || performance.now() - began > 4000) { setTimeout(focusMsg, 350); return; }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
})();
