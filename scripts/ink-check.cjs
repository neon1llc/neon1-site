#!/usr/bin/env node
// scripts/ink-check.cjs - The cut line, checked on painted pixels. The rule (tokens' neon1.css, "The cut line"; docs/DESIGN.md): cut the lowercase letters
// with no neck and no tail (a c e m n o r s u v w x z) in half, and that line is the center of whatever is drawn beside the words.
// It finds those letters in each row's own words, draws the line from their ink, and fails when the ink of an icon, switch, bullet, or X in that row
// is centered more than LIMIT px off it. Covers the footer, the menu with its portal marks, and the preferences and privacy panels, in Chrome's and Safari's engines, on desktop and phone.
// Serves src/app/public itself, with the privacy panel switched on. INK_BASE=<url> checks a live site, INK_ENGINE=chromium|webkit one engine, INK_OUT=<dir> saves each row with its line drawn.
const fs = require("fs"), path = require("path");
const { chromium, webkit, devices } = require("playwright");
const { serve } = require("./static-server.cjs");
const LIMIT = 0.25; // plus what the engine rounds: a line of text, unlike a drawing, is moved to whole screen pixels, by up to half of one in Chrome and one in Safari
const { INK_BASE, INK_ENGINE, INK_OUT } = process.env;
// What is drawn, and the row it shares with its words
const DRAWN = ".ink-x, .ink-before, .legal .n1-settings-btn svg, .legal .report-links svg, .menu .mp, .menu .arr-go";
const ROW = ".n1-settings-head, .ap-line, .n1-use, .n1-row, legend, .ink-row, .menu li, .amplify-foot";

