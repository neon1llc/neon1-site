// scripts/behavior/history.cjs - Back, Forward, reload, and jumps return to the exact spot.

"use strict";
const { waitForRenderedPage } = require("../wait-for-page.cjs");
const { PHONE, check, expect, hasPage, open, realErrors, run, spot } = require("./harness.cjs");

// Every page remembers where each history entry was left (js/views.js on the home page, js/scroll-memory.js elsewhere). These
// walk the paths that lost a spot before: a section reached from the menu, a page opened at a #fragment (the browser's smooth jump
// to it beat the restored scroll), a phone whose toolbar shifts the layout as the next page starts, and reduced motion
const sameSpot = (a, b) => a.url === b.url && Math.abs(a.y - b.y) <= 3;

const jump = async (page, y) => { await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y); await waitForRenderedPage(page); };

// Leave through the bar's logo (a link to "/"), wait for the home page to show, then come Back
const leaveAndBack = async (page) => {
  await page.evaluate(() => document.querySelector('.n1-bar a[href="/"], header a[href="/"]').click());
  await page.waitForLoadState("load");
  await waitForRenderedPage(page);
  await page.goBack();
  await waitForRenderedPage(page);
};

const HAS_KC = hasPage("knowledge/");

for (const [label, options] of [
  ["motion, wide", { reducedMotion: "no-preference" }],
  ["motion, phone", { reducedMotion: "no-preference", ...PHONE }],
  ["reduced motion, wide", { reducedMotion: "reduce" }],
  ["reduced motion, phone", { reducedMotion: "reduce", ...PHONE }],
]) {
  const phone = !!options.isMobile;
  check("browser", `back: contact from the menu, scrolled, a link out, then Back returns to the same spot (${label})`, async () => {
    const { page, context, errors } = await open(options);
    try {
      await waitForRenderedPage(page);
      if (phone) { await page.locator("#menuBtn").click(); await waitForRenderedPage(page); await page.locator('.menu a[href="#contact"], .menu a[href="/#contact"]').first().click(); }
      else await page.locator('.links a[data-view="contact"]').click();
      await waitForRenderedPage(page);
      await page.evaluate(() => scrollBy(0, 130));
      await waitForRenderedPage(page);
      const link = page.locator('a[href^="/knowledge/engagement/services/"]').first();
      await link.evaluate((a) => a.scrollIntoView({ block: "center", behavior: "instant" }));
      await waitForRenderedPage(page);
      const box = await link.boundingBox(), before = await spot(page);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForURL(/\/knowledge\//);
      await page.waitForLoadState("load");
      await waitForRenderedPage(page);
      await page.goBack();
      await waitForRenderedPage(page);
      const after = await spot(page);
      expect(sameSpot(before, after), "Back did not return to the spot the page was left at", { before, after });
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });
}

// A browser that resets or restores the scroll after the page is shown (iOS WebKit from its cache, a toolbar settling) must not leave the
// home page on the first section while the address names another (some fire popstate on load, which must not stop the correction): the remembered view, else the linked #section, wins
for (const [label, options] of [["wide", {}], ["phone", PHONE]]) {
  check("browser", `back: Back puts the page on the spot saved when its link was pressed, whatever the browser did meanwhile (${label})`, async () => {
    // As iOS can: the entry's own state is corrupted as the page is left, then the scroll is reset after the page shows, with a stray popstate
    const reset = () => {
      addEventListener("pagehide", () => { try { history.replaceState({ pos: { v: "services", i: 0, dy: 0 } }, ""); } catch {} });
      addEventListener("pageshow", () => { if ((performance.getEntriesByType("navigation")[0] || {}).type === "back_forward") { setTimeout(() => dispatchEvent(new PopStateEvent("popstate", { state: null })), 50); for (const t of [400, 900]) setTimeout(() => scrollTo(0, 800), t); } });
    };
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options, init: reset });
    try {
      await waitForRenderedPage(page);
      if (options.isMobile) { await page.locator("#menuBtn").click(); await waitForRenderedPage(page); await page.locator('.menu a[href="#contact"], .menu a[href="/#contact"]').first().click(); }
      else await page.locator('.links a[data-view="contact"]').click();
      await waitForRenderedPage(page);
      await page.evaluate(() => scrollBy(0, 130));
      await waitForRenderedPage(page);
      const link = page.locator('a[href^="/knowledge/engagement/services/"]').first();
      await link.evaluate((a) => a.scrollIntoView({ block: "center", behavior: "instant" }));
      await waitForRenderedPage(page);
      const box = await link.boundingBox(), before = await spot(page);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForURL(/\/knowledge\//);
      await waitForRenderedPage(page);
      await page.goBack();
      await waitForRenderedPage(page);
      const after = await page.evaluate(() => { const c = document.getElementById("contact").getBoundingClientRect(); return { url: location.hash, inContact: c.top < innerHeight && c.bottom > 0, y: Math.round(scrollY) }; });
      expect(after.inContact, "the page rests away from the contact view", { before, after });
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });
}

for (const [label, options] of [["wide", {}], ["phone", PHONE]]) {
  if (!HAS_KC) break;
  check("browser", `back: a Knowledge Center page opened at a #fragment, scrolled, left, then Back returns to the scroll (${label})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options }, "/knowledge/engagement/services/#which-one-sounds-like-you");
    try {
      await waitForRenderedPage(page);
      await jump(page, 1100);
      const before = await spot(page);
      await leaveAndBack(page);
      const after = await spot(page);
      expect(sameSpot(before, after), "Back went to the #fragment instead of where the page was left", { before, after });
      await page.reload({ waitUntil: "load" });
      await waitForRenderedPage(page);
      expect(sameSpot(before, await spot(page)), "reload did not keep the spot", { before, now: await spot(page) });
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", `jump: a section chosen from On this page lands with its title under the bar (${label})`, async () => {
    // A document, and a form, whose headings sit in the printed sheet. From the top, where the bar is still in the page, and from
    // further down, where it is held under the site's bar. A phone browser's own bar pushes the site's down (the safe area), which only Chromium can stand in for
    const { page, context, errors } = await open({ reducedMotion: "reduce", ...options }, "/knowledge/landscape/where-else-to-get-help/");
    try {
      if (context.browser().browserType().name() === "chromium" && options.isMobile) {
        const cdp = await context.newCDPSession(page);
        await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 116, topMax: 116 } });
      }
      for (const url of ["/knowledge/landscape/where-else-to-get-help/", "/knowledge/forms/intake/"]) {
        await page.goto(new URL(url, page.url()).href);
        await waitForRenderedPage(page);
        for (const from of [0, 900]) {
          const got = await page.evaluate(async ({ from }) => {
            const settledScroll = () => new Promise((done) => {
              let previous, steady = 0;
              const check = () => {
                steady = scrollY === previous ? steady + 1 : 0;
                previous = scrollY;
                if (steady >= 3) done(); else requestAnimationFrame(check);
              };
              requestAnimationFrame(check);
            });
            scrollTo({ top: from, behavior: "instant" });
            await settledScroll();
            const bar = document.querySelector(".sec-bar"), fold = bar.querySelector("details");
            fold.open = true;
            const a = fold.querySelectorAll("a[href^='#']")[1];
            a.click();
            await settledScroll();
            const head = document.getElementById(decodeURIComponent(a.hash.slice(1)));
            // (a form's toolbar is held under the bar on a wide screen)
            const tools = document.querySelector(".kc-dock"), held = tools && getComputedStyle(tools).position === "sticky";
            const stuck = bar.classList.contains("is-stuck"), t = held && tools.getBoundingClientRect(), s = fold.querySelector("summary").getBoundingClientRect();
            const over = held && t.top <= s.bottom + 1 && t.bottom > s.bottom ? tools : stuck ? fold.querySelector("summary") : document.querySelector(".n1-bar");
            return { gap: Math.round(head.getBoundingClientRect().top - over.getBoundingClientRect().bottom), open: fold.open };
          }, { from });
          expect(got.gap >= 8 && got.gap <= 24 && !got.open, "the title did not land just under the bar", { url, from, ...got });
        }
      }
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", `back: On this page's jump is its own entry; Back and Forward move between the two spots (${label})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options }, "/knowledge/engagement/services/");
    try {
      await waitForRenderedPage(page);
      await jump(page, 700);
      const first = await spot(page);
      const sel = ".sec-bar-fold a[href^='#']";
      await page.evaluate(() => { document.querySelector(".sec-bar-fold").open = true; }); await waitForRenderedPage(page);
      await page.evaluate((sel) => document.querySelectorAll(sel)[2].click(), sel);
      await waitForRenderedPage(page);
      await page.evaluate(() => { document.querySelector(".sec-bar-fold").open = false; });
      await jump(page, (await spot(page)).y + 260);
      const second = await spot(page);
      expect(second.url !== first.url, "the jump did not start a history entry", { first, second });
      await leaveAndBack(page);
      expect(sameSpot(second, await spot(page)), "Back from the next page did not return to the jump's spot", { second, now: await spot(page) });
      await page.goBack();
      await waitForRenderedPage(page);
      expect(sameSpot(first, await spot(page)), "Back within the page did not return to the spot before the jump", { first, now: await spot(page) });
      await page.goForward();
      await waitForRenderedPage(page);
      expect(sameSpot(second, await spot(page)), "Forward did not return to the jump's spot", { second, now: await spot(page) });
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", `back: a blog post and the Knowledge Center index return to their scroll (${label})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options }, "/blog/why-neon1/");
    try {
      for (const [url, y] of [["/blog/why-neon1/", 900], ["/knowledge/", 1500]]) {
        await page.goto(run.origin + url, { waitUntil: "load" });
        await waitForRenderedPage(page);
        await jump(page, y);
        const before = await spot(page);
        await leaveAndBack(page);
        expect(sameSpot(before, await spot(page)), `Back did not return to the scroll on ${url}`, { before, now: await spot(page) });
      }
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });

  // Each entry keeps its own spot, so a walk several steps deep comes back right at every step, both ways, even when one
  // page is in the history twice at different spots. A new link opens at its top, and a new tab starts with nothing remembered
  check("browser", `back: a five-page walk with the same page twice, Back to the start and Forward to the end, each at its spot (${label})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options }, "/knowledge/");
    try {
      const walk = [["/knowledge/", 1200], ["/blog/why-neon1/", 700], ["/knowledge/", 400], ["/knowledge/engagement/services/", 1500], ["/blog/why-neon1/", 300]];
      const spots = [];
      for (const [at, [url, y]] of walk.entries()) {
        if (at) {
          // Followed as a reader would, through a link on the page, so the click saves the spot first
          await page.evaluate((url) => { const a = Object.assign(document.createElement("a"), { href: url }); document.body.append(a); a.click(); }, url);
          await page.waitForURL((u) => u.pathname === url);
          await page.waitForLoadState("load");
          await waitForRenderedPage(page);
          const top = await spot(page);
          expect(top.y === 0, `a new link to ${url} did not open at its top`, top);
        } else await waitForRenderedPage(page);
        await jump(page, y);
        spots.push(await spot(page));
      }
      for (let i = spots.length - 2; i >= 0; i--) {
        await page.goBack();
        await waitForRenderedPage(page);
        expect(sameSpot(spots[i], await spot(page)), `Back to step ${i + 1} missed its spot`, { want: spots[i], now: await spot(page) });
      }
      for (let i = 1; i < spots.length; i++) {
        await page.goForward();
        await waitForRenderedPage(page);
        expect(sameSpot(spots[i], await spot(page)), `Forward to step ${i + 1} missed its spot`, { want: spots[i], now: await spot(page) });
      }
      await page.reload({ waitUntil: "load" });
      await waitForRenderedPage(page);
      expect(sameSpot(spots[spots.length - 1], await spot(page)), "reload at the end of the walk missed its spot", { want: spots[spots.length - 1], now: await spot(page) });
      // A new tab shares nothing with this one
      const tab = await context.newPage();
      await tab.goto(run.origin + "/blog/why-neon1/", { waitUntil: "load" });
      await waitForRenderedPage(tab);
      expect((await spot(tab)).y === 0, "a new tab opened at a remembered spot", await spot(tab));
      await tab.close();
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });
}

// The home page's views keep their own spot per entry too: two visits to the home page in one walk return to their own views
for (const [label, options] of [["wide", {}], ["phone", PHONE]]) {
  if (!HAS_KC) break;
  check("browser", `back: the home page twice in one walk, Back returns each visit to its own view (${label})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options });
    try {
      const view = () => page.evaluate(() => { const v = [...document.querySelectorAll(".view")].find((e) => { const r = e.getBoundingClientRect(); return r.top <= innerHeight / 2 && r.bottom > innerHeight / 2; }); return { id: v && v.id, y: Math.round(scrollY) }; });
      const goView = async (id) => { await page.evaluate((id) => document.getElementById(id).scrollIntoView({ behavior: "instant" }), id); await page.mouse.wheel(0, 1); await waitForRenderedPage(page); };
      const follow = async (url) => { await page.evaluate((url) => { const a = Object.assign(document.createElement("a"), { href: url }); document.body.append(a); a.click(); }, url); await page.waitForURL((u) => u.pathname + u.hash === url || u.pathname === url); await page.waitForLoadState("load"); await waitForRenderedPage(page); };
      await waitForRenderedPage(page);
      await goView("craft");
      const first = await view();
      await follow("/knowledge/");
      await jump(page, 900);
      const kc = await spot(page);
      await follow("/");
      await goView("highlights");
      const second = await view();
      await follow("/blog/why-neon1/");
      await page.goBack(); await waitForRenderedPage(page);
      expect((await view()).id === second.id, "Back to the second home visit missed its view", { second, now: await view() });
      await page.goBack(); await waitForRenderedPage(page);
      expect(sameSpot(kc, await spot(page)), "Back to the Knowledge Center missed its spot", { kc, now: await spot(page) });
      await page.goBack(); await waitForRenderedPage(page);
      expect((await view()).id === first.id, "Back to the first home visit missed its view", { first, now: await view() });
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });
}
