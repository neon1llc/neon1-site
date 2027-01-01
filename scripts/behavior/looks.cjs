// scripts/behavior/looks.cjs - Themes, light and dark, and Settings.

"use strict";
const { check, expect, open, polled } = require("./harness.cjs");

check("browser", "home: switching looks with the page open: the strip is measured and starts over, the bar's tint and ground follow, through Matrix, Sentinel, light and dark, and a restored page", async () => {
  for (const [width, height, touch] of [[390, 844, true], [1440, 900, false]]) {
    for (const mode of ["light", "dark"]) {
      const { page, context, errors } = await open({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: "no-preference", init: (m) => { if (!sessionStorage.seeded) { sessionStorage.seeded = "1"; try { localStorage.setItem("neon1.style", "matrix"); localStorage.setItem("neon1.mode", m); } catch {} } }, initArg: mode });
      try {
        await page.waitForLoadState("load");
        // The look is the effects layer and the mode. The ground is what the browser paints behind the page: the root's color, or the body's when the root has none
        const snap = () => page.evaluate(() => { const s = document.getElementById("pfStrip"), r = s.getBoundingClientRect(), c = r.left + r.width / 2, ws = [...s.querySelectorAll(".pf-w")]; let near = null; for (const w of ws) { const q = w.getBoundingClientRect(), m = Math.abs(q.left + q.width / 2 - c); if (!near || m < near.m) near = { m, t: w.textContent.trim(), i: ws.indexOf(w) }; } const left = ws.some((w) => { const q = w.getBoundingClientRect(); return q.right <= c - 20 && q.width > 0 && q.right > r.left; }), right = ws.some((w) => { const q = w.getBoundingClientRect(); return q.left >= c + 20 && q.left < r.right; }); const bg = (e) => getComputedStyle(e).backgroundColor, ground = bg(document.documentElement) === "rgba(0, 0, 0, 0)" ? bg(document.body) : bg(document.documentElement); return { look: (([matrix, dark]) => matrix ? (dark ? "plugged" : "awake") : (dark ? "desert-of-the-real" : "providence"))([document.documentElement.dataset.effects === "matrix", document.documentElement.dataset.pairMode === "dark"]), w: Math.round(r.width), open: document.getElementById("pitchAskWrap").classList.contains("is-open"), left, right, scroll: s.scrollLeft, word: near && near.t, html: ground, scheme: getComputedStyle(document.documentElement).colorScheme, meta: document.querySelector('meta[name="theme-color"]').content, metas: document.querySelectorAll('meta[name="theme-color"]').length }; });
        const want = { providence: ["rgb(242, 244, 242)", "light", "#F5F8F4"], "desert-of-the-real": ["rgb(15, 10, 13)", "dark", "#121A14"] };
        const waitForLook = (look) => polled(page, (want) => {
          const matrix = document.documentElement.dataset.effects === "matrix";
          const dark = document.documentElement.dataset.pairMode === "dark";
          const shown = matrix ? (dark ? "plugged" : "awake") : (dark ? "desert-of-the-real" : "providence");
          return shown === want;
        }, look);
        const waitForStrip = () => polled(page, () => {
          const s = document.getElementById("pfStrip"), r = s.getBoundingClientRect(), c = r.left + r.width / 2;
          const ws = [...s.querySelectorAll(".pf-w")];
          const left = ws.some((w) => { const q = w.getBoundingClientRect(); return q.right <= c - 20 && q.width > 0 && q.right > r.left; });
          const right = ws.some((w) => { const q = w.getBoundingClientRect(); return q.left >= c + 20 && q.left < r.right; });
          return r.width > 200 && left && right && !document.getElementById("pitchAskWrap").classList.contains("is-open");
        });
        const to = async (what) => {
          await chooseInSettings(page, "theme", what);
          const look = what === "matrix" ? (mode === "dark" ? "plugged" : "awake") : sentinel;
          await waitForLook(look);
          if (what === "sentinel") await waitForStrip();
        };
        let a = await snap();
        expect(a.look === (mode === "dark" ? "plugged" : "awake"), `${width} ${mode}: not on Matrix at the start`, a);
        const sentinel = mode === "dark" ? "desert-of-the-real" : "providence";
        for (const round of [1, 2]) {
          await to("sentinel");
          a = await snap();
          expect(a.look === sentinel, `${width} ${mode} round ${round}: look`, a);
          expect(a.w > 200 && a.left && a.right && !a.open, `${width} ${mode} round ${round}: after the switch the strip has its width, words on both sides, and the box shut`, a);
          expect(a.html === want[sentinel][0] && a.scheme === want[sentinel][1] && a.meta === want[sentinel][2] && a.metas === 1, `${width} ${mode} round ${round}: ground, scheme and bar tint are Sentinel's`, a);
          await page.waitForTimeout(3200);
          const b = await snap();
          expect(b.scroll !== a.scroll || b.word !== a.word, `${width} ${mode} round ${round}: the strip glides on its own`, { a, b });
          await to("matrix");
          const m = await snap();
          expect(m.look === (mode === "dark" ? "plugged" : "awake") && m.meta === "#0D0208" && m.scheme === "dark", `${width} ${mode} round ${round}: Matrix's ground and tint come back`, m);
        }
        await to("sentinel");
        // light and dark with the strip mid-turn: the width and the words stay, only the colors change
        const before = await snap();
        await page.evaluate(() => document.querySelector(".theme-sw").click());
        await waitForLook(mode === "dark" ? "providence" : "desert-of-the-real");
        await page.waitForTimeout(400);
        // the strip may be between two words for a moment as it re-measures; give it a second to show words on both sides
        let flip = await snap();
        for (let i = 0; i < 6 && !(flip.left && flip.right); i++) { await page.waitForTimeout(200); flip = await snap(); }
        const other = mode === "dark" ? "providence" : "desert-of-the-real";
        expect(flip.look === other && flip.w === before.w && flip.left && flip.right && flip.html === want[other][0] && flip.meta === want[other][2], `${width} ${mode}: the light and dark switch keeps the strip and moves the ground and tint`, { before, flip });
        // a page restored from the back-forward cache starts the run over
        await page.evaluate(() => { document.getElementById("pitchAskWrap").classList.add("is-open"); dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
        await page.waitForTimeout(300);
        const back = await snap();
        expect(!back.open && back.w > 200 && back.left && back.right, `${width} ${mode}: a restored page starts the strip over with the box shut`, back);
        expect(!errors.length, "page errors", errors);
      } finally { await context.close(); }
    }
  }
});

// Matrix's landing screen is the black rain in both modes, so its words keep one set of colors; paper shades vanish on it
check("browser", "matrix: the landing words read the same in light and dark mode", async () => {
  const colors = {};
  for (const mode of ["light", "dark"]) {
    const { page, context } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, init: ([m]) => { try { localStorage.setItem("neon1.style", "matrix"); localStorage.setItem("neon1.mode", m); localStorage.setItem("neon1.theme.shared", "1"); } catch {} }, initArg: [mode] });
    try {
      await page.waitForTimeout(800);
      colors[mode] = await page.evaluate(() => [".hero-pane .brand .ne", ".tagline"].map((q) => getComputedStyle(document.querySelector(q)).color));
    } finally { await context.close(); }
  }
  expect(String(colors.light) === String(colors.dark), "light mode recolored the landing screen", colors);
});

