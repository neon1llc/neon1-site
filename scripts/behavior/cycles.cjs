// scripts/behavior/cycles.cjs - A post's cycles figure: every arrow against the rules it is drawn by, in both views, the button, the box, and all four levels.

"use strict";
const { waitForRenderedPage } = require("../wait-for-page.cjs");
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
// In the page: what is open before and after each arrow between two rings, line and head together, counting a word that stands in its way
const gaps = () => {
  const stage = document.querySelector(".cy-stage"), lines = [...stage.querySelectorAll(".cy-of")].map((e) => e.getBoundingClientRect());
  const words = [...stage.querySelectorAll(".cy-ring")].map((e) => [...e.querySelectorAll(".cy-step > span:first-child")].map((s) => s.getBoundingClientRect()));
  // Every arrow of a ring counts where it crosses the path of the arrow between two rings
  const outs = [...stage.querySelectorAll(".cy-of")].map((g) => [...g.querySelectorAll(".cy-way")].flatMap((e) => { const m = e.getScreenCTM(), n = e.getTotalLength(); return Array.from({ length: 81 }, (_, i) => { const q = e.getPointAtLength((n * i) / 80); return { x: q.x * m.a + m.e, y: q.y * m.d + m.f }; }); }));
  // A ring reaches at least as far as its own line, where no word or arrow of it stands in the way
  const rim = (i, side) => { const g = stage.querySelectorAll(".cy-of")[i], m = g.getScreenCTM(), r = Number(g.dataset.r) * m.a; return side === "right" ? m.e + r : side === "left" ? m.e - r : side === "bottom" ? m.f + r : m.f - r; };
  return [...stage.querySelectorAll(".cy-go")].map((go, k) => {
    const a = go.parentNode.getBoundingClientRect(), own = go.getBoundingClientRect(), flat = own.width > own.height, [lo, hi] = flat ? ["left", "right"] : ["top", "bottom"], mid = (b) => (b[lo] + b[hi]) / 2, pair = [k, (k + 1) % lines.length].sort((i, j) => mid(lines[i]) - mid(lines[j]));
    const edge = (i, side, pick) => pick(...words[i].filter((b) => (flat ? b.bottom > a.top && b.top < a.bottom : b.right > a.left && b.left < a.right)).map((b) => b[side]), ...outs[i].filter((q) => (flat ? q.y > a.top - 2 && q.y < a.bottom + 2 : q.x > a.left - 2 && q.x < a.right + 2)).map((q) => (flat ? q.x : q.y)), rim(i, side));
    return [a[lo] - edge(pair[0], hi, Math.max), edge(pair[1], lo, Math.min) - a[hi]].map((n) => Math.round(n * 10) / 10);
  });
};

