// scripts/behavior/form-sheet.cjs - The form the checks write in, and how they reach its page.

"use strict";

// A form always opens whole and ready to write, whatever this browser holds from before; writing is never lost, and a
// page that can't load its editor says so (js/fill.js, js/sheet-fit.js)
const FORM = "/knowledge/forms/intake/", KEY = "neon1.fill.forms-intake";

// Sheet helpers: wait until it can be written on, count its words, and find the first answer
const ready = (page) => page.waitForSelector(".kc-sheet[data-ready] .kc-editing", { timeout: 15000 });

const words = (page) => page.evaluate(() => document.querySelector(".kc-sheet > .doc").innerText.replace(/\s+/g, " ").trim().length);

const first = (page) => page.locator(".kc-sheet .f-answer").first();

module.exports = { FORM, KEY, first, ready, words };
