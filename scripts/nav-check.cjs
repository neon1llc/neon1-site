#!/usr/bin/env node
// scripts/nav-check.cjs - The bar's controls look like a set and hold still.
//  1. Siblings: the mode switch and the menu button share height, radius, border width and vertical center (phone widths, where both show).
//  2. Motion: through a menu open and close, recorded every frame, the logo, bar, mode switch and menu button move by less than 0.5px in any direction
//     and change no size (the button's label swaps menu/close, so its width is held; before that the switch beside it moved 2px).
// Four looks (sentinel/matrix, light/dark), Chromium and WebKit. Usage: node scripts/nav-check.cjs   (make nav; needs Playwright)
const http = require("http"), fs = require("fs"), path = require("path");
let pw; try { pw = require("playwright"); } catch { console.error("nav: Playwright is not installed"); process.exit(1); }
const LIMIT = 0.5;
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json" };
const LOOKS = [["sentinel", "light"], ["sentinel", "dark"], ["matrix", "light"], ["matrix", "dark"]];
(async () => {
  const root = path.resolve(__dirname, "../src/app/public");
  const server = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split("?")[0])); if (p.endsWith("/")) p += "index.html"; fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" }); r.end(d); }); });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const base = "http://127.0.0.1:" + server.address().port + "/";
  const bad = []; let n = 0;
  for (const [eng, name] of [[pw.chromium, "chromium"], [pw.webkit, "webkit"]]) {
    const b = await eng.launch();
    for (const [style, mode] of LOOKS) for (const w of [393, 360]) {
      const c = await b.newContext({ viewport: { width: w, height: 800 } });
      await c.addInitScript(([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); } catch {} }, [style, mode]);
      const p = await c.newPage(); await p.goto(base); await p.waitForTimeout(700);
      await p.evaluate(() => document.querySelectorAll(".amplify-banner").forEach((e) => e.remove()));
      const tag = `${name} ${style}-${mode} ${w}`;
      const sib = await p.evaluate(() => { const g = (s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { h: r.height, mid: (r.top + r.bottom) / 2, rad: cs.borderTopLeftRadius, bw: cs.borderTopWidth }; }; return [g(".theme-sw"), g(".menu-btn")]; });
      n++; const [a, m] = sib;
      if (Math.abs(a.h - m.h) >= LIMIT || Math.abs(a.mid - m.mid) >= LIMIT || a.rad !== m.rad || a.bw !== m.bw) bad.push(`${tag}: switch ${JSON.stringify(a)} vs menu button ${JSON.stringify(m)}`);
      await p.evaluate(() => { window.__f = []; const S = { logo: ".n1-logo", bar: ".n1-bar", sw: ".theme-sw", btn: ".menu-btn" }; const rec = () => { const o = {}; for (const k in S) { const r = document.querySelector(S[k]).getBoundingClientRect(); o[k] = [r.left, r.top, r.width, r.height]; } window.__f.push(o); requestAnimationFrame(rec); }; rec(); });
      await p.locator(".menu-btn").click(); await p.waitForTimeout(900); await p.locator(".menu-btn").click(); await p.waitForTimeout(900);
      const f = await p.evaluate(() => window.__f);
      for (const k of ["logo", "bar", "sw", "btn"]) { const v = f.map((x) => x[k]); const sp = [0, 1, 2, 3].map((i) => Math.max(...v.map((a) => a[i])) - Math.min(...v.map((a) => a[i]))); n++; if (Math.max(...sp) >= LIMIT) bad.push(`${tag}: ${k} moved/resized by ${sp.map((x) => x.toFixed(2)).join("/")} (x/y/w/h) through menu open and close`); }
      await c.close();
    }
    await b.close();
  }
  server.close();
  console.log(bad.length ? `nav: ${bad.length} of ${n} checks failed\n  ${bad.join("\n  ")}` : `nav: ${n} checks held (limit ${LIMIT}px)`);
  process.exit(bad.length ? 1 : 0);
})();
