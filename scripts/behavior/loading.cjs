// scripts/behavior/loading.cjs - What a page shows and does before everything has arrived.

"use strict";
const fs = require("fs");
const path = require("path");
const { SITE, check, expect, hasPage, open, overrides, run } = require("./harness.cjs");

// A bundled build (make bundle, as CI and dev-push build it): each page has css/first.css and one joined stylesheet, its deferred scripts run without errors, and
// every plain script in the body is asked for in the head, ahead of the stylesheet, so the page is not drawn once without it
check("browser", "bundle: first.css and one joined stylesheet a page, body scripts fetched from the head, no script errors", async () => {
  if (!fs.existsSync(path.join(SITE, "b"))) return; // an unbundled working copy
  for (const url of ["/", "/knowledge/", "/knowledge/templates/proposal/", "/blog/", "/report-bug/"]) {
    const { page, context, errors } = await open({}, url);
    try {
      await page.waitForLoadState("load");
      const m = await page.evaluate(() => ({
        sheets: [...document.querySelectorAll('head link[rel="stylesheet"]:not(#pillCss)')].map((l) => l.getAttribute("href")), // the landing's pill stylesheet joins after load (js/page.js)
        body: [...document.body.querySelectorAll("script[src]:not([type]):not([defer]):not([async])")].map((s) => s.getAttribute("src")),
        pre: [...document.querySelectorAll('head link[rel="preload"][as="script"]')].map((l) => l.getAttribute("href")),
        first: [...document.head.querySelectorAll('link[rel="preload"][as="script"], link[rel="stylesheet"]')].map((l) => l.rel),
      }));
      expect(m.sheets.length === 2 && m.sheets[0] === "/css/first.css" && m.sheets[1].startsWith("/b/"), `${url} does not have first.css and one joined stylesheet`, m.sheets);
      expect(m.body.every((u) => m.pre.includes(u)), `${url} has a body script not fetched from the head`, m);
      expect(m.first.indexOf("stylesheet") >= m.pre.length, `${url} asks for its body scripts after a stylesheet`, m.first);
      await page.waitForTimeout(500);
      expect(!errors.length, `${url} threw`, errors);
    } finally { await context.close(); }
  }
});

// Nothing on the bug report and feedback forms changes after the first paint: the "Sent with it" line is already exact when the page is parsed
check("browser", "first paint: the sent-with line is exact at once", async () => {
  // What the parser has made by the time it reaches the next element: what a first paint at that moment would show
  const watch = () => {
    new MutationObserver(() => {
      const sent = document.getElementById("rb-sent");
      if (sent && document.querySelector(".rb-actions") && !window.__sent) window.__sent = sent.textContent;
    }).observe(document, { childList: true, subtree: true });
  };
  for (const url of ["/report-bug/", "/feedback/"]) {
    const { page, context } = await open({ init: watch }, url);
    try {
      const line = await page.evaluate(() => window.__sent);
      expect(/mode, .+, and a \d+ by \d+ window\.$/.test(line || ""), `${url}'s sent-with line is general at first`, line);
    } finally { await context.close(); }
  }
});

