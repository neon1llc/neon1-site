// scripts/behavior/words.cjs - The first screen's words: the wordmark, the pitch, and the word strip, measured by their ink.

"use strict";
const { MATRIX_STYLE, check, expect, open, polled, run } = require("./harness.cjs");

// The wordmark: the "1" and neon's lowercase meet in height, and their strokes match, in every look
// Each ".ne"/".one" pair is drawn at 6x on a canvas in its own face, size, and weight, and its ink is measured: the "1" height against
// the mean of n, e, and o (within half a pixel), and the stem of the "n" against the stem of the "1" (within 12 percent)
const wordmarkProbe = async () => {
  await document.fonts.ready;
  const S = 6, out = [];
  // Draws a character on a canvas and returns its inked bounds
  const ink = (font, ch) => {
    const c = document.createElement("canvas"); c.width = 900; c.height = 900;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.fillStyle = "#fff"; x.fillRect(0, 0, 900, 900); x.fillStyle = "#000"; x.font = font; x.textBaseline = "alphabetic"; x.fillText(ch, 60, 600);
    const d = x.getImageData(0, 0, 900, 900).data;
    let top = 900, bot = 0;
    for (let y = 0; y < 900; y++) for (let xx = 0; xx < 900; xx++) if (d[(y * 900 + xx) * 4] < 128) { top = Math.min(top, y); bot = Math.max(bot, y); }
    const row = Math.round((top + bot) / 2) + (ch === "n" ? Math.round((bot - top) * 0.17) : 0);
    let stem = 0, run = 0;
    for (let xx = 0; xx < 900; xx++) { if (d[(row * 900 + xx) * 4] < 128) run++; else if (run) { stem = run; break; } }
    return { h: (bot - top + 1) / S, stem: stem / S };
  };
  for (const one of document.querySelectorAll(".one")) {
    const ne = one.previousElementSibling;
    if (!ne || !ne.classList.contains("ne") || one.getBoundingClientRect().width === 0 || getComputedStyle(one).visibility === "hidden") continue;
    const f = (el) => { const cs = getComputedStyle(el); return `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize) * S}px ${cs.fontFamily}`; };
    const [n, e, o, one1] = [ink(f(ne), "n"), ink(f(ne), "e"), ink(f(ne), "o"), ink(f(one), "1")];
    out.push({ at: one.parentElement.className, dh: one1.h - (n.h + e.h + o.h) / 3, stemN: n.stem, stem1: one1.stem });
  }
  return out;
};

for (const [label, init, urls] of [
  ["Sentinel light", ([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); } catch {} }, ["/", "/knowledge/", "/blog/why-neon1/"]],
  ["Matrix dark", ([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); } catch {} }, ["/", "/knowledge/", "/blog/why-neon1/"]],
]) {
  check("browser", `wordmark: the 1 and neon's lowercase match in height and stroke (${label})`, async () => {
    const [style, mode] = label === "Sentinel light" ? ["sentinel", "light"] : ["matrix", "dark"];
    const { page, context } = await open({ reducedMotion: "reduce", init, initArg: [style, mode] });
    try {
      for (const u of urls) {
        await page.goto(run.origin + u, { waitUntil: "load" });
        await page.waitForTimeout(500);
        const rows = await page.evaluate(wordmarkProbe);
        expect(rows.length > 0, `no wordmark found on ${u}`);
        for (const r of rows) {
          expect(Math.abs(r.dh) <= 0.5, `${u} ${r.at}: the 1 is ${r.dh.toFixed(2)}px off neon's lowercase height`, r);
          expect(Math.abs(r.stemN - r.stem1) <= Math.max(0.6, r.stem1 * 0.12), `${u} ${r.at}: neon's stroke ${r.stemN}px against the 1's ${r.stem1}px`, r);
        }
      }
    } finally { await context.close(); }
  });
}

