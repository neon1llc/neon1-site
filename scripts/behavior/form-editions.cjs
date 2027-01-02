// scripts/behavior/form-editions.cjs - A draft and the edition of the form it was written on.

"use strict";
const { check, expect, hasPage, open, polled } = require("./harness.cjs");
const { FORM, KEY, first, ready } = require("./form-sheet.cjs");

if (hasPage("knowledge/forms/intake/")) {
  check("browser", "changed wording from an earlier edition prints under that edition, and moves to this one only when asked", async () => {
    const { page, context, errors } = await open({}, FORM);
    const OLD = "Edition 0.1 · January 2026";
    const draft = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const foot = () => page.locator(".kc-sheet .sheet-foot-n > span:first-child").first().textContent();
    const line = () => page.locator(".kc-viewing").allInnerTexts();
    const heading = () => page.locator(".kc-editing h2").first().innerText();
    // Puts the draft back as one of an earlier edition, and opens the page again
    const earlier = async (change) => {
      await page.evaluate(([k, c]) => { const d = { ...JSON.parse(localStorage.getItem(k)), rev: 1, ...c }; if (c.edition === null) delete d.edition; localStorage.setItem(k, JSON.stringify(d)); }, [KEY, change]);
      await page.reload();
      await ready(page);
    };
    try {
      await ready(page);
      const now = await foot(), was = await heading(), newer = now.match(/Edition (\S+)/)?.[1];
      await first(page).click();
      await page.keyboard.type("Dana Kim");
      await page.locator(".kc-editing h2").first().click();
      await page.keyboard.press("End");
      await page.keyboard.type(" (ours)");
      await polled(page, ([k, edition]) => {
        const d = JSON.parse(localStorage.getItem(k));
        return d?.edition === edition && d.own && document.querySelector(".kc-editing h2")?.textContent.includes("(ours)");
      }, [KEY, now]);
      expect((await draft()).edition === now && (await draft()).own, "the draft does not keep the edition it was made from", [(await draft()).edition, (await draft()).own]);
      // A draft saved before editions were kept: no edition at the foot, rather than this one's
      await earlier({ edition: null });
      expect(await foot() === "" && (await line()).join().startsWith("You started this on an earlier edition."), "a draft of unknown edition names one", [await foot(), await line()]);
      await earlier({ edition: OLD });
      expect(await foot() === OLD && (await line()).join().startsWith(`You started this on edition 0.1. This page is now edition ${newer}.`), "the earlier edition is not named", [await foot(), await line()]);
      await page.emulateMedia({ media: "print" });
      await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
      expect(await foot() === OLD, "it prints under another edition", await foot());
      await page.evaluate(() => dispatchEvent(new Event("afterprint")));
      await page.emulateMedia({ media: null });
      // Writing on keeps it the earlier edition's
      await first(page).click();
      await page.keyboard.type(" Jr");
      await polled(page, () => document.querySelector(".kc-editing h2")?.textContent.includes(" Jr"));
      expect((await draft()).edition === OLD && (await draft()).rev === 1, "writing on it renamed its edition", [(await draft()).edition, (await draft()).rev]);
      const before = JSON.stringify(await draft());
      await page.getByRole("button", { name: `Use edition ${newer}` }).press("Enter");
      await polled(page, ([edition, heading]) => document.querySelector(".sheet-foot-n > span:first-child")?.textContent === edition && document.querySelector(".kc-editing h2")?.textContent === heading && !document.querySelector(".kc-viewing")?.textContent, [now, was]);
      expect(await foot() === now && await heading() === was && !(await line()).length, "the page did not move to this edition", [await foot(), await heading(), await line()]);
      expect((await first(page).innerText()).includes("Dana Kim"), "the answer was not kept");
      expect((await draft()).edition === now && !(await draft()).own, "the moved draft is not this edition's", [(await draft()).edition, (await draft()).own]);
      // Focus is on Undo, which brings back the draft as it was
      await page.keyboard.press("Enter");
      await polled(page, ([k, state]) => JSON.stringify(JSON.parse(localStorage.getItem(k))) === state && document.querySelector(".sheet-foot-n > span:first-child")?.textContent === "Edition 0.1 · January 2026", [KEY, before]);
      expect(JSON.stringify(await draft()) === before && await foot() === OLD && (await heading()).includes("(ours)"), "Undo did not bring the draft back", [await foot(), await heading()]);
      // Wording left alone: this edition's text with the answers, as before
      await earlier({ edition: OLD, own: false });
      expect(await foot() === now && !(await line()).length && await heading() === was, "unchanged wording should move by itself", [await foot(), await line()]);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

