#!/usr/bin/env node
// scripts/row-gaps.cjs - Stacked rows of words leave the same visible space between each other, checked on painted pixels. A row's floor is the line most
// of its columns end on (its underline, else its baseline, so a lone y or comma doesn't count) and its top is its tallest letter, so the space measured is
// the blank a person sees. Icons are left out: rows are placed by their words. Runs the site's footer in Chrome's and Safari's engines, on phone and desktop.
// Serves src/app/public itself. GAPS_BASE=<url> checks a live site, GAPS_ENGINE=chromium|webkit one engine. To check another stack, add it to STACKS.
const path = require("path");
const { chromium, webkit } = require("playwright");
const { serve } = require("./static-server.cjs");
// Each stack. Where its rows end differently (some underlined, some not) the blank between them is compared; where all end alike they are compared line to
// line, since there the blank only changes with which letters a word happens to have. `apart` leaves out a row that sits elsewhere on purpose: on a phone
// the reports' row is level with Neo's launcher
const STACKS = [{ stack: "footer .legal", apart: { "(width <= 700px)": ".report-links" } }, { stack: "footer .foot ul" }];
// Each end of a space is snapped to a screen pixel of its own, so two of them at 3x; a true 1px difference still fails
const LIMIT = 0.7, PAD = 6;
const { GAPS_BASE, GAPS_ENGINE } = process.env;

// In the page: the visual rows of a stack, as [{ words, top, bottom }] in the stack's own coordinates
const rowsOf = ([el, apart]) => {
  const box = el.getBoundingClientRect(), found = [];
  const left = box.left - 6; // the room the picture is taken with
  const skip = Object.entries(apart || {}).filter(([q]) => matchMedia(q).matches).map(([, s]) => s).join(",");
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  // A decoration is drawn by the element that sets it or any above it
  const lined = (e) => { for (; e && e !== el.parentElement; e = e.parentElement) if (getComputedStyle(e).textDecorationLine.includes("underline")) return true; return false; };
  while (walk.nextNode()) {
    const t = walk.currentNode, own = t.parentElement;
    if (!t.data.trim() || own.closest(".sep") || (skip && own.closest(skip))) continue;
    const range = document.createRange(); range.selectNodeContents(t);
    for (const r of range.getClientRects()) if (r.width > 1) found.push({ words: t.data.trim(), lined: lined(own), top: r.top - box.top, bottom: r.bottom - box.top, l: r.left - left, r: r.right - left });
  }
  const rows = [];
  for (const f of found.sort((a, b) => a.top + a.bottom - b.top - b.bottom)) {
    const row = rows.at(-1), mid = (f.top + f.bottom) / 2;
    if (row && mid < row.bottom - 2) { row.parts.push(f); row.bottom = Math.max(row.bottom, f.bottom); row.top = Math.min(row.top, f.top); } else rows.push({ top: f.top, bottom: f.bottom, parts: [f] });
  }
  return rows;
};
// In the page: each row's painted top and floor, in CSS px
const paint = async ({ png, rows, scale }) => {
  const im = await createImageBitmap(await (await fetch("data:image/png;base64," + png)).blob());
  const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height;
  const cx = cv.getContext("2d"); cx.drawImage(im, 0, 0);
  const { data, width: W, height: H } = cx.getImageData(0, 0, im.width, im.height);
  return rows.map((row, n) => {
    // From halfway to the row above to halfway to the row below, so an underline hanging under its line box is still this row's
    const from = Math.max(0, Math.round((n ? (rows[n - 1].bottom + row.top) / 2 : row.top) * scale));
    const to = Math.min(H, Math.round((rows[n + 1] ? (row.bottom + rows[n + 1].top) / 2 : row.bottom + 4) * scale));
    let top = Infinity; const floors = new Map();
    for (const part of row.parts) for (let x = Math.max(0, Math.round(part.l * scale)); x < Math.min(W, Math.round(part.r * scale)); x++) {
      let first = -1, last = -1;
      for (let y = from; y < to; y++) {
        const i = (y * W + x) * 4, p = (y * W) * 4;
        if (Math.abs(data[i] - data[p]) + Math.abs(data[i + 1] - data[p + 1]) + Math.abs(data[i + 2] - data[p + 2]) > 60) { if (first < 0) first = y; last = y; }
      }
      if (first >= 0) { top = Math.min(top, first); floors.set(last + 1, (floors.get(last + 1) || 0) + 1); }
    }
    const floor = [...floors].sort((a, b) => b[1] - a[1])[0]?.[0];
    return { words: row.parts.sort((a, b) => a.l - b.l).map((p) => p.words).join(" ").slice(0, 40), lined: row.parts.some((p) => p.lined), top: top / scale, floor: floor / scale };
  });
};