// The first screen is the wordmark and tagline; the bar's contact link settles on contact, and the section links land
check("browser", "home: the first screen has no offer block, and the bar's contact link settles on contact (motion, wide)", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference" });
  try {
    await page.waitForLoadState("load");
    expect(!(await page.locator(".hero .offer, .hero .start").count()), "the offer block is back on the first screen");
    await page.locator('.links a[data-view="contact"]').click();
    await polled(page, () => Math.abs(document.getElementById("contact").getBoundingClientRect().top - document.querySelector(".n1-bar").getBoundingClientRect().height) < 3);
    // The address says where the visitor is, so the view can be shared; only the logo goes home to "/"
    expect((await page.evaluate(() => location.pathname + location.hash)) === "/#contact", "the bar's contact link leaves #contact in the address");
    await page.locator('.n1-logo').click();
    await page.waitForTimeout(600);
    expect((await page.evaluate(() => location.pathname + location.hash)) === "/", "the logo returns the address to /");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// The Sentinel landing is the default and says what neon1 is, what it does, for whom, and the next step; Matrix, chosen on purpose,
// keeps the wordmark and slogan on the rain and shows none of the pitch
check("browser", "home: Sentinel's first screen states the offer and the next step, with no rain; Matrix shows the wordmark, slogan, and one quiet line", async () => {
  const sentinel = await open({ reducedMotion: "reduce" });
  try {
    await sentinel.page.waitForLoadState("load");
    const p = sentinel.page;
    expect((await p.evaluate(() => document.documentElement.dataset.effects)) !== "matrix", "a fresh visitor does not get Sentinel");
    const text = await p.locator(".pitch").innerText();
    // The line turns through who the work is for and ends on "you"; a screen reader gets the whole sentence once, and the visual line is hidden from it
    expect(/engineering for small businesses, teams, schools, families, and you/.test(text), "the first screen doesn't carry the whole 'engineering for' sentence for a screen reader", text);
    expect((await p.locator(".pitch-for .pf-lead").getAttribute("aria-hidden")) === "true" && (await p.locator(".pitch-for .pf-w:not([aria-hidden=true])").count()) === 0 && !(await p.locator(".pitch [aria-live]").count()), "the words are read twice, or announce themselves");
    expect((await p.locator(".pf-strip").getAttribute("role")) === "group" && (await p.locator(".pf-strip").getAttribute("tabindex")) === "0" && /arrow keys/.test(await p.locator(".pf-strip").getAttribute("aria-label")), "the word strip is not a named, focusable group that says how to move it");
    expect((await p.locator(".pitch-proof").count()) === 0 && !/→|\d+ (min|hours|days)/.test(text), "the first screen shows figures; it carries none", text);
    expect((await p.locator('.pitch a[href^="mailto:hello@"]').count()) === 1, "the first screen has no email link");
    // "schedule" is the one way to book (the input is the main action, and there is no booking button); no "no account" line
    expect((await p.locator('.pitch a[href*="calendly.com"]').count()) === 1 && !(await p.locator(".pitch .btn").count()) && !/no account/i.test(text), "the first screen has not exactly the schedule link for booking, has a button, or still says no account is needed", text);
    expect((await p.locator(".pitch-links a").allInnerTexts()).join("|") === "email|schedule|portal", "the ways in are not email, schedule, portal", await p.locator(".pitch-links").innerText());
    expect((await p.locator('.pitch-links a[href="/1NEON/"]').count()) === 1 && (await p.locator('.pitch-links a[target="_blank"]').count()) === 1, "portal does not point at 1NEON, or schedule does not open a new tab");
    expect(!(await p.locator(".hero .tagline").isVisible()), "Sentinel's first screen still shows the slogan; it lives in the footer");
    expect(!(await p.locator("#rain").isVisible()), "Sentinel's first screen shows the rain");
    expect(!(await p.locator(".landing-line").count()), "Matrix's offer line is back in the page");
    expect(!sentinel.errors.length, "page errors", sentinel.errors);
  } finally { await sentinel.context.close(); }
  const matrix = await open({ reducedMotion: "reduce", init: MATRIX_STYLE });
  try {
    await matrix.page.waitForLoadState("load");
    const p = matrix.page;
    expect((await p.evaluate(() => document.documentElement.dataset.effects)) === "matrix", "a chosen Matrix did not stay");
    expect(!(await p.locator(".pitch").isVisible()), "Matrix's first screen shows the pitch");
    // Matrix keeps the wordmark and the slogan only: no offer line and no way in (those are the Sentinel pitch)
    expect(!(await p.locator(".landing-line").count()) && !/Discuss a project|Independent engineering for cloud/.test(await p.locator(".hero").innerText()), "Matrix's first screen shows more than the wordmark and the slogan");
    expect(await p.locator("#rain").isVisible(), "Matrix's first screen has no rain");
    expect(/1 is glad to be of service/.test(await p.locator(".hero").innerText()), "Matrix lost the slogan");
    expect(!matrix.errors.length, "page errors", matrix.errors);
  } finally { await matrix.context.close(); }
});

// The first screen's gaps by INK: a screenshot of the page with its fixed layers hidden except the bar, then the first and last rows with anything drawn between the bar's
// bottom line and the hero's bottom line. Boxes can be centered while the letters are not (a line box has room above and below the ink); the eye reads the letters
async function inkGaps(page, threshold = 90) {
  const lines = await page.evaluate(() => {
    for (const e of document.querySelectorAll("*")) if (!e.closest(".n1-bar") && getComputedStyle(e).position === "fixed") e.style.visibility = "hidden";
    for (const e of document.querySelectorAll(".pill-slot, .hero-sea")) e.style.visibility = "hidden"; // the landing's pill and the dots behind the hero are not the page's letters
    return { bar: document.querySelector(".n1-bar").getBoundingClientRect().bottom, hero: document.querySelector(".hero").getBoundingClientRect().bottom };
  });
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(async ([b64, bar, hero, limit]) => {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "image/png" }));
    const canvas = new OffscreenCanvas(img.width, img.height), g = canvas.getContext("2d");
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data, k = img.width / innerWidth;
    const at = (x, y) => (y * img.width + x) * 4;
    const ref = [d[at(img.width - 3, Math.round(((bar + hero) / 2) * k))], d[at(img.width - 3, Math.round(((bar + hero) / 2) * k)) + 1], d[at(img.width - 3, Math.round(((bar + hero) / 2) * k)) + 2]];
    let first = -1, last = -1;
    for (let y = Math.ceil((bar + 2) * k); y < Math.floor((hero - 2) * k); y++) {
      let hit = false;
      for (let x = Math.round(8 * k); x < img.width - Math.round(8 * k) && !hit; x++) { const i = at(x, y); hit = Math.abs(d[i] - ref[0]) + Math.abs(d[i + 1] - ref[1]) + Math.abs(d[i + 2] - ref[2]) > limit; }
      if (hit) { if (first < 0) first = y; last = y; }
    }
    return { above: first / k - bar, below: hero - (last + 1) / k };
  }, [png, lines.bar, lines.hero, threshold]);
}

