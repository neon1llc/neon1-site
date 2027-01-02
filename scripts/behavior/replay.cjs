// scripts/behavior/replay.cjs - A card's drawing plays again when the card comes back, down the page or along its row,
// and not while any of it is still being read (js/replay.js).

"use strict";
const { PHONE, check, expect, open, polled } = require("./harness.cjs");

// Counts the plays of each figure and service drawing as they happen
const count = () => {
  window.plays = {};
  const add = (id) => { window.plays[id] = (window.plays[id] || 0) + 1; };
  new MutationObserver((list) => {
    for (const m of list) {
      const t = m.target;
      if (t.classList?.contains("stop") && m.attributeName === "class" && t.classList.contains("draw") && !/\bdraw\b/.test(m.oldValue || "")) add("stop" + [...t.parentElement.children].indexOf(t));
      if (t.classList?.contains("case-fig") && m.attributeName === "data-fig" && ["in", "play"].includes(t.dataset.fig) && m.oldValue === "") add(t.closest(".case").id);
      if (t.classList?.contains("svc") && m.attributeName === "class" && t.classList.contains("draw") && !/\bdraw\b/.test(m.oldValue || "")) add(t.id);
    }
  }).observe(document, { subtree: true, attributes: true, attributeOldValue: true });
};
const plays = (page, id) => page.evaluate((id) => window.plays[id] || 0, id);
const show = (page, q, block = "center") => page.evaluate(([q, block]) => document.querySelector(q).scrollIntoView({ block, inline: "start", behavior: "instant" }), [q, block]);
const reaches = (page, id, n) => polled(page, ([id, n]) => (window.plays[id] || 0) >= n, [id, n], 6000);
// js/replay.js rearms below a 5% intersection and plays at 59% of the drawing
const out = (page, q) => polled(page, async (q) => { const e = document.querySelector(q), r = e.getBoundingClientRect(), w = Math.max(0, Math.min(innerWidth, r.right) - Math.max(0, r.left)), h = Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top)); return w * h / Math.max(1, r.width * r.height) < .05; }, q);
const inView = (page, q) => polled(page, async (q) => { const e = document.querySelector(q), r = e.getBoundingClientRect(), w = Math.max(0, Math.min(innerWidth, r.right) - Math.max(0, r.left)), h = Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top)); return w * h / Math.max(1, r.width * r.height) >= .59; }, q);

for (const [label, options] of [["wide", { viewport: { width: 1280, height: 900 } }], ["phone", PHONE]]) {
  check("browser", `replay: craft figures and service drawings play again on return (${label})`, async () => {
    const { page, context, errors } = await open({ ...options, reducedMotion: "no-preference", init: count });
    try {
      await polled(page, () => !!document.querySelector(".case-fig, .svc-grid .svc") && document.fonts.status === "loaded");
      await page.keyboard.press("Shift"); // someone is here, so js/land.js stops holding the page
      const first = "case-accounting";
      await show(page, `#${first} .case-fig`);
      await reaches(page, first, 1);
      await show(page, `#${first}`, "end"); await inView(page, `#${first}`);
      await show(page, `#${first} .case-fig`); await inView(page, `#${first} .case-fig`);
      expect((await plays(page, first)) === 1, "a card still on screen played again", await plays(page, first));
      await show(page, "footer", "end"); await inView(page, "footer");
      await show(page, `#${first} .case-fig`);
      await reaches(page, first, 2);
      // Along the row: on a phone the four cards are one sideways row
      if (label === "phone") {
        await show(page, "#case-business"); await out(page, `#${first}`);
        await show(page, `#${first}`); await reaches(page, first, 3);
        const state = await page.evaluate(() => [...document.querySelectorAll(".case-fig")].map((f) => f.dataset.fig));
        expect(state[0] === "in", "the figure did not end finished", state);
      }
      // Every stop under "Start wherever you are" draws, in order, and again after the page has been elsewhere
      const stops = await page.locator(".start-list .stop").count();
      for (const round of [1, 2]) {
        await show(page, "footer", "end"); await inView(page, "footer");
        for (let i = 0; i < stops; i++) { await show(page, `.start-list .stop:nth-child(${i + 1}) .stop-art`); await reaches(page, "stop" + i, round); }
      }
      // Service drawings: the wide grid, or the phone's wheel
      const svc = await page.evaluate(() => document.querySelector(".svc-grid .svc:has(.svc-art)").id);
      await show(page, `#${label === "phone" ? "svc-rail" : svc}`);
      await reaches(page, svc, 1);
      await show(page, "footer", "end"); await inView(page, "footer");
      await show(page, `#${label === "phone" ? "svc-rail" : svc}`);
      await reaches(page, svc, 2);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

check("browser", "replay: less motion leaves every figure and drawing finished", async () => {
  const { page, context, errors } = await open({ reducedMotion: "reduce" }, "/#craft");
  try {
    await polled(page, () => [...document.querySelectorAll(".case-fig")].length > 0 && [...document.querySelectorAll(".case-fig")].every((fig) => Object.hasOwn(fig.dataset, "fig") && !fig.dataset.fig) && !document.querySelector(".svc.wait"));
    const held = await page.evaluate(() => document.querySelectorAll(".case-fig[data-fig], .svc.wait").length);
    expect(!held, "a figure or drawing was held back", held);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});