// In the page: every row with something drawn in it, as [{ row, drawn }]
const collect = ([drawn, row, scope]) => {
  const rows = new Map();
  for (const el of document.querySelectorAll(drawn)) {
    if (!el.closest(scope) || !el.getClientRects().length || getComputedStyle(el).visibility === "hidden") continue;
    let r = el.closest(row) || el.parentElement;
    while (r.matches(".n1-use") && !r.innerText.trim()) r = r.parentElement.closest(row); // a switch whose words are beside its own label
    rows.set(r, [...(rows.get(r) || []), el]);
  }
  window.inkRows = [...rows].map(([row, drawn]) => ({ row, drawn }));
  return inkRows.length;
};
// In the page: where the row's cuttable letters and its drawn things are
const locate = (i) => {
  const { row, drawn } = inkRows[i], letters = [], all = [];
  row.scrollIntoView({ block: "center", behavior: "instant" });
  const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  let words = "";
  while (walk.nextNode()) {
    const text = walk.currentNode, own = text.parentElement.closest("button");
    if ((own && own !== row && row.contains(own)) || text.parentElement.closest(".n1-about, .n1-scale-val")) continue;
    words += text.data;
    [...text.data].forEach((ch, k) => {
      const range = document.createRange(); range.setStart(text, k); range.setEnd(text, k + 1);
      const r = range.getBoundingClientRect();
      if (ch.trim() && r.width) all.push({ l: r.left, r: r.right, y: (r.top + r.bottom) / 2 });
      if ("acemnorsuvwxz".includes(ch) && r.width) letters.push({ l: r.left + .3, r: r.right - .3, y: (r.top + r.bottom) / 2 });
    });
  }
  const things = drawn.map((el) => {
    const r = el.getBoundingClientRect(), kind = el.closest(".n1-tr") ? "switch" : el.closest(".n1-settings-x") ? "x" : el.closest(".n1-i") ? "i" : el.matches(".ink-before") ? "bullet" : "icon";
    // bright's b is a letter: its bowl is what's centered, so the columns its stem rises in are left out
    if (el.matches(".mp-b")) return { kind, l: r.left + r.width * .36, r: r.right + .5, y: (r.top + r.bottom) / 2, h: r.height };
    if (kind !== "bullet") return { kind, l: r.left - .5, r: r.right + .5, y: (r.top + r.bottom) / 2, h: kind === "icon" ? r.height : 0 };
    const before = getComputedStyle(el, "::before"); // it stands in the row's start padding, before the first word
    if (before.content === "none" || before.display === "none") return null;
    const start = letters.length ? r.left : 0;
    return { kind, l: start - 14, r: start - 1, y: (r.top + r.bottom) / 2 };
  }).filter(Boolean);
  // Words that wrap: only the line the drawing stands on
  const mid = things.length ? things[0].y : 0, onLine = (a) => Math.abs(a.y - mid) < 10, line = letters.filter(onLine);
  // The picture starts left of every letter, cuttable or not, since its first pixels are read as the paper
  const shown = [...all.filter(onLine), ...things];
  return { words: words.trim().replace(/\s+/g, " ").slice(0, 16), letters: line, things, clip: { x: Math.max(0, Math.floor(Math.min(...shown.map((a) => a.l)) - 4)), y: Math.max(0, Math.floor(mid - 18)), right: Math.ceil(Math.max(...shown.map((a) => a.r)) + 4), height: 36 } };
};
// In the page: the line from the letters' ink, and how far off it each drawn thing's ink is centered, in CSS px
const read = async ({ png, letters, things, clip, scale }) => {
  const im = await createImageBitmap(await (await fetch("data:image/png;base64," + png)).blob());
  const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height;
  const cx = cv.getContext("2d"); cx.drawImage(im, 0, 0);
  const { data, width: W, height: H } = cx.getImageData(0, 0, im.width, im.height);
  const px = (x, y) => (y * W + x) * 4;
  // Each row's paper is its first pixel, clear of any ink, so a card's gradient isn't read as ink
  const ink = (x, y) => { const i = px(x, y), p = px(1, y); return Math.abs(data[i] - data[p]) + Math.abs(data[i + 1] - data[p + 1]) + Math.abs(data[i + 2] - data[p + 2]); };
  const cols = (t) => [Math.max(0, Math.round((t.l - clip.x) * scale)), Math.min(W, Math.round((t.r - clip.x) * scale))];
  // The painted run of rows through a thing's middle; an edge row counts for as much of it as is inked
  const run = (t) => {
    const [a, z] = cols(t), rows = Array.from({ length: H }, (_, y) => { let k = 0; for (let x = a; x < z; x++) k = Math.max(k, ink(x, y)); return k; });
    const from = Math.min(H - 1, Math.max(0, Math.round((t.y - clip.y) * scale))), near = rows.slice(Math.max(0, from - 8 * scale), from + 8 * scale), full = Math.max(...near);
    if (full < 24) return null;
    const on = (y) => y >= 0 && y < H && rows[y] / full > .12;
    // An icon drawn in parts with a gap across its middle (the preferences sliders) is all the ink within its own box
    if (t.h) {
      const half = Math.ceil(t.h / 2 * scale), inked = rows.map((_, y) => y).filter((y) => Math.abs(y - from) <= half && on(y)), a = inked[0], z = inked[inked.length - 1];
      return inked.length ? [a + 1 - Math.min(1, rows[a] / full), z + Math.min(1, rows[z] / full)] : null;
    }
    let top = from; for (let d = 0; d < 8 * scale; d++) { if (on(from + d)) { top = from + d; break; } if (on(from - d)) { top = from - d; break; } }
    let end = top; while (on(top - 1)) top--; while (on(end + 1)) end++;
    return [top + 1 - Math.min(1, rows[top] / full), end + Math.min(1, rows[end] / full)];
  };
  const middle = (t) => { const r = run(t); return r ? (r[0] + r[1]) / 2 : NaN; };
  // A switch's thin outline is lighter than its knob, so its own weight finds its middle
  const weight = (t) => { const [a, z] = cols(t); let sum = 0, at = 0; for (let y = 0; y < H; y++) for (let x = a; x < z; x++) { const k = ink(x, y); if (k > 3) { sum += k; at += k * (y + .5); } } return at / sum; };
  // A neighbor's neck or tail can reach into a letter's columns, so only the letters of the least height draw the line
  const runs = letters.map(run).filter(Boolean), least = Math.min(...runs.map(([a, z]) => z - a)) + .5 * scale;
  const cuts = runs.filter(([a, z]) => z - a <= least).map(([a, z]) => (a + z) / 2).sort((a, b) => a - b), cut = cuts[cuts.length >> 1];
  const off = things.map((t) => ({ kind: t.kind, off: ((t.kind === "switch" ? weight(t) : middle(t)) - cut) / scale }));
  const zoom = Math.max(1, Math.round(12 / scale)), big = document.createElement("canvas"); big.width = W * zoom; big.height = H * zoom;
  const g = big.getContext("2d"); g.imageSmoothingEnabled = false; g.drawImage(im, 0, 0, big.width, big.height); g.fillStyle = "#e00"; g.fillRect(0, cut * zoom - 1, big.width, 2);
  return { off, drawn: big.toDataURL() };
};