// In the page: every arrow of the four rings against the rules it is drawn by (js/cycles.js). Each is a line with a head at its very end. It starts
// the same clear space from the first word's letters and underline as it stops from the next word's. Those between the same two words stand about the
// ring's own line, start level, stop level, and so are as long as each other round the ring. None touches a word, and none is shorter than the least
const rings = () => {
  const bad = [], near = (a, b, by) => Math.abs(a - b) <= by; let seen = 0;
  document.querySelectorAll(".cy-ring").forEach((ring, k) => {
    const of = document.querySelectorAll(".cy-of")[k], m = of.getScreenCTM(), GAP = Number(of.dataset.gap), LEAST = Number(of.dataset.least), R = Number(of.dataset.r), name = ring.querySelector(".cy-name").textContent;
    const words = [...ring.querySelectorAll(".cy-step > span:first-child")].map((e) => { const b = e.getBoundingClientRect(), cs = getComputedStyle(e), pad = parseFloat(cs.paddingLeft); return { word: e.textContent, l: b.left + pad, r: b.right - pad, t: b.top + pad + parseFloat(cs.fontSize) * 0.14, b: b.bottom }; });
    const off = (p, w) => Math.hypot(Math.max(0, w.l - p.x, p.x - w.r), Math.max(0, w.t - p.y, p.y - w.b)), at = (e, d) => { const q = e.getPointAtLength(d); return { x: q.x * m.a + m.e, y: q.y * m.d + m.f }; };
    const turn = (p) => Math.atan2(p.x - m.e, m.f - p.y), far = (p) => Math.hypot(p.x - m.e, p.y - m.f);
    // An arrow's two ends are its head's point and, at the other end, a second head's point or where its line starts
    const read = (g) => {
      const way = g.querySelector(".cy-way"), n = way.getTotalLength(), tips = [...g.querySelectorAll(".cy-tip")].map((t) => { const c = t.getScreenCTM(); return { x: c.e, y: c.f }; }), dotted = way.matches(".cy-w-person");
      const line = Array.from({ length: 41 }, (_, i) => at(way, (n * i) / 40)), ends = [line[0], line[40]], slack = dotted ? Number(getComputedStyle(way).strokeWidth.replace("px", "")) + 6 : 0.6;
      // The head is at the line's very end: no line runs on past its point, and none stops short of it by more than a dotted line's last space
      const head = tips.every((t) => Math.min(...ends.map((e) => Math.hypot(e.x - t.x, e.y - t.y))) <= slack);
      const tip = tips[0], tail = tips[1] ?? (dotted && tips.length === 1 ? ends.reduce((a, b) => (Math.hypot(a.x - tip.x, a.y - tip.y) > Math.hypot(b.x - tip.x, b.y - tip.y) ? a : b)) : ends.reduce((a, b) => (Math.hypot(a.x - tip.x, a.y - tip.y) > Math.hypot(b.x - tip.x, b.y - tip.y) ? a : b)));
      return { tips: tips.length, head, tip, tail, line, long: Math.hypot(tip.x - tail.x, tip.y - tail.y) };
    };
    const opens = [];
    const gaps = {};
    for (const g of of.querySelectorAll(".cy-arrow-of[data-gap]")) (gaps[g.dataset.gap] ??= []).push(g);
    for (const [j, list] of Object.entries(gaps)) {
      const from = words[Number(j)], to = words[(Number(j) + 1) % words.length], where = `${name}: ${from.word} to ${to.word}`, all = list.map((g) => ({ lane: g.dataset.lane, ...read(g) })); seen += all.length;
      for (const a of all) {
        if (a.tips !== (a.lane === "steer" || a.lane.endsWith("+") ? 2 : 1) || !a.head) bad.push(`${where}, ${a.lane}: its head is not at the very end of its line`);
        // Back arrows run the other way, so their head is at the first word
        const [first, last] = a.lane === "back" ? [a.tip, a.tail] : [a.tail, a.tip];
        a.ends = [off(first, from), off(last, to)]; a.span = [turn(first), turn(last)]; a.radius = (far(first) + far(last)) / 2;
        if (a.long < LEAST * 0.8) bad.push(`${where}, ${a.lane}: only ${a.long.toFixed(1)}px long`);
        for (const w of words) if (Math.min(...a.line.map((p) => off(p, w))) < GAP - 0.75) bad.push(`${where}, ${a.lane}: within ${GAP}px of ${w.word}`);
      }
      // The nearest of them is the same clear space from each word, and they start level and stop level
      const clear = [0, 1].map((e) => Math.min(...all.map((a) => a.ends[e])));
      if (Math.min(...clear) < GAP - 1.25) bad.push(`${where}: ${clear.map((n) => n.toFixed(1)).join(" and ")}px clear, less than ${GAP}`);
      // Measured along the ring's own line from each word's drawn edge, as much is open before the arrows as after them
      const Rpx = R * m.a, n = words.length, on = (t) => ({ x: m.e + Rpx * Math.sin(t), y: m.f - Rpx * Math.cos(t) }), edge = (w, t, dir) => { let d = 0; while (d < 1.5 && off(on(t + dir * d), w) === 0) d += 0.002; return t + dir * d; };
      const a0 = (Number(j) * 2 * Math.PI) / n, wrap = (t) => ((t % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), open = [wrap(Math.min(...all.map((a) => wrap(a.span[0] - a0))) + 0) - (edge(from, a0, 1) - a0), (edge(to, a0 + (2 * Math.PI) / n, -1) - a0) - Math.max(...all.map((a) => wrap(a.span[1] - a0)))].map((t) => t * Rpx);
      opens.push(...open);
      if (!near(open[0], open[1], 2.5)) bad.push(`${where}: ${open.map((v) => v.toFixed(1)).join(" and ")}px open along the ring before and after the arrows`);
      for (const e of [0, 1]) if (Math.max(...all.map((a) => a.span[e])) - Math.min(...all.map((a) => a.span[e])) > 1.2 / R) bad.push(`${where}: the arrows do not ${e ? "stop" : "start"} level`);
      const mid = (Math.max(...all.map((a) => a.radius)) + Math.min(...all.map((a) => a.radius))) / 2;
      if (!near(mid, R, 1)) bad.push(`${where}: the arrows stand ${(mid - R).toFixed(1)}px off the ring's own line`);
    }
    // And beside no word of the ring, the top ones included, is less open than four fifths of the most
    if (opens.length && Math.min(...opens) < 0.8 * Math.max(...opens) - 3) bad.push(`${name}: from ${Math.min(...opens).toFixed(1)} to ${Math.max(...opens).toFixed(1)}px is open beside its words`);
    // A way back over more than one phase runs inside the ring: the same clear space from the two words it joins, clear of every other word and
    // of the ring's name and question, and one curve with no bend in it
    for (const g of of.querySelectorAll(".cy-arrow-of[data-hop]")) {
      const [i, t] = g.dataset.hop.split(" ").map(Number), a = read(g), where = `${name}: back from ${words[i].word} to ${words[t].word}`; seen++;
      if (a.tips !== 1 || !a.head) bad.push(`${where}: its head is not at the very end of its line`);
      if (!near(off(a.tail, words[i]), GAP, 2) || !near(off(a.tip, words[t]), GAP, 2)) bad.push(`${where}: ${off(a.tail, words[i]).toFixed(1)} and ${off(a.tip, words[t]).toFixed(1)}px clear of its two words, not ${GAP}`);
      for (const w of words) if (Math.min(...a.line.map((p) => off(p, w))) < GAP - 2) bad.push(`${where}: within ${GAP}px of ${w.word}`);
      const mid = ring.querySelector(".cy-mid").getBoundingClientRect();
      if (a.line.some((p) => p.x > mid.left - GAP + 1 && p.x < mid.right + GAP - 1 && p.y > mid.top - GAP + 1 && p.y < mid.bottom + GAP - 1)) bad.push(`${where}: runs over the ring's name`);
      if (a.line.some((p) => far(p) > R)) bad.push(`${where}: leaves the inside of the ring`);
      // One curve: it never turns back on itself
      const few = a.line.filter((_, x) => x % 5 === 0), bends = few.slice(2).map((p, x) => { const q = few[x + 1], o = few[x]; return (q.x - o.x) * (p.y - q.y) - (q.y - o.y) * (p.x - q.x); });
      if (!(bends.every((b) => b >= -0.05) || bends.every((b) => b <= 0.05))) bad.push(`${where}: the curve bends both ways`);
    }
  });
  return { seen, bad };
};
// In the page: the same rules round the one loop, where every arrow runs from one phase's mark to the next, the same clear space from both, and
// the thin lines between phases that share a tool stay off the loop
const loops = () => {
  const g = document.querySelector(".cy-lines g[data-space]"), m = g.getScreenCTM(), SPACE = Number(g.dataset.space), R = Number(g.dataset.r), bad = [], dots = [...g.querySelectorAll(".cy-dot")].map((d) => ({ x: Number(d.getAttribute("cx")), y: Number(d.getAttribute("cy")), r: Number(d.getAttribute("r")) }));
  const words = [...document.querySelectorAll(".cy-step > span:first-child")].map((e) => e.textContent), near = (a, b, by) => Math.abs(a - b) <= by, gaps = {}; let seen = 0;
  for (const a of g.querySelectorAll(".cy-arrow-of[data-gap]")) (gaps[a.dataset.gap] ??= []).push(a);
  for (const [j, list] of Object.entries(gaps)) {
    const from = dots[Number(j)], to = dots[(Number(j) + 1) % dots.length], where = `${words[Number(j)]} to ${words[(Number(j) + 1) % dots.length]}`, radii = [];
    for (const a of list) {
      seen++;
      const way = a.querySelector(".cy-way"), n = way.getTotalLength(), tips = [...a.querySelectorAll(".cy-tip")].map((t) => { const c = t.transform.baseVal.consolidate().matrix; return { x: c.e, y: c.f }; }), ends = [way.getPointAtLength(0), way.getPointAtLength(n)], steer = a.matches(".cy-sent") || a.dataset.two === "1";
      if (tips.length !== (steer ? 2 : 1) || !tips.every((t) => Math.min(...ends.map((e) => Math.hypot(e.x - t.x, e.y - t.y))) <= (way.matches(".cy-w-person") ? 8 : 0.6))) bad.push(`${where}: a head is not at the very end of its line`);
      const tip = tips[0], tail = tips[1] ?? ends.reduce((p, q) => (Math.hypot(p.x - tip.x, p.y - tip.y) > Math.hypot(q.x - tip.x, q.y - tip.y) ? p : q)), round = (p, d) => Math.hypot(p.x - d.x, p.y - d.y) - d.r;
      // Round the loop, so the space is measured along it: each end is as far from its mark as the other is from its own
      const space = [round(tail, from), round(tip, to)]; radii.push((Math.hypot(tip.x, tip.y) + Math.hypot(tail.x, tail.y)) / 2);
      if (!near(space[0], space[1], 1) || space[0] < SPACE - 1.5 || space[0] > SPACE + 2.5) bad.push(`${where}: ${space.map((v) => v.toFixed(1)).join(" and ")}px clear of its marks, not ${SPACE} at both ends`);
      if (Math.hypot(tip.x - tail.x, tip.y - tail.y) < 12) bad.push(`${where}: too short to read as an arrow`);
    }
    if (!near((Math.max(...radii) + Math.min(...radii)) / 2, R, 1)) bad.push(`${where}: the arrows do not stand about the loop's own line`);
  }
  // A line between two phases that share a tool ends inside the words, never on the loop where the arrows are
  const threads = [...g.querySelectorAll(".cy-thread")], out = threads.filter((t) => { const n = t.getTotalLength(); return [0, n].some((d) => { const p = t.getPointAtLength(d); return Math.hypot(p.x, p.y) > R - 14; }); }).length;
  if (out) bad.push(`${out} of ${threads.length} lines between shared tools reach the loop`);
  return { seen, steps: dots.length, bad, m: m.a };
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
      await waitForRenderedPage(page);
      const turn = page.locator(".cy-turn"), one = page.locator(".cy.cy-one");
      // Every arrow of the four rings, measured before anything is pressed
      const drawn = await page.evaluate(rings);
      expect(drawn.seen >= 50 && !drawn.bad.length, "an arrow between two words breaks a rule", drawn);
      // Every way back that the list under the figure names has its arrow: beside two neighbors, inside the ring, or between two rings
      const named = await page.evaluate(() => [...document.querySelectorAll("[data-step]")].reduce((n, s) => n + (s.dataset.backs ? s.dataset.backs.split(";").length : 0), 0));
      const backs = await page.evaluate(() => document.querySelectorAll('.cy-marks .cy-chord, .cy-marks [data-lane$="+"], .cy-marks .cy-go[data-two]').length);
      expect(named > 0 && backs === named - (where === "phone" ? await page.evaluate(() => [...document.querySelectorAll("[data-step]")].filter((s) => (s.dataset.backs ?? "").split(";").some((b) => b.split("|")[1] === document.querySelector("[data-cycle]:last-child [data-name]").textContent)).length) : 0), "a way back named in the list has no arrow among the rings", { named, backs });
      for (const joined of [false, true]) {
        if (joined) await turn.click();
        // Off the button, since pointing at it moves the arrows
        await page.mouse.move(1, 1);
        await waitForRenderedPage(page);
        expect((await one.count()) === Number(joined), "the button did not change the view", joined);
        const [w, h] = await page.evaluate(square);
        expect(w > 10 && Math.abs(w - h) <= 0.5, "the button's arrows are not a square", [w, h]);
      }
      // Round the one loop, every arrow again, and the button's arrows whole while pointed at
      const round = await page.evaluate(loops);
      expect(round.seen >= round.steps && !round.bad.length, "an arrow round the loop breaks a rule", round);
      expect((await page.evaluate(() => document.querySelectorAll(".cy-lines g[data-space] .cy-chord, .cy-lines g[data-space] [data-two]").length)) === named, "a way back named in the list has no arrow round the loop", named);
      for (const view of ["loop", "rings"]) {
        if (view === "rings") { await turn.click(); await page.mouse.move(1, 1); await waitForRenderedPage(page); }
        await turn.hover();
        await waitForRenderedPage(page);
        const cut = await page.evaluate(() => { const svg = document.querySelector(".cy-turn svg"), s = svg.getBoundingClientRect(), ink = [...svg.querySelectorAll("path")].filter((p) => p.getClientRects().length && getComputedStyle(p).opacity !== "0" && !p.matches(".cy-stem")).map((p) => p.getBoundingClientRect()); return getComputedStyle(svg).overflow !== "visible" && ink.some((r) => r.left < s.left - 0.5 || r.right > s.right + 0.5 || r.top < s.top - 0.5 || r.bottom > s.bottom + 0.5); });
        expect(!cut, "the button's arrows are cut off while it is pointed at", view);
        await page.mouse.move(1, 1);
        await waitForRenderedPage(page);
      }
      await turn.click();
      await page.mouse.move(1, 1);
      await waitForRenderedPage(page);
      // Joined, then apart again: everything that can be chosen lights its whole path
      const whole = [await page.evaluate(paths)];
      await turn.click();
      await page.mouse.move(1, 1);
      await waitForRenderedPage(page);
      whole.push(await page.evaluate(paths));
      expect(whole.every((w) => w.tried > 30 && !w.bad.length), "something chosen did not light its whole path", whole);
      const open2 = await page.evaluate(gaps);
      expect(open2.length === (where === "phone" ? 3 : 4) && open2.every(([a, b]) => a > 4 && Math.abs(a - b) <= 2), "an arrow between two rings is not centered", open2);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(wide <= 0, "the figure widens the page", wide);
      // One box: a press keeps it, clear of what was pressed, a link in it moves to another target, and Escape closes it
      const phase = page.locator(".cy-step", { hasText: /^Test,/ }).first(), box = page.locator(".cy-box");
      for (const [target, says] of [[phase, "phase 8 of 11"], [page.locator(".cy-pass").first(), "What is handed over"], [page.locator(".cy-name").nth(1), "Cycle 2 of 4"]]) {
        // To the middle of the screen as drawn, which for a word on a ring is not where its box in the page is
        await target.evaluate((e) => { const r = e.getBoundingClientRect(); scrollBy(0, r.top + r.height / 2 - innerHeight / 2); });
        const before = await page.evaluate(() => scrollY);
        await target.click();
        // A phone lifts what was pressed clear of its box when it must, and eases there
        await waitForRenderedPage(page);
        expect((await box.count()) === 1 && (await box.textContent()).includes(says), "the box does not explain what was pressed", says);
        const [a, b] = [await target.boundingBox(), await box.boundingBox()];
        // The page stays where it was: what was pressed is still on the screen, and nothing moved by more than a box's height
        const moved = (await page.evaluate(() => scrollY)) - before, tall = await page.evaluate(() => innerHeight);
        expect(Math.abs(moved) <= b.height && a.y >= 0 && a.y + a.height <= tall && b.y >= 0 && b.y + b.height <= tall + 1, "choosing moved the page away from the figure", { says, moved, a, b });
        expect(b.y >= a.y + a.height - 1 || b.y + b.height <= a.y + 1 || b.x >= a.x + a.width - 1 || b.x + b.width <= a.x + 1, "the box covers what was pressed", { says, a, b });
      }
      // The other two levels: a phase names its tools, a tool lights the parts of neon1 that use it, and a part lights its tools' phases
      // A kept box may stand over a word in another ring, so it is closed before the next press
      await page.keyboard.press("Escape");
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
      // Its own button closes it and gives the keyboard back to what was chosen, and so does a press outside the figure
      // The pointer waits off the figure, or what it rests on would open again as the box closes
      await page.mouse.move(1, 1);
      await phase.focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      await box.locator(".cy-close").focus();
      await page.keyboard.press("Enter");
      expect(!(await box.count()) && (await phase.evaluate((e) => e === document.activeElement)), "the box's button did not close it and return to the phase");
      await phase.click();
      await page.locator("h1").first().dispatchEvent("click");
      expect(!(await box.count()), "a press outside the figure did not close the box");
      // Who moves the work: the three lines differ in shape, every phase has a way back, and the phases a person has a hand in say so
      const lines = await page.evaluate(() => {
        const look = (q) => { const e = document.querySelector(q), cs = e && getComputedStyle(e); return cs ? `${cs.strokeDasharray} ${cs.strokeLinecap}` : null; };
        return { ai: look(".cy-key .cy-w-ai"), person: look(".cy-of .cy-w-person"), both: look(".cy-of .cy-w-both"), keys: document.querySelectorAll(".cy-key .cy-way").length, back: document.querySelectorAll(".cy-marks .cy-sent").length, steps: document.querySelectorAll('[data-step][data-moves="ai"]').length, said: [...document.querySelectorAll(".cy-step.cy-person, .cy-step.cy-both")].every((e) => /person/.test(e.textContent)), under: ["ai", "person", "both"].map((who) => { const e = document.querySelector(`.cy-step.cy-${who} > span`); return e ? getComputedStyle(e, "::after").backgroundImage + getComputedStyle(e, "::after").backgroundColor : who; }) };
      });
      expect(lines.person && lines.both && new Set([lines.ai, lines.person, lines.both]).size === 3 && lines.keys >= 3, "the three lines for who moves the work are not three shapes with a key", lines);
      expect(lines.back === lines.steps && lines.said && new Set(lines.under).size === 3, "a stretch AI moves has no dotted one for a person beside it, or the words don't show who does them in three shapes", lines);
      await page.locator(".cy-step.cy-both").first().click();
      expect(/together/.test(await box.textContent()) && /or send it back to/.test(await box.textContent()), "a phase's box does not say whose it is and how a person steers it");
      await page.keyboard.press("Escape");
      expect(!realErrors(errors).length, "the page raised an error", errors);
    } finally { await context.close(); }
  });
}