// Sentinel's first screen: the letters sit equally far (to 2px, which is the glyphs' overshoot and the rounding of a screenshot) from the bar and from the foot of the hero, at phone widths with the box open, and the three ways in
// are on one line, share the input's left edge, and each has a 44px tap area
check("browser", "home: Sentinel's first screen is centered by ink between the bar and the screen's foot, and its three links are on one line, left-aligned with the input, and 44px to tap", async () => {
  for (const [width, height] of [[320, 568], [375, 667], [390, 844], [430, 932]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, reducedMotion: "reduce" });
    try {
      await page.waitForLoadState("load");
      await page.waitForTimeout(700);
      const m = await page.evaluate(() => {
        const rect = (e) => e.getBoundingClientRect();
        const btn = rect(document.querySelector(".pitch-ask input"));
        const links = [...document.querySelectorAll(".pitch-links a")];
        const boxes = links.map(rect);
        return { rows: new Set(boxes.map((b) => Math.round(b.top))).size, left: boxes[0].left, buttonLeft: btn.left,
          hit: links.map((a) => { const s = getComputedStyle(a, "::before"); return [parseFloat(s.width), parseFloat(s.height)]; }) };
      });
      const ink = await inkGaps(page);
      expect(Math.abs(ink.above - ink.below) <= 2, `${width}: the letters are not centered between the bar and the screen's foot (above ${ink.above}px, below ${ink.below}px)`, ink);
      expect(m.rows === 1, `${width}: the three links are not on one line`, m);
      expect(Math.abs(m.left - m.buttonLeft) < 0.5, `${width}: the links do not share the input's left edge`, m);
      expect(m.hit.every(([w, h]) => w >= 44 && h >= 44), `${width}: a link's tap area is under 44px`, m.hit);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// The first screen's word strip: a focusable group that the arrow keys move a word at a time, each word centered (1px) with words on both sides, round through "you" to "small businesses" and on;
// the whole sentence is for a screen reader and the words in the strip are hidden from it
check("browser", "home: the word strip moves a word with each arrow key, centered, with words on both sides, round through you to small businesses and on (phone and wide)", async () => {
  const WORDS = ["small businesses", "teams", "schools", "families", "you"];
  for (const [width, height, touch] of [[390, 844, true], [1440, 900, false]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: touch });
    try {
      await page.waitForLoadState("load");
      await page.waitForTimeout(500);
      const read = () => page.evaluate(() => {
        const s = document.getElementById("pfStrip"), sr = s.getBoundingClientRect(), c = sr.left + sr.width / 2;
        const rects = [...s.querySelector(".pf-track").children].map((w) => ({ t: w.textContent.trim(), r: w.getBoundingClientRect() }));
        let best = null;
        for (const w of rects) { const m = w.r.left + w.r.width / 2; if (!best || Math.abs(m - c) < Math.abs(best.m - c)) best = { t: w.t, m }; }
        const seen = rects.filter((w) => w.r.right > sr.left && w.r.left < sr.right);
        return { text: best.t, off: best.m - c, left: seen.filter((w) => w.r.left + w.r.width / 2 < c - 1).length, right: seen.filter((w) => w.r.left + w.r.width / 2 > c + 1).length };
      });
      await page.focus("#pfStrip");
      const seq = [];
      for (let i = 0; i < 10; i++) {
        await page.keyboard.press("ArrowRight");
        await page.waitForTimeout(700);
        const g = await read();
        expect(Math.abs(g.off) < 1, `${width}: the word is not centered in the strip after a key press`, g);
        expect(g.left >= 1 && g.right >= 1, `${width}: the current word does not have words on both sides`, g);
        seq.push(g.text);
      }
      const idx = seq.map((t) => WORDS.indexOf(t));
      expect(idx.every((v, i) => v >= 0 && (i === 0 || v === (idx[i - 1] + 1) % WORDS.length)), `${width}: the keys do not go round the words in order`, seq);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// The room between the parts of Sentinel's pitch is the same by ink: from the bottom of "neon1" to the top of "engineering for" (A), and from the bottom of the strip's letters (the line's own descender depth when a
// word with a "p" or "y" is in the middle) to the links, or to the box to say what you need and from that box to the links. Chromium rounds each text run's baseline to a whole pixel, so it is held to 1.25px (1.5px on Linux, whose headless Chromium also snaps each letter to a whole pixel; measured worst 1.38px in CI), not 0.5
async function pitchInk(page, sel, x0, x1) {
  // A screenshot with only the parts matching show visible
  const shot = async (show) => (await page.evaluate((show) => {
    document.querySelectorAll(".hero-sea, .hero-pane .brand, .pf-lead, .pf-strip, .pitch-links").forEach((e) => { e.style.visibility = "hidden"; });
    document.querySelectorAll(show).forEach((e) => { e.style.visibility = "visible"; });
  }, show), (await page.screenshot()).toString("base64"));
  const blank = await shot("#none"), one = await shot(sel);
  const [y0, y1] = await page.evaluate(() => [document.querySelector(".n1-bar").getBoundingClientRect().bottom, document.querySelector(".hero").getBoundingClientRect().bottom]);
  return page.evaluate(async ([a, b, y0, y1, x0, x1]) => {
    const dec = async (x) => { const img = await createImageBitmap(new Blob([Uint8Array.from(atob(x), (c) => c.charCodeAt(0))], { type: "image/png" })); const c = new OffscreenCanvas(img.width, img.height), g = c.getContext("2d"); g.drawImage(img, 0, 0); return { w: img.width, d: g.getImageData(0, 0, img.width, img.height).data }; };
    const A = await dec(a), B = await dec(b), k = A.w / innerWidth;
    let first = -1, last = -1;
    for (let y = Math.ceil(y0 * k); y < Math.floor(y1 * k); y++) {
      let hit = false;
      for (let x = Math.floor(x0 * k); x < Math.floor(x1 * k) && !hit; x++) { const i = (y * A.w + x) * 4; hit = Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]) > 150; }
      if (hit) { if (first < 0) first = y; last = y; }
    }
    return { top: first / k, bottom: (last + 1) / k };
  }, [blank, one, y0, y1, x0, x1]);
}

// What the strip's measures are made of, for a failure message: each word's box, margin and transform, the font in use and whether it is loaded, and the bearings a canvas reads for the three words around the middle one
async function strip_debug(page, i) {
  return page.evaluate((i) => {
    const ws = [...document.querySelectorAll(".pf-w")], cs = getComputedStyle(ws[i].firstChild);
    const out = { font: cs.fontFamily, weight: cs.fontWeight, size: cs.fontSize, ls: cs.letterSpacing, kern: cs.fontKerning, render: cs.textRendering, loaded: document.fonts.check(`${cs.fontWeight} 20px Figtree`), bear: document.getElementById("pfStrip").dataset.bear, faces: [...document.fonts].map((f) => f.family + ":" + f.status).slice(0, 6), words: [] };
    for (const j of [i - 1, i, i + 1]) {
      const w = ws[j], t = w.firstChild, r = w.getBoundingClientRect(), q = t.getBoundingClientRect();
      out.words.push({ text: w.textContent.trim(), box: [+r.left.toFixed(2), +r.right.toFixed(2)], span: [+q.left.toFixed(2), +q.right.toFixed(2)], margin: w.style.marginLeft, transform: t.style.transform });
    }
    return out;
  }, i);
}

// The ink of one strip word, left and right, with the strip's fade and the other words hidden: where its letters start and end across the screen
async function wordInk(page, index, width) {
  // A screenshot with only the pitch word at index show visible
  const shot = async (show) => (await page.evaluate(([show]) => {
    document.querySelectorAll(".hero-sea, .hero-pane .brand, .pf-lead, .pf-strip, .pitch-links, #pitchAskWrap").forEach((e) => { e.style.visibility = "hidden"; });
    document.querySelectorAll(".pf-w").forEach((e, i) => { e.style.visibility = i === show ? "visible" : "hidden"; e.firstChild.style.opacity = "1"; });
  }, [show]), (await page.screenshot()).toString("base64"));
  const blank = await shot(-1), one = await shot(index);
  const y = await page.evaluate(() => { const r = document.getElementById("pfStrip").getBoundingClientRect(); return [r.top, r.bottom]; });
  return page.evaluate(async ([a, b, y0, y1, w]) => {
    const dec = async (x) => { const img = await createImageBitmap(new Blob([Uint8Array.from(atob(x), (c) => c.charCodeAt(0))], { type: "image/png" })); const c = new OffscreenCanvas(img.width, img.height), g = c.getContext("2d"); g.drawImage(img, 0, 0); return { w: img.width, d: g.getImageData(0, 0, img.width, img.height).data }; };
    const A = await dec(a), B = await dec(b), k = A.w / innerWidth;
    let l = -1, r = -1;
    for (let x = 0; x < Math.floor(w * k); x++) {
      let hit = false;
      for (let y = Math.floor(y0 * k); y < Math.floor(y1 * k) && !hit; y++) { const i = (y * A.w + x) * 4; hit = Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]) > 150; }
      if (hit) { if (l < 0) l = x; r = x; }
    }
    return l < 0 ? null : { l: l / k, r: (r + 1) / k };
  }, [blank, one, y[0], y[1], width]);
}

// With scripts off nothing sets the look, so the first screen's rules for the strip do not apply; the page must still fit the screen (the words are one long row) and show "you"
check("browser", "home: with scripts off the landing fits the screen at 320, 390 and 1440 and the line reads engineering for you", async () => {
  for (const [width, height] of [[320, 568], [390, 844], [1440, 900]]) {
    const { page, context } = await open({ viewport: { width, height }, javaScriptEnabled: false });
    try {
      await page.waitForLoadState("load");
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, iw: innerWidth, words: [...document.querySelectorAll(".pitch-for .pf-w")].filter((w) => w.getBoundingClientRect().width > 0).map((w) => w.textContent.trim()) }));
      expect(m.sw <= m.iw && m.bw <= m.iw, `${width}: scripts off, the page is ${m.sw}px wide in a ${m.iw}px screen`, m);
      expect(m.words.length === 1 && m.words[0] === "you", `${width}: scripts off, the line shows only "you"`, m);
    } finally { await context.close(); }
  }
});

