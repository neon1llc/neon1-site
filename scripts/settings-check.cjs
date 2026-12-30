#!/usr/bin/env node
// scripts/settings-check.cjs - Every page type holds up under the settings. A pairwise covering set of Controls x Content scales (0.5, 1, 1.5 each, the mismatched
// pairs included) is run with each theme pair in light and dark (Sentinel, Matrix, Harbor, Ember, Dusk, Ink), so every scale pair and every theme appears on each page.
// Pages: landing, Knowledge Center, blog; desktop 1440 (Chromium) and iPhone (WebKit). At each setting:
//  - no horizontal scroll;  - controls keep a 44px touch hit (phone);  - a heading's helper text is never larger than the heading;
//  - text contrast stays AA on a solid ground (the landing's rain is skipped);  - nothing is clipped: a control's label fits it;
//  - each slider owns its parts: controls (buttons, inputs, the bar's switch and menu) follow Controls, and one on the page goes with its text: up to the larger of the two, and never more than 1.25 times Content; body copy follows Content and not Controls.
// Usage: node scripts/settings-check.cjs [--theme-only]  (make settings; needs Playwright)
const http = require("http"), fs = require("fs"), path = require("path");
let pw; try { pw = require("playwright"); } catch { console.error("settings: Playwright is not installed"); process.exit(1); }
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".xml": "text/xml" };
const PAGES = ["/", "/knowledge/", "/blog/tax-preparers-are-financial-institutions/"];
const SC = [50, 100, 150];
const PAIRS = []; for (const a of SC) for (const b of SC) PAIRS.push([a, b]); // 9 scale pairs
const THEMES = ["sentinel", "matrix", "harbor", "ember", "dusk", "ink"];
const COVER = PAIRS.map((p, i) => ({ scale: p[0], content: p[1], theme: THEMES[i % 6], mode: i % 2 ? "dark" : "light" })); // all 9 scale pairs; each theme at least once, both modes
const PROBE = () => {
  const out = { over: document.documentElement.scrollWidth - innerWidth, clip: [], small: [], helper: [], contrast: [] };
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && +cs.opacity > 0.05 && cs.display !== "none"; };
  const nm = (e) => e.tagName.toLowerCase() + (e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/)[0] : "") + (e.textContent ? ` "${e.textContent.trim().slice(0, 18)}"` : "");
  const ctl = [...document.querySelectorAll("button, input:not([type=hidden]), select, summary, [role=button], .menu-btn, .theme-sw, .btn")].filter(vis);
  for (const e of ctl) {
    const r = e.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight * 3) continue;
    // a label that does not fit its control (clipped text)
    if (e.matches("button, .btn, summary") && e.scrollWidth - e.clientWidth > 1 && getComputedStyle(e).overflow !== "visible") out.clip.push(nm(e));
    if (matchMedia("(hover: none)").matches) { // touch hit: the point 21px each way from the center still lands on the control
      const cx = r.left + r.width / 2, cy = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1); if (r.top + r.height / 2 < 0 || r.top + r.height / 2 > innerHeight) continue;
      const c0 = document.elementFromPoint(cx, cy); if (!c0 || !(e === c0 || e.contains(c0) || (c0.closest && c0.closest('label') && c0.closest('label') === e.closest('label')))) continue; // hidden or covered at its own center: not a target
      const ok = [[-21, 0], [21, 0], [0, -21], [0, 21]].every(([dx, dy]) => { const t = document.elementFromPoint(Math.min(Math.max(cx + dx, 0), innerWidth - 1), Math.min(Math.max(cy + dy, 0), innerHeight - 1)); return t && (e === t || (t !== document.body && t.closest && t.closest('a[href], button, input, select, summary, [role=button]') && t.closest('a[href], button, input, select, summary, [role=button]') !== e && !e.contains(t)) || e.contains(t) || t.closest("label") === e.closest("label") && t.closest("label")); });
      // A target need not be centered on what is drawn: a bar docked under the top bar takes its 44px downward. So one whose own unbroken height over its center is 44px passes too,
      // measured in the middle of the window, where the window's own edge can't cut it short
      const whole = () => { const was = scrollY; e.scrollIntoView({ block: "center", behavior: "instant" }); const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, own = (dx, dy) => e.contains(document.elementFromPoint(Math.min(Math.max(x + dx, 0), innerWidth - 1), y + dy)); const reach = (step) => { let d = 0; while (d < 44 && own(0, step * (d + 1))) d++; return d; }; const tall = own(-21, 0) && own(21, 0) && reach(-1) + reach(1) >= 43; scrollTo({ top: was, behavior: "instant" }); return tall; };
      if (!ok && !e.disabled && !whole()) out.small.push(nm(e) + ` ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
  }
  for (const h of document.querySelectorAll("main h2, main h3, .kc h1, .kc h2, article h2")) { const n = h.nextElementSibling; if (!n || !vis(h) || !vis(n)) continue; if (/^(P|SMALL|SPAN)$/.test(n.tagName) && parseFloat(getComputedStyle(n).fontSize) > parseFloat(getComputedStyle(h).fontSize) + 0.01) out.helper.push(nm(h)); }
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const rgb = (s) => { const m = s.match(/[\d.]+/g); return m ? m.map(Number) : null; };
  const ground = (e) => { for (let n = e; n; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.backgroundImage !== "none" || n.tagName === "CANVAS") return null; const c = rgb(cs.backgroundColor); if (c && (c.length < 4 || c[3] === 1)) return c.slice(0, 3); if (c && c[3] > 0.9) return c.slice(0, 3); } return null; };
  let n = 0; for (const e of document.querySelectorAll("main p, main h1, main h2, main h3, main li, main a, main dd, article p, article li, footer a")) { if (n > 150) break; if (!vis(e) || !e.childNodes.length || ![...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue; const r = e.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight * 2) continue; n++;
    const g = ground(e), fg = rgb(getComputedStyle(e).color); if (!g || !fg) continue; const a = fg.length > 3 ? fg[3] : 1, f = fg.slice(0, 3).map((v, i) => v * a + g[i] * (1 - a));
    const L1 = lum(f), L2 = lum(g), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05), fs = parseFloat(getComputedStyle(e).fontSize), bold = +getComputedStyle(e).fontWeight >= 700, need = fs >= 24 || (fs >= 18.66 && bold) ? 3 : 4.5;
    if (ratio < need) out.contrast.push(`${nm(e)} ${ratio.toFixed(2)}<${need}`); }
  // what each slider owns, measured: a button's height, a body paragraph's size, the bar's height
  const first = (s) => document.querySelector(s);
  const hOf = (s) => { const e = first(s); return e && vis(e) ? e.getBoundingClientRect().height : null; };
  out.m = { btn: hOf("main .btn, main button, .kc-search input"), bar: hOf(".n1-bar"), p: (() => { const e = first("main p, article p, .kc p"); return e && vis(e) ? parseFloat(getComputedStyle(e).fontSize) : null; })(), sw: hOf(".theme-sw, .menu-btn") };
  return out;
};
(async () => {
  const root = path.resolve(__dirname, "../src/app/public");
  const server = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split("?")[0])); if (p.endsWith("/")) p += "index.html"; fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" }); r.end(d); } }); });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const base = "http://127.0.0.1:" + server.address().port;
  const bad = new Map(); const add = (k, v) => { if (!bad.has(k)) bad.set(k, new Set()); bad.get(k).add(v); }; let n = 0;
  for (const [eng, name, opts] of [[pw.chromium, "desktop", { viewport: { width: 1440, height: 900 } }], [pw.webkit, "iphone", { ...pw.devices["iPhone 13"] }]]) {
    const b = await eng.launch();
    for (const url of PAGES) { const mm = {};
      for (const s of COVER) {
        const c = await b.newContext(opts);
        await c.addInitScript((v) => { try { localStorage.setItem("neon1.prefs", JSON.stringify({ theme: v.theme, mode: v.mode, scale: v.scale, content: v.content, motion: "full" })); } catch {} }, s);
        const p = await c.newPage(); await p.goto(base + url, { waitUntil: "load" }); await p.waitForTimeout(url === "/" ? 2600 : 1200);
        await p.evaluate(() => document.querySelectorAll(".amplify-banner").forEach((e) => e.remove()));
        const applied = await p.evaluate(() => [document.documentElement.dataset.ctlScale, document.documentElement.dataset.contentScale, document.documentElement.getAttribute("data-pair")].join("/"));
        const r = await p.evaluate(PROBE); n++;
        const tag = `${name} ${url}`, at = `controls ${s.scale} content ${s.content} ${s.theme}-${s.mode}`;
        if (applied.split("/")[0] !== String(s.scale) || applied.split("/")[1] !== String(s.content)) add(`${tag}: the saved scales did not apply (${applied})`, at);
        if (r.over > 1) add(`${tag}: horizontal scroll (+${r.over}px)`, at);
        for (const k of ["clip", "small", "helper"]) for (const x of r[k]) add(`${tag}: ${{ clip: "clipped label", small: "touch hit under 44px", helper: "helper text larger than its heading" }[k]}: ${x}`, at);
        if (!(url === "/" && s.theme === "matrix")) for (const x of r.contrast.slice(0, 4)) add(`${tag}: contrast ${x}`, at);
        mm[`${s.scale}/${s.content}`] = r.m; await c.close();
      }
      // ownership from the same runs: Controls 50 vs 150 at Content 100, Content 50 vs 150 at Controls 100
      const g = (k, f) => mm[k] && mm[k][f];
      const grew = (lo, hi) => lo != null && hi != null && hi > lo * 1.1, held = (a, b) => a != null && b != null && Math.abs(a - b) <= 0.6;
      if (g("50/100", "btn") != null && !grew(g("50/100", "btn"), g("150/100", "btn"))) add(`${name} ${url}: a button ignores Controls (${g("50/100", "btn")?.toFixed(1)} -> ${g("150/100", "btn")?.toFixed(1)}px)`, "50 vs 150");
      // A control on the page is never more than 1.25 times its text's scale (--ctl-in in shared/neon1.css), so half-size Content takes it to .625 and no lower
      if (g("100/50", "btn") != null && g("100/50", "btn") < g("100/100", "btn") * .625 - 2) add(`${name} ${url}: a button shrinks past its text (${g("100/100", "btn")?.toFixed(1)} -> ${g("100/50", "btn")?.toFixed(1)}px)`, "50 vs 100");
      if (g("100/150", "btn") != null && g("100/150", "btn") > g("100/100", "btn") * 1.5 + 2) add(`${name} ${url}: a button outgrows both sizes (${g("100/100", "btn")?.toFixed(1)} -> ${g("100/150", "btn")?.toFixed(1)}px)`, "100 vs 150");
      if (g("100/50", "p") != null && !grew(g("100/50", "p"), g("100/150", "p"))) add(`${name} ${url}: body copy ignores Content (${g("100/50", "p")}px -> ${g("100/150", "p")}px)`, "50 vs 150");
      if (g("50/100", "p") != null && !held(g("50/100", "p"), g("150/100", "p"))) add(`${name} ${url}: body copy follows Controls (${g("50/100", "p")}px -> ${g("150/100", "p")}px)`, "50 vs 150");
      if (g("100/50", "bar") != null && !held(g("100/50", "bar"), g("100/150", "bar"))) add(`${name} ${url}: the bar follows Content (${g("100/50", "bar")?.toFixed(1)} -> ${g("100/150", "bar")?.toFixed(1)}px)`, "50 vs 150");
      if (g("50/100", "bar") != null && !grew(g("50/100", "bar"), g("150/100", "bar"))) add(`${name} ${url}: the bar ignores Controls (${g("50/100", "bar")?.toFixed(1)} -> ${g("150/100", "bar")?.toFixed(1)}px)`, "50 vs 150");
    }
    await b.close();
  }
  server.close();
  if (bad.size) { console.log(`settings: ${bad.size} findings in ${n} loads`); for (const [k, v] of bad) console.log(`  ${k}   [${[...v].slice(0, 2).join(" | ")}${v.size > 2 ? ` +${v.size - 2}` : ""}]`); }
  else console.log(`settings: ${n} loads held`);
  process.exit(bad.size ? 1 : 0);
})();
