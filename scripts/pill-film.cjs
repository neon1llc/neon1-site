#!/usr/bin/env node

// scripts/pill-film.cjs - Films the landing pill's switch in a real browser and times its frames (docs/DESIGN.md, "The pill's switch").
// Usage: node scripts/pill-film.cjs [SITE_DIR]     run it on a computer with a graphics chip; needs Playwright and its browsers
//        ENGINE=chromium|chrome|webkit|firefox (chromium), SIZE=1440x900@2, OUT=<folder> for the stills (none without it)
// For each way it switches three times and prints the frames drawn, the middle and the worst gap between them, and whether the ripples were let finish.
// The stills are one more switch, photographed as it runs, with the last one after it has ended.

"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const playwright = require("playwright");

const SITE = path.resolve(process.argv[2] || "src/app/public"), ENGINE = process.env.ENGINE || "chromium", OUT = process.env.OUT;
const [, W, H, S] = /^(\d+)x(\d+)@(\d+)$/.exec(process.env.SIZE || "1440x900@2").map(Number);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((req, res) => {
  const at = decodeURIComponent(new URL(req.url, "http://local").pathname), file = path.join(SITE, at.endsWith("/") ? at + "index.html" : at);
  const there = file.startsWith(SITE + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile();
  res.writeHead(there ? 200 : 404, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" }); res.end(there ? fs.readFileSync(file) : "");
});

// One switch from inside the page: the gaps between frames while the page is in transition, and how long the ripples' filter was on
const once = () => new Promise((done) => {
  const root = document.documentElement, gaps = [];
  let last = 0, waves = 0;
  const tick = (t) => {
    const on = document.getAnimations().some((a) => a.effect?.pseudoElement === "::view-transition-new(root)");
    if (on) { if (last) gaps.push(t - last); last = t; if (/url/.test(root.style.getPropertyValue("--pill-f") + root.style.getPropertyValue("--pill-g"))) waves++; }
    if (last && !root.classList.contains("pill-vt")) { gaps.sort((a, b) => a - b); done({ frames: gaps.length, middle: +gaps[gaps.length >> 1].toFixed(1), slow: +gaps[Math.floor(gaps.length * .95)].toFixed(1), worst: +gaps.at(-1).toFixed(1), waves: Math.round(100 * waves / (gaps.length + 1)) + "%" }); return; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick); document.querySelector(".pill-btn").click();
});

(async () => {
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const chromium = ENGINE === "chromium" || ENGINE === "chrome";
  const browser = await playwright[ENGINE === "chrome" ? "chromium" : ENGINE].launch({ ...(ENGINE === "chrome" ? { channel: "chrome" } : {}), ...(chromium && process.platform === "darwin" ? { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } : {}) });
  try {
    console.log(ENGINE, browser.version(), `${W}x${H}@${S}`);
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: S }), page = await context.newPage();
    page.on("pageerror", (e) => console.log("page error:", e.message));
    await context.addCookies([{ name: "n1_look", value: "sentinel.light.100.f", url }]);
    await page.goto(url); await page.waitForSelector(".pill-btn.ready"); await page.waitForTimeout(2500);
    console.log("drawn by:", await page.evaluate(() => { const g = document.createElement("canvas").getContext("webgl"), x = g?.getExtension("WEBGL_debug_renderer_info"); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : "unknown"; }));
    for (let i = 0; i < 6; i++) { console.log(i % 2 ? "from Matrix" : "to Matrix  ", JSON.stringify(await page.evaluate(once))); await page.waitForTimeout(1500); }
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true });
      for (const way of ["to", "from"]) {
        await page.screenshot({ path: path.join(OUT, `${ENGINE}-${way}-00.jpg`), type: "jpeg", quality: 85 });
        const over = page.evaluate(once);
        await page.waitForFunction(() => document.getAnimations().some((a) => a.effect?.pseudoElement === "::view-transition-new(root)"));
        for (let i = 1; i < 20; i++) { if (await page.evaluate(() => !document.documentElement.classList.contains("pill-vt"))) break; await page.screenshot({ path: path.join(OUT, `${ENGINE}-${way}-${String(i).padStart(2, "0")}.jpg`), type: "jpeg", quality: 85 }); }
        await over; await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, `${ENGINE}-${way}-99.jpg`), type: "jpeg", quality: 85 }); await page.waitForTimeout(1200);
      }
    }
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
