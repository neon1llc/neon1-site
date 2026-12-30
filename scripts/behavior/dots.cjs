// scripts/behavior/dots.cjs - The dots behind the hero.

"use strict";
const { check, expect, open } = require("./harness.cjs");

// For the checks below, in the page before it loads: the dots' canvas keeps each frame, so it can be read at any time, and dotsAlpha() reads how opaque every pixel is. `chip` false leaves
// the dots without WebGL
const dotsKept = (chip) => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, options) {
    if (kind === "webgl" && this.className === "hero-sea") return chip ? get.call(this, kind, { ...options, preserveDrawingBuffer: true }) : null;
    return get.call(this, kind, options);
  };
  window.dotsAlpha = () => {
    const c = document.querySelector(".hero-sea"), o = document.createElement("canvas"); o.width = c.width; o.height = c.height;
    const g = o.getContext("2d"); g.drawImage(c, 0, 0);
    return g.getImageData(0, 0, o.width, o.height).data.filter((v, i) => i % 4 === 3);
  };
};

// The pool behind the first screen (shared/sea.js): it covers the window from edge to edge without widening the page, is never fully opaque, moves, rests once the hero is off screen,
// is drawn still with motion off, and is not there under Matrix
check("browser", "home: the dots behind the hero cover the window, move, rest off screen and with motion off, and are not in Matrix", async () => {
  const read = (page) => page.evaluate(() => {
    const c = document.querySelector(".hero-sea"), r = c.getBoundingClientRect(), d = window.dotsAlpha();
    let sum = 0, max = 0; for (let i = 0; i < d.length; i++) { sum = (sum * 31 + d[i]) | 0; if (d[i] > max) max = d[i]; }
    return { sum, max: max / 255, left: r.left, right: r.right, page: document.documentElement.clientWidth, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, shown: getComputedStyle(c).display !== "none" };
  });
  for (const [width, height, reducedMotion] of [[390, 844, "no-preference"], [1440, 900, "no-preference"], [1440, 900, "reduce"]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, reducedMotion });
    try {
      await page.addInitScript(dotsKept, true);
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector(".hero-sea.on");
      await page.waitForTimeout(900);
      const a = await read(page); await page.waitForTimeout(500); const b = await read(page);
      expect(a.shown && a.max > 0.2 && a.max < 0.9, `${width}: the dots are missing or opaque`, a);
      const frosted = () => page.evaluate(() => getComputedStyle(document.querySelector(".n1-bar")).backdropFilter.includes("blur"));
      expect(!(await frosted()), `${width}: the bar blurs the moving dots at the top, over half of the landing's graphics work`);
      expect(Math.abs(a.left) < 1 && Math.abs(a.right - a.page) < 1 && a.over <= 0, `${width}: the dots do not cover the window exactly`, a);
      expect((a.sum !== b.sum) === (reducedMotion === "no-preference"), `${width} ${reducedMotion}: the water ${a.sum === b.sum ? "does not move" : "moves with reduced motion"}`);
      await page.keyboard.press("Shift"); // a reloaded page holds its place until a person acts (js/scroll-memory.js)
      await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; scrollTo(0, innerHeight * 3); });
      await page.waitForTimeout(600);
      const c = await read(page); await page.waitForTimeout(400); const d = await read(page);
      expect(c.sum === d.sum, `${width}: the water still runs off screen`);
      expect(await frosted(), `${width}: the bar is not frosted over the page's words`);
      await page.evaluate(() => { document.documentElement.dataset.effects = "matrix"; });
      const under = await page.evaluate(() => { const c = document.querySelector(".hero-sea"); return { shown: getComputedStyle(c).display !== "none", held: c.width * c.height }; });
      expect(!under.shown && !under.held, `${width}: the dots show, or keep their canvas, under Matrix`, under);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// An iPhone saving power gives a page 30 frames a second. The dots are drawn in every one of those: half of them would be a stutter
check("browser", "home: on a phone that gives 30 frames a second, the dots are drawn in all of them", async () => {
  const { page, context } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
  try {
    await page.addInitScript(() => {
      const list = new Map(); let id = 0; window.ticks = 0; window.drawn = 0;
      window.requestAnimationFrame = (f) => { list.set(++id, f); return id; }; window.cancelAnimationFrame = (n) => { list.delete(n); };
      setInterval(() => { window.ticks++; const now = performance.now(), run = [...list.values()]; list.clear(); for (const f of run) f(now); }, 1000 / 30);
      for (const [on, name] of [[WebGLRenderingContext.prototype, "clear"], [CanvasRenderingContext2D.prototype, "clearRect"]]) { const run = on[name]; on[name] = function (...a) { if (this.canvas.className?.includes("hero-sea")) window.drawn++; return run.apply(this, a); }; }
    });
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector(".hero-sea.on"); await page.waitForTimeout(900);
    const { drawn, ticks } = await page.evaluate(async () => { const a = [window.drawn, window.ticks]; await new Promise((r) => setTimeout(r, 2000)); return { drawn: window.drawn - a[0], ticks: window.ticks - a[1] }; });
    expect(ticks > 10 && drawn / ticks > .85, `${drawn} of ${ticks} frames drawn`);
  } finally { await context.close(); }
});

// The dots keep clear of the letters over them by their shape (shared/sea.js, shape()): none within 4px of a letter, logo, or icon, and no box cleared around them either
check("browser", "home: no dot touches a letter over the pool, and the room around the words follows their shape", async () => {
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, reducedMotion: "reduce" });
    try {
      await page.addInitScript(dotsKept, true);
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector(".hero-sea.on");
      await page.waitForTimeout(900);
      const got = await page.evaluate(async () => {
        const { shape } = await import("/shared/sea.js"), cv = document.querySelector(".hero-sea"), r = cv.getBoundingClientRect(), dots = window.dotsAlpha();
        const words = [...document.querySelectorAll(".hero-ink .pf-lead, .hero-ink .pitch-links > *, .hero .pf-lead, .hero .pitch-links > *")];
        const near = (room, join) => { const s = shape({ room, join }); s.look(words); const c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; const g = c.getContext("2d"); g.drawImage(s.lay(r.left + scrollX, r.top + scrollY, r.width, r.height), 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 3); };
        const close = near(4, 1), around = near(40, 1); let touching = 0, beside = 0, letters = 0;
        for (let i = 0; i < dots.length; i++) { if (close[i] > 250) { letters++; if (dots[i] > 8) touching++; } else if (around[i] > 250 && dots[i] > 8) beside++; }
        return { words: words.length, letters, touching, beside };
      });
      expect(got.words && got.letters > 1000 && !got.touching, `${width}: dots touch the words over them`, got);
      expect(got.beside > 200, `${width}: a wide patch around the words is bare`, got);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// The turning words move, change size, and fade, so each carries a stamp of its own shape (shared/sea.js, stamps()): no dot within 4px of a word that is plain to read, at any
// moment of its turn, and no box cleared around them either
check("browser", "home: no dot touches a turning word while the words turn, and the room around them follows their shape", async () => {
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, reducedMotion: "no-preference" });
    try {
      await page.addInitScript(dotsKept, true);
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector(".hero-sea.on");
      const places = new Set(); let letters = 0, touching = 0, beside = 0;
      for (let n = 0; n < 6; n++) {
        await page.waitForTimeout(450);
        const got = await page.evaluate(async () => {
          const { shape } = await import("/shared/sea.js"), cv = document.querySelector(".hero-sea"), strip = document.getElementById("pfStrip").getBoundingClientRect();
          // One frame's worth: the words as they stand now, and the dots drawn for them
          await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
          const r = cv.getBoundingClientRect(), dots = window.dotsAlpha();
          const words = [...document.querySelectorAll("#pfStrip .pf-t")].filter((e) => { const b = e.getBoundingClientRect(); return (e.style.opacity === "" || +e.style.opacity >= .5) && b.left > strip.left + 12 && b.right < strip.right - 12; });
          const near = (room, join) => { const s = shape({ room, join }); s.look(words); const c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; const g = c.getContext("2d"); g.drawImage(s.lay(r.left + scrollX, r.top + scrollY, r.width, r.height), 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 3); };
          const close = near(4, 1), around = near(40, 1); let letters = 0, touching = 0, beside = 0;
          for (let i = 0; i < dots.length; i++) { if (close[i] > 250) { letters++; if (dots[i] > 8) touching++; } else if (around[i] > 250 && dots[i] > 8) beside++; }
          return { letters, touching, beside, at: words.map((e) => Math.round(e.getBoundingClientRect().left)).join() };
        });
        letters += got.letters; touching += got.touching; beside += got.beside; places.add(got.at);
      }
      expect(letters > 3000 && !touching, `${width}: dots touch the turning words`, { letters, touching });
      expect(beside > 300, `${width}: a wide patch around the turning words is bare`, { beside });
      expect(places.size > 1, `${width}: the words never turned, so nothing was proven of a moving word`, [...places]);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// Nothing that doesn't show is cleared for: the closed box to say what you need stands under the links, clipped to no height, and once cleared a blank block there. And a row of links
// that wraps at a large text size keeps each word's tap area to itself
check("browser", "home: the dots run under the links, where the box to say what you need is still closed, and a wrapped row of links takes each press on its own word", async () => {
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, reducedMotion: "no-preference" });
    try {
      await page.addInitScript(dotsKept, true);
      // Flat water, so that what is inked turns on where a dot may stand and not on the wave passing under it
      await page.route("**/shared/sea.js*", async (r) => { const response = await r.fetch(); return r.fulfill({ response, body: (await response.text()).replace(/\b(push|swell): ?0?\.\d+/g, "$1:0") }); });
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector(".hero-sea.on");
      await page.waitForTimeout(1500);
      const got = await page.evaluate(() => {
        const c = document.querySelector(".hero-sea"), r = c.getBoundingClientRect(), d = window.dotsAlpha(), k = c.width / r.width, gap = parseFloat(getComputedStyle(c).columnGap) * (document.documentElement.clientWidth < 720 ? .75 : 1), row = document.querySelector(".pitch-links").getBoundingClientRect();
        const inked = (top) => { let n = 0; for (let y = Math.round((top - r.top) * k); y < Math.round((top - r.top + gap) * k); y++) for (let x = Math.round((row.left - r.left) * k); x < Math.round((row.left - r.left + 260) * k); x++) if (d[y * c.width + x] > 8) n++; return n; };
        return { under: inked(row.bottom + 14), clear: inked(row.bottom + 110), open: document.querySelector(".pitch-ask-wrap").classList.contains("is-open") };
      });
      expect(!got.open && got.clear > 0 && got.under > got.clear * .6, `${width}: a patch under the links is bare`, got);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
  for (const content of ["130", "150", "200"]) {
    const { page, context, errors } = await open({ viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    try {
      await page.evaluate((c) => { document.cookie = `n1_look=sentinel.light.100.f.c${c}; Path=/`; }, content);
      await page.reload({ waitUntil: "load" });
      const got = await page.evaluate(() => [...document.querySelectorAll(".pitch-links a")].map((a) => { const b = a.getBoundingClientRect(), x = b.left + b.width / 2; return [b.top + 1, b.top + b.height / 2, b.bottom - 1].every((y) => document.elementFromPoint(x, y)?.closest("a") === a); }));
      expect(got.length === 3 && got.every(Boolean), `320 at text ${content}: a press on one link lands on another`, got);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// The dots have two drawings (shared/sea.js, dots()): both must put the same picture on the page
check("gpu", "home: the graphics chip and the plain canvas draw the same dots, in light and dark", async () => {
  for (const colorScheme of ["light", "dark"]) {
    const seen = {};
    for (const kind of ["chip", "plain"]) {
      const { page, context, errors } = await open({ viewport: { width: 800, height: 500 }, deviceScaleFactor: 2, reducedMotion: "reduce", colorScheme });
      try {
        await page.addInitScript(dotsKept, kind === "chip");
        // Flat water: the swell is new on every load, so two loads would never hold the same dots
        await page.route("**/shared/sea.js*", async (r) => { const response = await r.fetch(); return r.fulfill({ response, body: (await response.text()).replace(/\b(push|swell): ?0?\.\d+/g, "$1:0") }); });
        await page.reload({ waitUntil: "load" });
        await page.waitForSelector(".hero-sea.on");
        await page.waitForTimeout(1000);
        const got = await page.evaluate(() => { const c = document.querySelector(".hero-sea"); return { chip: !c.getContext("2d"), a: [...window.dotsAlpha()] }; });
        expect(got.chip === (kind === "chip"), `${kind}: the dots took the other drawing`);
        expect(!errors.length, "page errors", errors);
        seen[kind] = got.a;
      } finally { await context.close(); }
    }
    const { chip, plain } = seen, sum = (l) => l.reduce((t, v) => t + v, 0);
    const far = chip.filter((v, i) => Math.abs(v - plain[i]) > 48).length;
    expect(sum(plain) > 0 && chip.length === plain.length && Math.abs(sum(chip) / sum(plain) - 1) < .04 && far < chip.length / 1e4, `${colorScheme}: the two drawings differ`, { chip: sum(chip), plain: sum(plain), far });
  }
});

// A cursor or a finger on that pool: the file is served with the swell and the words' push at zero, so any change in the dots is the pointer's. A mouse passing over does nothing, a move with its button held leaves a wake, a pointer at rest adds
// nothing and the water settles, a tap rings, motion off ignores it all, and none of it takes a finger's scroll, a swipe of the words, or a link
check("browser", "home: a held mouse or a finger leaves a wake in the dots as it moves, a tap a ring, a hover or a still one nothing, and scrolling, swiping and the links are left alone", async () => {
  const ink = (page) => page.evaluate(() => {
    const d = window.dotsAlpha();
    let sum = 0, frame = 2166136261;
    for (let i = 0; i < d.length; i++) { sum += d[i]; frame = Math.imul(frame ^ d[i], 16777619); }
    return { sum, frame };
  });
  // Matching totals can hide movement in opposite parts of the pool, so calm needs a steady full alpha image.
  for (const [name, options] of [["cursor", { viewport: { width: 1280, height: 800 }, reducedMotion: "no-preference" }], ["finger", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference" }]]) {
    const { page, context, errors } = await open(options);
    try {
      await page.addInitScript(dotsKept, true);
      let bare = 0;
      // By their names in the list of forces, which a build keeps
      await page.route("**/shared/sea.js*", async (r) => {
        const response = await r.fetch(), body = await response.text();
        const out = body.replace(/\b(push|swell): ?0?\.\d+/g, (m, name) => { bare++; return `${name}:0`; });
        return r.fulfill({ response, body: out });
      });
      await page.reload({ waitUntil: "load" });
      expect(bare === 2, "the swell and the push were not found to zero", bare);
      await page.waitForSelector(".hero-sea.on");
      const cdp = await context.newCDPSession(page), finger = name === "finger";
      const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      const { width, height } = options.viewport, y = height - 180;
      const stroke = async () => {
        if (finger) await touch("touchStart", width * .15, y); else await page.mouse.move(width * .15, y);
        for (let i = 1; i <= 16; i++) { const x = width * (.15 + .7 * i / 16); if (finger) await touch("touchMove", x, y); else await page.mouse.move(x, y); await page.waitForTimeout(16); }
      };
      const calm = async () => {
        let previous, stable = 0;
        for (let i = 0; i < 40; i++) {
          await page.waitForTimeout(400);
          const current = await ink(page);
          stable = current.frame === previous?.frame ? stable + 1 : 0;
          if (stable === 2) return current;
          previous = current;
        }
        return { sum: NaN, frame: null };
      };
      await page.waitForTimeout(400);
      const rest = await calm();
      if (!finger) {
        await stroke(); await page.waitForTimeout(120);
        expect((await ink(page)).frame === rest.frame, "the dots answer a mouse that only passes over");
        await page.mouse.move(width * .15, y); await page.mouse.down();
      }
      await stroke(); await page.waitForTimeout(120);
      const wake = await ink(page);
      expect(Math.abs(wake.sum / rest.sum - 1) > .01, `${name}: a move leaves no wake`, { rest, wake });
      const after = await calm(); // the cursor or finger is still there, at rest
      expect(Math.abs(after.sum / rest.sum - 1) < .01, `${name}: the water does not settle under a still ${name}`, { rest, after });
      if (finger) { await touch("touchEnd"); await page.touchscreen.tap(width / 2, y); } else { await page.mouse.up(); await page.mouse.click(width / 2, y); }
      await page.waitForTimeout(300);
      const ring = await ink(page);
      expect(Math.abs(ring.sum / after.sum - 1) > .01, `${name}: a tap leaves no ring`, { after, ring });
      const free = await page.evaluate(() => [...document.querySelectorAll(".pitch-links a")].every((a) => { const r = a.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("a") === a; }));
      expect(free, `${name}: something covers a link`);
      await page.evaluate(() => { document.documentElement.dataset.motion = "off"; }); await page.waitForTimeout(1000);
      const off = await ink(page); await stroke(); await page.waitForTimeout(200);
      expect((await ink(page)).frame === off.frame, `${name}: the dots answer with motion off`);
      if (finger) {
        await touch("touchEnd");
        await page.evaluate(() => { document.documentElement.dataset.motion = "on"; });
        const strip = await page.evaluate(() => { const e = document.getElementById("pfStrip"), r = e.getBoundingClientRect();
          // How far the words travel, leaving out the row's jump back to its middle copy, which on a slow machine lands before the next line reads it
          let last = e.scrollLeft; window.travel = 0;
          e.addEventListener("scroll", () => { const d = Math.abs(e.scrollLeft - last); last = e.scrollLeft; if (d < 400) window.travel += d; });
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
        // Touch events, not DevTools' made-up scroll gesture, which moves nothing in headless Chromium on Linux
        const swipe = async (x, y, dx, dy) => { await touch("touchStart", x, y); for (let i = 1; i <= 10; i++) { await touch("touchMove", x + dx * i / 10, y + dy * i / 10); await page.waitForTimeout(16); } await touch("touchEnd"); await page.waitForTimeout(400); };
        await swipe(strip.x + 90, strip.y, -200, 0);
        expect(await page.evaluate(() => window.travel) > 60, "a swipe no longer moves the words");
        await swipe(width / 2, y, 0, -300);
        expect(await page.evaluate(() => scrollY) > 200, "a finger on the dots no longer scrolls the page");
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// Chaos: the pill's waves with the phone turned over mid-wave, a page restored from the back-forward cache mid-wave, and the settings dialog's module arriving slowly
check("browser", "chaos: waves survive a rotation and a cache restore mid-wave, and a slow settings module still opens the dialog once", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference" }, "/");
  try {
    await page.evaluate(() => { document.cookie = "n1_look=ember.dark.100.f; Path=/"; }); await page.reload(); await page.waitForSelector(".pill-btn.ready", { timeout: 15000 });
    await page.locator(".pill-btn").tap(); await page.waitForTimeout(700);   // the first tap lifts it
    await page.locator(".pill-btn").tap(); await page.waitForTimeout(250);
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(250);
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(3500);
    const after = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, look: document.cookie.match(/n1_look=([^;]*)/)?.[1], pill: (({ left, right }) => ({ left, right }))(document.querySelector(".pill-btn")?.getBoundingClientRect() ?? { left: -1, right: -1 }), bar: Math.max(...[...document.querySelectorAll(".theme-sw, #menuBtn")].map((e) => e.getBoundingClientRect().right)) }));
    expect(after.over <= 0 && /^matrix\./.test(after.look) && after.pill.left >= 0 && after.pill.right <= 390, "a rotation in the middle of the waves left the page off its place or on the wrong look", after);
    await page.locator(".pill-btn").tap(); await page.waitForTimeout(700); await page.locator(".pill-btn").tap(); await page.waitForTimeout(300);
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }))); await page.waitForTimeout(3500);
    const again = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, look: document.cookie.match(/n1_look=([^;]*)/)?.[1] }));
    expect(again.over <= 0 && /^(ember|matrix)\./.test(again.look), "a cache restore in the middle of the waves left the page broken", again);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
  const slow = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, "/knowledge/");
  try {
    await slow.context.route("**/shared/ui/settings.js*", async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue(); });
    await slow.page.waitForLoadState("load");
    await slow.page.evaluate(() => document.querySelector("[data-n1-settings-open]").click()); await slow.page.evaluate(() => document.querySelector("[data-n1-settings-open]").click());
    await slow.page.locator("n1-settings dialog[open]").waitFor({ timeout: 15000 });
    expect((await slow.page.locator("n1-settings").count()) === 1 && (await slow.page.locator("n1-settings dialog[open]").count()) === 1, "a slow settings module opened the dialog twice or left two dialogs");
    expect(!slow.errors.length, "page errors", slow.errors);
  } finally { await slow.context.close(); }
});

// The swell (water() in shared/sea.js): new on each visit, the same for one seed, never past what a dot can show, and uneven from place to place
check("browser", "home: the swell is new on each visit, repeats for one seed, stays under its cap, has rough and calm places, no ruling heading, no drift, and crests higher than its troughs are deep", async () => {
  const { page, context, errors } = await open({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  try {
    const got = await page.evaluate(async () => {
      const { water } = await import("/shared/sea.js"), to = { cols: 60, rows: 40, gap: 24, padX: 0, W: 1440, H: 960 };
      const pool = (seed) => { const p = water({ live: () => false, ...(seed === undefined ? {} : { seed }) }); p.fit(to); return p; };
      const at = (p, t) => [...p.heights(t)], same = (a, b) => a.every((v, i) => v === b[i]);
      const a = pool(7), b = pool(7), c = pool(8), d = pool(), e = pool();
      // How strong the water is in each of twelve parts of the lattice over a minute, and how alike two moments are
      const parts = new Array(12).fill(0); let top = 0, mean = 0, n = 0;
      for (let t = 0; t < 60; t += 2) at(a, t).forEach((v, i) => { const x = i % 60, y = i / 60 | 0, h = Math.abs(Math.tanh(v)); parts[(y / 14 | 0) * 4 + (x / 15 | 0)] += h; top = Math.max(top, h); mean += h; n++; });
      const first = at(a, 0), alike = (t) => { const now = at(a, t); let s = 0, q = 0, r = 0; first.forEach((v, i) => { s += v * now[i]; q += v * v; r += now[i] * now[i]; }); return s / Math.sqrt(q * r); };
      // Whether one heading rules, and whether the whole slides one way: how much steeper the water is across its steepest heading than along it (bands give 8 or more, waves from every
      // side nearly 1), and how fast the pattern moves on average, in dot spacings a second
      let xx = 0, yy = 0, xy = 0, mx = 0, my = 0, up = 0, down = 0;
      for (let t = 0; t < 90; t += 1.5) {
        const now = at(a, t), soon = at(a, t + .4);
        for (let j = 1; j < 39; j++) for (let i = 1; i < 59; i++) { const k = j * 60 + i, gx = (now[k + 1] - now[k - 1]) / 2, gy = (now[k + 60] - now[k - 60]) / 2, ht = (soon[k] - now[k]) / .4; xx += gx * gx; yy += gy * gy; xy += gx * gy; mx -= ht * gx; my -= ht * gy; }
        for (const v of now) { up = Math.max(up, v); down = Math.min(down, v); }
      }
      const half = (xx + yy) / 2, root = Math.sqrt(half * half - (xx * yy - xy * xy)), ruled = (half + root) / (half - root), drift = Math.hypot(mx, my) / (xx + yy);
      for (const p of [a, b, c, d, e]) p.stop();
      return { repeats: same(at(a, 3), at(b, 3)), seeded: !same(at(a, 3), at(c, 3)), fresh: !same(at(d, 3), at(e, 3)), top, mean: mean / n, uneven: Math.max(...parts) / Math.min(...parts), again: Math.max(...[40, 80, 120, 160, 200, 240].map(alike)), ruled, drift, up, down };
    });
    expect(got.repeats && got.seeded && got.fresh, "the swell is not fixed by its seed, or not new without one", got);
    expect(got.top < .93 && got.mean > .1 && got.mean < .26, "the swell overwhelms, or is too flat to see", got);
    expect(got.uneven > 1.25, "the swell is as strong in every part of the water", got);
    expect(got.again < .6, "the swell comes round to where it started", got);
    expect(got.ruled < 2.5 && got.drift < .3, "the swell runs in bands one way, or slides across the page", got);
    expect(got.up > -1.5 * got.down, "a crest is no higher than a trough is deep", got);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});
