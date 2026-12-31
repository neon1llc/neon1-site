// scripts/behavior/bar.cjs - The bar, the menu, and the footer.

"use strict";
const { MATRIX_STYLE, PHONE, check, expect, open, polled } = require("./harness.cjs");

// The footer never leaves the screen: not at rest, not after the consent card is answered, not after a sideways drag
check("browser", "footer: every row starts on the gutter and ends inside the screen at 393, 360, and 320 wide and at 100 to 200 percent text size, before and after the consent card is answered and a sideways drag; no page scrolls sideways", async () => {
  for (const [width, zoom] of [[393, 100], [360, 100], [320, 100], [393, 115], [393, 130], [393, 150], [393, 175], [393, 200]]) {
    const { page, context, errors } = await open({ viewport: { width, height: 852 }, hasTouch: true, isMobile: true });
    try {
      const probe = () => page.evaluate(() => {
        const f = document.querySelector("footer .legal"), r = (e) => e.getBoundingClientRect(), vv = window.visualViewport;
        const rows = [...f.querySelectorAll(".whats-new, .n1-settings-btn, .owner, .policies, .report-links")].map((e) => ({ c: e.className.split(" ")[0], l: Math.round(r(e).left), r: Math.round(r(e).right) }));
        const out = [...document.querySelectorAll("footer *")].filter((e) => { const b = r(e); return b.width && (b.left < -0.5 || b.right > innerWidth + 0.5); }).map((e) => String(e.className.baseVal ?? e.className));
        return { sw: document.scrollingElement.scrollWidth, iw: innerWidth, sx: scrollX, off: vv.offsetLeft, rows, out };
      });
      const ok = (st, label) => expect(st.sx === 0 && st.off === 0 && !st.out.length && st.rows.every((x) => x.l >= 23 && x.r <= st.iw - 23), `the footer leaves the screen at ${width} wide, ${zoom}% text (${label})`, st);
      if (zoom !== 100) await page.evaluate((z) => { document.documentElement.style.fontSize = (16 * z) / 100 + "px"; }, zoom);
      await page.locator("footer .legal").scrollIntoViewIfNeeded();
      ok(await probe(), "at rest");
      const accept = page.locator(".amplify-banner [data-x]");
      if (await accept.isVisible().catch(() => false)) { await accept.click(); await page.waitForTimeout(300); }
      ok(await probe(), "after the consent card");
      await page.evaluate(() => window.scrollBy(300, 0)); await page.waitForTimeout(200);
      ok(await probe(), "after a sideways drag");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

check("browser", "bar: the menu button is as tall as the mode switch and level with it, and neither moves when the menu opens and closes (390 and 900px)", async () => {
  for (const width of [390, 900]) {
    const { page, context } = await open({ viewport: { width, height: 844 }, hasTouch: width < 600, isMobile: width < 600 }, "/knowledge/");
    try {
      await page.waitForLoadState("load");
      const spots = () => page.evaluate(() => [".theme-sw", "#menuBtn"].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 100) / 100); }));
      const shut = await spots();
      expect(shut[0][3] === shut[1][3] && shut[0][1] === shut[1][1], `${width}: the menu button and the mode switch differ in height or sit at different heights`, shut);
      await page.locator("#menuBtn").click();
      await page.waitForFunction(() => document.querySelector("#menuBtn").textContent.trim() === "close");
      const opened = await spots();
      expect(JSON.stringify(opened) === JSON.stringify(shut), `${width}: the bar moved when the menu opened`, { shut, opened });
      await page.locator("#menuBtn").click();
      await page.waitForFunction(() => document.querySelector("#menuBtn").textContent.trim() === "menu");
      const again = await spots();
      expect(JSON.stringify(again) === JSON.stringify(shut), `${width}: the bar moved when the menu closed`, { shut, again });
    } finally { await context.close(); }
  }
});