// A form's document is in sight from the first paint to the last, whatever becomes of its editor: one that is still on its way, one that
// breaks off halfway, and one opened under an extension that marks every element drawn, as Dark Reader does in DuckDuckGo on an iPhone
// (that one froze the page with nothing on it, js/fill.js)
if (hasPage("knowledge/templates/proposal/")) {
  const DOC = "/knowledge/templates/proposal/", EDITOR = "/js/vendor/tiptap-3.35.2.min.js";
  // Every frame: whether the document has its words and can be seen
  const watch = (marks) => {
    window.__blank = 0;
    const tick = () => {
      const doc = document.querySelector(".kc-sheet > .doc");
      if (doc && document.querySelector("footer") && (doc.textContent.length < 3000 || getComputedStyle(doc).visibility !== "visible" || doc.getBoundingClientRect().height < 100)) window.__blank++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    if (!marks) return;
    const mark = (el) => el.setAttribute("data-darkreader-inline-color", "");
    new MutationObserver((list) => { for (const { addedNodes } of list) for (const n of addedNodes) if (n.nodeType === 1) for (const el of [n, ...n.querySelectorAll("*")]) if (el.closest(".kc-sheet")) mark(el); }).observe(document, { childList: true, subtree: true });
  };
  // (a frozen page answers nothing, so every look at it has a limit)
  const soon = (work, what) => Promise.race([work, new Promise((_, no) => { setTimeout(() => no(new Error(what)), 10000); })]);
  const cases = {
    "as it opens": { ends: "ready" },
    "with an extension marking what it draws": { marks: true, ends: "ready" },
    "with an editor that never arrives": { editor: () => new Promise(() => {}), ends: "waiting" },
    "with an editor that breaks off": { breaks: true, ends: "printed" },
  };
  for (const [name, { marks = false, editor, breaks, ends }] of Object.entries(cases)) check("browser", `a form's document stays in sight ${name}`, async () => {
    if (editor) overrides.set(EDITOR, editor);
    // Breaks the editor's start after it has emptied the document: its toolbar's menu fails to build
    if (breaks) overrides.set("/js/tool-menu.js", () => "export function toolMenu() { throw new Error('broken for the test'); }");
    const { page, context } = await open({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true, init: watch, initArg: marks, until: "commit" }, DOC);
    try {
      if (ends === "ready") {
        await soon(page.waitForSelector(".kc-sheet[data-ready] .sheet-page"), "the page froze before its editor was ready");
        await soon(page.locator(".kc-sheet .f-answer").first().tap(), "the page froze");
        await page.keyboard.type("Dana Kim");
        expect(/Dana Kim/.test(await soon(page.locator(".kc-sheet .f-answer").first().innerText(), "the page froze under writing")), "the document takes no writing");
      } else {
        await page.waitForSelector(".kc-viewing", { timeout: 15000 });
        const says = await page.locator(".kc-viewing").innerText();
        expect(ends === "waiting" ? /Getting this page ready/.test(says) : /didn.t finish loading/.test(says) && !await page.locator(".kc-dock").count(), "the page does not say what became of its editor", says);
      }
      const blank = await soon(page.evaluate(() => window.__blank), "the page froze");
      expect(blank === 0, "the document was out of sight", { frames: blank });
    } finally { overrides.delete(EDITOR); overrides.delete("/js/tool-menu.js"); await context.close(); }
  });
}

// A phone's toolbar hides on the first scroll one way and comes back on the first scroll the other, changing only the window's height:
// the page must not jump under the reader when it does (js/viewport.js holds --vh on touch screens until the width changes)
check("browser", "phone: the toolbar hiding or showing (a height-only resize) does not move the page", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference", viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  try {
    await page.evaluate(() => document.querySelectorAll(".built-feature")[1]?.remove());  // these checks drive 1NEON's row, the first
    await page.waitForLoadState("load");
    await page.waitForTimeout(4200); // past the landing's own first-seconds settling
    await page.evaluate(() => scrollTo(0, document.querySelector("#services-h").getBoundingClientRect().top + scrollY - 200));
    await page.waitForTimeout(300);
    const at = () => page.evaluate(() => document.querySelector("#services-h").getBoundingClientRect().top);
    const before = await at(), y0 = await page.evaluate(() => scrollY);
    await page.setViewportSize({ width: 390, height: 744 });
    await page.waitForTimeout(300);
    const moved = Math.abs((await at()) - before);
    expect(moved < 24, "the page moved when only the height changed", { moved, y0, y1: await page.evaluate(() => scrollY) });
    expect(!errors.length, "the page logged errors", errors);
  } finally { await context.close(); }
});

// Chrome jumps to an address's mark by itself, after the page's script has run, so the jump alone must land an old group's address
// where its new group's own address lands: the title clear of the bars
check("browser", "knowledge: an old group's address lands where its new group's does, without scripts", async () => {
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const { page, context } = await open({ viewport: { width, height }, javaScriptEnabled: false }, "/knowledge/");
    try {
      const base = page.url().split("#")[0];
      const pairs = await page.locator(".kc-old").evaluateAll((els) => els.map((e) => [e.id, e.parentElement.id]));
      const top = async (hash, shelf) => {
        await page.goto("about:blank");
        await page.goto(`${base}#${hash}`);
        return page.locator(`#${shelf}-h`).evaluate((h) => Math.round(h.getBoundingClientRect().top));
      };
      for (const [old, now] of pairs) {
        const [a, b] = [await top(old, now), await top(now, now)];
        expect(Math.abs(a - b) <= 1, `${width}: #${old} and #${now} land apart`, { old: a, now: b });
      }
    } finally { await context.close(); }
  }
});