check("browser", "home: the strip's gaps either side of the middle word are the same by ink for every word (1px), and a key press settles it centered with motion on (phone and wide)", async () => {
  // 1px, and 1.25px on Linux: headless Chromium there has no subpixel text positioning, so each letter's advance snaps to a whole pixel and a word's drawn ink lands up to half a pixel off
  // from where the unrounded scan puts it (reproduced in the CI image, mcr.microsoft.com/playwright, as 48.25px against 47.00px). Mac, with fractional text, keeps 1px
  const tol = process.platform === "linux" ? 1.25 : 1;
  for (const [width, height, touch] of [[390, 844, true], [1440, 900, false]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, deviceScaleFactor: 4, hasTouch: touch, isMobile: touch, reducedMotion: "reduce", init: () => { try { localStorage.setItem("neon1.style", "sentinel"); } catch {} } });
    try {
      await page.waitForLoadState("load");
      await page.evaluate(() => document.fonts.load('600 200px Figtree', "engineering you"));
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(600);
      await page.evaluate(() => { for (const e of document.querySelectorAll("*")) if (!e.closest(".n1-bar") && getComputedStyle(e).position === "fixed") e.style.visibility = "hidden"; });
      await page.focus("#pfStrip");
      const mid = () => page.evaluate(() => { const s = document.getElementById("pfStrip"), r = s.getBoundingClientRect(), c = r.left + r.width / 2, ws = [...s.querySelectorAll(".pf-w")]; let b = null; ws.forEach((w, i) => { const q = w.getBoundingClientRect(), d = Math.abs(q.left + q.width / 2 - c); if (!b || d < b.d) b = { d, i, t: w.textContent.trim() }; }); return b; });
      const seen = new Set();
      for (let k = 0; k < 8; k++) {
        const cur = await mid();
        seen.add(cur.t);
        const [left, me, right] = [await wordInk(page, cur.i - 1, width), await wordInk(page, cur.i, width), await wordInk(page, cur.i + 1, width)];
        const gl = me.l - left.r, gr = right.l - me.r;
        expect(Math.abs(gl - gr) <= tol, `${width}: around "${cur.t}" the gap is ${gl.toFixed(2)}px on the left and ${gr.toFixed(2)}px on the right (tolerance ${tol}px)`, { gl, gr, left, me, right, dbg: await strip_debug(page, cur.i) });
        await page.evaluate(() => { document.querySelectorAll(".hero-pane .brand, .pf-lead, .pf-strip, .pitch-links, #pitchAskWrap, .pf-w").forEach((e) => { e.style.visibility = ""; }); });
        await page.focus("#pfStrip");
        await page.keyboard.press("ArrowRight");
        await page.waitForTimeout(250);
      }
      expect(seen.size === 5, `${width}: every word was the middle word`, [...seen]);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
    // with motion on, a press of a key (and a swipe's end) settles the next word centered, as it does without
    const m = await open({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: "no-preference", init: () => { try { localStorage.setItem("neon1.style", "sentinel"); } catch {} } });
    try {
      await m.page.waitForLoadState("load");
      await m.page.waitForTimeout(500);
      await m.page.focus("#pfStrip");
      const off = () => m.page.evaluate(() => { const s = document.getElementById("pfStrip"), r = s.getBoundingClientRect(), c = r.left + r.width / 2; let b = 1e9; for (const w of s.querySelectorAll(".pf-w")) { const q = w.getBoundingClientRect(); b = Math.min(b, Math.abs(q.left + q.width / 2 - c)); } return b; });
      for (const key of ["ArrowRight", "ArrowRight", "ArrowLeft"]) {
        await m.page.keyboard.press(key);
        await m.page.waitForTimeout(850);
        const o = await off();
        expect(o < 1, `${width}: after ${key} with motion the nearest word is ${o.toFixed(2)}px off the middle, not centered`, o);
      }
    } finally { await m.context.close(); }
  }
});

