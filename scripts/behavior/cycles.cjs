// scripts/behavior/cycles.cjs - A post's cycles figure: square button arrows, centered arrows between rings, both views, and all four levels.

"use strict";
const { PHONE, check, expect, hasPage, open, orphans, realErrors } = require("./harness.cjs");

const POST = "/blog/autonomous-engineering-for-the-people/";

// In the page: the width and height of the button's arrows as drawn, line ends included
const square = () => {
  const boxes = [...document.querySelectorAll(".cy-turn svg path")].filter((p) => p.getClientRects().length && getComputedStyle(p).opacity !== "0" && !p.matches(".cy-stem")).map((p) => p.getBoundingClientRect());
  // Lines run past what shows, so each one's two showing ends are found along it
  const ends = [...document.querySelectorAll(".cy-turn .cy-stem")].filter((p) => p.getClientRects().length).flatMap((p) => {
    const cs = getComputedStyle(p), from = -parseFloat(cs.strokeDashoffset), long = Number(getComputedStyle(p).getPropertyValue(document.querySelector(".cy-turn").matches(".out") ? "--out" : "--in").replace("px", ""));
    return [from, from + long].map((d) => { const at = p.getPointAtLength(d), m = p.getScreenCTM(); return { left: at.x * m.a + m.e, right: at.x * m.a + m.e, top: at.y * m.d + m.f, bottom: at.y * m.d + m.f }; });
  });
  const all = [...boxes, ...ends], x = Math.max(...all.map((b) => b.right)) - Math.min(...all.map((b) => b.left)), y = Math.max(...all.map((b) => b.bottom)) - Math.min(...all.map((b) => b.top));
  return [x, y].map((n) => Math.round(n * 10) / 10);
};
// In the page: what is open before and after each arrow between two rings, counting a word that stands in its way
const gaps = () => {
  const stage = document.querySelector(".cy-stage"), lines = [...stage.querySelectorAll(".cy-lines .cy-line")].map((e) => e.getBoundingClientRect());
  const words = [...stage.querySelectorAll(".cy-ring")].map((e) => [...e.querySelectorAll(".cy-step > span:first-child")].map((s) => s.getBoundingClientRect()));
  return [...stage.querySelectorAll(".cy-go")].map((go, k) => {
    const a = go.getBoundingClientRect(), flat = a.width > a.height, [lo, hi] = flat ? ["left", "right"] : ["top", "bottom"], mid = (b) => (b[lo] + b[hi]) / 2, pair = [k, (k + 1) % lines.length].sort((i, j) => mid(lines[i]) - mid(lines[j]));
    const edge = (i, side, pick) => pick(lines[i][side], ...words[i].filter((b) => (flat ? b.bottom > a.top && b.top < a.bottom : b.right > a.left && b.left < a.right)).map((b) => b[side]));
    return [a[lo] - edge(pair[0], hi, Math.max), edge(pair[1], lo, Math.min) - a[hi]].map((n) => Math.round(n * 10) / 10);
  });
};

// In the page: presses every cycle, phase, tool, and part, and names each whose whole path did not light. What should light is read from the list
// under the figure: a phase's tools and their parts, a tool's phases and parts, a part's tools' phases, and a cycle's phases and their tools' parts
const paths = () => {
  const text = (e, q) => [...e.querySelectorAll(q)].map((n) => n.textContent), every = text(document, "[data-part] > [data-name]"), press = (e) => e.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const tools = Object.fromEntries([...document.querySelectorAll("[data-tool]")].map((t) => [text(t, "[data-name]")[0], t.querySelector("[data-every]") ? every : text(t, "[data-in]")]));
  const steps = [...document.querySelectorAll("[data-step]")].map((s, i) => ({ uses: text(s, "[data-uses]"), el: document.querySelectorAll(".cy-step")[i], cycle: [...document.querySelectorAll("[data-cycle]")].indexOf(s.closest("[data-cycle]")) }));
  const rows = [...document.querySelectorAll(".cy-parts button")], lit = () => rows.filter((b) => b.matches(".on")).map((b) => b.textContent).sort().join(), of = (uses) => [...new Set(uses.flatMap((u) => tools[u]))].sort().join();
  const leaves = [...document.querySelectorAll(".cy-leaf")].filter((l) => l.querySelector("text")), bad = [], try1 = (name, target, right) => { press(target); if (!right()) bad.push(name); press(target); };
  const through = (uses, cls) => steps.every((o) => o.el.matches(cls) === o.uses.some((u) => uses.includes(u)));
  for (const s of steps) try1(`phase ${s.el.textContent}`, s.el, () => s.el.matches(".on") && lit() === of(s.uses) && (!leaves.length || s.uses.every((u) => leaves.some((l) => l.matches(".on") && l.textContent === u))));
  for (const l of leaves) try1(`tool ${l.textContent}`, l, () => l.matches(".on") && lit() === of([l.textContent]) && through([l.textContent], ".same, .on"));
  rows.forEach((b) => try1(`part ${b.textContent}`, b, () => lit() === b.textContent && through(Object.keys(tools).filter((t) => tools[t].includes(b.textContent)), ".via")));
  document.querySelectorAll(".cy-name").forEach((n, k) => { const own = steps.filter((s) => s.cycle === k); try1(`cycle ${n.textContent}`, n, () => n.matches(".on") && steps.every((s) => s.el.matches(".via") === (s.cycle === k)) && lit() === of(own.flatMap((s) => s.uses))); });
  return { tried: steps.length + leaves.length + rows.length + 4, bad };
};