// A phone's "more" button opens a shelf and nothing may end up lying over the page: every link on screen still takes its own tap
check("browser", "knowledge: after every more button, links still take taps (phone)", async () => {
  const { page, context } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, "/knowledge/");
  try {
    await page.waitForTimeout(600);
    const buttons = await page.locator(".kc-all").count();
    expect(buttons > 0, "no more buttons on the phone Knowledge Center", buttons);
    // Opened one at a time and left open, as a reader would
    for (let i = 0; i < buttons; i++) {
      const button = page.locator(".kc-all").nth(i);
      await button.evaluate((b) => b.scrollIntoView({ block: "center", behavior: "instant" }));
      await button.click();
      expect((await button.getAttribute("aria-expanded")) === "true", "a more button did not open its shelf", i);
      const covered = await page.evaluate(async () => {
        const bad = [];
        for (const a of document.querySelectorAll("main a[href], main button")) {
          if (!a.checkVisibility()) continue;
          a.scrollIntoView({ block: "center", behavior: "instant" });
          const r = a.getClientRects()[0];
          if (!r || r.left >= innerWidth || r.right <= 0) continue;
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (hit && !a.contains(hit) && !hit.closest(".kc-shelves, .n1-bar, .n1chat-launch")) bad.push(`${a.textContent.trim().slice(0, 30)} under ${hit.tagName}.${hit.className}`);
        }
        return bad.slice(0, 5);
      });
      expect(!covered.length, `something covers the page after more button ${i + 1}`, covered);
    }
    const last = page.locator(".kc-shelf.unfolded a.kc-card, .kc-shelf.unfolded .kc-cards a").last();
    await last.evaluate((a) => a.scrollIntoView({ block: "center", behavior: "instant" }));
    const href = await last.getAttribute("href");
    await last.click({ timeout: 5000 });
    await page.waitForURL((u) => u.pathname === href, { timeout: 5000 });
  } finally { await context.close(); }
});

// The look can change with the page open: Matrix saved, page reloaded, then Sentinel chosen, the strip (which had no size while the pitch was not shown) is measured again and runs from the start; and
// the browser bar's tint, the page's ground, and its color scheme follow every switch (the first paint matches what is saved)
// A phone on a slow connection (400 kbps, 400 ms): the menu answers a tap as soon as its button shows, from the first tap on; a second tap closes it
async function slowMenu(path, waitForMotion) {
  const context = await run.browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: 50000, uploadThroughput: 50000 });
    await page.goto(run.origin + path, { waitUntil: "commit" });
    const t0 = Date.now();
    await page.waitForFunction(() => { const b = document.getElementById("menuBtn"); if (!b) return false; const r = b.getBoundingClientRect(); return r.width > 0 && getComputedStyle(b).visibility !== "hidden" && getComputedStyle(b).display !== "none"; }, null, { timeout: 40000 });
    const shown = Date.now() - t0;
    let opened = -1;
    for (let k = 0; k < 120 && opened < 0; k++) {
      if (await page.evaluate(() => document.getElementById("menuBtn").getAttribute("aria-expanded") === "true")) { opened = Date.now() - t0; break; }
      await page.evaluate(() => document.getElementById("menuBtn").click());
      await page.waitForTimeout(100);
    }
    const state = await page.evaluate(() => ({ expanded: document.getElementById("menuBtn").getAttribute("aria-expanded"), hidden: document.getElementById("menu").hidden }));
    expect(state.expanded === "true" && !state.hidden, `${path}: the menu opened after a tap`, state);
    expect(opened - shown < 900, `${path}: the menu opened ${opened - shown}ms after its button showed (the button showed at ${shown}ms); it waited behind other downloads`, { shown, opened, state });
    if (waitForMotion) { await page.waitForFunction(() => !!window.Motion, null, { timeout: 40000 }); await page.waitForTimeout(500); } // Motion arrives while the menu is open: nothing handles the tap twice
    else await page.waitForTimeout(800);
    await page.evaluate(() => document.getElementById("menuBtn").click());
    await page.waitForTimeout(1200);
    const after = await page.evaluate(() => ({ expanded: document.getElementById("menuBtn").getAttribute("aria-expanded"), hidden: document.getElementById("menu").hidden }));
    expect(after.expanded === "false" && after.hidden, `${path}: a second tap closed the menu`, after);
    return { shown, opened };
  } finally { await context.close(); }
}

check("browser", "home: on a slow phone connection (400 kbps, 400 ms) the menu answers a tap as soon as its button shows, not after Motion and the views download; a second tap closes it", async () => { await slowMenu("/", true); });

check("browser", "knowledge page: on a slow phone connection (400 kbps, 400 ms) the menu answers a tap as soon as its button shows; a second tap closes it", async () => { await slowMenu("/knowledge/engagement/services/", false); });