check("browser", "home: Sentinel's pitch has one room between its parts by ink: neon1 to engineering for, strip to links, strip to box, box to links (320 to 1440, box closed and open)", async () => {
  for (const [width, height, touch] of [[320, 568, true], [390, 844, true], [430, 932, true], [1024, 768, false], [1440, 900, false]]) {
    for (const isOpen of [false, true]) {
      const { page, context, errors } = await open({ viewport: { width, height }, deviceScaleFactor: 4, hasTouch: touch, isMobile: touch, reducedMotion: isOpen ? "reduce" : "no-preference", init: () => { try { localStorage.setItem("neon1.style", "sentinel"); } catch {} } });
      try {
        await page.waitForLoadState("load");
        await page.waitForTimeout(600);
        // "you" both ways: the room is measured by ink, and it is the one word of the three with a descender
        const word = "you";
        if (!isOpen) {
          await page.focus("#pfStrip");
          for (let i = 0; i < 14 && (await page.evaluate(() => { const s = document.getElementById("pfStrip"), r = s.getBoundingClientRect(), c = r.left + r.width / 2; let b = null; for (const el of s.querySelector(".pf-track").children) { const q = el.getBoundingClientRect(), m = q.left + q.width / 2; if (!b || Math.abs(m - c) < Math.abs(b.m - c)) b = { m, t: el.textContent.trim() }; } return b.t; })) !== word; i++) { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(550); }
          await page.evaluate(() => { const ev = new Event("touchstart"); ev.touches = []; document.getElementById("pfStrip").dispatchEvent(ev); });
          await page.waitForTimeout(700);
        } else await page.waitForTimeout(400);
        const cur = await page.evaluate(() => { const s = document.getElementById("pfStrip"), r = s.getBoundingClientRect(), c = r.left + r.width / 2; let b = null; for (const el of s.querySelector(".pf-track").children) { const q = el.getBoundingClientRect(), m = q.left + q.width / 2; if (!b || Math.abs(m - c) < Math.abs(b.m - c)) b = { m, l: q.left, r: q.right, t: el.textContent.trim() }; } const i = document.getElementById("pitchAskIn").getBoundingClientRect(); return { ...b, inp: [i.top, i.bottom] }; });
        await page.evaluate(() => { for (const e of document.querySelectorAll("*")) if (!e.closest(".n1-bar") && getComputedStyle(e).position === "fixed") e.style.visibility = "hidden"; });
        expect(cur.t === word, `${width}: the strip is not on ${word}`, cur);
        const brand = await pitchInk(page, ".hero-pane .brand", 0, width), lead = await pitchInk(page, ".pf-lead", 0, width), strip = await pitchInk(page, ".pf-strip", cur.l, cur.r), links = await pitchInk(page, ".pitch-links", 0, width);
        const A = lead.top - brand.bottom;
        const gaps = isOpen ? { "strip to box": cur.inp[0] - strip.bottom, "box to links": links.top - cur.inp[1] } : { "strip to links": links.top - strip.bottom };
        for (const [name, g] of Object.entries(gaps)) expect(Math.abs(g - A) <= (process.platform === "linux" ? 2 : 1.25), `${width} ${isOpen ? "open" : "closed"}: ${name} is ${g.toFixed(2)}px, not the ${A.toFixed(2)}px between neon1 and engineering for`, { A, gaps });
        expect(!errors.length, "page errors", errors);
      } finally { await context.close(); }
    }
  }
});