// Stillness: pressing anything that opens (the menu, a fold, a popover) moves nothing in its own bar but what it opens, and
// a press again puts everything back. Left, top and width are compared to a hundredth of a pixel; a box that only grows
// taller holds what opened. The same measure as neon1-harness chaos/still.mjs, here on the built site
check("browser", "still: on the landing, the Knowledge Center, a document, the blog and contact, opening and closing any control moves nothing beside it (390 and 1280px)", async () => {
  const boxes = (sel) => {
    const t = document.querySelector(sel);
    if (!t) return null;
    const panel = t.tagName === "SUMMARY" ? t.parentElement : t.getAttribute("aria-controls") ? document.getElementById(t.getAttribute("aria-controls")) : null;
    const root = t.closest("header, nav, [role=toolbar], [role=tablist]") || t.parentElement;
    const out = { "(self-top)": [Math.round((t.getBoundingClientRect().top + scrollY) * 100) / 100] };
    for (const e of [root, ...root.querySelectorAll("*")]) {
      if ((panel && (e === panel || panel.contains(e))) || (t.contains(e) && e !== t) || !e.getClientRects().length || e.closest("#pfStrip")) continue;
      const r = e.getBoundingClientRect(), bits = [];
      for (let x = e; x && x !== root; x = x.parentElement) bits.unshift(`${x.tagName.toLowerCase()}${x.id ? `#${x.id}` : ""}:${[...x.parentElement.children].indexOf(x)}`);
      out[bits.join(">") || "(bar)"] = [r.left + scrollX, r.top + scrollY, r.width].map((n) => Math.round(n * 100) / 100);
    }
    return out;
  };
  const moved = (a, b) => Object.keys(a).filter((k) => b[k] && a[k].some((n, i) => Math.abs(n - b[k][i]) > 0.01)).map((k) => `${k} ${a[k]} to ${b[k]}`);
  for (const width of [390, 1280]) for (const url of ["/", "/knowledge/", "/knowledge/engagement/pricing/", "/blog/", "/contact/"]) {
    const { page, context } = await open({ viewport: { width, height: 844 }, hasTouch: width < 600, isMobile: width < 600 }, url);
    try {
      await page.waitForLoadState("load");
      await page.waitForTimeout(800);
      const press = await page.evaluate(() => [...document.querySelectorAll("header button[aria-expanded], main button[aria-expanded], summary")].filter((e) => e.getClientRects().length && !e.disabled).slice(0, 10).map((e, i) => { e.dataset.still = String(i); return { sel: `[data-still="${i}"]`, label: (e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 40) }; }));
      for (const t of press) {
        const first = await page.evaluate(boxes, t.sel);
        if (!first) continue;
        await page.waitForTimeout(250);
        const shut = await page.evaluate(boxes, t.sel);
        if (!shut) continue;
        for (const k of Object.keys(shut)) if (!first[k] || first[k].some((n, i) => n !== shut[k][i])) delete shut[k];
        const state = () => page.locator(t.sel).evaluate((e) => (e.tagName === "SUMMARY" ? String(e.parentElement.open) : e.getAttribute("aria-expanded"))).catch(() => null);
        const was = await state();
        await page.locator(t.sel).evaluate((e) => e.click()).catch(() => {});
        await page.waitForTimeout(600);
        const opened = await page.evaluate(boxes, t.sel);
        if (!opened) continue;
        // A "show all" button under its own list goes down with the list: what opened is above it, so nothing is compared
        if (opened["(self-top)"][0] !== shut["(self-top)"]?.[0]) { await page.locator(t.sel).evaluate((e) => e.click()).catch(() => {}); continue; }
        expect(!moved(shut, opened).length, `${url} ${width}: "${t.label}" moved its neighbors when pressed`, moved(shut, opened).slice(0, 4));
        if ((await state()) !== was) await page.locator(t.sel).evaluate((e) => e.click()).catch(() => {});
        await page.waitForTimeout(600);
        const again = await page.evaluate(boxes, t.sel);
        if (again) expect(!moved(shut, again).length, `${url} ${width}: "${t.label}" did not put its neighbors back`, moved(shut, again).slice(0, 4));
      }
    } finally { await context.close(); }
  }
});

// Making the page behind the menu inert restyles all of it; done in the frame the menu starts to move, that was a visible stutter
// on phones. So the page behind turns inert only once the menu has finished moving, and the menu itself has no backdrop blur
for (const [style, mode] of [["sentinel", "light"], ["sentinel", "dark"], ["matrix", "light"], ["matrix", "dark"]]) {
  check("browser", `menu: on a phone the page behind turns inert after the menu moves, not as it starts (${style}, ${mode})`, async () => {
    const look = ([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); } catch {} };
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...PHONE });
    try {
      await page.evaluate(look, [style, mode]); await page.reload({ waitUntil: "load" }); await page.waitForTimeout(1200);
      const state = () => page.evaluate(() => ({ shown: !document.getElementById("menu").hidden, inert: !!document.querySelector(".top")?.inert, blur: getComputedStyle(document.getElementById("menu")).backdropFilter }));
      const atOpen = await page.evaluate(() => { document.getElementById("menuBtn").click(); return { shown: !document.getElementById("menu").hidden, inert: !!document.querySelector(".top")?.inert }; });
      expect(atOpen.shown && !atOpen.inert, "the page behind turned inert in the frame the menu opened", atOpen);
      await page.waitForTimeout(1000); // the panes' arrival takes up to .8s (--menu-open)
      const opened = await state();
      expect(opened.shown && opened.inert, "the page behind is not inert once the menu is open", opened);
      expect(!opened.blur || opened.blur === "none", "the menu blurs the page behind it, which costs every frame it moves", opened);
      const atClose = await page.evaluate(() => { document.getElementById("menuBtn").click(); return { inert: !!document.querySelector(".top")?.inert }; });
      expect(atClose.inert, "the page behind left inert in the frame the menu started to close", atClose);
      await page.waitForTimeout(800); // and their departure up to .45s (--menu-close)
      const closed = await state();
      expect(!closed.shown && !closed.inert, "the menu did not settle closed", closed);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

// Each check names the review finding it holds closed
check("browser", "AS-01: at 1024x600 the menu scrolls, so its last link can be reached and seen", async () => {
  const { page, context } = await open({ viewport: { width: 1024, height: 600 } });
  try {
    await page.locator("#menuBtn").click();
    const links = page.locator("#menu a");
    const last = links.nth((await links.count()) - 1);
    await last.focus();
    const box = await last.evaluate((a) => { const r = a.getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; });
    expect(box[0] >= 0 && box[1] <= box[2], "the last menu link is off screen when focused", box);
  } finally { await context.close(); }
});

for (const motion of ["reduce", "no-preference"]) {
  check("browser", `AS-02: menu -> contact puts focus in the contact section (motion ${motion})`, async () => {
    const { page, context } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: motion });
    try {
      await page.waitForTimeout(400);
      await page.locator("#menuBtn").click();
      await page.locator('#menu a[href="#contact"]').focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(1500);
      expect(await page.evaluate(() => !!document.activeElement.closest("#contact")), "focus is not in the contact section");
    } finally { await context.close(); }
  });
}