check("browser", "home: a scroll to the top the page did not start itself sticks in the first seconds, even as the browser's toolbar changes the window's height (a tap on the top bar of a phone's browser)", async () => {
  // both orders: the toolbar's resize before the move to the top has sent its scroll event, and after it
  for (const gap of [0, 200]) {
  const { page, context } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference",
    // who moved the page, for the failure message: a slow runner shows paths a fast one never takes
    init: () => { const to = window.scrollTo; window.__moves = []; window.scrollTo = function (...a) { window.__moves.push(`${Math.round(performance.now())} ${Math.round(a[1] ?? a[0]?.top ?? -1)} ${(new Error().stack.split("\n")[2] || "").trim().replace(/^.*\//, "")}`); return to.apply(this, a); }; } }, "/#craft");
  try {
    await page.waitForLoadState("load");
    // the first four seconds are when the page puts itself back on the remembered spot after a browser's own reset; the timeline is the one that showed it on a phone's WebKit
    // counted from when the page was shown as well: it puts the browser's own moves back for 1.5 s after that, and a slow runner shows it late
    await page.waitForFunction(() => performance.now() > 2900 && performance.now() - performance.getEntriesByType("navigation")[0].loadEventEnd > 1700);
    const there = await page.evaluate(() => Math.round(scrollY)); // opened at #craft: the page rests there
    await page.waitForTimeout(250);
    // in one pass the page is in the middle of putting itself in place (its height just changed) when the tap lands, so the tap's own
    // scroll event is taken for the page's
    const early = await page.evaluate(async (busy) => { if (busy) { document.body.style.minHeight = `${document.body.offsetHeight + 1}px`; await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 20))); } scrollTo(0, 0); return performance.now() - performance.getEntriesByType("navigation")[0].loadEventEnd < 3500; }, gap > 0);
    await page.waitForTimeout(gap);
    for (const h of [778, 844, 778, 844]) { await page.setViewportSize({ width: 390, height: h }); await page.waitForTimeout(60); }
    // and the page growing afterwards (a picture or font arriving late on a slow phone) must not pull it back down either
    await page.evaluate(() => { document.body.style.minHeight = `${document.body.offsetHeight + 40}px`; });
    await page.waitForTimeout(500);
    const y = await page.evaluate(() => Math.round(scrollY));
    expect(there > 100, `opened at #craft the page rests below the top`, { there });
    expect(!early || y <= 2, `scrolled to the top, the page was put back at ${y}px by the return-to-remembered-spot routine`, { y, early, gap, moves: await page.evaluate(() => window.__moves.slice(-6)) });
  } finally { await context.close(); }
  }
});

// Matrix's first paint is near-black before the rest of the styles (and any script but the look's) arrive: the ground comes from css/first.css,
// not css/frame.css or the rain, so a slow connection never shows the browser's light canvas through the veil
check("browser", "matrix: the first paint is near-black with the full stylesheet or all scripts but the look's missing, in light and dark", async () => {
  // A phone's bar height, from the stylesheet; the build writes it in rem
  const [, size, unit] = /--chrome-h-base:\s*([\d.]+)(px|rem)/.exec(fs.readFileSync(path.join(SITE, "shared/neon1.css"), "utf8")) ?? [], barHeight = unit === "rem" ? size * 16 : Number(size);
  for (const [what, blocked] of [["css/frame.css", (u) => /\/css\/frame\.css/.test(u)], ["every stylesheet but first.css", (u) => /\.css(\?|$)/.test(u) && !/first\.css/.test(u)], ["every script but theme.js", (u) => /\.js(\?|$)/.test(u) && !/\/js\/theme\.js/.test(u)]]) {
    for (const mode of ["light", "dark"]) {
      const context = await run.browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: mode, hasTouch: true, isMobile: true });
      await context.route("**/*", (r) => (r.request().url().startsWith(run.origin) && !blocked(r.request().url()) ? r.continue() : r.abort()));
      const page = await context.newPage();
      try {
        await page.addInitScript(([m]) => { try { localStorage.setItem("neon1.style", "matrix"); localStorage.setItem("neon1.mode", m); } catch {} }, [mode]);
        await page.goto(run.origin + "/", { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(400);
        const got = await page.evaluate(() => { const c = getComputedStyle(document.documentElement); const bar = getComputedStyle(document.querySelector(".n1-bar")), skip = document.querySelector(".skip").getBoundingClientRect();
          return { bg: c.backgroundColor, scheme: c.colorScheme, style: document.documentElement.dataset.effects === "matrix" ? "matrix" : "sentinel", barBg: bar.backgroundColor, barH: Math.round(document.querySelector(".n1-bar").getBoundingClientRect().height), skipBottom: Math.round(skip.bottom) }; });
        expect(got.style === "matrix" && got.bg === "rgb(13, 2, 8)" && /dark/.test(got.scheme), `Matrix is not near-black on the first paint with ${what} missing (${mode})`, got);
        // The bar is its glass self at its full height (a phone's, from shared/neon1.css) and the skip link is off screen, before css/frame.css arrives
        expect(got.barBg === "rgba(13, 2, 8, 0.4)" && got.barH === barHeight && got.skipBottom <= 0, `the bar is not right on the first paint with ${what} missing (${mode})`, got);
      } finally { await context.close(); }
    }
  }
});
