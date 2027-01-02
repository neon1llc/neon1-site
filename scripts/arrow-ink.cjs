#!/usr/bin/env node
// scripts/arrow-ink.cjs - The outbound arrow's height beside its words, read from painted pixels in Chrome's and Safari's engines, on a phone and a computer.
// The rule (shared/neon1.css, "The outbound arrow"): in a sentence or row with a capital or a figure the arrow is centered on the capitals, in one that is
// lowercase throughout on the lowercase letters, and it never reaches under the words' baseline. scripts/line-check.mjs holds the same rule from the layout,
// in Chrome's engine alone; this one trusts nothing but the picture. Every link on each page is read, in running text, lists, and the footer.
// Each page is read twice, the second time with the fonts' boxes rounded up, as some phones round them (otherRounding in scripts/line-check.mjs).
// Usage: node scripts/arrow-ink.cjs [site folder, default src/app/public]. ARROW_BASE=<url> reads a live site, ARROW_ENGINE=chromium|webkit one engine.
const fs = require("fs"), path = require("path");
const playwright = require("playwright");
const { serve } = require("./static-server.cjs");
const LIMIT = 0.5; // CSS px. Chrome moves a line of text by up to half a screen pixel, and that is in it. Safari rounds the words and the arrow apart, so it gets one more
const { ARROW_BASE, ARROW_ENGINE } = process.env;
const PAGES = ["/", "/blog/from-the-first-coconut-to-ai/", "/blog/tax-preparers-are-financial-institutions/", "/knowledge/company/about/", "/knowledge/products/ready-secure-go/"];
const root = path.resolve(process.argv[2] ?? path.join(__dirname, "../src/app/public"));

// Arrows red, their links' words blue, and nothing else painted, so each is read by its color
const PAINT = `*, *::before, *::after { transition: none !important; animation: none !important; } body *:not(a.ext, a.ext *) { color: transparent !important; text-shadow: none !important; background-image: none !important; }
  a.ext, a.ext * { color: #00f !important; } .ext-end::after { color: #f00 !important; } svg, img, canvas, video, .n1-bar, .sec-bar, .n1chat-launch, .amplify-banner { visibility: hidden !important; } body, body * { background-color: #fff !important; }`;

// In the page: each link's last word in view, with its flat-footed letters, which stand on the baseline, and what it stands among
const links = () => [...document.querySelectorAll("a.ext .ext-end")].flatMap((end) => {
  const r = [...end.getClientRects()].at(-1);
  if (!r || r.top < 6 || r.bottom > innerHeight - 6 || r.width < 5 || !end.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || end.closest(".btn")) return [];
  let box = end; while (box.parentElement && /^(inline|contents)/.test(getComputedStyle(box).display)) box = box.parentElement;
  const words = [...box.childNodes].map((n) => n.textContent).join(""), feet = [], walk = document.createTreeWalker(end, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) [...walk.currentNode.data].forEach((ch, k) => {
    if (!/[fhiklmnrxzAEFHIKLMNRTXZ1247]/.test(ch)) return;
    const range = document.createRange(); range.setStart(walk.currentNode, k); range.setEnd(walk.currentNode, k + 1);
    const q = range.getBoundingClientRect(); if (Math.abs(q.top - r.top) < 9) feet.push([q.left + .3, q.right - .3]);
  });
  const probe = document.createElement("span"); probe.style.cssText = "position:absolute;visibility:hidden;width:0;height:1cap"; end.append(probe);
  const cap = probe.getBoundingClientRect().height; probe.style.height = "1ex"; const low = probe.getBoundingClientRect().height; probe.remove();
  return feet.length ? [{ id: `${words.trim().slice(0, 30)} … ${end.textContent}`, tall: /[A-Z0-9]/.test(words) ? cap : low, l: r.left, r: r.right, t: r.top, b: r.bottom, feet }] : [];
});
// In the page: how far under the line each arrow's ink is centered, and how far under the baseline it reaches
const read = async ({ png, items, scale }) => {
  const im = await createImageBitmap(await (await fetch("data:image/png;base64," + png)).blob()), cv = new OffscreenCanvas(im.width, im.height), cx = cv.getContext("2d");
  cx.drawImage(im, 0, 0);
  const { data, width: W, height: H } = cx.getImageData(0, 0, im.width, im.height);
  // First and last inked rows, an edge row counting for as much of it as is inked
  const span = (l, r, t, b, kind) => {
    const rows = [];
    for (let y = Math.max(0, Math.floor(t * scale)); y < Math.min(H, b * scale); y++) { let k = 0; for (let x = Math.max(0, Math.round(l * scale)); x < Math.min(W, r * scale); x++) { const i = (y * W + x) * 4; k = Math.max(k, kind * (data[i] - data[i + 2])); } rows.push([y, k]); }
    const full = Math.max(...rows.map(([, k]) => k)), on = rows.filter(([, k]) => k > full * .12);
    return full < 60 ? null : [on[0][0] + 1 - on[0][1] / full, on.at(-1)[0] + on.at(-1)[1] / full];
  };
  return items.map((at) => {
    const arrow = span(at.r - (at.b - at.t), at.r + 2, at.t - 3, at.b + 3, 1), feet = at.feet.map(([l, r]) => span(l, r, at.t - 3, at.b + 3, -1)?.[1]).filter(Boolean).sort((a, b) => a - b);
    if (!arrow || !feet.length) return { id: at.id, off: NaN };
    const base = feet[0]; // The highest foot: a neighbor's tail (the y in "company") can reach into a letter's columns and read lower
    return { id: at.id, off: ((arrow[0] + arrow[1]) / 2 - base) / scale + at.tall / 2, under: (arrow[1] - base) / scale };
  });
};