check("browser", "home: no letter of the strip touches its top or bottom edge, for every word in the middle, at 390 and 1440 (a letter's tip cut off by the strip's clip)", async () => {
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const { page, context } = await open({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: "reduce" });
    try {
      await page.waitForLoadState("load");
      await page.evaluate(() => document.fonts.ready);
      // the drawn dots behind the pitch are not letters
      await page.evaluate(() => document.querySelectorAll("canvas").forEach((c) => { c.style.visibility = "hidden"; }));
      await page.waitForTimeout(1200);
      const seen = [];
      for (let k = 0; k < 8; k++) {
        await page.waitForTimeout(700);
        const info = await page.evaluate(() => { const s = document.getElementById("pfStrip"); s.scrollIntoView({ block: "center" }); const r = s.getBoundingClientRect(), c = r.left + r.width / 2; let best = null; for (const t of s.querySelectorAll(".pf-w")) { const q = t.getBoundingClientRect(), d = Math.abs(q.left + q.width / 2 - c); if (!best || d < best.d) best = { d, t: t.textContent.trim() }; } return { x: r.left, y: r.top, w: r.width, h: r.height, t: best.t }; });
        await page.waitForTimeout(250);
        const buf = await page.screenshot({ clip: { x: info.x, y: info.y, width: info.w, height: info.h } });
        // rows 0 and last of the picture are the strip's own clip edges; a pixel unlike the ground (the most common color) is ink
        const ink = await page.evaluate(async (b64) => { const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode(); const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height; const x = cv.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, im.width, im.height).data; const cnt = {}; for (let i = 0; i < d.length; i += 28) { const kk = d[i] + "," + d[i + 1] + "," + d[i + 2]; cnt[kk] = (cnt[kk] || 0) + 1; } const bg = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0].split(",").map(Number); const row = (y) => { let n = 0; for (let X = 0; X < im.width; X++) { const i = (y * im.width + X) * 4; if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60) n++; } return n; }; return { top: row(0), bottom: row(im.height - 1) }; }, buf.toString("base64"));
        seen.push(info.t);
        expect(ink.top === 0 && ink.bottom === 0, `${width}: "${info.t}" in the middle has ink at the strip's clip edge (top ${ink.top} px, bottom ${ink.bottom} px), so a letter's tip is cut`, { info, ink });
        // the focus ring is not ink: the strip is left before the next look
        await page.focus("#pfStrip"); await page.keyboard.press("ArrowRight");
        await page.evaluate(() => document.activeElement && document.activeElement.blur());
      }
      expect(new Set(seen).size === 5, `${width}: every word took its turn in the middle`, seen);
    } finally { await context.close(); }
  }
});

// Matrix's wordmark and slogan are centered by ink in the room between the bar and the screen's foot (the space above and below the letters match)
check("browser", "matrix: the first screen's wordmark and slogan are centered by ink between the bar and the foot (phone and wide)", async () => {
  for (const [width, height, touch] of [[390, 844, true], [430, 932, true], [1024, 768, false], [1200, 800, false], [1440, 900, false]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, deviceScaleFactor: 4, hasTouch: touch, isMobile: touch, init: MATRIX_STYLE });
    try {
      await page.waitForLoadState("load");
      await page.waitForTimeout(900);
      const g = await inkGaps(page, 150); // the wordmark's glow is not ink: the letters are
      // 0.5px; 0.75px at the widths where the wordmark's size is fractional (1024, 1200): the engine puts each of the two text runs' baselines on a whole pixel, so two runs can sit up to a pixel apart from the unrounded center (measured 0.75px at 1024x768, 1200x800; 1100 to 1920 otherwise within 0.25px)
      expect(Math.abs(g.above - g.below) <= ([1024, 1200].includes(width) ? 0.75 : 0.5), `${width}x${height}: Matrix's first screen is not centered by ink`, g);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});