check("browser", "AS-02: widening past the menu's breakpoint leaves focus on something visible", async () => {
  const { page, context } = await open({ viewport: { width: 1024, height: 700 } });
  try {
    await page.locator("#menuBtn").click();
    await page.setViewportSize({ width: 1336, height: 700 });
    await page.waitForTimeout(200);
    const at = await page.evaluate(() => { const a = document.activeElement; return a !== document.body && a.offsetParent !== null; });
    expect(at, "focus fell to the page body or a hidden element");
  } finally { await context.close(); }
});

// The bar sits in the same place on every page
// The bar holds only the light/dark switch (the theme is chosen in Settings). Every box in the bar, measured on the home page and on pages of each kind, must match at the widths a desktop uses
const BAR_BOXES = () => {
  const bar = document.querySelector("header.n1-bar"), R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom].map((n) => Math.round(n * 10) / 10); };
  return { logo: R(bar.querySelector(".n1-logo")), links: [...bar.querySelectorAll("ul.links > li > a")].map(R), mode: R(bar.querySelector(".theme-sw")), menu: R(bar.querySelector("#menuBtn")) };
};

for (const [family, look] of [["sentinel", { "neon1.style": "sentinel" }], ["matrix", { "neon1.style": "matrix" }]]) {
  check("browser", `bar: the ${family} bar has the same boxes on the home page, the Knowledge Center, the blog, and a form page at 1280, 1366, 1440, 1536, and 1920px`, async () => {
    for (const width of [1280, 1366, 1440, 1536, 1920]) {
      const init = `try { for (const [k, v] of Object.entries(${JSON.stringify(look)})) localStorage.setItem(k, v); localStorage.setItem("neon1.mode", "light"); } catch {}`;
      const boxes = {};
      for (const url of ["/", "/knowledge/", "/blog/", "/report-bug/"]) {
        const { page, context } = await open({ viewport: { width, height: 800 }, init: new Function(init) }, url);
        try { await page.waitForLoadState("load"); boxes[url] = await page.evaluate(BAR_BOXES); } finally { await context.close(); }
      }
      for (const url of ["/", "/blog/", "/report-bug/"]) {
        const here = boxes[url], there = boxes["/knowledge/"];
        expect(JSON.stringify(here) === JSON.stringify(there), `the bar differs between ${url} and /knowledge/ at ${width}px`, [here, there]);
      }
    }
  });
}

