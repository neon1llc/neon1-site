#!/usr/bin/env node
// scripts/ink-check.cjs - Ink drift check: the footer's icons (settings gear, report bug, report feedback) and the (i)s in the preferences and privacy panels must sit on their label's x-height midline,
// measured on rendered pixels (icon hidden -> text rows; text transparent -> icon rows), 4x, in Chromium and WebKit on desktop and phone.
// Fails when an icon's ink center is more than 0.5px from the label's x-height center. Serves src/app/public itself, with the privacy panel switched on; INK_BASE=<url> checks a live site instead.
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium, webkit, devices } = require("playwright");
const LIMIT = 0.5;
const rows = (buf, w, h, pick) => { const out = new Array(h).fill(0); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (pick(buf[i], buf[i + 1], buf[i + 2])) out[y]++; } return out; };
// The row that holds an icon and its words: the icon's parent, or for an (i), whose parent is its own button, what holds both
const ROW = `(svg) => svg.closest(".ink-row, legend") || svg.parentElement`;
async function measureInk(page, icon) {
  await page.evaluate((row) => { window.inkRow = (0, eval)(row); }, ROW);
  // Centered, so neither the page's bar nor the shade at a panel's foot lies over it
  await icon.evaluate((svg) => svg.scrollIntoView({ block: "center", behavior: "instant" })); await page.waitForTimeout(await icon.evaluate((svg) => svg.closest("dialog") ? 150 : 700));
  const geo = await icon.evaluate((svg) => {
    const label = inkRow(svg); const r = label.getBoundingClientRect(); const s = svg.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height, sx: s.left - r.left, sw: s.width };
  });
  const pad = geo.h < 40 ? 8 : 0; // a 44px row has its room already, and more would take in the heading over it
  const clip = { x: Math.max(0, geo.x - 2), y: Math.max(0, geo.y - pad), width: geo.w + 4, height: geo.h + pad * 2 };
  const shot = async () => { // decode the PNG in the page (no image library needed)
    const b64 = (await page.screenshot({ clip, animations: "disabled" })).toString("base64");
    const px = await page.evaluate(async (b64) => { const im = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob()); const cv = new OffscreenCanvas(im.width, im.height); const cx = cv.getContext("2d"); cx.drawImage(im, 0, 0); const d = cx.getImageData(0, 0, im.width, im.height); return { w: im.width, h: im.height, d: Array.from(d.data) }; }, b64);
    return { width: px.w, height: px.h, data: px.d };
  };
  await icon.evaluate((svg) => { svg.dataset.inkPrev = svg.style.visibility; svg.style.visibility = "hidden"; const l = inkRow(svg); l.dataset.inkDec = l.style.cssText; l.style.setProperty("text-decoration", "none"); l.querySelectorAll("*").forEach((c) => c.style.setProperty("text-decoration", "none")); });
  const text = await shot();
  await icon.evaluate((svg) => { svg.style.visibility = svg.dataset.inkPrev || ""; const l = inkRow(svg); l.dataset.inkPrev = l.style.cssText; l.style.setProperty("-webkit-text-fill-color", "transparent"); l.style.setProperty("text-decoration", "none"); l.querySelectorAll("*").forEach((c) => { if (c !== svg && !svg.contains(c)) c.style.setProperty("-webkit-text-fill-color", "transparent"); }); });
  const ico = await shot();
  await icon.evaluate((svg) => { const l = inkRow(svg); l.style.cssText = l.dataset.inkDec || ""; });
  const paper = (img) => [img.data[0], img.data[1], img.data[2]];
  const differs = (img) => { const p = paper(img); return (r, g, b) => Math.abs(r - p[0]) + Math.abs(g - p[1]) + Math.abs(b - p[2]) > 90; };
  const dt = differs(text), di = differs(ico);
  const tr = rows(text.data, text.width, text.height, (r, g, b) => dt(r, g, b));
  const ir = rows(ico.data, ico.width, ico.height, (r, g, b) => di(r, g, b));
  const max = Math.max(...tr);
  if (!max) return { error: "no text ink" };
  // x-height band: rows carrying at least 45% of the densest row (ascenders and descenders are sparse next to it)
  const band = tr.map((v, i) => (v >= max * 0.45 ? i : -1)).filter((i) => i >= 0);
  const xTop = band[0], xBot = band[band.length - 1] + 1;
  const iRows = ir.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
  if (!iRows.length) return { error: "no icon ink" };
  const iTop = iRows[0], iBot = iRows[iRows.length - 1] + 1;
  // The screen's own scale: a picture's height is rounded to whole pixels, so dividing by it read half a pixel as .51
  const scale = await page.evaluate(() => devicePixelRatio), offset = ((iTop + iBot) / 2 - (xTop + xBot) / 2) / scale;
  return { offset: +offset.toFixed(2), icon: [iTop, iBot], x: [xTop, xBot], scale };
}