(async () => {
  const { otherRounding } = await import("./line-check.mjs");
  const site = ARROW_BASE ? null : await serve(root), base = ARROW_BASE ?? site.base;
  const pages = PAGES.filter((page) => ARROW_BASE || fs.existsSync(path.join(root, page, "index.html")));
  const WINDOWS = { phone: { width: 393, height: 800 }, computer: { width: 1440, height: 900 } }, scale = 3, LANES = 3;
  let bad = 0;
  await Promise.all(["chromium", "webkit"].filter((name) => !ARROW_ENGINE || name === ARROW_ENGINE).map(async (name) => {
    // Chromium's emulated scale snaps text to whole CSS pixels, a real dense screen to its own, so it gets a real one
    const real = name === "chromium", slack = real ? 0.5 / scale : 1 / scale, limit = LIMIT + (real ? 0 : slack), browser = await playwright[name].launch(real ? { args: [`--force-device-scale-factor=${scale}`] } : {});
    const jobs = Object.entries(WINDOWS).flatMap(([size, viewport]) => pages.flatMap((at) => [false, true].map((rounded) => ({ size, viewport, at, rounded }))));
    await Promise.all(Array.from({ length: LANES }, async () => {
      for (let job; (job = jobs.shift()); ) {
        // A first visit each time, so nothing a page remembers about its reader changes what is read
        const { size, viewport, at, rounded } = job, context = await browser.newContext({ reducedMotion: "reduce", ...(real ? { viewport: null } : { viewport, deviceScaleFactor: scale }) }), page = await context.newPage();
        if (real) await (await context.newCDPSession(page)).send("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor: 0, mobile: false });
        await page.goto(base + at, { waitUntil: "load" }); await page.evaluate(() => document.fonts.ready);
        if (rounded) await otherRounding(page);
        await page.evaluate(() => { for (const fold of document.querySelectorAll("details")) fold.open = true; });
        await page.addStyleTag({ content: PAINT }); await page.waitForTimeout(400);
        const seen = new Map(), tall = await page.evaluate(() => document.body.scrollHeight);
        for (let y = 0; y < tall; y += viewport.height - 60) {
          await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y); await page.waitForTimeout(60);
          // The picture and the places in it are of one moment: the home page still settles for a while after a scroll, so both are taken again until nothing moved between
          let items = await page.evaluate(links), png;
          for (let tries = 0; tries < 12; tries++) {
            if (items.every((one) => seen.has(one.id))) break;
            png = (await page.screenshot()).toString("base64");
            const after = await page.evaluate(links), still = JSON.stringify(after) === JSON.stringify(items);
            items = after; if (still) break;
            await page.waitForTimeout(150);
          }
          items = items.filter((one) => !seen.has(one.id)); if (!items.length) continue;
          for (const row of await page.evaluate(read, { png, items, scale })) seen.set(row.id, row);
        }
        const rows = [...seen.values()], off = rows.filter((row) => !(Math.abs(row.off) <= limit) || row.under > slack + .02);
        if (!rows.length || off.length) bad++;
        console.log(`${name} ${size} ${at}${rounded ? ", boxes rounded up" : ""}: ${rows.length} arrows, farthest ${Math.max(0, ...rows.map((row) => Math.abs(row.off))).toFixed(2)}px${rows.length ? "" : " FAIL, none found"}`);
        for (const row of off.slice(0, 4)) console.log(`  FAIL ${row.off.toFixed(2)}px low, ${row.under?.toFixed(2)}px under the baseline: ${row.id}`);
        await context.close();
      }
    }));
    await browser.close();
  }));
  site?.server.close();
  if (bad) { console.error(`arrow-ink: ${bad} page(s) with an arrow off its words' middle`); process.exit(1); }
  console.log("arrow-ink: ok");
})();