check("browser", "bar: on a 320px phone the landing's menu button stays inside the screen, and the footer holds the settings button", async () => {
  for (const width of [320, 340, 360, 390]) {
    const { page, context } = await open({ viewport: { width, height: 700 }, hasTouch: true, isMobile: true }, "/");
    try {
      await page.waitForLoadState("load");
      const r = await page.evaluate(() => ({ menuRight: document.getElementById("menuBtn").getBoundingClientRect().right, overflow: document.documentElement.scrollWidth > innerWidth }));
      expect(r.menuRight <= width - 12 && !r.overflow, `the menu button reaches ${r.menuRight}px of ${width}`, r);
      expect(await page.locator(".legal [data-n1-settings-open]").count() === 1, "the footer lacks the settings button");
    } finally { await context.close(); }
  }
});

// The bar's boxes sit in the same places on the landing, the Knowledge Center, and the blog on a phone and at 900px, in both looks
for (const style of ["sentinel", "matrix"]) {
  check("browser", `bar: the logo, light/dark switch, and menu button sit in the same places on the landing, the Knowledge Center, and the blog at 390 and 900px (${style})`, async () => {
    for (const width of [390, 900]) {
      const spots = [];
      for (const url of ["/", "/knowledge/", "/blog/"]) {
        const { page, context } = await open({ viewport: { width, height: 800 }, hasTouch: width < 500, init: style === "matrix" ? MATRIX_STYLE : undefined }, url);
        try {
          await page.waitForLoadState("load");
          await page.waitForTimeout(500);
          spots.push(await page.evaluate(() => [".n1-logo", ".theme-sw", ".menu-btn"].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; })));
        } finally { await context.close(); }
      }
      expect(JSON.stringify(spots[0]) === JSON.stringify(spots[1]) && JSON.stringify(spots[0]) === JSON.stringify(spots[2]), `the bar differs between pages at ${width}px`, spots);
    }
  });
}