check("browser", "home: in Matrix services is solid where its link lands and the bar matches, with the window taller than the first screen as on an iPhone whose toolbar slid away", async () => {
  for (const viewport of [{ width: 390, height: 664 }, { width: 1440, height: 900 }]) {
    const { page, context, errors } = await open({ viewport, init: () => localStorage.setItem("neon1.style", "matrix") });
    try {
      await page.waitForSelector(".rainctl.on", { state: "attached" });
      await page.evaluate((h) => document.querySelector(".hero").style.setProperty("min-height", h + "px", "important"), viewport.height - 130);
      // At rest at the top, what lies under the first screen stays unseen, also once the menu has opened and closed
      const under = () => page.evaluate(() => +getComputedStyle(document.querySelector(".awake")).opacity);
      expect(await under() === 0, "services shows under the first screen at rest");
      if (viewport.width < 1041) {
        await page.locator("#menuBtn").click();
        await page.waitForSelector("#menu:not([hidden])");
        await page.locator("#menuBtn").click();
        await page.waitForSelector("#menu", { state: "hidden" });
        expect(await under() === 0, "services shows under the first screen after the menu closes");
      }
      await page.evaluate(() => { const top = () => document.querySelector("#services").getBoundingClientRect().top; scrollTo({ top: scrollY + top() - document.querySelector("header").getBoundingClientRect().bottom, behavior: "instant" }); });
      await page.waitForFunction(() => document.body.classList.contains("woke") && document.querySelector("header").classList.contains("light"), null, { timeout: 3000 });
      const s = await page.evaluate(() => ({ rain: +document.getElementById("rain").style.opacity, image: getComputedStyle(document.querySelector(".awake")).backgroundImage, color: getComputedStyle(document.querySelector(".awake")).backgroundColor }));
      expect(s.rain === 0 && await under() === 1 && s.image === "none" && /^rgb\(/.test(s.color), "the rain still shows behind services", s);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// The Matrix landing is dark in either mode (docs/DESIGN.md, "The Matrix landing"): every color on the rain screen, at rest, hovered,
// with a switch turned on, with the menu or Neo open, must read the same in light as in dark. The mode switch's own knob shows the choice
check("browser", "home: the Matrix landing is dark in light mode too, and the light mode applies below it", async () => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const seenIn = {};
    for (const mode of ["light", "dark"]) {
      const { page, context, errors } = await open({ viewport, init: (m) => { localStorage.setItem("neon1.style", "matrix"); localStorage.setItem("neon1.mode", m); }, initArg: mode });
      try {
        await page.waitForSelector(".rainctl.on", { state: "attached" });
        await page.locator(".n1chat-launch").waitFor();
        // The pill arrives after the first paint (js/page.js), so both modes are read with it there
        await page.locator(".pill-slot").waitFor({ state: "attached" });
        // The visit-counting card only comes with a collector (none here): a stand-in with its classes takes the same colors
        await page.evaluate(() => { const card = document.createElement("div"); card.className = "amplify-banner"; card.innerHTML = '<p>card</p><div class="amplify-buttons"><button class="btn">OK</button></div>'; card.style.position = "static"; document.body.append(card); });
        const knob = await page.locator(".theme-sw").evaluate((el) => [el.getAttribute("aria-checked"), new DOMMatrix(getComputedStyle(el.querySelector(".theme-knob")).transform).m41 > 0]);
        expect(knob[0] === String(mode === "dark") && knob[1] === (mode === "dark"), "the switch on the landing does not show the visitor's mode", { mode, knob });
        const read = () => page.evaluate(() => [...document.querySelectorAll(".n1-bar, #menuBtn, .rainctl button, .pill-slot, .hero .brand, .amplify-banner, .amplify-banner .btn")].map((el) => {
          const s = getComputedStyle(el);
          return [el.className || el.textContent.trim(), s.color, s.backgroundColor, s.borderTopColor].join(" ");
        }));
        const marks = await page.evaluate(() => [".n1-bar .n1-logo", ".n1chat-launch"].map((q) => {
          const el = document.querySelector(q), s = getComputedStyle(el);
          return { color: s.color, glow: [s.textShadow, s.boxShadow, getComputedStyle(el.querySelector("svg")).filter].some((v) => /rgba?\((?!0, 0, 0, 0)/.test(v)) };
        }));
        expect(marks.every((m) => m.color === "rgb(108, 255, 168)" && m.glow === (mode === "dark")), "the logo and Neo's button are not Matrix green, glowing only in dark", { mode, marks });
        const looks = { rest: await read() };
        await page.locator('.rainctl [data-rain="pause"]').click();
        await page.locator('.rainctl [data-rain="mode"]').hover();
        await page.waitForTimeout(500);
        looks.used = await read();
        if (viewport.width < 1041) {
          await page.locator("#menuBtn").click();
          await page.waitForTimeout(600);
          looks.menu = await page.evaluate(() => [...document.querySelectorAll("#menu a, #menuBtn")].map((el) => getComputedStyle(el).color));
          await page.locator("#menuBtn").click();
          await page.waitForSelector("#menu", { state: "hidden" });
        }
        await page.locator(".n1chat-launch").click();
        await page.locator(".n1chat").waitFor();
        await page.waitForTimeout(600);
        looks.neo = await page.locator(".n1chat").evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
        await page.keyboard.press("Escape");
        seenIn[mode] = looks;
        // Below the landing the visitor's own mode is back
        await page.evaluate(() => scrollTo(0, document.querySelector(".view").getBoundingClientRect().top + scrollY + 200));
        await page.waitForFunction(() => !document.documentElement.hasAttribute("data-rain-screen"));
        await page.waitForTimeout(500);
        const below = await page.locator(".n1-bar").evaluate((el) => getComputedStyle(el).colorScheme);
        expect(below === mode, "the bar below the landing does not follow the mode", { mode, below });
        expect(!errors.length, "page errors", errors);
      } finally { await context.close(); }
    }
    for (const state of Object.keys(seenIn.dark)) expect(JSON.stringify(seenIn.light[state]) === JSON.stringify(seenIn.dark[state]),
      `the Matrix landing differs between light and dark (${state}, ${viewport.width}px)`, { light: seenIn.light[state], dark: seenIn.dark[state] });
  }
});

// Pradeep, 2026-12-24: on a mode change the logo and Neo's button fade their glow and never blink: their opacity stays put through the whole switch
check("browser", "home: the logo and Neo's button fade their glow on a mode change with no blink", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference", init: () => { localStorage.setItem("neon1.style", "matrix"); } });
  try {
    await page.waitForSelector(".rainctl.on", { state: "attached" });
    await page.locator(".n1chat-launch").waitFor();
    await page.waitForTimeout(1500);
    // Turning light on the landing takes no view transition (Safari lost the two marks inside one)
    await page.evaluate(() => { const real = document.startViewTransition?.bind(document); window.__vt = 0; if (real) document.startViewTransition = (f) => { window.__vt++; return real(f); }; });
    for (const turn of ["on", "off"]) {
      const low = await page.evaluate(() => new Promise((done) => {
        const marks = [".n1-bar .n1-logo", ".n1chat-launch"].map((q) => document.querySelector(q));
        let low = 1; const t0 = performance.now();
        document.querySelector(".theme-sw").click();
        const step = () => { for (const el of marks) low = Math.min(low, +getComputedStyle(el).opacity); if (performance.now() - t0 < 3600) requestAnimationFrame(step); else done(low); };
        requestAnimationFrame(step);
      }));
      expect(low === 1, `the logo or Neo's button blinked turning dark ${turn}`, low);
    }
    expect(await page.evaluate(() => window.__vt) === 0, "the landing changed mode through a view transition");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// Pradeep, 2026-12-24: below the landing the logo is readable at every frame, while scrolling either way and through a mode change
check("browser", "home: in Matrix the logo stays readable as the bar changes, scrolling and switching mode", async () => {
  for (const viewport of [{ width: 390, height: 700 }, { width: 1280, height: 700 }]) {
    const { page, context, errors } = await open({ viewport, reducedMotion: "no-preference", init: () => { localStorage.setItem("neon1.style", "matrix"); if (!sessionStorage.n1) { sessionStorage.n1 = 1; localStorage.setItem("neon1.mode", "light"); } } });
    try {
      await page.waitForSelector(".rainctl.on", { state: "attached" });
      await page.waitForTimeout(1200);
      const faint = await page.evaluate(async () => {
        const bar = document.querySelector(".n1-bar"), logo = bar.querySelector(".n1-logo");
        const lum = (c) => c.slice(0, 3).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
        const CROSSING = 160; let since = 0;
        const bad = [], frame = () => new Promise(requestAnimationFrame);
        // Over the rain the bar is clear glass on the dark page; below it, its own ground
        const look = (at) => {
          if (document.documentElement.hasAttribute("data-rain-screen")) return;
          const [a, b] = [getComputedStyle(logo).color, getComputedStyle(bar).backgroundColor].map((s) => lum(s.match(/[\d.]+/g).map(Number)));
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          // The bar and the logo cross together, so they pass through each other's color. That is a crossing while it lasts no longer than the ease, and a faint logo after
          if (ratio >= 3) { since = 0; return; }
          since ||= performance.now();
          if (performance.now() - since > CROSSING && bad.length < 5) bad.push({ at, ratio: +ratio.toFixed(2), ms: Math.round(performance.now() - since) });
        };
        const top = document.querySelector(".view").getBoundingClientRect().top + scrollY;
        for (const step of [4, 90]) for (const [from, to] of [[top - 200, top + 200], [top + 200, top - 200]]) {
          const sign = Math.sign(to - from);
          for (let y = from; sign * (to - y) >= 0; y += sign * step) { scrollTo(0, y); await frame(); look(`scroll ${sign} by ${step}`); }
        }
        // Still over the rain but off the top, a late hand-over must not let the white page through the bar
        scrollTo(0, 40);
        await new Promise((r) => setTimeout(r, 300));
        const ground = getComputedStyle(bar).backgroundColor.match(/[\d.]+/g).map(Number);
        if (!document.documentElement.hasAttribute("data-rain-screen") || (ground[3] ?? 1) < 1) bad.push({ at: "off the top over the rain", ground });
        scrollTo(0, top + 200);
        await new Promise((r) => setTimeout(r, 500));
        for (const turn of ["dark", "light"]) {
          document.querySelector(".theme-sw").click();
          const end = performance.now() + 2600;
          while (performance.now() < end) {
            await frame(); look(`turning ${turn}`);
            // Inside a dawn the old bar's picture must not show under the new logo
            if (document.documentElement.classList.contains("dawn-vt") && document.getAnimations().length) {
              const old = getComputedStyle(document.documentElement, "::view-transition-old(n1-bar)").opacity;
              if (old !== "0" && bad.length < 5) bad.push({ at: "dawn", old });
            }
          }
        }
        return bad;
      });
      expect(!faint.length, "the logo was faint on the bar", faint);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// If the settings module can't load (offline), a press of the gear ends there: it once pressed itself again for ever
check("browser", "settings: a module that fails to load ends the gear press, with no loop", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 844 } });
  try {
    await context.route("**/shared/ui/settings.js*", (r) => r.abort());
    await page.waitForLoadState("load");
    const presses = await page.evaluate(() => new Promise((done) => {
      let n = 0;
      // Capped, so a looping build fails here instead of hanging
      addEventListener("click", (e) => { if (e.target.closest("[data-n1-settings-open]") && ++n > 20) e.stopImmediatePropagation(); }, true);
      document.querySelector("[data-n1-settings-open]").click();
      setTimeout(() => done(n), 1500);
    }));
    expect(presses === 1, "the gear pressed itself again after the module failed", presses);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// A theme is only a palette: every theme and mode leaves the layout where it is. Each page is opened under all six themes in light and dark; the boxes of its landmarks
// must match the first theme's to the pixel (the landing's rain page and the open menu excepted), nothing may scroll sideways, and nothing may throw
check("browser", "themes: every theme and mode lays the pages out in the same boxes, with no sideways scroll and no errors (item 28)", async () => {
  const themes = ["sentinel", "matrix", "harbor", "ember", "dusk", "ink"];
  const pages = ["/", "/knowledge/", "/blog/", "/report-bug/", "/feedback/"];   // /standby/ is its own static page and takes no theme (noted in the audit)
  for (const [width, height, touch] of [[390, 844, true], [1280, 900, false]]) {
    for (const url of pages) {
      let base = null;
      for (const theme of themes) for (const mode of ["light", "dark"]) {
        const { page, context, errors } = await open({ viewport: { width, height }, hasTouch: touch, isMobile: touch, init: (rec) => { try { localStorage.setItem("neon1.prefs", JSON.stringify(rec)); } catch {} }, initArg: { theme, mode, scale: 100, motion: "reduced" } }, url);
        try {
          await page.waitForLoadState("load"); await page.waitForTimeout(700);
          const m = await page.evaluate(() => {
            const box = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.width), Math.round(r.height)]; };
            return { bar: box(".n1-bar"), menu: box("#menuBtn, .menu-btn"), h1: box("h1"), main: box("main"), foot: box("footer, .legal"), over: document.documentElement.scrollWidth - document.documentElement.clientWidth, pair: document.documentElement.dataset.pair };
          });
          expect(m.over <= 0, `${url} ${width} ${theme} ${mode}: scrolls sideways by ${m.over}px`, m);
          expect(m.pair === theme, `${url} ${width} ${theme} ${mode}: the page did not take the theme (${m.pair})`, m);
          if (!base) base = m; else if (theme === "matrix") {
            // Matrix's mono type (its effects layer) sets its own text metrics, so only the bar and the menu button's right edge hold still; the landing is the rain page
            expect(url === "/" || (JSON.stringify(m.bar) === JSON.stringify(base.bar) && Math.abs(m.menu[0] + m.menu[1] - base.menu[0] - base.menu[1]) <= 1), `${url} ${width}: matrix ${mode} moves the bar or the menu button`, { m, base });
          } else {
            const same = (a, b) => !a || !b ? a === b : a[0] === b[0] && a[1] === b[1] && Math.abs(a[2] - b[2]) <= 2;   // heights may differ by a rounding pixel
            for (const k of ["bar", "menu", "main", "foot"]) expect(same(m[k], base[k]), `${url} ${width}: ${theme} ${mode} moves ${k} (${JSON.stringify(m[k])} against ${JSON.stringify(base[k])})`, { m, base });
          }
          expect(!errors.length, `${url} ${theme} ${mode}: page errors`, errors);
        } finally { await context.close(); }
      }
    }
  }
});

// Settings (the footer's gear) is the one place to pick a theme: open it, press a swatch or a segment, close it
async function chooseInSettings(page, kind, value) {
  await page.evaluate(() => document.querySelector("[data-n1-settings-open]").click());
  if (kind === "scale") await page.locator(`n1-settings dialog[open] input[type="range"][name$="-scale"]`).fill(String(value));   // the size is a slider
  else await page.locator(`n1-settings dialog[open] input[name$="-${kind}"][value="${value}"]`).locator("..").click();
  await page.keyboard.press("Escape");
  await page.locator("n1-settings dialog[open]").waitFor({ state: "detached" });   // closed before the next open, so a slow runner cannot toggle it back
  await page.waitForFunction(() => !history.state?.n1s);   // the dialog's own history step has gone back, so a reload or a navigation never races it
}

check("browser", "look: Settings switches Sentinel and Matrix on any page, keeps light or dark, and says which is on", async () => {
  const { page, context, errors } = await open({}, "/knowledge/");
  try {
    await page.waitForLoadState("load");
    const state = () => page.evaluate(() => ({ style: document.documentElement.dataset.effects === "matrix" ? "matrix" : "sentinel", dark: document.querySelector("header .theme-sw")?.getAttribute("aria-checked") === "true", on: document.querySelector("n1-settings dialog input[name$='-theme']:checked")?.value ?? null }));
    const first = await state();
    expect(first.style === "sentinel" && !first.dark, "the page does not start in Sentinel, light", first);
    await page.locator("header .theme-sw").click();   // dark
    await chooseInSettings(page, "theme", "matrix");
    const s = await state();
    expect(s.style === "matrix" && s.dark, "Matrix did not take, or dark was lost", s);
    expect((await page.evaluate(() => document.cookie)).includes("n1_look=matrix.dark"), "the choice was not shared with 1NEON (n1_look)");
    await page.reload(); await page.waitForLoadState("load");
    expect((await state()).style === "matrix", "the choice did not survive a reload");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "settings: a theme, the size and motion apply across pages, and Use here only keeps this site's own", async () => {
  const { page, context, errors } = await open({}, "/knowledge/");
  try {
    await page.waitForLoadState("load");
    await chooseInSettings(page, "theme", "harbor");
    await chooseInSettings(page, "scale", "130");
    const read = () => page.evaluate(() => ({ pair: document.documentElement.dataset.pair, scale: getComputedStyle(document.documentElement).getPropertyValue("--ctl-user").trim(), cookie: document.cookie.match(/n1_look=([^;]*)/)?.[1] }));
    let r = await read();
    expect(r.pair === "harbor" && r.scale === "1.3" && r.cookie === "harbor.light.130.f", "the pair or size did not apply", r);
    await page.goto(new URL("/blog/", page.url()).href); await page.waitForLoadState("load");
    r = await read();
    expect(r.pair === "harbor" && r.scale === "1.3", "the choice did not follow to another page", r);
    await page.evaluate(() => document.querySelector("[data-n1-settings-open]").click());
    await page.locator("n1-settings dialog[open] input[name$='-here']").locator("..").click();
    await page.locator("n1-settings dialog[open] input[name$='-theme'][value='ember']").locator("..").click();
    await page.keyboard.press("Escape");
    r = await read();
    expect(r.pair === "ember" && r.cookie === "harbor.light.130.f", "an override changed the shared record or did not apply", r);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// Switching the look from the footer keeps the choice where it is on screen: the first screens differ in height, and the page used to jump
check("browser", "look: switching Matrix to Sentinel from Settings does not move the footer on screen", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 844 } }, "/");
  try {
    await page.addInitScript(() => { try { localStorage.setItem("neon1.style", "matrix"); } catch { /* storage off */ } });
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(800);
    await page.evaluate(() => dispatchEvent(new WheelEvent("wheel", { deltaY: 1, bubbles: true })));
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await page.waitForTimeout(600);
    const top = () => page.evaluate(() => Math.round(document.querySelector(".n1-settings-btn").getBoundingClientRect().top));
    const before = await top();
    await chooseInSettings(page, "theme", "sentinel");
    await page.waitForTimeout(900);
    const after = await top();
    // The footer's own text sets differently in the two looks (Matrix's is larger and wraps more, 30px at this width), and at the very
    // bottom the page cannot scroll further to make that up; the 470px the first screens differ by is what must not show
    expect(Math.abs(after - before) <= 40, "the footer's theme choice moved when the look changed", { before, after });
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// A bigger size partway through a page: the reader's place stays, with the panel open and after it closes (the home page
// once went back to the old pixel, thousands of pixels from what was on screen)
check("browser", "settings: a new text size keeps the reader's place, on a guide and on the home page", async () => {
  for (const url of ["/knowledge/guides/first-hour/", "/#contact"]) {
    const { page, context, errors } = await open({ viewport: { width: 390, height: 780 } }, url);
    try {
      await page.waitForLoadState("load");
      await page.waitForTimeout(1200);
      if (!url.includes("#")) await page.evaluate(() => scrollTo({ top: document.body.scrollHeight * 0.45, behavior: "instant" }));
      await page.waitForTimeout(900);
      await page.evaluate(() => {
        let e = document.elementFromPoint(innerWidth / 2, innerHeight / 4);
        while (e.children.length === 1) e = e.firstElementChild;
        window.__at = e;
      });
      // Where the line a quarter down falls within that element, or how far the element is from it
      const where = () => page.evaluate(() => { const r = window.__at.getBoundingClientRect(), line = innerHeight / 4; return { top: r.top - line, bottom: r.bottom - line }; });
      const on = (r) => r.top <= 60 && r.bottom >= -60;
      expect(on(await where()), `${url}: nothing to hold at the start`, await where());
      await page.evaluate(() => document.querySelector("[data-n1-settings-open]").click());
      await page.waitForTimeout(700);
      await page.locator("n1-settings dialog[open] input[name$='-content']").fill("150");
      await page.waitForTimeout(500);
      expect(on(await where()), `${url}: the place moved with the panel open`, await where());
      await page.keyboard.press("Escape");
      await page.waitForTimeout(1200);
      expect(on(await where()), `${url}: the place moved as the panel closed`, await where());
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});