(async () => {
  let base = GAPS_BASE, server;
  if (!base) { const site = await serve(path.resolve(__dirname, "../src/app/public")); server = site.server; base = `${site.base}/`; }
  const phone = (width) => ({ viewport: { width, height: 740 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }), desk = (width) => ({ viewport: { width, height: 900 }, deviceScaleFactor: 3 });
  const sizes = [["phone 360", phone(360)], ["phone 390", phone(390)], ["phone 430", phone(430)], ["desktop 1280", desk(1280)], ["desktop 1920", desk(1920)]];
  let bad = 0;
  for (const engine of [chromium, webkit].filter((e) => !GAPS_ENGINE || e.name() === GAPS_ENGINE)) {
    for (const [size, device] of sizes) {
      // Chromium's emulated scale snaps text to whole CSS pixels, a real dense screen to its own, so it gets a real one (as in ink-check.cjs)
      const real = engine === chromium, b = await engine.launch(real ? { args: ["--force-device-scale-factor=" + device.deviceScaleFactor] } : {});
      const c = await b.newContext(real ? { viewport: null } : device), p = await c.newPage();
      if (real) await (await c.newCDPSession(p)).send("Emulation.setDeviceMetricsOverride", { ...device.viewport, deviceScaleFactor: 0, mobile: !!device.isMobile });
      await p.goto(base, { waitUntil: "load" }); await p.waitForTimeout(800);
      // Nothing fixed may cover the footer, and a hidden icon still keeps its room
      await p.addStyleTag({ content: ".amplify-banner, .rainctl, [class*=n1chat], n1-chat, footer svg { visibility: hidden !important; } body { padding-bottom: 900px !important; }" });
      for (const { stack, apart } of STACKS) for (const el of await p.$$(stack)) {
        await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
        const rows = await p.evaluate(rowsOf, [el, apart]);
        if (rows.length < 3) continue; // two rows make one space, with nothing to differ from
        // Taken with room at the sides, so the first column is bare paper for every row, underlined ones included
        const box = await el.boundingBox();
        const png = (await p.screenshot({ clip: { x: box.x - PAD, y: box.y, width: box.width + 2 * PAD, height: box.height + 4 } })).toString("base64");
        const ink = await p.evaluate(paint, { png, rows, scale: device.deviceScaleFactor });
        if (process.env.GAPS_SHOW) console.log(ink.map((r) => `${r.words}: top ${r.top.toFixed(2)} floor ${r.floor.toFixed(2)}`).join(" | "));
        const gaps = ink.slice(1).map((row, i) => (ink.every((r) => r.lined === ink[0].lined) ? row.floor : row.top) - ink[i].floor), spread = Math.max(...gaps) - Math.min(...gaps), ok = spread <= LIMIT;
        if (!ok) bad++;
        console.log(`${engine.name()} ${size}, ${stack} (${ink[0].words}): ${gaps.map((g) => g.toFixed(2)).join(" ")}  ${ok ? "ok" : `FAIL, ${spread.toFixed(2)}px apart`}`);
      }
      await b.close();
    }
  }
  if (server) server.close();
  if (bad) { console.error(`row-gaps: ${bad} stack(s) with uneven space between rows`); process.exit(1); }
  console.log("row-gaps: ok");
})();