check("browser", "touch: the bar's switches and menu button, the case open and close buttons, and Neo's header buttons are 44px to hit on a phone", async () => {
  const { page, context } = await open({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  try {
    await page.waitForLoadState("load");
    // The tallest run of points inside a 60px column over the control that still land on it
    const reach = (sel) => page.evaluate((s) => {
      const e = document.querySelector(s), r = e.getBoundingClientRect(), x = r.left + r.width / 2;
      let lo = r.top, hi = r.bottom;
      for (let y = r.top; y > r.top - 30; y -= 1) { const h = document.elementFromPoint(x, y); if (h && (h === e || e.contains(h))) lo = y; else break; }
      for (let y = r.bottom; y < r.bottom + 30; y += 1) { const h = document.elementFromPoint(x, y); if (h && (h === e || e.contains(h))) hi = y; else break; }
      return Math.round(hi - lo);
    }, sel);
    for (const sel of ["header .theme-sw", "#menuBtn"]) expect((await reach(sel)) >= 43, `${sel} is under 44px to hit`, await reach(sel));
    await page.evaluate(() => window.scrollTo(0, innerHeight * 1.5)); await page.waitForTimeout(700);
    expect((await reach("header .theme-sw")) >= 43, "the light/dark switch is under 44px to hit", await reach("header .theme-sw"));
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500);
    await page.locator("#products").scrollIntoViewIfNeeded();
    await page.locator('[data-case="dermatology"]').evaluate((b) => b.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }));
    expect((await reach('[data-case="dermatology"]')) >= 43, "a case's open button is under 44px to hit");
    await page.locator('[data-case="dermatology"]').click(); await page.waitForTimeout(700);
    expect((await reach(".case-close")) >= 43, "the case close button is under 44px to hit");
    await page.keyboard.press("Escape"); await page.waitForTimeout(700);
    await page.locator(".n1chat-launch").click();
    await page.locator(".n1chat-tool").first().waitFor({ state: "visible" });
    expect((await reach(".n1chat-tool")) >= 43, "Neo's header buttons are under 44px to hit");
  } finally { await context.close(); }
});

