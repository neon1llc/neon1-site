// scripts/behavior/blanks.cjs - A guide's blanks (js/blanks.js): what is typed prints whole and one press clears it, with
// a way back. Also a form's Yes and No, which shows the last one pressed however often it changes.

"use strict";
const { check, expect, hasPage, open } = require("./harness.cjs");

if (hasPage("knowledge/guides/own-your-accounts/")) {
  check("browser", "a guide's blank prints all that was typed, and Clear blanks can be undone", async () => {
    const { page, context, errors } = await open({}, "/knowledge/guides/own-your-accounts/");
    const typed = "Riverside Family Dental and Orthodontic Partnership, https://example.com/a/very/long/sign-in/address?practice=riverside";
    try {
      const blank = page.locator(".kc-text .kc-blank").first();
      await blank.fill(typed);
      const undo = page.getByRole("button", { name: "Undo" });
      expect(!(await undo.isVisible()), "Undo shows with nothing to undo");
      await page.emulateMedia({ media: "print" });
      const printed = await blank.evaluate((el) => ({ field: getComputedStyle(el).display, shown: el.nextElementSibling.innerText, cut: el.nextElementSibling.scrollWidth > el.closest("td").clientWidth + 1 }));
      expect(printed.field === "none" && printed.shown === typed && !printed.cut, "the printed page doesn't hold the words", printed);
      await page.emulateMedia({ media: "screen" });
      await page.getByRole("button", { name: "Clear blanks" }).click();
      expect((await blank.inputValue()) === "", "Clear blanks left the words");
      await undo.click();
      expect((await blank.inputValue()) === typed, "Undo didn't bring the words back");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

if (hasPage("knowledge/forms/publication-permission/")) {
  check("browser", "a Yes or No changed and changed back shows the last one pressed", async () => {
    const { page, context } = await open({}, "/knowledge/forms/publication-permission/");
    try {
      await page.locator(".kc-sheet[data-ready]").waitFor();
      const boxes = page.locator(".kc-editing input.check");
      for (const n of [0, 1, 0]) await boxes.nth(n).click();
      const state = await boxes.evaluateAll((all) => all.slice(0, 2).map((el) => [el.checked, el.classList.contains("on")]));
      expect(JSON.stringify(state) === "[[true,true],[false,false]]", "the ticks don't match the last press", state);
    } finally { await context.close(); }
  });
}