(async () => {
  let base = INK_BASE, server;
  if (!base) {
    // A dev build names the collector, and so does every page here
    const site = await serve(path.resolve(__dirname, "../src/app/public"), { edit: (body, { html }) => (html && !body.includes('name="neon1-amplify"') ? String(body).replace("</head>", '<meta name="neon1-amplify" content="/amplify/v1" /></head>') : body) });
    server = site.server; base = `${site.base}/`;
  }
  if (INK_OUT) fs.mkdirSync(INK_OUT, { recursive: true });
  const phone = { viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, desk = (width) => ({ viewport: { width, height: 900 }, deviceScaleFactor: 3 });
  const cases = [["chromium 1280", chromium, desk(1280)], ["chromium 1920", chromium, desk(1920)], ["chromium phone", chromium, { ...phone, viewport: { width: 360, height: 740 } }], ["webkit 1440", webkit, desk(1440)], ["webkit iphone", webkit, { ...devices["iPhone 14"], ...phone }]];
  let bad = 0;
  const run = async ([name, engine, dev]) => {
    const limit = LIMIT + (engine === webkit ? 1 : .5) / dev.deviceScaleFactor;
    // Chromium's emulated scale snaps text to whole CSS pixels, a real dense screen to its own, so its cases get a real one
    const real = engine === chromium, b = await engine.launch(real ? { args: ["--force-device-scale-factor=" + dev.deviceScaleFactor] } : {});
    const c = await b.newContext(real ? { viewport: null } : dev), p = await c.newPage();
    if (real) await (await c.newCDPSession(p)).send("Emulation.setDeviceMetricsOverride", { ...dev.viewport, deviceScaleFactor: 0, mobile: !!dev.isMobile });
    await p.goto(base, { waitUntil: "load" }); await p.waitForTimeout(1500);
    // The notice would cover the panel, an underline or a lock would join the ink, and nothing may move while it is read
    await p.addStyleTag({ content: ".amplify-banner, .n1-tr g { display: none !important; } footer *, .menu *, dialog * { text-decoration: none !important; } dialog * { transition: none !important; }" });
    const measure = async (part, scope, wants) => {
      const found = new Set(), out = [];
      for (let i = 0, n = await p.evaluate(collect, [DRAWN, ROW, scope]); i < n; i++) {
        await p.evaluate(locate, i); await p.waitForTimeout(scope === "footer" && !i ? 900 : 120);
        let at = await p.evaluate(locate, i); if (!at.letters.length || !at.things.length || (part !== "menu" && /[A-Z]/.test(at.words))) continue; // words with a capital are centered on the capitals, but every menu row keeps the lowercase line ("1NEON portal")
        // The picture counts only if the row stood in the same place before and after it was taken; one caught moving is taken again
        let clip, png;
        for (let tries = 0; tries < 20; tries++) {
          clip = { x: at.clip.x, y: at.clip.y, width: Math.min(at.clip.right, dev.viewport.width) - at.clip.x, height: at.clip.height };
          const dbg = scope === "footer" && engine === webkit && !tries && !i;
          if (dbg) await p.evaluate(() => {
            const L = window.__dbg = [], at = (what) => L.push([what, Math.round(performance.now()), innerWidth, innerHeight, Math.round(visualViewport.height), Math.round(scrollY), document.documentElement.scrollHeight]);
            at("start");
            for (const ev of ["scroll", "resize"]) addEventListener(ev, () => at(ev));
            visualViewport.addEventListener("resize", () => at("vv-resize"));
            for (const [o, n] of [[window, "scrollTo"], [window, "scrollBy"], [window, "scroll"], [Element.prototype, "scrollIntoView"]]) { const was = o[n]; o[n] = function (...a) { at(n + " " + String(new Error().stack).split("\n").slice(0, 4).join(" < ")); return was.apply(this, a); }; }
            let n = 0; (function frame() { at("frame"); if (++n < 400) requestAnimationFrame(frame); })();
          });
          png = (await p.screenshot({ clip })).toString("base64");
          const now = () => p.evaluate(() => [Math.round(scrollY), innerHeight, document.documentElement.scrollHeight, window.__dbg.filter((r) => r[0] === "frame").length]);
          if (dbg) console.log("DEBUG-STATE", name, JSON.stringify(await now()), JSON.stringify(await p.waitForTimeout(700).then(now)));
          if (dbg) console.log("DEBUG", name, JSON.stringify(clip), JSON.stringify(await p.evaluate(() => window.__dbg.filter((r, k, a) => r[0] !== "frame" || !k || a[k - 1].slice(2).join() !== r.slice(2).join()))));
          const after = await p.evaluate(locate, i), held = Math.abs(after.clip.y - at.clip.y) < .05 && Math.abs(after.clip.x - at.clip.x) < .05;
          if (held && tries) break;
          at = after; await p.waitForTimeout(100);
        }
        const { off, drawn } = await p.evaluate(read, { ...at, clip, scale: dev.deviceScaleFactor, png });
        if (INK_OUT) fs.writeFileSync(path.join(INK_OUT, `${name}-${part}-${i}.png`.replace(/ /g, "-")), Buffer.from(drawn.split(",")[1], "base64"));
        out.push(`${at.words}: ` + off.map(({ kind, off }) => { found.add(kind); const ok = Math.abs(off) <= limit; if (!ok) bad++; return `${kind} ${off.toFixed(2)}${ok ? "" : " FAIL"}`; }).join(", "));
      }
      for (const kind of wants) if (!found.has(kind)) { bad++; out.push(`no ${kind} found FAIL`); }
      console.log(`${name}, ${part}\n  ${out.join("\n  ")}`);
    };
    await measure("footer", "footer", ["icon"]);
    if (await p.isVisible("#menuBtn")) {
      await p.click("#menuBtn"); await p.waitForTimeout(1200); await measure("menu", ".menu", ["icon"]);
      await p.keyboard.press("Escape"); await p.waitForTimeout(900);
    }
    for (const [part, wants] of [["preferences", ["x", "i", "switch"]], ["privacy", ["x", "i", "switch", "bullet"]]]) {
      await p.evaluate((part) => part === "preferences" ? document.querySelector("[data-n1-settings-open]").click() : document.dispatchEvent(new CustomEvent("n1:settings-cookies")), part);
      await p.waitForSelector("dialog[open].n1-shown .n1-i svg"); await p.waitForTimeout(500);
      // On a slow machine the panel can still be sliding in, which puts the first thing measured out of place
      await p.waitForFunction(() => { const d = document.querySelector("dialog[open]"), at = Math.round(d.getBoundingClientRect().top * 10), still = window.__inkAt === at ? (window.__inkStill ?? 0) + 1 : 0; window.__inkAt = at; window.__inkStill = still; return still >= 3 && !d.getAnimations({ subtree: true }).some((a) => a.playState === "running" && Number.isFinite(a.effect?.getComputedTiming().endTime)); }, null, { polling: 100 });
      if (part === "privacy") await p.evaluate(() => { document.querySelector(".amplify-back").hidden = false; });   // shown when opened from preferences
      await measure(part, "dialog[open]", wants);
      // A closed panel steps history back, and that late step would shut the next panel as it opens
      await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector("dialog[open]") && !history.state?.n1s && !history.state?.amp); await p.waitForTimeout(300);
    }
    await b.close();
  };
  // The two engines side by side, each one's cases in turn
  await Promise.all([chromium, webkit].filter((e) => !INK_ENGINE || e.name() === INK_ENGINE).map(async (e) => { for (const one of cases.filter((c) => c[1] === e)) await run(one); }));
  if (server) server.close();
  if (bad) { console.error(`ink-check: ${bad} drawn thing(s) too far off the cut line`); process.exit(1); }
  console.log("ink-check: ok");
})();
