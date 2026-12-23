#!/usr/bin/env node
// scripts/scale.cjs - Controls and Content each move only what they should. Every page opens at controls 50/100/150 and content 50/100/150 (desktop and phone), and
// elements of each kind are measured: a control (the bar, its menu and mode toggle, buttons, fields) changes size with Controls and holds still with Content; content
// (headings, text under them, cards, lists) changes text size with Content and holds still with Controls. The list is neon1-app-core docs/DESIGN.md
// "Controls and content: one classification". Usage: node scripts/scale.cjs [site dir]   (default .dev-build/site; run make dev-build first)

const fs = require("fs"), http = require("http"), path = require("path");
let pw;
try { pw = require("playwright"); } catch { console.error("scale: Playwright is not installed"); process.exit(2); }

const SITE = path.resolve(process.argv[2] || ".dev-build/site");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = path.join(SITE, p === "/" ? "index.html" : p.endsWith("/") ? p + "index.html" : p);
  if (!file.startsWith(SITE) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.statusCode = 404; res.end(); return; }
  res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream"); res.setHeader("Cache-Control", "no-store");
  res.end(fs.readFileSync(file));
});

const PAGES = ["/", "/knowledge/", "/blog/", "/knowledge/company/"];
const CONTROLS = { "header.n1-bar": "box", "header .theme-sw": "box", "header button": "box", "main button": "box", "main input": "box" };
const CONTENT = ["main h1", "main h2", "main h3", "main p", "main li", ".kc-card-title", ".kc-card-summary", "main article p", "main dd"];
const STATES = [[100, 100], [50, 100], [150, 100], [100, 50], [100, 150]];
const WINDOWS = [["desktop", 1440, 900, false], ["phone", 375, 812, true]];

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await pw.chromium.launch();
  const fails = [], kinds = new Set();
  for (const [wname, w, h, touch] of WINDOWS) for (const url of PAGES) {
    if (!fs.existsSync(path.join(SITE, url === "/" ? "index.html" : url + "index.html"))) continue;
    const read = {}; let picks = {};
    for (const [ctl, con] of STATES) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch, reducedMotion: "reduce" });
      await ctx.addCookies([{ name: "n1_look", value: `sentinel.light.${String(ctl).padStart(3, "0")}.f${con === 100 ? "" : ".c" + String(con).padStart(3, "0")}`, domain: "127.0.0.1", path: "/" }]);
      const page = await ctx.newPage();
      await page.route("**/*", (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
      try { await page.goto(base + url); await page.waitForLoadState("load"); await page.waitForTimeout(600); } catch (e) { fails.push(`${wname} ${url}: did not open`); await ctx.close(); continue; }
      if (ctl === 100 && con === 100) picks = await page.evaluate(([controls, content]) => {
        const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 4 && b.height > 4 && e.checkVisibility(); };
        const out = {};
        for (const sel of [...Object.keys(controls), ...content]) { const i = [...document.querySelectorAll(sel)].findIndex(vis); if (i >= 0) out[sel] = i; }
        return out;
      }, [CONTROLS, CONTENT]);
      read[`${ctl}/${con}`] = await page.evaluate(([controls, content, picks]) => {
        const out = {}, pick = (sel) => (sel in picks ? document.querySelectorAll(sel)[picks[sel]] : null);
        for (const sel of Object.keys(controls)) { const e = pick(sel); if (e) { const b = e.getBoundingClientRect(); out[`C ${sel}`] = { h: Math.round(b.height * 10) / 10, fs: parseFloat(getComputedStyle(e).fontSize) }; } }
        for (const sel of content) { const e = pick(sel); if (e) out[`T ${sel}`] = { fs: parseFloat(getComputedStyle(e).fontSize) }; }
        return out;
      }, [CONTROLS, CONTENT, picks]);
      await ctx.close();
    }
    const base100 = read["100/100"]; if (!base100) continue;
    const name = `${wname} ${url}`;
    for (const key of Object.keys(base100)) {
      const at = (s) => read[s] && read[s][key]; kinds.add(key);
      const kind = key[0], sel = key.slice(2);
      const dir = (a, b, f) => (at(a) && at(b) ? at(b)[f] - at(a)[f] : null);
      if (kind === "C") {
        const how = CONTROLS[sel], dBox = dir("50/100", "150/100", "h"), dTxt = dir("50/100", "150/100", "fs");
        if (how.includes("box") && dBox !== null && dBox < 2) fails.push(`${name}: control ${sel} does not grow with Controls (height ${at("50/100").h} -> ${at("150/100").h})`);
        if (how.includes("text") && dTxt !== null && dTxt < 0.5) fails.push(`${name}: control text ${sel} does not grow with Controls (${at("50/100").fs} -> ${at("150/100").fs}px)`);
        for (const f of ["h", "fs"]) { const d = dir("100/50", "100/150", f); if (d !== null && Math.abs(d) > 0.5) fails.push(`${name}: control ${sel} changes with Content (${f} ${at("100/50")[f]} -> ${at("100/150")[f]})`); }
      } else {
        const d = dir("100/50", "100/150", "fs"); if (d !== null && d < 1) fails.push(`${name}: content ${sel} does not grow with Content (${at("100/50").fs} -> ${at("100/150").fs}px)`);
        const k = dir("50/100", "150/100", "fs"); if (k !== null && Math.abs(k) > 0.5) fails.push(`${name}: content ${sel} changes with Controls (${at("50/100").fs} -> ${at("150/100").fs}px)`);
      }
    }
  }
  await browser.close(); server.close();
  const all = [...new Set(fails)];
  for (const f of all) console.log(f);
  console.log(`\n${all.length ? "FAIL" : "PASS"}: ${all.length} findings, ${kinds.size} element kinds`);
  process.exit(all.length ? 1 : 0);
})();
