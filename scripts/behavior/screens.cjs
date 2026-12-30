// scripts/behavior/screens.cjs - The landing's 1NEON screens: one row that snaps to a screen, dims the rest, and never ends.

"use strict";
const { check, expect, open, polled } = require("./harness.cjs");

// The landing's 1NEON screens: one row that snaps to a screen, dims the rest, and never ends
check("browser", "1NEON screens: five in a row, one at full strength, Next and Previous wrap past both ends, a dot goes straight to its screen, and each move is announced", async () => {
  const { page, context, errors } = await open();
  try {
    await page.evaluate(() => document.querySelectorAll(".built-feature")[1]?.remove());  // these checks drive 1NEON's row, the first
    await page.evaluate(() => document.querySelector(".shots").scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForTimeout(900);
    const state = () => page.evaluate(() => {
      const t = document.querySelector(".shots-track"), c = t.getBoundingClientRect(), mid = c.left + c.width / 2, all = [...t.children];
      const cur = all.findIndex((s) => s.classList.contains("is-current"));
      const off = all.map((s) => { const r = s.getBoundingClientRect(); return Math.round(r.left + r.width / 2 - mid); });
      return { n: all.length, cur, centered: Math.abs(off[cur]) < 3, left: off.filter((x) => x < -10).length, right: off.filter((x) => x > 10).length,
        dim: all.filter((s, i) => i !== cur && +getComputedStyle(s).opacity < 0.7).length, dot: [...document.querySelectorAll(".shots .shots-dot")].findIndex((d) => d.getAttribute("aria-current") === "true"),
        said: document.querySelector(".shots-status").textContent, wide: document.documentElement.scrollWidth > innerWidth };
    });
    const at = async (i, what) => { await polled(page, (k) => document.querySelectorAll(".shots-track > *")[k].classList.contains("is-current"), i); await page.waitForTimeout(900);
      const s = await state(); expect(s.cur === i && s.dot === i && s.centered && s.dim === 4 && s.left >= 1 && s.right >= 1 && !s.wide, what, s); return s; };
    const first = await at(0, "it does not start on the first screen, centered, with a neighbor on both sides");
    expect(first.n === 5 && first.said === "", "five screens, and nothing announced on load", first);
    await page.locator('[data-shots="-1"]').click();
    const last = await at(4, "Previous from the first screen did not reach the last");
    expect(/Files, 5 of 5/.test(last.said), "the move was not announced", last);
    await page.locator('[data-shots="1"]').click();
    await at(0, "Next from the last screen did not reach the first");
    await page.locator(".shots .shots-dot").nth(2).click();
    await at(2, "a dot did not go to its screen");
    await page.locator('[data-shots="1"]').click(); await page.locator('[data-shots="1"]').click();
    await at(4, "two quick presses did not move two screens");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// The screens move under a real finger and a trackpad, in both products' rows, and a swipe up or down still moves the page. The row takes
// the pointer itself, the gap between two screens included: iOS won't swipe a scroller that doesn't, which Chromium alone doesn't show
check("browser", "product screens: a sideways swipe or trackpad scroll moves the row, an upward swipe moves the page, and the row itself takes the pointer", async () => {
  for (const touch of [true, false]) {
    const { page, context, errors } = await open(touch ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {});
    try {
      await page.evaluate(() => { document.querySelector("#product-bright details").open = true; });
      for (const id of ["product-1neon", "product-bright"]) {
        const track = page.locator(`#${id} .shots-track`);
        await track.evaluate((t) => t.scrollIntoView({ block: "center", behavior: "instant" }));
        await page.waitForTimeout(900);
        expect(await track.evaluate((t) => getComputedStyle(t).pointerEvents !== "none"), `${id}: the row doesn't take the pointer`);
        const box = await page.locator(`#${id} .shot.is-current`).boundingBox(), x = box.x + box.width * 0.7, y = box.y + box.height / 2;
        const current = () => track.evaluate((t) => t.querySelector(".is-current").dataset.name);
        const first = await current(), top = await page.evaluate(() => scrollY);
        if (touch) {
          const cdp = await context.newCDPSession(page);
          const drag = async (dx, dy) => {
            await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
            for (let i = 1; i <= 12; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / 12, y: y + (dy * i) / 12 }] }); await page.waitForTimeout(16); }
            await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
            await page.waitForTimeout(1500);
          };
          await drag(-200, 0);
          expect(await current() !== first && Math.abs(await page.evaluate(() => scrollY) - top) < 3, `${id}: a sideways swipe didn't move the row alone`);
          await drag(0, -200);
          expect(await page.evaluate(() => scrollY) > top + 50, `${id}: an upward swipe on the screens didn't move the page`);
        } else {
          await page.mouse.move(x, y); await page.mouse.wheel(500, 0); await page.waitForTimeout(1500);
          expect(await current() !== first, `${id}: a sideways scroll didn't move the row`);
        }
      }
      // The row's glow room reaches over the words and rows around it: they stay on top
      const covered = await page.evaluate(() => [...document.querySelectorAll("#products .built-text a, #products .prod-name, #products .fold > summary")].filter((el) => {
        el.scrollIntoView({ block: "center", behavior: "instant" });
        const r = el.getClientRects()[0], hit = r && document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2);
        return !hit || !(el.contains(hit) || (el.tagName === "SUMMARY" && el.closest(".prod-row, .name-row")?.contains(hit)));
      }).map((el) => el.textContent.trim()));
      expect(!covered.length, "the screens' row takes presses meant for what's around it", covered);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// A whole screen with its dots and arrows fits under the bar at every size, a phone on its side included
check("browser", "1NEON screens: the row and its controls fit between the bar and the bottom of the screen at 844x390, 390x844, 915x412, 1024x768, and 1366x900, dots above and arrows below, centered with 8px between them", async () => {
  for (const [width, height] of [[844, 390], [390, 844], [915, 412], [1024, 768], [1366, 900]]) {
    const { page, context } = await open({ viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000 });
    try {
      await page.evaluate(() => document.querySelectorAll(".built-feature")[1]?.remove());  // these checks drive 1NEON's row, the first
      await page.evaluate(() => document.querySelector(".shots .shots-dots").scrollIntoView({ block: "start", behavior: "instant" }));
      await page.waitForTimeout(500);
      const m = await page.evaluate(() => {
        const R = (s) => document.querySelector(s).getBoundingClientRect();
        return { u: +getComputedStyle(document.documentElement).getPropertyValue("--u") || 1, block: R(".shots-nav").bottom - R(".shots .shots-dots").top, room: innerHeight - R(".n1-bar").bottom, dots: R(".shots .shots-dots").bottom, row: R(".shot.is-current img:not([hidden])").top, // the screen itself: the row's own box starts higher, for the glow's room
          arrows: R(".shots-nav").top, shot: R(".shot.is-current").bottom,
          gaps: [...document.querySelectorAll(".shots-nav > button")].map((b) => b.getBoundingClientRect()).map((b, i, all) => (i ? b.left - all[i - 1].right : null)).slice(1),
          off: (R(".shots-nav > :first-child").left + R(".shots-nav > :last-child").right) / 2 - (R(".shots .shots-dots").left + R(".shots .shots-dots").right) / 2 };
      });
      expect(m.gaps.length === 2 && m.gaps.every((g) => Math.abs(g - 8 * m.u) <= 0.5) && Math.abs(m.off) <= 0.5, `the arrows are not centered under the dots with 8px between them at ${width}x${height}`, m);
      expect(m.block <= m.room, `the row is taller than the room under the bar at ${width}x${height}`, m);
      expect(m.dots <= m.row + 1 && m.arrows >= m.shot - 1, `the dots are not above the row with the arrows below it at ${width}x${height}`, m);
    } finally { await context.close(); }
  }
});

// The large view: opens from the current screen, switches, zooms on a double press, and every way out puts things back
check("browser", "1NEON screens: a press on the current screen opens it across the page, arrows switch, a double press zooms and returns, and Esc, Back, the close button, and a single press all close it with focus returned", async () => {
  const { page, context, errors } = await open({ viewport: { width: 1366, height: 900 } });
  try {
    await page.evaluate(() => document.querySelectorAll(".built-feature")[1]?.remove());  // these checks drive 1NEON's row, the first
    await page.evaluate(() => document.querySelector(".shots").scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForTimeout(900);
    const state = () => page.evaluate(() => {
      const v = document.querySelector(".shots-view");
      if (!v || !v.open) return { open: false, current: document.querySelector(".shot.is-current").dataset.name, focus: document.activeElement.matches("[data-shots-open], .shots-track"), y: scrollY };
      const row = v.firstElementChild, slide = row.children[Math.round(row.scrollLeft / row.clientWidth)], r = slide.firstElementChild.getBoundingClientRect();
      return { open: true, name: v.querySelector(".sv-name").textContent, width: Math.round(r.width), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, zoom: slide.dataset.z || "1" };
    });
    const y = await page.evaluate(() => scrollY);
    await page.locator(".shot.is-current img:visible").click();
    await page.waitForTimeout(500);
    let s = await state();
    expect(s.open && s.name === "Home, 1 of 5" && s.inside && s.width > 720, "the large view did not open on Home, whole and larger than the row's screen", s);
    await page.mouse.wheel(0, 600);
    expect(Math.abs(await page.evaluate(() => scrollY) - y) < 2, "the page behind scrolled under the large view");
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(700);
    s = await state();
    expect(s.name === "A project, 2 of 5", "Right did not switch to the next screen", s);
    await page.mouse.click(683, 420); await page.mouse.click(683, 420);
    await page.waitForTimeout(400);
    const zoomed = await state();
    expect(zoomed.zoom === "2" && zoomed.width > s.width * 1.9, "a double press did not zoom to twice the size", zoomed);
    await page.mouse.click(683, 420);
    await page.waitForTimeout(500);
    expect((await state()).open, "a single press closed a zoomed screen");
    await page.mouse.click(683, 420); await page.mouse.click(683, 420);
    await page.waitForTimeout(400);
    expect((await state()).zoom === "1", "a second double press did not return to fit");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    s = await state();
    expect(!s.open && s.current === "A project" && s.focus, "Esc did not close with the row on the screen last seen and focus returned", s);
    await page.locator("[data-shots-open]").click();
    await page.waitForTimeout(400);
    await page.goBack();
    await page.waitForTimeout(500);
    expect(!(await state()).open && new URL(page.url()).pathname === "/", "Back did not close the large view and stay on the page");
    await page.locator(".shots-track").focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    expect((await state()).open, "Enter on the row did not open the large view");
    await page.locator(".sv-close").click();
    await page.waitForTimeout(400);
    expect(!(await state()).open, "the close button did not close it");
    await page.locator("[data-shots-open]").click();
    await page.waitForTimeout(400);
    await page.mouse.click(683, 450);
    await page.waitForTimeout(700);
    expect(!(await state()).open, "a single press on the screen did not close it");
    expect(!errors.length, "the page logged errors", errors);
  } finally { await context.close(); }
});
