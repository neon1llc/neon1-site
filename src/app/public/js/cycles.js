// js/cycles.js - Draws a post's cycles (css/cycles.css) from the list inside the figure, in two views with one set of words. Apart, each cycle
// is its own ring of phases, with a person's phases filled and a quiet arc inside where a failed check goes back. Joined, the four rings unroll
// into one loop, with the tools and practices of each phase around it, the parts of neon1 along its rim, and a line between the phases that use
// the same one. Choosing anything lights its path through all four levels. The button in the middle moves between the views.

import { place, words } from "./cycles-box.js";

const NS = "http://www.w3.org/2000/svg", TAU = Math.PI * 2, DEG = 360 / TAU, MOVE = 1300;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
const make = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === "button") e.type = "button"; return e; };
const draw = (tag, attrs = {}, text = "") => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text) e.textContent = text; return e; };
const and = (words) => words.join(", ").replace(/, ([^,]*)$/, words.length > 2 ? ", and $1" : " and $1");
const COUNT = ["", "one", "two", "three", "four", "five", "six"];
// Every arrow in the figure ends in this head: neon1's 45 degree arms, HEAD long each way, with the point at x, y
const HEAD = 5, GO = 12, WING = `M-${HEAD} -${HEAD}L0 0L-${HEAD} ${HEAD}`;
const head = (x, y, turn) => ({ transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)})`, d: WING });
// Where a stretch of the whole move stands, from 0 to 1, and the same eased at both ends
const part = (t, from, to) => Math.min(1, Math.max(0, (t - from) / (to - from))), ease = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2), mix = (a, b, k) => a + (b - a) * k;

// The button's arrows, drawn at their real size. Each is a stretch of a longer line, so the hover slides the stretch along it: the point
// reaches on by as much as the tail draws in. Pointing in or out, what shows fills the same exact square, 52px, or 30px for a phone's
function arrows() {
  const svg = draw("svg", { "aria-hidden": "true" }), corners = draw("g", { class: "cy-corners" }), stack = draw("g", { class: "cy-stack" });
  // The outward head stands HEAD wider than the line under it, so an outward arrow steps in by as much
  const arrow = (g, turn, d, end, start, out) => {
    const a = draw("g", { transform: turn }), body = draw("g", { class: "cy-arrow" }), stem = draw("path", { class: "cy-stem", d }), long = stem.getTotalLength();
    stem.style.setProperty("--in", `${long - 6}px`); stem.style.setProperty("--out", `${long - out}px`);
    body.append(stem, draw("path", { class: "cy-in", d: end }), draw("path", { class: "cy-out", d: start })); a.append(body); g.append(a);
  };
  for (const turn of ["", "scale(-1 1)", "scale(1 -1)", "scale(-1 -1)"]) arrow(corners, turn, "M-25 -28V-22C-25 -14 -19 -9.5 -11 -9.5H-4", "M-12 -14.5L-7 -9.5L-12 -4.5", "M-30 -20L-25 -25L-20 -20", 11);
  for (const turn of ["", "scale(1 -1)"]) arrow(stack, turn, "M0 -17V-3", "M-5 -11L0 -6L5 -11", "M-5 -9L0 -14L5 -9", 6);
  stack.append(draw("path", { d: "M-14 0H14" }));
  svg.append(corners, stack); return svg;
}

function figure(root) {
  const text = (e, q) => e.querySelector(q).textContent, all = (e, q) => [...e.querySelectorAll(q)].map((p) => p.textContent), stage = make("div", "cy-stage"), below = make("div", "cy-say");
  const cycles = [...root.querySelectorAll("[data-cycle]")].map((c) => ({ name: text(c, "[data-name]"), line: text(c, "[data-line]"), hands: c.querySelector("[data-hands]")?.textContent ?? "", steps: [...c.querySelectorAll("[data-step]")].map((s) => ({ word: text(s, "[data-word]"), does: text(s, "[data-does]"), covers: all(s, "[data-piece]"), uses: all(s, "[data-uses]"), person: "person" in s.dataset, back: s.dataset.back ?? "" })) }));
  const steps = cycles.flatMap((c) => c.steps.map((s) => Object.assign(s, { c }))), homes = (word) => steps.filter((s) => s.word === word);
  // What the phases use, and the parts of neon1 that use it, each knowing the other
  const parts = [...root.querySelectorAll("[data-part]")].map((p) => ({ part: text(p, "[data-name]"), line: text(p, "[data-line]") }));
  const tools = [...root.querySelectorAll("[data-tool]")].map((t) => { const at = all(t, "[data-in]"); return { tool: text(t, "[data-name]"), kind: t.dataset.kind, line: text(t, "[data-line]"), parts: t.querySelector("[data-every]") ? parts : parts.filter((p) => at.includes(p.part)) }; });
  for (const s of steps) s.tools = tools.filter((t) => s.uses.includes(t.tool)).sort((a, b) => s.uses.indexOf(a.tool) - s.uses.indexOf(b.tool));
  for (const t of tools) t.phases = steps.filter((s) => s.tools.includes(t)); for (const p of parts) p.tools = tools.filter((t) => t.parts.includes(p));

  const svg = draw("svg", { class: "cy-lines", "aria-hidden": "true" }), hub = make("div", "cy-hub"), kicker = make("span"), title = make("b"), turn = make("button", "cy-turn"), says = make("span"), box = make("div", "cy-box");
  hub.ariaHidden = "true"; hub.append(kicker, title); turn.append(arrows(), says); stage.append(svg, hub, turn);
  // Pointing or tabbing to a target previews its box, and a press keeps it. While one is kept, pointing at others leaves it be
  box.id = `cy-box-${document.querySelectorAll(".cy-box").length}`; box.tabIndex = -1;
  const reads = (el, what, focus = el) => {
    el.addEventListener("click", (e) => { e.stopPropagation(); hold(what()); });
    el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && !held) show(what()); }); el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && !held) show(null); });
    focus?.addEventListener("focus", () => { if (!held && focus.matches(":focus-visible")) show(what()); }); focus?.addEventListener("blur", (e) => { if (!held && !box.contains(e.relatedTarget)) show(null); });
  };
  for (const c of cycles) {
    c.el = make("div", "cy-ring"); c.el.role = "group"; c.el.ariaLabel = `${c.name}: ${c.line}`;
    c.mid = make("div", "cy-mid"); c.label = make("button", "cy-name", c.name); reads(c.label, () => c); c.asks = make("span", "", c.line); c.mid.append(c.label, c.asks); c.say = make("div", "cy-say"); c.el.append(c.mid);
    c.steps.forEach((s, i) => {
      s.el = make("button", s.person ? "cy-step cy-person" : "cy-step"); s.el.append(make("span", "", s.word)); s.el.ariaPressed = "false"; s.el.tabIndex = i ? -1 : 0;
      if (s.person) s.el.append(make("span", "kc-sr", ", a person decides"));
      reads(s.el, () => s);
      s.el.onkeydown = (e) => { const go = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!go) return; e.preventDefault(); const all = joined ? steps : c.steps, to = all[(all.indexOf(s) + go + all.length) % all.length]; for (const o of to.c.steps) o.el.tabIndex = o === to ? 0 : -1; to.el.focus(); };
      c.el.append(s.el);
    });
    // What it hands the next cycle is behind the arrow between them, and on a phone opens under that arrow
    const next = cycles[(cycles.indexOf(c) + 1) % cycles.length]; c.hand = { hand: c }; c.after = make("div", "cy-say"); c.pass = make("button", "cy-pass"); c.pass.append(make("span", "", next === cycles[0] ? `Repeat, from ${next.name}` : `${c.name} to ${next.name}`)); reads(c.pass, () => c.hand);
    c.el.append(c.say, c.pass, c.after); stage.append(c.el);
  }
  const key = make("p", "cy-key"), item = (mark, words, cls = "") => { const e = make("span", cls); e.append(mark, words); key.append(e); }, dash = draw("svg", { viewBox: "0 0 34 12", "aria-hidden": "true" }), line = draw("svg", { viewBox: "0 0 34 12", "aria-hidden": "true" });
  dash.append(draw("path", { class: "cy-back", d: "M2 2Q16 14 32 6" }), draw("path", { class: "cy-back", ...head(32, 6, -27) })); line.append(draw("path", { class: "cy-line", d: "M2 10Q17 0 32 10" }));
  item(make("i", "cy-mark cy-plain"), "AI does the work"); item(make("i", "cy-mark"), "A person decides"); item(dash, "A failed check goes back", "cy-apart"); item(line, "Two phases use the same tool or practice", "cy-joined");
  // The parts of neon1 stand in a row under the rings, and around the rim of a loop with room for them
  const row = make("div", "cy-parts"); row.append(make("span", "", "Parts of neon1")); for (const p of parts) { p.el = make("button", "", p.part); reads(p.el, () => p); row.append(p.el); }
  root.prepend(key, stage, row, below);

  // held is what was pressed: a cycle, a phase, a tool, a part, an arrow. at is where the move stands: 0 is four rings, 1 is one loop
  let held = null, moving = false, width = 0, wide = false, joined = false, at = 0, raf = 0, four = null, one = null, leaves = [], threads = [], rim = [];
  const shared = [...new Set(steps.map((s) => s.word))].filter((w) => homes(w).length > 1), counts = [...new Set(shared.map((w) => homes(w).length))].sort((a, b) => b - a);
  const rest = make("p"), restOne = make("p");
  rest.append(`Choose a phase to see what it does, what it uses, and which parts of neon1 use it. ${counts.map((n) => { const w = shared.filter((x) => homes(x).length === n); return `${and(w)} ${w.length > 1 ? "are" : "is"} in ${n === cycles.length ? "all " : ""}${COUNT[n] ?? n}`; }).join(". ")}.`);
  const say = (what) => words(what, { cycles, homes, every: tools.filter((t) => t.parts.length === parts.length), brief: joined && wide, seen: wide, go: (to) => { held = to; show(to); const at = target(to); (at instanceof HTMLElement && at.offsetParent ? at : box).focus({ preventScroll: true }); reveal(); } });
  const target = (what) => (what.tool ? leaves.find((l) => l.t === what && l.s === held)?.el ?? leaves.find((l) => l.t === what)?.el : what.part ? (joined && wide ? rim.find((o) => o.p === what)?.el : what.el) : what.fail ? what.chord : what.steps ? what.label : what.hand ? what.hand.pass : what.el);

  function show(what) {
    const s = what?.word ? what : what?.fail ?? null, near = (o) => !joined && Boolean(s) && o !== s && o.word === s.word;
    // The path: a phase lights its tools and the parts that use them, a part its tools and their phases, and a tool goes both ways
    const path = new Set(s ? s.tools : what?.tool ? [what] : what?.part ? what.tools : what?.steps ? what.steps.flatMap((o) => o.tools) : []), via = (o) => (what?.tool || what?.part ? o.tools.some((t) => path.has(t)) : near(o)), whole = Boolean(what?.steps);
    for (const o of steps) { const lit = o === s || via(o); o.el.classList.toggle("on", o === s); o.el.classList.toggle("same", lit && o !== s && !what.part); o.el.classList.toggle("via", (lit && Boolean(what?.part)) || (whole && o.c === what)); o.el.ariaPressed = String(o === held); o.chord?.classList.toggle("on", o === s); o.dot?.classList.toggle("on", lit); }
    for (const l of leaves) { l.el.classList.toggle("on", path.has(l.t) && (!what.steps || l.s.c === what) && (!s || l.s === s)); l.el.classList.toggle("twin", Boolean(s) && l.s !== s && path.has(l.t)); }
    for (const t of threads) t.el.classList.toggle("on", what?.tool ? t.t === what : Boolean(s) && t.ends.includes(s));
    for (const p of parts) { const lit = p === what || (Boolean(s ?? what?.tool ?? what?.steps) && [...path].some((t) => t.parts.includes(p))); p.el.ariaPressed = String(p === held); for (const e of [p.el, rim.find((o) => o.p === p)?.el]) e?.classList.toggle("on", lit); }
    for (const c of cycles) { c.label.ariaPressed = String(what === c); c.pass.ariaPressed = String(what === c.hand); c.label.classList.toggle("on", what === c); c.pass.classList.toggle("on", what === c.hand); }
    kicker.textContent = s ? s.c.name : what?.tool ? what.kind[0].toUpperCase() + what.kind.slice(1) : what?.part ? "Part of neon1" : what?.steps ? "Cycle" : "Four cycles"; title.textContent = s ? s.word : what?.tool ?? what?.part ?? what?.name ?? "One loop";
    tie(!joined && wide && what === s ? s : null);
    // Moving the box takes focus out of it, which must not count as leaving it
    moving = true; explain(what); moving = false;
    if (!wide && !joined && four) { stack(); pose(); }
  }
  // Behind the rings, a light arc from the chosen phase to the same phase in every other cycle
  function tie(s) {
    layers.ties.replaceChildren(); if (!s || !four) return;
    const spot = (o) => { const f = four.fit[cycles.indexOf(o.c)], [x, y] = f.spots[o.c.steps.indexOf(o)]; return [f.x + x, f.y + y]; }, f1 = (q) => q.map((n) => n.toFixed(1)).join(" "), A = spot(s);
    for (const o of homes(s.word)) if (o !== s) { const B = spot(o); layers.ties.append(draw("path", { class: "cy-tie", d: `M${f1(A)}Q${f1([(A[0] + B[0]) / 4 + four.cx / 2, (A[1] + B[1]) / 4 + four.cy / 2])} ${f1(B)}` })); }
  }
  // The box has a place of its own under the figure. Where that is off the screen it takes the corner of the figure that hides the least of
  // the path, and on a phone it opens under the ring or arrow pressed. It never leaves the figure's own width
  function explain(what) {
    const at = what && target(what), c = what && (what.fail ?? what).c, home = !what ? null : wide || joined || what.tool || what.part ? below : what.steps ? what.say : what.hand ? what.hand.after : c.say;
    document.querySelector(`[aria-describedby="${box.id}"]`)?.removeAttribute("aria-describedby");
    box.classList.remove("afloat"); box.style.transform = ""; box.classList.toggle("kept", Boolean(held)); box.replaceChildren(...(what ? say(what) : []));
    below.replaceChildren(home === below ? box : joined ? restOne : rest); if (!home) { box.remove(); return; }
    if (at instanceof HTMLElement) at.setAttribute("aria-describedby", box.id);
    if (home !== below) { home.append(box); return; }
    const seen = box.getBoundingClientRect(); if (!wide || (what.part && at === what.el) || (seen.top > 80 && seen.bottom < innerHeight)) return;
    // Right after its target in the page's order, so the Tab key goes from one into the other
    box.classList.add("afloat"); below.replaceChildren(joined ? restOne : rest); if (at instanceof HTMLButtonElement && at !== what.label) at.after(box); else (what.steps ? what.mid : svg).after(box);
    place(box, stage, at, [...stage.querySelectorAll(joined ? ".cy-step > span:first-child, .cy-name, .cy-piece, .cy-rim text" : ".cy-step > span:first-child, .cy-mid, .cy-turn, .cy-pass")].filter((e) => e !== at && !e.contains(at)).map((e) => [e.getBoundingClientRect(), e.closest(".on, .same, .twin, .via") ? 12 : !joined && c?.el.contains(e) ? 3 : 1]));
  }
  // A press brings its box onto the screen where it opened below it
  const reveal = () => { const b = box.isConnected && box.getBoundingClientRect(); if (b && (b.bottom > innerHeight || b.top < 80)) box.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" }); };
  const hold = (what) => { held = held === what ? null : what; show(held); if (held) reveal(); };
  root.addEventListener("keydown", (e) => { if (e.key !== "Escape" || (!held && !box.isConnected)) return; const back = held && box.contains(document.activeElement) ? target(held) : null; held = null; show(null); back?.focus({ preventScroll: true }); });
  box.addEventListener("click", (e) => e.stopPropagation()); box.addEventListener("focusout", (e) => { if (!moving && !held && !box.contains(e.relatedTarget)) show(null); });

  // --- Apart: the smallest ring on which no two words, and no word and the name in the middle, touch
  function radius(c) {
    const n = c.steps.length, H = matchMedia("(pointer: coarse)").matches ? 44 : 34, size = c.steps.map((s) => s.el.offsetWidth), mw = c.mid.offsetWidth / 2 + 4, mh = (c.mid.offsetHeight + c.steps[0].el.firstChild.offsetHeight) / 2 + 3;
    for (let r = 72; ; r += 2) {
      const spots = c.steps.map((_, i) => [r * Math.sin((i / n) * TAU), -r * Math.cos((i / n) * TAU)]);
      if (r > 400 || spots.every(([x, y], i) => { const j = (i + 1) % n, [u, v] = spots[j]; return (Math.abs(x - u) >= (size[i] + size[j]) / 2 + 6 || Math.abs(y - v) >= H) && (Math.abs(x) >= size[i] / 2 + mw || Math.abs(y) >= mh); })) return { r, spots, w: 2 * Math.max(...spots.map(([x], i) => Math.abs(x) + size[i] / 2)), h: 2 * r + H };
    }
  }
  // One ring under another, each with room for the words it was asked for
  function stack() {
    let y = turn.offsetHeight + four.gap / 2;
    cycles.forEach((c, k) => { const f = four.fit[k]; f.x = width / 2; f.y = y + f.h / 2; y += f.h; c.say.style.top = `${y}px`; y += c.say.offsetHeight; f.ny = y + four.gap / 2; c.after.style.top = `${y + four.gap}px`; y += four.gap + c.after.offsetHeight; });
    four.h = y; between();
  }
  // How far a ring reaches toward its neighbor, counting a phase's word that stands in the arrow's way
  function reach(k, dx, dy) {
    const { r, spots } = four.fit[k];
    return Math.max(r + 1, ...spots.map(([x, y], i) => { const word = cycles[k].steps[i].el.firstChild, w = word.offsetWidth / 2, h = word.offsetHeight / 2; return dx ? (Math.abs(y) < h + HEAD ? x * dx + w : 0) : Math.abs(x) < w + HEAD ? y * dy + h : 0; }));
  }
  // The arrow to the next ring stands on the line between the two centers, in the middle of what is open there
  function between() {
    cycles.forEach((c, k) => {
      const f = four.fit[k], j = (k + 1) % cycles.length, o = four.fit[j], [dx, dy] = wide ? [[1, 0], [0, 1], [-1, 0], [0, -1]][k] : [0, 1];
      if (!wide && !j) return;
      const from = dx ? f.x + dx * reach(k, dx, 0) : f.y + (wide || !c.say.offsetHeight ? dy * reach(k, 0, dy) : f.h / 2 + c.say.offsetHeight), to = dx ? o.x - dx * reach(j, -dx, 0) : o.y - dy * reach(j, 0, -dy) - (wide ? 0 : c.after.offsetHeight);
      f.go = dx ? [(from + to) / 2, f.y, dx > 0 ? 0 : 180] : [f.x, (from + to) / 2, dy * 90]; f.open = Math.abs(to - from);
    });
  }
  function apart(g) {
    g.replaceChildren();
    cycles.forEach((c, k) => {
      // Drawn about the ring's own middle, so the whole of it moves with one transform
      const f = four.fit[k], n = c.steps.length, step = TAU / n, r = f.r, pt = (a, q) => [q * Math.sin(a), -q * Math.cos(a)];
      c.marks = draw("g"); g.append(c.marks);
      c.steps.forEach((s, i) => {
        // The arrow stands halfway along the part of the ring the two words leave open
        const a = i * step, clear = (o, dir) => { const box = o.el.offsetWidth / 2 + 3, from = c.steps.indexOf(o) * step; let d = 0; while (d < step && Math.abs(r * (Math.sin(from + dir * d) - Math.sin(from))) < box && Math.abs(r * (Math.cos(from + dir * d) - Math.cos(from))) < 17) d += 0.01; return d; };
        const m = a + (clear(s, 1) + step - clear(c.steps[(i + 1) % n], -1)) / 2;
        c.marks.append(draw("path", { class: "cy-tip", ...head(...pt(m + 2.5 / r, r), m * DEG) }));
        const t = c.steps.findIndex((o) => o.word === s.back.split(",")[0]); s.chord = null; if (t < 0) return;
        // One smooth bend from word to word, inside the ring and clear of the name, cut where it leaves one word and reaches the other
        const to = t * step, far = a - to, near = far < TAU / 4, P = [pt(a, r), pt((a + to) / 2, r * (near ? 0.5 : 0.95)), pt(to, r)], at = (u) => P[0].map((v, j) => (1 - u) ** 2 * v + 2 * u * (1 - u) * P[1][j] + u * u * P[2][j]);
        const inside = (o, [cx, cy], [x, y], pad) => Math.abs(x - cx) < o.el.firstChild.offsetWidth / 2 + pad && Math.abs(y - cy) < o.el.firstChild.offsetHeight / 2 + pad;
        let u = 0, v = 1; while (u < 0.5 && inside(s, P[0], at(u), 1)) u += 0.01; while (v > 0.5 && inside(c.steps[t], P[2], at(v), 4)) v -= 0.01;
        const A = at(u), B = at(v), M = P[0].map((q, j) => (1 - u) * (1 - v) * q + (u + v - 2 * u * v) * P[1][j] + u * v * P[2][j]), f1 = (q) => q.map((n) => n.toFixed(1)).join(" ");
        s.chord = draw("g", { class: "cy-chord" }); const slip = { fail: s, chord: s.chord }; reads(s.chord, () => slip, null); s.chord.append(draw("path", { class: "cy-hit", d: `M${f1(A)}Q${f1(M)} ${f1(B)}` }), draw("path", { class: "cy-back", d: `M${f1(A)}Q${f1(M)} ${f1(B)}` }), draw("path", { class: "cy-back", ...head(...B, Math.atan2(B[1] - M[1], B[0] - M[0]) * DEG) }));
        c.marks.append(s.chord);
      });
      c.next = null; const last = k === cycles.length - 1;
      if (wide || !last) { c.next = draw("g"); c.next.append(draw("path", { class: "cy-go", d: `M-${GO} 0H${GO}M${GO - HEAD} -${HEAD}L${GO} 0L${GO - HEAD} ${HEAD}` })); g.append(c.next); }
    });
    const again = draw("text", { class: "cy-again", dy: ".35em" }, wide ? "Repeat" : ""); again.setAttribute("text-anchor", wide ? "start" : "middle"); g.append(again); four.again = again;
  }

  // --- Joined: steps along the spokes inside the ring, what they cover outside it, turned on the left half so none is upside down
  const spoke = (a) => { const left = a % TAU > Math.PI; return { left, turn: a * DEG + (left ? 90 : -90) }; };
  function loop(gLines, gLeaves) {
    const size = width, longest = (words) => { const probe = draw("text", { class: "cy-piece" }); svg.append(probe); const n = Math.max(...words.map((t) => { probe.textContent = t; return probe.getComputedTextLength(); })), px = parseFloat(getComputedStyle(probe).fontSize); probe.remove(); return [n, px]; };
    const weight = (s) => (wide ? s.tools.length + 0.5 : 1), gap = wide ? 0.075 : 0.09, unit = (TAU - gap * cycles.length) / steps.reduce((t, s) => t + weight(s), 0);
    stage.style.setProperty("--cy-piece-k", 1); stage.style.setProperty("--cy-one-k", 1);
    const [pw, ph] = longest(tools.map((t) => t.tool)); let pk = 1; const edge = wide && parts.length ? 24 : 0;
    if (wide) { pk = Math.min(1, (size * 0.2) / pw); while (pk > 0.5 && (size / 2 - edge - pw * pk - 16) * unit < ph * pk * 1.1) pk -= 0.02; }
    const r = wide ? size / 2 - edge - pw * pk - 18 : size / 2 - 12, inner = r * (wide ? 0.41 : 0.35), word = Math.max(...steps.map((s) => s.el.offsetWidth)), tall = steps[0].el.firstChild.offsetHeight;
    let k = Math.min(1, (r - 12 - inner - 4) / word);
    one = { x: width / 2, r, inner, k, size, y: 0 }; stage.style.setProperty("--cy-piece-k", pk.toFixed(2)); leaves = []; threads = []; rim = [];
    const pt = (q, a) => [q * Math.sin(a), -q * Math.cos(a)], xy = (q, a) => pt(q, a).map((v) => v.toFixed(1)).join(" ");
    let a = 0;
    cycles.forEach((c) => {
      const first = weight(c.steps[0]) * unit / 2; if (c === cycles[0]) a = -first; c.from = a;
      for (const s of c.steps) {
        const span = weight(s) * unit; s.a = a + span / 2; s.start = a; a += span; s.end = a;
        s.tools.forEach((t, j) => {
          const pa = s.a + (j - (s.tools.length - 1) / 2) * (wide ? unit : 0.045); let el;
          if (wide) {
            const { left, turn: deg } = spoke((pa + TAU) % TAU), [x, y] = pt(r + 16, pa);
            el = draw("g", { class: "cy-leaf" }); el.append(draw("path", { class: "cy-tick", d: `M${xy(r + 5, s.a)}Q${xy(r + 9, s.a)} ${xy(r + 13, pa)}` }), draw("text", { class: "cy-piece", transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(2)})`, "text-anchor": left ? "end" : "start", dy: ".35em" }, t.tool));
            reads(el, () => t, null);
          } else { const [cx, cy] = pt(r + 7, pa); el = draw("circle", { class: "cy-leaf cy-speck", r: 1.6, cx, cy }); }
          el.style.setProperty("--i", steps.indexOf(s)); gLeaves.append(el); leaves.push({ t, s, el });
        });
      }
      c.to = a; a += gap;
    });
    // Two neighbors may not touch where the shorter of them ends, nearest the middle
    const fits = () => steps.every((s, i) => { const o = steps[(i + 1) % steps.length], d = Math.abs(o.a - s.a); return (r - 10 - Math.min(s.el.offsetWidth, o.el.offsetWidth) * k) * Math.min(d, TAU - d) >= tall * k * 0.86; });
    while (k > 0.5 && !fits()) k -= 0.02; one.k = k;
    // A line for each pair of phases that use the same tool, from mark to mark, bent toward the middle the farther apart they are
    const join = (t, ends) => ends.forEach((s, j) => { const o = ends[(j + 1) % ends.length]; if (ends.length < 2 || (ends.length === 2 && j)) return; let d = Math.abs(s.a - o.a); d = Math.min(d, TAU - d); const m = Math.atan2(Math.sin(s.a) + Math.sin(o.a), Math.cos(s.a) + Math.cos(o.a)), el = draw("path", { class: "cy-thread", d: `M${xy(r, s.a)}Q${xy(r * (1 - d / Math.PI) * 0.9, m)} ${xy(r, o.a)}` }); gLines.append(el); threads.push({ t, ends, el }); });
    for (const t of tools) join(t, t.phases);
    for (const s of steps) { const [cx, cy] = pt(r, s.a); s.dot = draw("circle", { class: s.person ? "cy-dot cy-theirs" : "cy-dot", r: wide ? 4 : 3, cx, cy }); gLines.append(s.dot); }
    for (const c of cycles) { const tip = c.to + 0.012; gLines.append(draw("path", { class: "cy-tip", ...head(...pt(r, tip), tip * DEG) })); }
    if (!wide) return;
    // Each part's name follows its stretch of the rim, turned on the lower half so none is upside down
    const R = size / 2 - 10, wedge = TAU / parts.length, bow = (q, from, to) => `M${xy(q, from)}A${q} ${q} 0 0 ${to > from ? 1 : 0} ${xy(q, to)}`;
    parts.forEach((p, i) => {
      const m = i * wedge, low = Math.cos(m) < -0.01, el = draw("g", { class: "cy-rim" }), id = `${box.id}-${i}`, side = wedge / 2 - 0.03, word = draw("text", { "text-anchor": "middle" }), way = draw("textPath", { href: `#${id}`, startOffset: "50%" }, p.part);
      word.append(way); el.append(draw("path", { class: "cy-hit", d: bow(R, m - side, m + side) }), draw("path", { id, d: low ? bow(R + 4.5, m + side, m - side) : bow(R - 4.5, m - side, m + side) }), word); gLeaves.append(el);
      const half = word.getComputedTextLength() / 2 / R + 0.03; el.append(draw("path", { class: "cy-edge", d: bow(R, m - side, m - half) + bow(R, m + half, m + side) }));
      reads(el, () => p, null); rim.push({ p, el });
    });
  }

  const layers = { ties: draw("g"), lines: draw("g"), rings: draw("g"), marks: draw("g", { class: "cy-marks" }), leaves: draw("g", { class: "cy-leaves" }) }; svg.append(layers.ties, layers.lines, layers.rings, layers.marks, layers.leaves);
  for (const c of cycles) { c.path = draw("path", { class: "cy-line", pathLength: 1 }); layers.rings.append(c.path); }

  function build() {
    width = stage.clientWidth; if (!width) return;
    stage.classList.remove("wide"); stage.style.setProperty("--cy-k", 1); stage.classList.add("sizing");
    // Never so little, at small sizes, that the 44px over an arrow reaches a word
    const gap = Math.max(52, parseFloat(getComputedStyle(stage).rowGap)); let fit = cycles.map(radius);
    const shrink = (fits, least) => { for (let k = 1; ; k -= 0.04) { stage.style.setProperty("--cy-k", k.toFixed(2)); fit = cycles.map(radius); if (fits() || k <= least) return fits(); } };
    // Two by two, clockwise, where both columns fit with a little less type, and one under another where they don't
    const cols = () => [Math.max(fit[0].w, fit[3].w), Math.max(fit[1].w, fit[2].w)];
    wide = cycles.length === 4 && shrink(() => cols()[0] + cols()[1] + gap <= width, 0.8); stage.classList.toggle("wide", wide); root.classList.toggle("cy-wide", wide);
    if (!wide) shrink(() => Math.max(...fit.map((f) => f.w)) <= width, 0.7);
    four = { fit, gap };
    for (const g of Object.values(layers)) if (g !== layers.rings) g.replaceChildren();
    restOne.textContent = `${wide ? "Outside each phase are the tools and practices it uses, and on the rim the parts of neon1 that use them." : "Each dot outside a phase is a tool or practice it uses."} Choose ${wide ? "any of them" : "a phase"} to light everything it touches.`;
    label(); loop(layers.lines, layers.leaves);
    if (wide) {
      const [left, right] = cols(), x0 = (width - left - right - gap) / 2, top = Math.max(fit[0].h, fit[1].h), low = Math.max(fit[2].h, fit[3].h), h = Math.max(top + gap + low, one.size), y0 = (h - top - gap - low) / 2;
      fit.forEach((f, k) => { f.x = k === 0 || k === 3 ? x0 + left / 2 : x0 + left + gap + right / 2; f.y = k < 2 ? y0 + top / 2 : y0 + top + gap + low / 2; });
      four.h = h; four.cx = x0 + left + gap / 2; four.cy = y0 + top + gap / 2; one.lift = 0; one.y = h / 2; one.h = h; between();
    } else { stack(); one.lift = 14; one.y = turn.offsetHeight + gap / 2 + one.lift + one.size / 2; one.h = one.y + one.size / 2 + one.lift; }
    apart(layers.marks); stage.classList.remove("sizing");
    // Room for the longest text, so the page under the figure never moves
    room();
    show(held); pose();
  }

  function room() {
    let tall = 0; below.style.minHeight = "";
    for (const o of wide || joined ? [...steps, ...parts] : [rest]) { if (o === rest) below.replaceChildren(rest); else { box.classList.remove("afloat"); box.replaceChildren(...say(o)); below.replaceChildren(box); } tall = Math.max(tall, below.offsetHeight); }
    below.style.minHeight = tall ? `${tall}px` : "";
  }

  // Every mark at one moment of the move. The rings unroll into the loop one after another, each word riding its own ring, and what only one
  // view has fades out before the move or in after it
  function pose() {
    const away = 1 - part(at, 0, 0.2), come = part(at, 0.72, 1), all = ease(part(at, 0.1, 0.8)), h = mix(four.h, one.h, all);
    // Words quiet down while the rings cross, so the eye follows the lines and never reads two at once
    const quiet = Math.min(part(at, 0.12, 0.35), 1 - part(at, 0.55, 0.78));
    stage.style.height = `${h.toFixed(1)}px`; svg.setAttribute("viewBox", `0 0 ${width} ${h.toFixed(1)}`);
    cycles.forEach((c, k) => {
      const f = four.fit[k], late = [0, 0.03, 0.07, 0.03][k] ?? 0, go = ease(part(at, 0.1 + late, 0.7 + late)), n = c.steps.length, spot = (a) => [one.x + one.r * Math.sin(a), one.y - one.r * Math.cos(a)];
      const pair = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
      // A ring opens at the top and straightens about its lowest point while that point travels to the middle of its stretch of the loop
      const m = (c.from + c.to) / 2, swing = ((m - Math.PI + TAU * 1.5) % TAU) - Math.PI, face = Math.PI + swing * go, R = mix(f.r, one.r, go), A = mix(TAU, c.to - c.from, go), [mx, my] = spot(m);
      const ox = mix(f.x, mx, go) - R * Math.sin(face), oy = mix(f.y + f.r, my, go) + R * Math.cos(face), on = (u, d = 0) => { const a = face + (u - 0.5) * A; return [ox + (R - d) * Math.sin(a), oy - (R - d) * Math.cos(a)]; };
      c.path.setAttribute("d", go === 0 ? `M${pair(on(0))}A${R} ${R} 0 0 1 ${pair(on(0.5))}A${R} ${R} 0 0 1 ${pair(on(1))}` : `M${pair(on(0))}A${R.toFixed(1)} ${R.toFixed(1)} 0 ${A > Math.PI ? 1 : 0} 1 ${pair(on(1))}`);
      const size = mix(1, one.k, go);
      c.steps.forEach((s, i) => {
        const { turn: deg } = spoke((s.a + TAU) % TAU), [x, y] = on(mix(i / n, (s.a - c.from) / (c.to - c.from), go), go * (10 + (s.el.offsetWidth * one.k) / 2));
        const lean = deg > 180 ? deg - 360 : deg;
        s.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${(lean * go).toFixed(2)}deg) scale(${size.toFixed(3)})`; s.el.style.opacity = quiet ? 1 - 0.8 * quiet : "";
      });
      // The name goes with its ring to the corner beside its stretch of the loop, level and outside every line
      const [ex, ey] = [[1, -1], [1, 1], [-1, 1], [-1, -1]][k] ?? [0, 0];
      c.mid.style.transform = `translate(${mix(f.x, one.x + ex * (one.size - c.label.offsetWidth) / 2, go).toFixed(1)}px, ${mix(f.y, one.y + ey * ((one.size - c.label.offsetHeight) / 2 + one.lift), go).toFixed(1)}px) translate(-50%, -50%)`;
      c.label.style.transform = `translateY(${(((c.mid.offsetHeight - c.label.offsetHeight) / 2) * go).toFixed(1)}px)`; c.label.style.opacity = 1 - quiet; c.asks.style.opacity = away; c.say.style.opacity = away;
      c.marks.setAttribute("transform", `translate(${f.x.toFixed(1)} ${f.y.toFixed(1)})`); c.marks.style.opacity = away;
      if (c.next) {
        const [x, y, deg] = f.go;
        c.next.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg})`); c.next.style.opacity = away;
      }
      const over = f.go ?? [f.x, f.ny]; c.pass.style.transform = `translate(${over[0].toFixed(1)}px, ${over[1].toFixed(1)}px) translate(-50%, -50%)`; c.pass.style.opacity = away;
    });
    const end = four.fit.at(-1); four.again.setAttribute("x", wide ? end.x + 18 : end.x); four.again.setAttribute("y", wide ? end.go[1] : end.ny); four.again.style.opacity = away;
    layers.lines.setAttribute("transform", `translate(${one.x} ${one.y})`); layers.leaves.setAttribute("transform", `translate(${one.x} ${one.y})`);
    layers.lines.style.opacity = come; layers.leaves.style.opacity = come ? 1 : 0; stage.style.setProperty("--come", come.toFixed(3));
    stage.classList.toggle("joined", at > 0.5); root.classList.toggle("cy-one", at > 0.5);
    const d = (one.inner - 6) * 2, open = part(all, 0.35, 1); hub.style.width = hub.style.height = `${d}px`; hub.style.paddingBottom = wide ? `${d * 0.44}px` : ""; hub.style.transform = `translate(${one.x}px, ${one.y}px) translate(-50%, -50%) scale(${open.toFixed(3)})`; hub.style.opacity = open;
    turn.style.setProperty("--cy-shrink", wide ? mix(1, 0.78, all).toFixed(3) : 1); turn.style.transform = wide ? `translate(${mix(four.cx, one.x, all).toFixed(1)}px, ${mix(four.cy, one.y + one.inner * 0.3, all).toFixed(1)}px) translate(-50%, -50%) scale(${mix(1, 0.78, all).toFixed(3)})` : `translate(${width / 2}px, 0) translateX(-50%)`;
  }
  function label() { says.textContent = wide ? (joined ? "Separate" : "Combine") : joined ? "Separate into four" : "Combine into one loop"; turn.classList.toggle("out", joined); turn.firstChild.setAttribute("viewBox", wide ? "-26 -26 52 52" : "-15 -15 30 30"); }
  turn.onclick = () => {
    joined = !joined; held = null; label(); if (!wide) room(); show(null);
    cancelAnimationFrame(raf); if (still()) { at = joined ? 1 : 0; pose(); return; }
    let last = 0;
    const tick = (now) => { if (last) at = Math.min(1, Math.max(0, at + ((joined ? 1 : -1) * Math.min(40, now - last)) / MOVE)); last = now; pose(); if (at !== (joined ? 1 : 0)) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
  };
  // In the loop a finger or a click anywhere in a step's wedge chooses it, and a finger can slide around it
  const under = (e) => { const b = svg.getBoundingClientRect(), x = e.clientX - b.left - one.x, y = e.clientY - b.top - one.y, a = Math.atan2(x, -y), d = Math.hypot(x, y); return joined && d > one.inner && d < one.r + 14 ? steps.find((s) => [a, a + TAU].some((v) => v >= s.start && v < s.end)) : null; };
  let slide = false;
  stage.onclick = (e) => { const s = under(e); if (!slide) hold(s ?? held); slide = false; };
  svg.onpointerdown = (e) => { slide = false; if (e.pointerType !== "mouse") svg.dataset.down = ""; };
  svg.onpointermove = (e) => { if (!("down" in svg.dataset)) return; const s = under(e); if (s && s !== held) { slide = true; held = s; show(s); } };
  svg.onpointerup = svg.onpointercancel = () => delete svg.dataset.down;

  // Building changes the stage's height, so it waits for the next frame: Safari reports a resize answered inside its own observer as an error
  new ResizeObserver(() => requestAnimationFrame(() => { if (stage.clientWidth !== width) build(); })).observe(stage);
  // Each ring draws itself once, clockwise from the top, as it comes into view, and the button's arrows reach in once after them
  const watch = new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) { const c = cycles.find((o) => o.mid === e.target); if (c) c.path.classList.add("seen"); else turn.classList.add("hint"); watch.unobserve(e.target); } }, { threshold: 0.35 });
  for (const c of cycles) watch.observe(c.mid); watch.observe(turn);
  new MutationObserver(build).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
  document.fonts?.ready.then(build);
}
for (const root of document.querySelectorAll(".cy")) { const list = root.querySelector("details"); list.open = false; list.classList.add("n1-fold", "n1-more"); figure(root); }