// The menu's cards, in all four looks (Sentinel and Matrix, light and dark): every link is a 44px target a finger lands on, the cards sit one spacing
// step apart (8px, 16px between groups), no card or label leaves the screen or its card, each ends fully opaque, Matrix cards are off-black in both
// modes (never the light surface), and text and icons clear AA (4.5 and 3) over both ends of the card's gradient in rest, hover and focus
for (const [style, mode] of [["sentinel", "light"], ["sentinel", "dark"], ["matrix", "light"], ["matrix", "dark"]]) {
  check("browser", `menu: the cards are 44px targets on the spacing scale, opaque, and AA in rest, hover and focus (${style}, ${mode}, phone)`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...PHONE });
    try {
      await page.evaluate(([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); } catch {} }, [style, mode]);
      await page.reload({ waitUntil: "load" }); await page.waitForTimeout(1000);
      await page.evaluate(() => document.getElementById("menuBtn").click()); await page.waitForTimeout(1300);
      const m = await page.evaluate(() => {
        const R = (e) => e.getBoundingClientRect(), lis = [...document.querySelectorAll("#menu li")];
        const rects = lis.map(R), gaps = rects.slice(1).map((r, i) => Math.round((r.top - rects[i].bottom) * 100) / 100);
        const hit = lis.map((li) => { const a = li.querySelector("a"), r = R(a); return { h: r.height, w: r.width }; });
        const out = rects.filter((r) => r.left < -0.5 || r.right > innerWidth + 0.5).length;
        const labels = lis.every((li) => { const rg = document.createRange(); rg.selectNodeContents(li.querySelector("a")); const l = R(li); return [...rg.getClientRects()].every((q) => q.left >= l.left - 0.5 && q.right <= l.right + 0.5 && q.top >= l.top - 0.5 && q.bottom <= l.bottom + 0.5); });
        const rgb = (v) => { const t = document.createElement("i"); t.style.color = v; document.body.append(t); const c = getComputedStyle(t).color.match(/[\d.]+/g).slice(0, 3).map(Number); t.remove(); return c; };
        const L = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        const ratio = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const li0 = lis[0], top = rgb(getComputedStyle(li0).getPropertyValue("--card-top").trim()), bottom = rgb(getComputedStyle(li0).getPropertyValue("--card-bottom").trim());
        const worst = (fg) => Math.min(ratio(fg, top), ratio(fg, bottom));
        const rows = lis.map((li) => { const a = li.querySelector("a"), cs = getComputedStyle(a); const pr = li.querySelector(".pr"), ar = li.querySelector(".arr"), mp = li.querySelector(".mp"); const icon = (e) => e && getComputedStyle(e).display !== "none" ? worst(rgb(getComputedStyle(e).color)) * (1) : null; return { text: worst(rgb(cs.color)), pr: icon(pr), arr: icon(ar), mp: icon(mp) }; });
        return { gaps, hit, out, labels, minOpacity: Math.min(...lis.map((li) => +getComputedStyle(li).opacity)), top, bottom, rows, ratioLight: Math.max(L(top), L(bottom)) };
      });
      expect(m.hit.every((h) => h.h >= 44 && h.w >= 44), "a card is under 44px", m.hit.map((h) => [h.h, h.w]));
      expect(m.gaps.every((g) => g === 8 || g === 16), "the cards are not one spacing step (8px) or two (16px) apart", m.gaps);
      expect(m.out === 0, "a card leaves the screen sideways", m);
      expect(m.labels, "a label shows outside its card", m);
      expect(m.minOpacity === 1, "a card did not end fully opaque", m.minOpacity);
      // The rule between the groups: on the first card of each later group, as wide as the cards (the 1px borders included), 2px (--sp-0) thick, centered in the 16px gap, in the theme's accent
      const rule = await page.evaluate(() => [...document.querySelectorAll("#menu li.m-first, #menu li.m-split")].map((li) => {
        const cs = getComputedStyle(li, "::before"), r = li.getBoundingClientRect(), prev = li.previousElementSibling.getBoundingClientRect(), br = parseFloat(getComputedStyle(li).borderTopWidth);
        const top = parseFloat(cs.top), h = parseFloat(cs.height), w = parseFloat(cs.width);
        // The pseudo-element's box in page space: the padding box starts one border in
        const boxTop = r.top + br + top, boxLeft = r.left + br + parseFloat(cs.left);
        return { content: cs.content, pos: cs.position, h, w: Math.round(w * 100) / 100, cardW: Math.round(r.width * 100) / 100, leftEdge: Math.round((boxLeft - r.left) * 100) / 100, centerOffset: Math.round(((boxTop + h / 2) - (prev.bottom + r.top) / 2) * 100) / 100, bg: cs.backgroundColor };
      }));
      expect(rule.length === 3, "the menu does not have three group rules (sections, discover, cultivate, contact)", rule);
      expect(rule.every((x) => x.content !== "none" && x.pos === "absolute" && x.h === 2 && x.w === x.cardW && x.leftEdge === 0 && x.centerOffset === 0), "a group rule is not 2px, card-wide and centered in its gap", rule);
      if (style === "matrix") expect(m.ratioLight < 0.05, "a Matrix card over the rain is not off-black", { top: m.top, bottom: m.bottom });
      // Below the rain the menu follows the mode, as every theme's does
      if (style === "matrix") {
        await page.keyboard.press("Escape"); await page.waitForTimeout(700);
        await page.evaluate(() => document.getElementById("craft").scrollIntoView({ behavior: "instant" })); await page.waitForTimeout(300);
        await page.evaluate(() => document.getElementById("menuBtn").click()); await page.waitForTimeout(1300);
        const below = await page.evaluate(() => ({ rain: document.documentElement.hasAttribute("data-rain-screen"), surface: getComputedStyle(document.querySelector("#menu li")).getPropertyValue("--card-top").trim(), page: getComputedStyle(document.documentElement).getPropertyValue("--card-top").trim() }));
        expect(!below.rain && below.surface === below.page, "Matrix's menu away from the rain does not take the page's own side", below);
      }
      // Leaving the page takes the arrow at the end, in every theme; a part of this page takes nothing
      const arrows = await page.evaluate(() => [...document.querySelectorAll("#menu a")].map((a) => ({ to: a.getAttribute("href"), arrow: !!a.querySelector(".arr-go")?.getClientRects().length, drawn: a.querySelectorAll("svg, .arr").length })));
      expect(arrows.every((x) => (x.to[0] === "#" ? x.drawn === 0 : x.arrow)), "a menu link's arrow does not say where it goes", arrows);
      expect(m.rows.every((r) => r.text >= 4.5), "a label is under 4.5:1 at rest", m.rows.map((r) => r.text));
      expect(m.rows.every((r) => [r.pr, r.arr, r.mp].every((v) => v === null || v >= 3)), "an icon is under 3:1 at rest", m.rows);
      // Hover and keyboard focus each take a colour and a border; the colour holds AA over both ends of the gradient
      for (const how of ["hover", "focus"]) {
        const link = page.locator("#menu li a").nth(1);
        if (how === "hover") await link.hover(); else { await page.mouse.move(1, 1); await page.keyboard.press("Tab"); await link.focus(); }
        await page.waitForTimeout(250);
        const v = await page.evaluate(() => {
          const a = document.querySelectorAll("#menu li a")[1], li = a.parentElement, t = document.createElement("i"); const get = (c) => { t.style.color = c; document.body.append(t); const r = getComputedStyle(t).color.match(/[\d.]+/g).slice(0, 3).map(Number); t.remove(); return r; };
          const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }, L = (c) => 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]), ratio = (p, q) => { const x = L(p), y = L(q); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
          const fg = get(getComputedStyle(a).color), top = get(getComputedStyle(li).getPropertyValue("--card-top").trim()), bottom = get(getComputedStyle(li).getPropertyValue("--card-bottom").trim());
          return { r: Math.min(ratio(fg, top), ratio(fg, bottom)), border: getComputedStyle(li).borderTopColor };
        });
        expect(v.r >= 4.5, `a label is under 4.5:1 on ${how}`, v);
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

