// scripts/behavior/privacy.cjs - Privacy choices, preferences, and a browser that stores nothing.

"use strict";
const { waitForRenderedPage } = require("../wait-for-page.cjs");
const { check, expect, open, polled, run } = require("./harness.cjs");

check("browser", "the shipped privacy module imports, migrates, and reconciles essential choices", async () => {
  run.consentEnabled = true;
  try {
    const legacy = await open({ init: () => {
      localStorage.setItem("neon1.privacy", "off");
      localStorage.setItem("neon1.privacy.keep", "sp.100");
      localStorage.setItem("neon1.privacy.skip", "return");
      localStorage.setItem("neon1.visitor", "legacy-return-id");
      localStorage.setItem("neon1.visitor.at", String(Date.now()));
      document.cookie = "n1_keep=on.200; Path=/; SameSite=Lax";
    } });
    try {
      // The module loads after the page does; on a busy machine that is later than any short fixed wait
      await polled(legacy.page, () => localStorage.getItem("neon1.privacy.return-migrated.v1") === "1").catch(() => {});
      const got = await legacy.page.evaluate(() => ({
        keep: localStorage.getItem("neon1.privacy.keep"),
        migration: localStorage.getItem("neon1.privacy.return-migrated.v1"),
        visitor: localStorage.getItem("neon1.visitor"),
        skip: localStorage.getItem("neon1.privacy.skip"),
        cookie: document.cookie,
      }));
      expect(!legacy.errors.length, "the shipped consent module raised a page error", legacy.errors);
      expect(got.keep === "on.200", "the newer cross-host essential choice did not win", got);
      expect(got.migration === "1" && got.visitor === null && got.skip.includes("return"), "the old return choice was not migrated", got);
      expect(!got.cookie.includes("neon1_privacy_return_migrated"), "the origin-scoped migration marker was written as a cookie", got.cookie);
    } finally { await legacy.context.close(); }

    const independent = await open({ init: () => {
      localStorage.setItem("neon1.privacy", "on");
      localStorage.setItem("neon1.privacy.keep", "sp.300");
      localStorage.setItem("neon1.privacy.skip", "");
      localStorage.setItem("neon1.privacy.return-migrated.v1", "1");
      localStorage.setItem("neon1.visitor", "current-return-id");
      document.cookie = "n1_keep=sp.300; Path=/; SameSite=Lax";
    } });
    try {
      await independent.page.evaluate(() => document.dispatchEvent(new CustomEvent("n1:settings-cookies")));
      await independent.page.locator("dialog[open] #ap-return").waitFor();
      const returns = independent.page.locator("#ap-return");
      expect(await returns.isEnabled(), "the returns switch was locked by essential choices");
      // Pressed on the drawn switch, as a visitor does: the input under it takes no press of its own
      await independent.page.locator("label.amplify-switch:has(#ap-return)").click();
      const got = await independent.page.evaluate(() => ({ skip: localStorage.getItem("neon1.privacy.skip"), visitor: localStorage.getItem("neon1.visitor") }));
      expect(got.skip.includes("return") && got.visitor === null, "turning off returns did not save the independent choice", got);
      expect(!independent.errors.length, "the shipped consent module raised a page error", independent.errors);
    } finally { await independent.context.close(); }
  } finally { run.consentEnabled = false; }
});