for (const [where, options] of [["computer", {}], ["phone", PHONE]]) {
  check("browser", `cycles: arrows are square and centered, and the four rings join into one loop and part again (${where})`, async () => {
    if (!hasPage(POST)) return;
    const { page, context, errors } = await open({ ...options, until: "load" }, POST);
    try {
      // A build from a corpus released before the figure has the post without it
      if (!(await page.locator(".cy").count())) return;
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const turn = page.locator(".cy-turn"), one = page.locator(".cy.cy-one");
      for (const joined of [false, true]) {
        if (joined) await turn.click();
        // Off the button, since pointing at it moves the arrows
        await page.mouse.move(1, 1);
        await page.waitForTimeout(400);
        expect((await one.count()) === Number(joined), "the button did not change the view", joined);
        const [w, h] = await page.evaluate(square);
        expect(w > 10 && Math.abs(w - h) <= 0.5, "the button's arrows are not a square", [w, h]);
      }
      // Joined, then apart again: everything that can be chosen lights its whole path
      const whole = [await page.evaluate(paths)];
      await turn.click();
      await page.mouse.move(1, 1);
      await page.waitForTimeout(400);
      whole.push(await page.evaluate(paths));
      expect(whole.every((w) => w.tried > 30 && !w.bad.length), "something chosen did not light its whole path", whole);
      const open2 = await page.evaluate(gaps);
      expect(open2.length === (where === "phone" ? 3 : 4) && open2.every(([a, b]) => a > 4 && Math.abs(a - b) <= 2), "an arrow between two rings is not centered", open2);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(wide <= 0, "the figure widens the page", wide);
      // One box: a press keeps it, clear of what was pressed, a link in it moves to another target, and Escape closes it
      const phase = page.locator(".cy-step", { hasText: /^Test$/ }).first(), box = page.locator(".cy-box");
      for (const [target, says] of [[phase, "phase 7 of 10"], [page.locator(".cy-pass").first(), "What is handed over"], [page.locator(".cy-name").nth(1), "Cycle 2 of 4"]]) {
        await target.click();
        expect((await box.count()) === 1 && (await box.textContent()).includes(says), "the box does not explain what was pressed", says);
        const [a, b] = [await target.boundingBox(), await box.boundingBox()];
        expect(b.y >= a.y + a.height - 1 || b.y + b.height <= a.y + 1 || b.x >= a.x + a.width - 1 || b.x + b.width <= a.x + 1, "the box covers what was pressed", { says, a, b });
      }
      // The other two levels: a phase names its tools, a tool lights the parts of neon1 that use it, and a part lights its tools' phases
      await phase.click();
      expect((await box.textContent()).includes("Uses Playwright"), "a phase's box does not name its tools");
      await box.locator(".cy-link", { hasText: "Vitest" }).click();
      expect((await box.textContent()).includes("Used by 1NEON"), "a tool's box does not name the parts that use it");
      const lit = await page.locator(".cy-parts button.on").allTextContents();
      expect(lit.includes("bright") && !lit.includes("Neo"), "a tool did not light the parts that use it", lit);
      await page.locator(".cy-parts button", { hasText: /^Neo$/ }).click();
      expect((await page.locator(".cy-step.via").count()) > 3 && (await box.textContent()).includes("Part of neon1"), "a part did not light the phases whose tools it uses");
      await page.locator(".cy-name").nth(1).click();
      await box.locator(".cy-link").first().click();
      expect((await box.textContent()).includes("Plan"), "a link in the box did not open what it names");
      await page.keyboard.press("Escape");
      expect(!(await box.count()), "Escape did not close the box");
      expect(!realErrors(errors).length, "the page raised an error", errors);
    } finally { await context.close(); }
  });
}

// A list of links with commas, as narrow as phones get: no line may start with the mark that ends the word before it
check("browser", "cycles: no line in the box starts with punctuation at phone widths", async () => {
  if (!hasPage(POST)) return;
  const { page, context } = await open({ ...PHONE, until: "load" }, POST);
  try {
    const rows = page.locator(".cy-parts button"), bad = [];
    await rows.first().waitFor({ state: "attached" });
    expect(await rows.count() >= 8, "the figure has no parts to choose");
    for (const width of [320, 375, 393, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(300);
      for (let i = 0; i < await rows.count(); i++) {
        await rows.nth(i).dispatchEvent("click");
        bad.push(...(await page.evaluate(orphans, ".cy")).map((line) => `${width}: ${line}`));
        await rows.nth(i).dispatchEvent("click");
      }
    }
    expect(!bad.length, "a line starts with punctuation", bad.slice(0, 4));
  } finally { await context.close(); }
});