check("browser", "home: the page rests wherever a scroll leaves it, nothing waits hidden, and the section index follows and links (motion, wide)", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference" });
  try {
    await page.waitForLoadState("load");
    expect(!(await page.locator(".pi-rail").isVisible()), "the section index shows on the first screen");
    await page.mouse.move(640, 450);
    for (let i = 0; i < 18; i++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(20); }
    await polled(page, () => scrollY === 1080);
    await page.waitForTimeout(700);
    expect((await page.evaluate(() => scrollY)) === 1080, "the page moved on its own after a scroll");
    const hidden = await page.evaluate(() => [...document.querySelectorAll(".view h2, .view .reveal-on")].filter((e) => getComputedStyle(e).opacity !== "1").length);
    expect(!hidden, "something waits hidden for an entrance", hidden);
    await page.locator('.pi-rail a[href="#services"]').click();
    await polled(page, () => Math.abs(document.getElementById("services").getBoundingClientRect().top - document.querySelector(".n1-bar").getBoundingClientRect().height) < 3);
    await polled(page, () => document.querySelector('.pi-rail a[href="#services"]').getAttribute("aria-current") === "location");
    await page.goBack();
    await polled(page, () => Math.abs(scrollY - 1080) < 3);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// The sections bar stays on the top bar, at the frame's size, when Controls change under an open page; Neo leaves the share buttons
check("browser", "sections bar: docked on a phone it stays against the top bar as Controls change, and Neo tucks away over the share buttons", async () => {
  const { page, context, errors } = await open({ viewport: { width: 393, height: 750 }, hasTouch: true, isMobile: true });
  try {
    await page.goto(new URL("/blog/autonomous-engineering-for-the-people/", page.url()).href);
    await page.evaluate(() => scrollTo({ top: 2500, behavior: "instant" }));
    await page.locator(".kc-toc-fold.docked").waitFor();
    for (const k of [1, 0.5, 1.5, 0.7]) {
      await page.evaluate((v) => document.documentElement.style.setProperty("--ctl-user", String(v)), k);
      await page.waitForTimeout(400);
      const at = await page.evaluate(() => {
        const bar = document.querySelector(".n1-bar").getBoundingClientRect(), fold = document.querySelector(".kc-toc-fold").getBoundingClientRect();
        return { gap: fold.top - bar.bottom, height: fold.height };
      });
      expect(Math.abs(at.gap) < 0.5 && Math.abs(at.height - Math.max(28, 44 * k) - 2) <= 1.5, `the sections bar at Controls ${k * 100}`, at);
    }
    await page.evaluate(() => { const r = document.querySelector(".kc-share").getBoundingClientRect(); scrollBy({ top: r.top - innerHeight + 60, behavior: "instant" }); });
    await page.waitForTimeout(700);
    expect(await page.locator(".n1chat-launch.n1chat-tucked").count() === 1, "Neo stays over the share buttons");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});
