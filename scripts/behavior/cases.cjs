// scripts/behavior/cases.cjs - A case study owns the screen while open, and a link lands on its exact card.

"use strict";
const { waitForRenderedPage } = require("../wait-for-page.cjs");
const { check, expect, open, polled, realErrors, run, seen } = require("./harness.cjs");

// A case study owns the screen while open
// Where focus is, whether it sits inside the panel, and whether the page behind is inert
const caseState = (page) => page.evaluate(() => {
  const a = document.activeElement, panel = document.querySelector(".case-panel");
  return {
    open: !document.getElementById("caseLayer").hidden,
    locked: document.body.classList.contains("case-open") || document.documentElement.classList.contains("case-lock"),
    inPanel: panel.contains(a), onPanel: a === panel,
    focused: a.dataset.case || a.className || a.tagName,
    inert: ["header", ".awake", ".top", ".rainctl"].map((s) => document.querySelector(s).inert),
    last: a === [...panel.querySelectorAll("a[href], button")].pop(),
  };
});

check("browser", "case: Shift+Tab from the panel, full Tab cycle, Escape, and focus back on the opener", async () => {
  const { page, context, errors } = await open();
  try {
    await page.locator("[data-case=accounting]").focus();
    await page.keyboard.press("Enter");
    let s = await caseState(page);
    expect(s.open && s.onPanel, "focus did not move to the open panel", s);
    expect(s.inert[1] && s.inert[3] && !s.inert[0] && !s.inert[2], "the page behind the panel is not inert, or the top bar is", s.inert);
    await page.keyboard.press("Shift+Tab");
    s = await caseState(page);
    expect(s.inPanel && s.last, "Shift+Tab from the panel left it or missed its last control", s);
    const count = await page.locator(".case-panel").evaluate((p) => p.querySelectorAll("a[href], button").length);
    for (let i = 0; i < count + 2; i++) {
      await page.keyboard.press(i % 3 === 2 ? "Shift+Tab" : "Tab");
      s = await caseState(page);
      expect(s.inPanel, `Tab ${i + 1} left the panel`, s);
    }
    await page.keyboard.press("Escape");
    s = await caseState(page);
    expect(!s.open && !s.locked && s.focused === "accounting", "Escape did not close and return focus to the opener", s);
    expect(!s.inert[0] && !s.inert[1], "the page stayed inert after closing", s.inert);
    await page.keyboard.press("Escape");
    expect(!(await caseState(page)).open, "a second Escape reopened or broke the panel");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// A link inside a service card goes where it points with the card closed, to this page's contact or to another page, and
// Back from that page doesn't find the card still open
for (const [label, options] of [["wide", {}], ["phone", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
  check("browser", `case: a link inside a service card closes the card on the way (${label})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options }, "/#services");
    try {
      await waitForRenderedPage(page);
      // "Start wherever you are" stands above the cards, so on a phone they start below the screen. A key press says someone is here:
      // until then js/land.js keeps the page on #services
      await page.keyboard.press("Shift");
      await page.locator("[data-case=service-workflow]").evaluate((b) => b.scrollIntoView({ block: "center", behavior: "instant" }));
      await waitForRenderedPage(page);
      // On a phone's wheel a card off to the side comes to the front on the first tap and opens on the next
      const tapOpen = async () => { if (label === "phone") { const spot = await page.evaluate(seen, "#service-workflow"); await page.mouse.click(spot.x, spot.y); } else await page.locator("[data-case=service-workflow]").click(); await waitForRenderedPage(page); if (!(await caseState(page)).open) { await page.locator("[data-case=service-workflow]").click(); await waitForRenderedPage(page); } };
      await tapOpen();
      expect((await caseState(page)).open, "the service card did not open");
      await page.locator('.case-panel a[href="/#contact"]').click();
      await waitForRenderedPage(page);
      const s = await caseState(page), inContact = await page.evaluate(() => { const c = document.getElementById("contact").getBoundingClientRect(); return c.top < innerHeight && c.bottom > 0; });
      expect(!s.open && !s.locked && inContact, "the card stayed over the page, or the page didn't reach contact", { s, inContact });
      await page.locator("[data-case=service-workflow]").evaluate((b) => b.scrollIntoView({ block: "center", behavior: "instant" }));
      await waitForRenderedPage(page);
      await tapOpen();
      await page.locator('.case-panel a[href^="/knowledge/"]').first().click();
      await page.waitForURL(/\/knowledge\//);
      await waitForRenderedPage(page);
      await page.goBack();
      await waitForRenderedPage(page);
      const back = await caseState(page);
      expect(!back.open && !back.locked, "Back found the card still open", back);
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });
}

check("browser", "case: on a phone, the menu button closes an open case study and then opens the menu", async () => {
  const { page, context } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await page.locator("[data-case=migration]").click();
    const box = await page.locator("#menuBtn").boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await waitForRenderedPage(page);
    const menuHidden = await page.locator("#menu").evaluate((m) => m.hidden);
    const s = await caseState(page);
    expect(!menuHidden && !s.open && !s.locked, "the menu button did not close the case study and open the menu", { menuHidden, s });
    await page.locator("#menuBtn").click();
    await waitForRenderedPage(page);
    await page.locator("[data-case=migration]").click();
    expect((await caseState(page)).open, "a case study no longer opens after the menu closed");
  } finally { await context.close(); }
});

// The browser answers a step back a moment later, so a second press before then once stepped back twice, off the site
check("browser", "back: a second press before the browser answers never leaves the page (case panel, contact form)", async () => {
  const { page, context } = await open({ reducedMotion: "reduce" });
  const stays = async (why) => { await waitForRenderedPage(page); expect(page.url().startsWith("http") && await page.locator("#caseLayer").count() === 1, `${why}: left the page for ${page.url()}`); };
  try {
    await page.locator("[data-case=dermatology]").click();
    await page.evaluate(() => { for (let i = 0; i < 2; i++) document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await stays("Escape twice");
    expect(!(await caseState(page)).open, "the panel stayed open");
    await page.evaluate(() => { const s = document.querySelector("#cfold > summary"); s.click(); s.click(); s.click(); });
    await stays("the contact form's title pressed three times");
  } finally { await context.close(); }
});

check("browser", "case: closing settles after repeated input, cancelled animations, and a motion change", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference" });
  try {
    const settled = async (why) => {
      await waitForRenderedPage(page);
      const s = await caseState(page);
      expect(!s.open && !s.locked && s.focused === "dermatology" && !s.inert[1], `${why}: the panel did not settle closed`, s);
    };
    const btn = page.locator("[data-case=dermatology]");
    await btn.click(); await waitForRenderedPage(page);
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
    await settled("double Escape");
    await btn.click(); await waitForRenderedPage(page);
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.getAnimations().forEach((a) => a.cancel()));
    await settled("cancelled close animation");
    await btn.click(); await waitForRenderedPage(page);
    await page.keyboard.press("Escape");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await settled("reduced motion turned on mid-close");
    await btn.click();
    expect((await caseState(page)).open, "the panel did not reopen after the interrupted closes");
    await page.keyboard.press("Escape");
    expect(!(await caseState(page)).open, "with reduced motion now on, Escape should close at once");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// Case links land on their exact card, with its panel open
// A link to a single card, from anywhere on the page, must land on that card and open it. The test puts the links in
// the contact view, the farthest view from the cards

// Resolves once the card is in view vertically and inside the row sideways, marked, named in the URL, and its panel is open over it
// with focus inside (a #case-... link or address opens the case study, and the card is where closing it leaves the visitor)
const landed = (page, id) => polled(page, (id) => {
  const card = document.getElementById("case-" + id), rail = document.getElementById("cases");
  const c = card.getBoundingClientRect(), r = rail.getBoundingClientRect();
  const panel = document.querySelector(".case-panel");
  return c.top >= 0 && c.top < innerHeight && c.left >= r.left - 2 && c.right <= r.right + 2 &&
    !document.getElementById("caseLayer").hidden && panel.contains(document.activeElement) &&
    document.getElementById("casePanelTitle").textContent === card.querySelector("h3").textContent &&
    location.hash === "#case-" + id && card.classList.contains("is-target");
}, id).then(() => true, () => false);

// The cards a link is tried on, and a link to one placed in the contact view
const CARDS = ["dermatology", "accounting", "migration", "business"];

const caseLink = (page, id) => page.evaluate((id) => {
  const a = Object.assign(document.createElement("a"), { href: "#case-" + id, textContent: "case " + id, className: "test-case-link" });
  // In the middle of the view, clear of the fixed bar, so clicking it needs no scroll
  document.querySelector("#contact .fit div:last-child dd").append(" ", a);
}, id);

for (const [label, options] of [
  ["reduced motion, wide", { reducedMotion: "reduce" }],
  ["motion, phone", { reducedMotion: "no-preference", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
]) {
  check("browser", `case links: a link from the contact view lands on its card (${label})`, async () => {
    const { page, context, errors } = await open(options);
    try {
      for (const id of CARDS) {
        await page.goto(run.origin + "/#contact", { waitUntil: "domcontentloaded" });
        await waitForRenderedPage(page);
        await caseLink(page, id);
        await page.locator(`a.test-case-link[href="#case-${id}"]`).click();
        expect(await landed(page, id), `the link did not land on case-${id}`, await page.evaluate(() => [location.hash, document.activeElement.outerHTML.slice(0, 80)]));
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

for (const motion of ["reduce", "no-preference"]) {
  check("browser", `case links: opening /#case-migration, then Back and Forward (${motion === "reduce" ? "reduced motion" : "motion"})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: motion }, "/#case-migration");
    try {
      expect(await landed(page, "migration"), "opening /#case-migration did not land on the card");
      await page.goto(run.origin + "/#contact", { waitUntil: "domcontentloaded" });
      await waitForRenderedPage(page);
      // The visitor goes to contact from the bar, so the page rests at the top of that view
      await page.locator('.links a[data-view="contact"]').click();
      // At rest means the same place twice, a moment apart, near the top of the screen
      await page.waitForFunction(() => new Promise((ok) => {
        let previous, steady = 0;
        const check = () => {
          const top = document.getElementById("contact").getBoundingClientRect().top;
          steady = top === previous && top >= -2 && top <= 160 ? steady + 1 : 0;
          previous = top;
          if (steady >= 2) ok(true);
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      }), undefined, { timeout: 5000 });
      await caseLink(page, "migration");
      const link = page.locator('a.test-case-link[href="#case-migration"]');
      const at = await link.evaluate((a) => a.getBoundingClientRect().top + scrollY);
      // Forced, so the test does not scroll the page before the press: a scroll of its own can leave the page between two views, which the
      // detent never lets Back return to
      await link.click({ force: true });
      expect(await landed(page, "migration"), "the link did not land on case-migration");
      await page.goBack();
      const back = await polled(page, (at) => location.hash !== "#case-migration" && Math.abs(scrollY + innerHeight / 2 - at) < innerHeight / 2, at).then(() => true, () => false);
      expect(back, "Back did not return to the form", { at, now: await page.evaluate(() => [location.hash, scrollY, innerHeight]) });
      await page.goForward();
      expect(await landed(page, "migration"), "Forward did not return to case-migration");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

check("browser", "RC-C1: a service panel's contact link closes the panel and lands on contact", async () => {
  const { page, context } = await open();
  try {
    await page.locator('#service-security [data-case]').click();
    await page.waitForSelector("#caseLayer:not([hidden])");
    const link = page.locator('.case-panel a[href$="#contact"]');
    expect(await link.count(), "the case has no in-page contact link");
    expect(!(await page.locator('.case-panel a[href$=".md"]').count()), "the case still links a Markdown source");
    await link.first().focus();
    await page.keyboard.press("Enter");
    await waitForRenderedPage(page); // the panel closes, then the page springs to contact
    const st = await page.evaluate(() => ({ hidden: document.getElementById("caseLayer").hidden, open: document.body.classList.contains("case-open"), inContact: !!document.activeElement.closest("#contact") }));
    expect(st.hidden && !st.open && st.inContact, "the case stayed open or focus missed contact", st);
  } finally { await context.close(); }
});

// An open panel is a history entry; #case-... opens it
check("browser", "case: opening a panel adds a history entry, Back closes it and Forward reopens it, and the close button steps back out", async () => {
  for (const reducedMotion of ["reduce", "no-preference"]) {
    const { page, context, errors } = await open({ reducedMotion });
    try {
      await page.waitForLoadState("load");
      const state = () => page.evaluate(() => ({ open: !document.getElementById("caseLayer").hidden, url: location.pathname + location.hash, length: history.length }));
      const before = await state();
      await page.locator('[data-case="dermatology"]').evaluate((b) => b.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }));
      await page.locator('[data-case="dermatology"]').click();
      await waitForRenderedPage(page);
      let s = await state();
      expect(s.open && s.url === "/#case-dermatology" && s.length === before.length + 1, "opening did not add an entry for the case", [before, s]);
      await page.goBack(); await waitForRenderedPage(page);
      s = await state();
      expect(!s.open && s.url === "/", "Back did not close the panel and stay on the page", s);
      await page.goForward(); await waitForRenderedPage(page);
      expect((await state()).open, "Forward did not reopen the panel");
      await page.locator(".case-close").click(); await waitForRenderedPage(page);
      s = await state();
      expect(!s.open && s.url === "/" && s.length === before.length + 1, "the close button did not step back out of the entry it added", s);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

check("browser", "case: an address or link naming #case-... opens that panel with focus in it, and Esc closes it in place without leaving the page", async () => {
  for (const reducedMotion of ["reduce", "no-preference"]) {
    const { page, context, errors } = await open({ reducedMotion }, "/#case-dermatology");
    try {
      await page.waitForLoadState("load"); await waitForRenderedPage(page);
      let s = await caseState(page);
      expect(s.open && s.onPanel, "the address did not open the case with focus on the panel", s);
      expect(/patient intake portal/i.test(await page.locator("#casePanelTitle").innerText()), "the wrong case opened");
      const length = await page.evaluate(() => history.length);
      await page.keyboard.press("Escape"); await waitForRenderedPage(page);
      s = await caseState(page);
      expect(!s.open && (await page.evaluate(() => location.pathname + location.hash)) === "/" && (await page.evaluate(() => history.length)) === length, "Esc did not close in place", s);
      expect(s.focused === "dermatology", "focus did not return to the case open button", s);
      // A link in the page's own words opens the same way
      await caseLink(page, "migration"); await page.evaluate(() => document.querySelector('a.test-case-link[href="#case-migration"]').click()); await waitForRenderedPage(page); // the page reaches the client work first, then the card opens
      s = await caseState(page);
      expect(s.open && (await page.evaluate(() => location.hash)) === "#case-migration", "a case link did not open its panel");
      await page.goBack(); await waitForRenderedPage(page);
      expect(!(await caseState(page)).open, "Back from a case link left the panel open");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});