// A list of links with commas, as narrow as phones get: no line may start with the mark that ends the word before it
check("browser", "cycles: no line in the box starts with punctuation at phone widths", async () => {
  if (!hasPage(POST)) return;
  const { page, context } = await open({ ...PHONE, until: "load" }, POST);
  try {
    // A build from a corpus released before the figure has the post without it
    if (!(await page.locator(".cy").count())) return;
    const rows = page.locator(".cy-parts button"), bad = [];
    await rows.first().waitFor({ state: "attached" });
    expect(await rows.count() >= 8, "the figure has no parts to choose");
    for (const width of [320, 375, 393, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await waitForRenderedPage(page);
      for (let i = 0; i < await rows.count(); i++) {
        await rows.nth(i).dispatchEvent("click");
        bad.push(...(await page.evaluate(orphans, ".cy")).map((line) => `${width}: ${line}`));
        await rows.nth(i).dispatchEvent("click");
      }
    }
    expect(!bad.length, "a line starts with punctuation", bad.slice(0, 4));
  } finally { await context.close(); }
});

// The arrow after an outbound link is drawn, so Safari can break after it where it can't break after a word
const LISTS = ["/knowledge/company/whats-new/", "/knowledge/engagement/capabilities/", "/knowledge/engagement/service-agreement/", "/blog/tax-preparers-are-financial-institutions/"];
check("browser", "wrap: no line starts with the mark that follows an outbound link at phone widths", async () => {
  const bad = [];
  for (const url of LISTS.filter(hasPage)) {
    const { page, context } = await open({ ...PHONE, until: "load" }, url);
    try {
      await page.evaluate(() => { for (const fold of document.querySelectorAll("details")) fold.open = true; });
      for (const width of [320, 375, 393, 430]) {
        await page.setViewportSize({ width, height: 800 });
        bad.push(...(await page.evaluate(orphans, "body")).map((line) => `${url} ${width}: ${line}`));
      }
    } finally { await context.close(); }
  }
  expect(!bad.length, "a line starts with punctuation", bad.slice(0, 4));
});