const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json" };
(async () => {
  let base = process.env.INK_BASE, server;
  if (!base) {
    const root = path.resolve(__dirname, "../src/app/public");
    server = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split("?")[0])); if (p.endsWith("/")) p += "index.html"; fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" }); r.end(p.endsWith(".html") && !d.includes('name="neon1-amplify"') ? String(d).replace("</head>", '<meta name="neon1-amplify" content="/amplify/v1" /></head>') : d); } }); });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); base = "http://127.0.0.1:" + server.address().port + "/";
  }
  const cases = [...[1280, 1440, 1728, 1920].map((width) => [`chromium ${width}`, chromium, { viewport: { width, height: 900 } }]), ["webkit desktop", webkit, { viewport: { width: 1440, height: 900 } }], ["webkit iphone", webkit, devices["iPhone 14"]], ["chromium phone", chromium, { ...devices["Pixel 7"], viewport: { width: 360, height: 740 } }]];
  let bad = 0;
  for (const [name, eng, dev] of cases) {
    // Chromium's emulated scale snaps text to whole CSS pixels, a real dense screen to its own, so its cases get a real one
    const real = eng === chromium, b = await eng.launch(real ? { args: ["--force-device-scale-factor=2"] } : {});
    const c = await b.newContext(real ? { viewport: null } : { ...dev, deviceScaleFactor: 4 }), p = await c.newPage();
    if (real) await (await c.newCDPSession(p)).send("Emulation.setDeviceMetricsOverride", { ...dev.viewport, deviceScaleFactor: 0, mobile: !!dev.isMobile });
    await p.goto(base, { waitUntil: "load" }); await p.waitForTimeout(1500);
    const out = [];
    const measure = async (icons) => { for (const ic of icons) {
      if (!(await ic.isVisible())) continue;
      const label = await ic.evaluate((s) => (s.closest(".ink-row, legend") || s.parentElement).textContent.trim().slice(0, 14));
      const r = await measureInk(p, ic);
      const ok = !r.error && Math.abs(r.offset) <= LIMIT; if (!ok) bad++;
      out.push(`${label}:${r.error || r.offset}${ok ? "" : " FAIL"}`);
    } };
    await measure(await p.$$("footer .legal svg"));
    // The row's bullet and a slider's value aren't the label, so they stay out of the ink; the notice would cover the panel
    await p.addStyleTag({ content: ".amplify-banner, .ap-item .ink-row::before, .n1-scale-val { display: none !important; }" });
    for (const opener of ["n1:settings-open", "n1:settings-cookies"]) {
      await p.evaluate((name) => name === "n1:settings-open" ? document.querySelector("[data-n1-settings-open]").click() : document.dispatchEvent(new CustomEvent(name)), opener);
      await p.waitForSelector("dialog[open].n1-shown .n1-i svg"); await p.waitForTimeout(400);
      // One row of each kind: the privacy panel's locked, essential, and optional rows are the 1st, 3rd, and 5th. Each label is
      // set to flat-topped letters first, since a short word's few t's and i's blur where its x-height starts
      const icons = (await p.$$("dialog[open] .n1-i svg")).filter((_, i) => opener !== "n1:settings-cookies" || [0, 2, 4].includes(i));
      await p.evaluate(() => document.querySelectorAll("dialog[open] .n1-i").forEach((b) => { const t = b.previousSibling; if (t) t.textContent = "xzvxzuxz"; }));
      if (!icons.length) { bad++; out.push(`${opener}: no (i) FAIL`); }
      await measure(icons);
      // A closed panel steps history back, and that late step would shut the next panel as it opens
      await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector("dialog[open]") && !history.state?.n1s && !history.state?.amp); await p.waitForTimeout(300);
    }
    console.log(name.padEnd(18), out.join(" | ")); await b.close();
  }
  if (server) server.close();
  if (bad) { console.error(`ink-check: ${bad} icon(s) more than ${LIMIT}px off the x-height midline`); process.exit(1); }
  console.log("ink-check: ok");
})();
