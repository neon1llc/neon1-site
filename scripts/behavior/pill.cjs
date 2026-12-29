// scripts/behavior/pill.cjs - The landing's pill, which switches between Sentinel and Matrix.

"use strict";
const { check, expect, open } = require("./harness.cjs");

check("browser", "pill: the landing's pill sits on the bar's right edge, lifts on hover, and switches to Matrix and back keeping the mode", async () => {
  for (const [width, touch] of [[390, true], [1280, false]]) {
    const { page, context, errors } = await open({ viewport: { width, height: 800 }, hasTouch: touch, isMobile: touch }, "/");
    try {
      await page.evaluate(() => { document.cookie = "n1_look=ember.dark.100.f; Path=/"; }); await page.reload(); await page.waitForSelector(".pill-btn.ready", { timeout: 15000 });
      const edge = await page.evaluate(() => ({ pill: document.querySelector(".pill-btn").getBoundingClientRect().right, bar: Math.max(...[...document.querySelectorAll(".theme-sw, #menuBtn")].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => r.right)) }));
      expect(Math.abs(edge.pill - edge.bar) <= .5, `the pill is off the bar's right edge at ${width}px`, edge);
      if (touch) { await page.locator(".pill-btn").tap(); await page.waitForTimeout(700); expect(/^ember\./.test(await page.evaluate(() => document.cookie.match(/n1_look=([^;]*)/)[1])), "the first tap switched"); await page.locator(".pill-btn").tap(); }
      else {
        // First paint: the pill is at rest with a cursor parked on it (no hover look before a real move), then a move over it lifts it
        const still = await page.evaluate(() => { const b = document.querySelector(".pill-btn"); return { moved: b.classList.contains("moved"), armed: b.classList.contains("armed"), lift: getComputedStyle(document.querySelector(".pill-body")).transform }; });
        expect(!still.moved && !still.armed && still.lift === "none", "the pill shows its hover look before any pointer move", still);
        await page.waitForTimeout(1000); await page.locator(".pill-btn").hover(); await page.waitForTimeout(700); expect((await page.evaluate(() => getComputedStyle(document.querySelector(".pill-body")).transform)) !== "none", "hover does not lift the pill"); await page.locator(".pill-btn").click(); }
      await page.waitForTimeout(2600);
      expect((await page.evaluate(() => document.cookie.match(/n1_look=([^;]*)/)[1])) === "matrix.dark.100.f" || (await page.evaluate(() => document.cookie.match(/n1_look=([^;]*)/)[1])).startsWith("matrix.dark"), "the red pill did not reach Matrix in the same mode");
      expect(await page.evaluate(() => document.querySelector(".pill-btn").classList.contains("pill-blue")), "the blue pill is not showing in Matrix");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// The wordmark's way between the looks (js/pill-mark.js): every letter in one straight line, its size only ever nearing the next, from the real wordmark's place to its new one,
// with no other block given a move of its own (each block's own push and swell once made the lines under it shrink and jump)
check("browser", "pill: the wordmark crosses in a straight line and lands on the real one, both ways, and the switch leaves nothing behind", async () => {
  const { page, context, errors } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: "no-preference" }, "/");
  try {
    await page.addInitScript(() => {
      window.__way = []; let ring = null;
      const move = Path2D.prototype.moveTo, line = Path2D.prototype.lineTo;
      Path2D.prototype.moveTo = function (x, y) { const c = document.querySelector(".pill-mark"); ring = null; if (c) __way.push(ring = { x: x + parseFloat(c.style.left), y: y + parseFloat(c.style.top), low: y, high: y }); return move.apply(this, arguments); };
      Path2D.prototype.lineTo = function (x, y) { if (ring) { ring.low = Math.max(ring.low, y); ring.high = Math.min(ring.high, y); } return line.apply(this, arguments); };
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = (f) => { const vt = start(f); vt.ready.then(() => { window.__groups = document.getAnimations().map((a) => a.effect?.pseudoElement).filter((n) => /group/.test(n ?? "")); }, () => {}); return vt; };
    });
    await page.evaluate(() => { document.cookie = "n1_look=ember.dark.100.f; Path=/"; }); await page.reload(); await page.waitForSelector(".pill-btn.ready", { timeout: 15000 });
    const RINGS = 7; // the outlines in "neon1": n 1, e 2, o 2, n 1, 1 1
    for (const to of ["Matrix", "the theme before"]) {
      await page.waitForTimeout(1200);
      const box = () => page.evaluate(() => { const n = document.querySelector(".hero .brand .ne").firstChild, r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 1); return { left: r.getBoundingClientRect().left }; });
      const before = await box();
      await page.evaluate(() => { __way.length = 0; document.querySelector(".pill-btn").click(); });
      await page.waitForFunction(() => document.documentElement.classList.contains("pill-vt"), null, { timeout: 15000 });
      await page.waitForFunction(() => !document.documentElement.classList.contains("pill-vt"), null, { timeout: 30000 });
      const after = await box();
      const way = await page.evaluate((n) => Array.from({ length: n }, (_, k) => __way.filter((_, i) => i % n === k)), RINGS);
      const [a, z] = [way[0][0], way[0].at(-1)];
      expect(way[0].length > 4, `the wordmark was not drawn on its way to ${to}`, way[0].length);
      expect(Math.hypot(z.x - a.x, z.y - a.y) > 100, `the wordmark did not cross to ${to}`, { a, z });
      expect(Math.abs((z.x - a.x) - (after.left - before.left)) < 6, `the wordmark's way to ${to} does not end on the real one`, { a, z, before, after });
      for (const ring of way) {
        const [s, e] = [ring[0], ring.at(-1)], long = Math.hypot(e.x - s.x, e.y - s.y), size = (q) => q.low - q.high, grows = Math.sign(size(e) - size(s));
        const off = Math.max(...ring.map((q) => Math.abs((q.x - s.x) * (e.y - s.y) - (q.y - s.y) * (e.x - s.x)) / long));
        expect(off < .5, `a letter left its straight line by ${off.toFixed(2)}px on the way to ${to}`);
        expect(ring.every((q, i) => !i || (size(q) - size(ring[i - 1])) * grows >= -.01), `a letter shrank and grew on the way to ${to}`, ring.map(size));
      }
      const groups = await page.evaluate(() => window.__groups);
      expect(groups.every((n) => /\((root|pill-bar-\d+)\)/.test(n)), `a block moves on its own on the way to ${to}`, groups);
      const left = await page.evaluate(() => ({ parts: document.querySelectorAll('.pill-mark, .pill-glass, filter[id^="pillWave"]').length, moving: document.documentElement.className, word: document.querySelector(".hero .brand").textContent, shown: getComputedStyle(document.querySelector(".hero .brand")).visibility }));
      expect(!left.parts && !/pill-/.test(left.moving) && left.word === "neon1" && left.shown === "visible", `the switch to ${to} left something behind`, left);
    }
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "pill: a slow rain download leaves the page live, then switches to Matrix", async () => {
  const { page, context, errors } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: "no-preference" }, "/");
  try {
    await context.route("**/js/matrix-effects.js*", async (r) => { await new Promise((ok) => setTimeout(ok, 3000)); await r.fallback(); });
    await page.evaluate(() => { document.cookie = "n1_look=ember.dark.100.f; Path=/"; }); await page.reload(); await page.waitForSelector(".pill-btn.ready", { timeout: 15000 });
    await page.evaluate(() => { window.__gap = 0; let last = performance.now(); const tick = (t) => { window.__gap = Math.max(window.__gap, t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await page.locator(".pill-btn").click(); await page.waitForTimeout(6500);
    const gap = await page.evaluate(() => window.__gap);
    expect(gap < 1500, `the page froze for ${Math.round(gap)}ms while the rain loaded`);
    expect(await page.evaluate(() => !!document.querySelector(".rainctl.on") && /n1_look=matrix/.test(document.cookie)), "the switch did not reach Matrix with its rain");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});
