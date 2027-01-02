// scripts/behavior/typing.cjs - A phone's field, its keyboard, and the bar: the bar is away only while the keyboard is up, and going to the top wins.

"use strict";
const { PHONE, check, expect, open } = require("./harness.cjs");

const MSG = '#cform textarea[name="today"]';
const state = (page) => page.evaluate((msg) => ({ y: Math.round(scrollY), in: document.activeElement === document.querySelector(msg) ? "message" : document.activeElement.id || document.activeElement.tagName, away: document.documentElement.classList.contains("n1-typing"), words: document.querySelector(msg).value }), MSG);
// A headless browser has no keyboard: the window shrunk under a focused field is what one does to the visible height
const keyboard = async (page, up) => { await page.setViewportSize({ width: PHONE.viewport.width, height: up ? 420 : PHONE.viewport.height }); await page.waitForTimeout(700); };
const toTop = async (page) => { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(900); };
// Enter on the landing's line, and the wait for the form to take the words
const enter = async (page) => { await page.fill("#pitchAskIn", "synthetic words"); await page.press("#pitchAskIn", "Enter"); };
// Landed: the words are in the message, it is on screen, and the page has stood still
const landed = async (page) => {
  await page.waitForFunction((msg) => { const r = document.querySelector(msg).getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; }, MSG, { polling: 100, timeout: 10000 });
  await page.waitForTimeout(2000);
};

async function phone(fn, options = {}) {
  const { page, context, errors } = await open({ ...PHONE, ...options });
  try { await page.waitForLoadState("load"); await page.waitForTimeout(500); await fn(page); expect(!errors.length, "the page threw", errors); }
  finally { await context.close(); }
}

check("browser", "typing: Return on a phone closes the keyboard and shows the words in the form", () => phone(async (page) => {
  await page.focus("#pitchAskIn");
  await keyboard(page, true);
  await enter(page);
  await keyboard(page, false);
  await landed(page);
  const s = await state(page);
  expect(s.in !== "message" && s.in !== "pitchAskIn" && !s.away && s.words === "synthetic words", "a field kept the keyboard, or the bar stayed away", s);
}));

check("browser", "typing: Return with a mouse and keyboard puts the cursor in the message", async () => {
  const { page, context } = await open();
  try { await page.waitForLoadState("load"); await enter(page); await page.waitForFunction((msg) => document.activeElement === document.querySelector(msg), MSG, { polling: 100, timeout: 10000 }); }
  finally { await context.close(); }
});

check("browser", "typing: a field focused with no keyboard keeps the bar, and the top lets it go", () => phone(async (page) => {
  await enter(page);
  await landed(page);
  await page.evaluate((msg) => document.querySelector(msg).focus({ preventScroll: true }), MSG);
  await page.waitForTimeout(700);
  let s = await state(page);
  expect(!s.away && s.in === "message" && s.y > 400, "the bar is away with no keyboard", s);
  await toTop(page);
  s = await state(page);
  expect(s.y === 0 && s.in !== "message" && !s.away && s.words === "synthetic words", "the top did not let the field go", s);
}));

check("browser", "typing: going to the top with the keyboard up closes it, stays there, and brings the bar back", () => phone(async (page) => {
  await enter(page);
  await landed(page);
  await page.focus(MSG);
  await keyboard(page, true);
  let s = await state(page);
  expect(s.away && s.in === "message", "the bar did not make way for the keyboard", s);
  await page.evaluate(() => scrollBy(0, -60));
  await page.waitForTimeout(300);
  expect((await state(page)).in === "message", "a small scroll dropped the keyboard", await state(page));
  await toTop(page);
  await keyboard(page, false);
  s = await state(page);
  expect(s.y === 0 && s.in !== "message" && !s.away, "the page was pulled back, or the bar stayed away", s);
}));

check("browser", "typing: going to the top before the form has the words stays at the top", () => phone(async (page) => {
  await enter(page);
  await page.waitForFunction(() => Math.abs(document.getElementById("contact").getBoundingClientRect().top) < 140, null, { polling: 20 });
  await page.waitForTimeout(100);
  await toTop(page);
  await page.waitForTimeout(3500);
  const s = await state(page);
  expect(s.y === 0 && s.in !== "message" && !s.away && s.words === "synthetic words", "the landing went on after the person left it", s);
}, { reducedMotion: "no-preference" }));

check("browser", "typing: a field still on screen at the top keeps the keyboard", () => phone(async (page) => {
  await page.focus("#pitchAskIn");
  await page.evaluate(() => scrollBy(0, 120));
  await page.waitForTimeout(300);
  await toTop(page);
  expect((await state(page)).in === "pitchAskIn", "the landing's line lost the keyboard", await state(page));
}));