// Closing preferences leaves the visitor where they were, however soon after scrolling it was opened
check("browser", "preferences: closing by the X, a press outside, Escape, or Back keeps the page where it was, even opened right after a scroll", async () => {
  for (const way of ["x", "outside", "escape", "back"]) {
    const { page, context, errors } = await open({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
    try {
      await page.waitForLoadState("load");
      // A spot kept near the top, then straight to the foot and into preferences before the new spot is kept
      await page.touchscreen.tap(5, 400);
      await page.evaluate(() => scrollTo({ top: 40, behavior: "instant" }));
      await waitForRenderedPage(page);
      await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
      await page.waitForFunction(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 1);
      await page.locator("footer [data-n1-settings-open]").click();
      await page.waitForSelector("dialog.n1-settings.n1-shown[open]");
      const was = await page.evaluate(() => scrollY);
      expect(was > 1000, "the page is not at its foot", was);
      if (way === "x") await page.locator("dialog.n1-settings .n1-settings-x").click();
      else if (way === "outside") await page.mouse.click(4, 4);
      else if (way === "escape") await page.keyboard.press("Escape");
      else await page.evaluate(() => history.back());
      await page.waitForFunction(() => !document.querySelector("dialog[open]") && !history.state?.n1s);
      await waitForRenderedPage(page);
      const now = await page.evaluate(() => scrollY);
      expect(Math.abs(now - was) <= 2, `closing by ${way} moved the page`, { was, now });
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// The privacy banner takes its room without moving the page
for (const [label, viewport] of [["phone", { width: 393, height: 740 }], ["small phone", { width: 320, height: 568 }], ["sideways", { width: 844, height: 390 }]]) {
  check("browser", `privacy banner: a menu link stops at its section's top with the banner up, and closing it moves nothing (${label})`, async () => {
    run.consentEnabled = true;
    try {
      const { page, context, errors } = await open({ viewport, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
      try {
        const banner = page.locator(".amplify-banner");
        await banner.waitFor({ state: "visible" }); await waitForRenderedPage(page);
        const off = (id) => page.evaluate((id) => document.getElementById(id).getBoundingClientRect().top - document.querySelector(".n1-bar").getBoundingClientRect().bottom, id);
        for (const id of ["craft", "products"]) {
          await page.click("#menuBtn"); await waitForRenderedPage(page);
          await page.click(`#menu a[href="#${id}"]`); await waitForRenderedPage(page);
          expect(await banner.isVisible(), "the banner did not come back after the menu");
          expect(Math.abs(await off(id)) <= 2, `${id} did not stop under the bar`, await off(id));
        }
        const was = await off("products");
        await page.click(".amplify-banner [data-x]"); await waitForRenderedPage(page);
        expect(Math.abs(await off("products") - was) <= 2, "closing the banner moved the page", { was, now: await off("products") });
        expect(!errors.length, "page errors", errors);
      } finally { await context.close(); }
    } finally { run.consentEnabled = false; }
  });
}

check("browser", "privacy: with browser storage blocked the page loads cleanly and no notice asks for a choice it can't keep", async () => {
  run.consentEnabled = true;
  try {
    const init = () => { for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { configurable: true, get() { throw new DOMException("blocked", "SecurityError"); } }); };
    const { page, context, errors } = await open({ init, until: "load" });
    try {
      await waitForRenderedPage(page);
      expect(await page.locator(".amplify-banner").count() === 0, "a notice asked with nowhere to keep the answer");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  } finally { run.consentEnabled = false; }
});

check("browser", "privacy: opened from preferences it has an arrow back to them, as Back does, and the page stays put; opened by itself it has none", async () => {
  run.consentEnabled = true;
  try {
    const { page, context, errors } = await open({ viewport: { width: 393, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
    try {
      await page.locator(".amplify-banner [data-x]").click();
      await page.evaluate(() => scrollTo({ top: 1e6, behavior: "instant" })); await waitForRenderedPage(page);
      const was = await page.evaluate(() => scrollY);
      const state = () => page.evaluate(() => ({ preferences: document.querySelector("n1-settings").dialog.open, privacy: document.querySelector(".amplify-settings").open, y: scrollY }));
      await page.locator("[data-n1-settings-open]").last().click(); await waitForRenderedPage(page);
      for (const way of ["the arrow", "Back", "the arrow at once", "the arrow twice", "the arrow, history refused"]) {
        if (way === "the arrow, history refused") await page.evaluate(() => { history.pushState = () => { throw new Error("refused"); }; });
        await page.click("[data-n1-cookies]");
        if (way !== "the arrow at once") await waitForRenderedPage(page);
        const mid = await page.evaluate(() => { const c = (el) => { const r = el.getBoundingClientRect(); return (r.left + r.right) / 2; }; const links = [...document.querySelectorAll(".amplify-foot a")].map((a) => a.getBoundingClientRect()); return Math.abs((links[0].left + links.at(-1).right) / 2 - c(document.querySelector(".amplify-settings"))); });
        expect(mid <= 1, "the links are not in the middle", mid);
        if (way === "Back") await page.goBack();
        else if (way === "the arrow twice") await page.evaluate(() => { const back = document.querySelector(".amplify-back"); back.click(); back.click(); });
        else await page.locator(".amplify-back").click();
        if (way === "the arrow, history refused") await page.evaluate(() => { delete history.pushState; });
        await waitForRenderedPage(page);
        const now = await state();
        expect(now.preferences && !now.privacy && now.y === was, `${way} did not return to preferences`, now);
      }
      await page.click("[data-n1-cookies]"); await waitForRenderedPage(page);
      await page.keyboard.press("Escape"); await waitForRenderedPage(page);
      const shut = await state();
      expect(!shut.preferences && !shut.privacy && shut.y === was, "Escape did not close it all where the page was", shut);
      await page.evaluate(() => document.dispatchEvent(new CustomEvent("n1:settings-cookies"))); await waitForRenderedPage(page);
      expect(await page.locator(".amplify-settings").isVisible() && !(await page.locator(".amplify-back").isVisible()), "opened by itself, privacy offers a way back to preferences");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  } finally { run.consentEnabled = false; }
});

// A browser set to block all site storage: even naming localStorage throws there (or it is null, with cookies still working)
check("browser", "storage blocked: no error, no banner, and nothing sent; preferences and privacy open, say settings can't be saved, and a theme still applies", async () => {
  run.consentEnabled = true;
  try {
    for (const kind of ["everything", "storage only"]) {
      const init = (all) => {
        const get = () => { if (all) throw new DOMException("denied", "SecurityError"); return null; };
        for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { get, configurable: true });
        if (!all) return;
        Object.defineProperty(Document.prototype, "cookie", { get: () => "", set() {} });
        Object.defineProperty(Navigator.prototype, "cookieEnabled", { get: () => false });
      };
      const { page, context, errors } = await open({ viewport: { width: 393, height: 740 }, init, initArg: kind === "everything" }, "/contact/");
      try {
        const sent = [];
        page.on("request", (r) => { if (/\/amplify\/v1\/|\/auth\/keep/.test(r.url())) sent.push(r.url()); });
        for (const url of ["/knowledge/", "/"]) { await page.goto(run.origin + url); await waitForRenderedPage(page); await page.mouse.click(5, 400); }
        expect(await page.locator(".amplify-banner").count() === 0, `${kind}: the banner shows where a choice can't be kept`);
        await page.locator("[data-n1-settings-open]").last().click();
        const said = page.locator("dialog[open] .n1-unsaved");
        if (kind === "everything") expect(/can't be saved/.test(await said.textContent()), "preferences don't say they can't be saved");
        await page.locator("dialog[open] label:has(input[value=dark])").click();
        expect(await page.evaluate(() => document.documentElement.dataset.pairMode) === "dark", `${kind}: a mode picked with storage blocked doesn't apply`);
        await page.click("[data-n1-cookies]"); await waitForRenderedPage(page);
        const got = await page.evaluate(() => ({ note: document.querySelector(".amplify-settings[open] .n1-unsaved")?.textContent, on: [...document.querySelectorAll(".amplify-settings [data-part]")].filter((box) => box.checked || !box.disabled).length }));
        expect(/can't be saved/.test(got.note || "") && !got.on, `${kind}: privacy doesn't say it, or a part can be switched on`, got);
        await waitForRenderedPage(page);
        expect(!sent.length, `${kind}: something about the visit was sent`, sent);
        expect(!errors.length, `${kind}: page errors`, errors);
      } finally { await context.close(); }
    }
  } finally { run.consentEnabled = false; }
});
