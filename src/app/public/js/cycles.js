// js/cycles.js - Draws a post's cycles (css/cycles.css) from the list inside the figure, in two views with one set of words. Apart, each cycle
// is its own ring, with a person's steps filled and a dashed arrow where a failed check goes back. Joined, the four rings unroll into one
// loop, with what each step covers around it and a line between the steps that share a word. The button in the middle moves between them.

const NS = "http://www.w3.org/2000/svg", TAU = Math.PI * 2, DEG = 360 / TAU, MOVE = 1300;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
const make = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === "button") e.type = "button"; return e; };
const draw = (tag, attrs = {}, text = "") => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text) e.textContent = text; return e; };
const and = (words) => words.join(", ").replace(/, ([^,]*)$/, words.length > 2 ? ", and $1" : " and $1");
const COUNT = ["", "one", "two", "three", "four", "five", "six"];
const head = (x, y, turn) => ({ transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)})`, d: "M-4 -4.5L2 0L-4 4.5" });
// Where a stretch of the whole move stands, from 0 to 1, and the same eased at both ends
const part = (t, from, to) => Math.min(1, Math.max(0, (t - from) / (to - from))), ease = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2), mix = (a, b, k) => a + (b - a) * k;

// The button's arrows. Each is a stretch of a longer line, so the hover slides the stretch along it: the point reaches on by as much as the tail draws in
function arrows() {
  const svg = draw("svg", { viewBox: "-32 -32 64 64", "aria-hidden": "true" }), corners = draw("g", { class: "cy-corners" }), stack = draw("g", { class: "cy-stack" });
  const arrow = (g, turn, d, end, start) => { const a = draw("g", { transform: turn }); a.append(draw("path", { class: "cy-stem", d }), draw("path", { class: "cy-in", d: end }), draw("path", { class: "cy-out", d: start })); g.append(a); };
  for (const turn of ["", "scale(-1 1)", "scale(1 -1)", "scale(-1 -1)"]) arrow(corners, turn, "M-24 -30V-26C-24 -15 -18 -9 -9 -9H-3.5", "M-12.5 -15L-6.5 -9L-12.5 -3", "M-30 -21L-24 -27L-18 -21");
  for (const turn of ["", "scale(1 -1)"]) arrow(stack, turn, "M0 -28V-3", "M-7 -13L0 -6L7 -13", "M-7 -18L0 -25L7 -18");
  // How long each line is, for the stretch of it that shows
  svg.append(corners, stack); for (const stem of svg.querySelectorAll(".cy-stem")) stem.style.strokeDasharray = `${stem.getTotalLength() - 3} 99`;
  return svg;
}

function figure(root) {
  const text = (e, q) => e.querySelector(q).textContent, stage = make("div", "cy-stage"), below = make("div", "cy-say");
  const cycles = [...root.querySelectorAll("[data-cycle]")].map((c) => ({ name: text(c, "[data-name]"), line: text(c, "[data-line]"), steps: [...c.querySelectorAll("[data-step]")].map((s) => ({ word: text(s, "[data-word]"), does: text(s, "[data-does]"), covers: [...s.querySelectorAll("[data-piece]")].map((p) => p.textContent), person: "person" in s.dataset, back: s.dataset.back ?? "" })) }));
  const steps = cycles.flatMap((c) => c.steps.map((s) => Object.assign(s, { c }))), homes = (word) => steps.filter((s) => s.word === word), uses = (piece) => steps.filter((s) => s.covers.includes(piece));

  const svg = draw("svg", { class: "cy-lines", "aria-hidden": "true" }), hub = make("div", "cy-hub"), kicker = make("span"), title = make("b"), turn = make("button", "cy-turn"), says = make("span");
  hub.ariaHidden = "true"; hub.append(kicker, title); turn.append(arrows(), says); stage.append(svg, hub, turn);
  for (const c of cycles) {
    c.el = make("div", "cy-ring"); c.el.role = "group"; c.el.ariaLabel = `${c.name}: ${c.line}`;
    c.mid = make("div", "cy-mid"); c.label = make("b", "", c.name); c.asks = make("span", "", c.line); c.mid.append(c.label, c.asks); c.say = make("div", "cy-say"); c.el.append(c.mid);
    c.steps.forEach((s, i) => {
      s.el = make("button", s.person ? "cy-step cy-person" : "cy-step"); s.el.append(make("span", "", s.word)); s.el.ariaPressed = "false"; s.el.tabIndex = i ? -1 : 0;
      if (s.person) s.el.append(make("span", "kc-sr", ", a person decides"));
      s.el.onclick = () => hold(s);
      s.el.onpointerenter = (e) => e.pointerType === "mouse" && show(s); s.el.onpointerleave = (e) => e.pointerType === "mouse" && show(held);
      s.el.onkeydown = (e) => { const go = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!go) return; e.preventDefault(); const all = joined ? steps : c.steps, to = all[(all.indexOf(s) + go + all.length) % all.length]; for (const o of to.c.steps) o.el.tabIndex = o === to ? 0 : -1; to.el.focus(); };
      c.el.append(s.el);
    });
    c.el.append(c.say); stage.append(c.el);
  }
  const key = make("p", "cy-key"), item = (mark, words, cls = "") => { const e = make("span", cls); e.append(mark, words); key.append(e); }, dash = draw("svg", { viewBox: "0 0 34 12", "aria-hidden": "true" }), line = draw("svg", { viewBox: "0 0 34 12", "aria-hidden": "true" });
  dash.append(draw("path", { class: "cy-back", d: "M2 6H29" }), draw("path", { class: "cy-back cy-tip", ...head(30, 6, 0) })); line.append(draw("path", { class: "cy-line", d: "M2 10Q17 0 32 10" }));
  item(make("i", "cy-mark cy-plain"), "AI does the work"); item(make("i", "cy-mark"), "A person decides"); item(dash, "A failed check goes back", "cy-apart"); item(line, "Two steps share a word", "cy-joined");
  root.prepend(key, stage, below);

  // held is what was pressed, a step or a word a step covers. at is where the move stands: 0 is four rings, 1 is one loop
  let held = null, lit = null, width = 0, wide = false, joined = false, at = 0, raf = 0, four = null, one = null, leaves = [], threads = [];
  const shared = [...new Set(steps.map((s) => s.word))].filter((w) => homes(w).length > 1), counts = [...new Set(shared.map((w) => homes(w).length))].sort((a, b) => b - a);
  const rest = make("p"), restOne = make("p", "", "Choose a step, or a word around the loop, to see everywhere it runs.");
  rest.append(`Choose a step to see what it asks for. ${counts.map((n) => { const w = shared.filter((x) => homes(x).length === n); return `${and(w)} ${w.length > 1 ? "are" : "is"} in ${n === cycles.length ? "all " : ""}${COUNT[n] ?? n}`; }).join(". ")}.`);
  const lower = (p) => (p === "UI/UX" ? p : p.toLowerCase()), place = (s) => `${s.word} (${s.c.name})`;

  function say(what) {
    const lines = [make("p"), make("p")];
    if (typeof what === "string") { const u = uses(what); lines[0].append(make("b", "", what), u.length > 1 ? ` runs through ${and(u.map(place))}.` : ` is part of ${place(u[0])}.`); lines.pop(); return lines; }
    const others = homes(what.word).filter((o) => o !== what).map((o) => o.c.name);
    lines[0].append(make("b", "", `${what.word}.`), ` ${what.does}`);
    lines[1].append([what.person ? "A person decides." : "", what.back ? `If it fails, back to ${what.back}.` : "", others.length ? `Also a step in ${and(others)}.` : "", `Covers ${and(what.covers.map(lower))}.`].filter(Boolean).join(" "));
    return lines;
  }
  function show(what) {
    lit = what; const piece = typeof what === "string" ? what : "", s = piece ? null : what;
    for (const o of steps) { const same = Boolean(s) && o !== s && o.word === s.word; o.el.classList.toggle("on", o === s); o.el.classList.toggle("same", same || (piece !== "" && o.covers.includes(piece))); o.el.ariaPressed = String(o === held); o.chord?.classList.toggle("on", o === s); o.dot?.classList.toggle("on", o === s || same || (piece !== "" && o.covers.includes(piece))); }
    for (const l of leaves) { l.el.classList.toggle("on", piece ? l.name === piece : l.s === s); l.el.classList.toggle("twin", Boolean(s) && l.s !== s && s.covers.includes(l.name)); }
    for (const t of threads) t.el.classList.toggle("on", piece ? t.name === piece : Boolean(s) && t.ends.includes(s));
    kicker.textContent = s ? s.c.name : piece ? "Shared word" : "Four cycles"; title.textContent = s ? s.word : piece || "One loop";
    if (piece && uses(piece).length < 2) kicker.textContent = uses(piece)[0].word;
    const under = wide || joined; below.replaceChildren(...(under && what ? say(what) : [joined ? restOne : rest]));
    for (const c of cycles) c.say.replaceChildren(...(!under && s?.c === c ? say(s) : []));
    if (!wide && !joined && four) { stack(); pose(); }
  }
  const hold = (what) => { held = held === what ? null : what; show(held); };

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
    cycles.forEach((c, k) => { const f = four.fit[k]; f.x = width / 2; f.y = y + f.h / 2; y += f.h; c.say.style.top = `${y}px`; y += c.say.offsetHeight; f.ny = y + four.gap / 2; y += four.gap; });
    four.h = y;
  }
  function apart(g) {
    g.replaceChildren();
    cycles.forEach((c, k) => {
      // Drawn about the ring's own middle, so the whole of it moves with one transform
      const f = four.fit[k], n = c.steps.length, step = TAU / n, r = f.r, pt = (a, q) => [q * Math.sin(a), -q * Math.cos(a)], xy = (a, q) => pt(a, q).map((v) => v.toFixed(1)).join(" ");
      c.marks = draw("g"); g.append(c.marks);
      c.steps.forEach((s, i) => {
        // The arrow stands halfway along the part of the ring the two words leave open
        const a = i * step, clear = (o, dir) => { const box = o.el.offsetWidth / 2 + 3, from = c.steps.indexOf(o) * step; let d = 0; while (d < step && Math.abs(r * (Math.sin(from + dir * d) - Math.sin(from))) < box && Math.abs(r * (Math.cos(from + dir * d) - Math.cos(from))) < 17) d += 0.01; return d; };
        const m = a + (clear(s, 1) + step - clear(c.steps[(i + 1) % n], -1)) / 2;
        c.marks.append(draw("path", { class: "cy-tip", ...head(...pt(m, r), m * DEG) }));
        const t = c.steps.findIndex((o) => o.word === s.back.split(",")[0]); s.chord = null; if (t < 0) return;
        const to = t * step, far = a - to, q = r - 20, near = far < TAU / 4, start = near ? a - 0.06 : a, end = near ? to + 0.2 : to, [ex, ey] = pt(end, near ? q : r - 24);
        const bend = near ? [pt((a + to) / 2, r * 0.6), pt((a + to) / 2, r * 0.6)] : [pt(a - far * 0.25, r * 0.68), pt(to + far * 0.28, r * 0.81)];
        s.chord = draw("g", { class: "cy-chord" }); s.chord.append(draw("path", { class: "cy-back", d: `M${xy(start, near ? q : r - 24)}C${bend.flat().map((v) => v.toFixed(1)).join(" ")} ${ex.toFixed(1)} ${ey.toFixed(1)}` }), draw("path", { class: "cy-back cy-tip", ...head(ex, ey, Math.atan2(ey - bend[1][1], ex - bend[1][0]) * DEG) }));
        c.marks.append(s.chord);
      });
      c.next = null; const last = k === cycles.length - 1;
      if (wide || !last) { c.next = draw("g"); c.next.append(draw("path", { class: "cy-go", d: "M-11 0H11M4 -7L11 0L4 7" })); g.append(c.next); }
    });
    const again = draw("text", { class: "cy-again", dy: ".35em" }, wide ? "Repeat" : `Repeat, from ${cycles[0].name}`); again.setAttribute("text-anchor", wide ? "start" : "middle"); g.append(again); four.again = again;
  }

  // --- Joined: steps along the spokes inside the ring, what they cover outside it, turned on the left half so none is upside down
  const spoke = (a) => { const left = a % TAU > Math.PI; return { left, turn: a * DEG + (left ? 90 : -90) }; };
  function loop(gLines, gLeaves) {
    const size = width, longest = (words) => { const probe = draw("text", { class: "cy-piece" }); svg.append(probe); const n = Math.max(...words.map((t) => { probe.textContent = t; return probe.getComputedTextLength(); })), px = parseFloat(getComputedStyle(probe).fontSize); probe.remove(); return [n, px]; };
    const weight = (s) => (wide ? s.covers.length + 0.5 : 1), gap = wide ? 0.075 : 0.09, unit = (TAU - gap * cycles.length) / steps.reduce((t, s) => t + weight(s), 0);
    stage.style.setProperty("--cy-piece-k", 1); stage.style.setProperty("--cy-one-k", 1);
    const [pw, ph] = longest(steps.flatMap((s) => s.covers)); let pk = 1;
    if (wide) { pk = Math.min(1, (size * 0.2) / pw); while (pk > 0.5 && (size / 2 - pw * pk - 16) * unit < ph * pk * 1.1) pk -= 0.02; }
    const r = wide ? size / 2 - pw * pk - 18 : size / 2 - 12, named = width >= 310, inner = r * (wide ? 0.41 : named ? 0.37 : 0.3), word = Math.max(...steps.map((s) => s.el.offsetWidth)), tall = steps[0].el.firstChild.offsetHeight;
    let k = Math.min(1, (r - 12 - inner - (named ? 24 : 4)) / word); while (k > 0.55 && r * 0.7 * unit * (wide ? 2.5 : 1) < tall * k * (named ? 0.86 : 1.05)) k -= 0.02; kicker.hidden = !named;
    one = { named, x: width / 2, r, inner, k, size, y: 0 }; stage.style.setProperty("--cy-piece-k", pk.toFixed(2)); leaves = []; threads = [];
    const pt = (q, a) => [q * Math.sin(a), -q * Math.cos(a)], xy = (q, a) => pt(q, a).map((v) => v.toFixed(1)).join(" ");
    let a = 0;
    cycles.forEach((c) => {
      const first = weight(c.steps[0]) * unit / 2; if (c === cycles[0]) a = -first; c.from = a;
      for (const s of c.steps) {
        const span = weight(s) * unit; s.a = a + span / 2; s.start = a; a += span; s.end = a;
        s.covers.forEach((name, j) => {
          const pa = s.a + (j - (s.covers.length - 1) / 2) * (wide ? unit : 0.045); let el;
          if (wide) {
            const { left, turn: deg } = spoke((pa + TAU) % TAU), [x, y] = pt(r + 16, pa);
            el = draw("g", { class: "cy-leaf" }); el.append(draw("path", { class: "cy-tick", d: `M${xy(r + 5, s.a)}Q${xy(r + 9, s.a)} ${xy(r + 13, pa)}` }), draw("text", { class: "cy-piece", transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(2)})`, "text-anchor": left ? "end" : "start", dy: ".35em" }, name));
            el.onclick = (e) => { e.stopPropagation(); hold(name); }; el.onpointerenter = (e) => e.pointerType === "mouse" && show(name); el.onpointerleave = (e) => e.pointerType === "mouse" && show(held);
          } else { const [cx, cy] = pt(r + 7, pa); el = draw("circle", { class: "cy-leaf cy-speck", r: 1.6, cx, cy }); }
          el.style.setProperty("--i", steps.indexOf(s)); gLeaves.append(el); leaves.push({ name, s, el });
        });
      }
      c.to = a; a += gap;
    });
    // A line for each pair of steps that share a word, from mark to mark, bent toward the middle the farther apart they are
    const join = (name, ends) => ends.forEach((s, j) => { const o = ends[(j + 1) % ends.length]; if (ends.length < 2 || (ends.length === 2 && j)) return; let d = Math.abs(s.a - o.a); d = Math.min(d, TAU - d); const m = Math.atan2(Math.sin(s.a) + Math.sin(o.a), Math.cos(s.a) + Math.cos(o.a)), el = draw("path", { class: "cy-thread", d: `M${xy(r, s.a)}Q${xy(r * (1 - d / Math.PI) * 0.9, m)} ${xy(r, o.a)}` }); gLines.append(el); threads.push({ name, ends, el }); });
    for (const name of new Set(steps.flatMap((s) => s.covers))) join(name, uses(name));
    for (const w of shared) join(w, homes(w));
    for (const s of steps) { const [cx, cy] = pt(r, s.a); s.dot = draw("circle", { class: s.person ? "cy-dot cy-theirs" : "cy-dot", r: wide ? 4 : 3, cx, cy }); gLines.append(s.dot); }
    for (const c of cycles) { const tip = c.to + 0.012; gLines.append(draw("path", { class: "cy-tip", ...head(...pt(r, tip), tip * DEG) })); }
  }

  const layers = { lines: draw("g"), rings: draw("g"), marks: draw("g"), leaves: draw("g", { class: "cy-leaves" }) }; svg.append(layers.lines, layers.rings, layers.marks, layers.leaves);
  for (const c of cycles) { c.path = draw("path", { class: "cy-line", pathLength: 1 }); layers.rings.append(c.path); }

  function build() {
    width = stage.clientWidth; if (!width) return;
    stage.classList.remove("wide"); stage.style.setProperty("--cy-k", 1); stage.classList.add("sizing");
    const gap = parseFloat(getComputedStyle(stage).rowGap); let fit = cycles.map(radius);
    const shrink = (fits, least) => { for (let k = 1; ; k -= 0.04) { stage.style.setProperty("--cy-k", k.toFixed(2)); fit = cycles.map(radius); if (fits() || k <= least) return fits(); } };
    // Two by two, clockwise, where both columns fit with a little less type, and one under another where they don't
    const cols = () => [Math.max(fit[0].w, fit[3].w), Math.max(fit[1].w, fit[2].w)];
    wide = cycles.length === 4 && shrink(() => cols()[0] + cols()[1] + gap <= width, 0.8); stage.classList.toggle("wide", wide);
    if (!wide) shrink(() => Math.max(...fit.map((f) => f.w)) <= width, 0.7);
    four = { fit, gap };
    for (const g of Object.values(layers)) if (g !== layers.rings) g.replaceChildren();
    label(); loop(layers.lines, layers.leaves);
    if (wide) {
      const [left, right] = cols(), x0 = (width - left - right - gap) / 2, top = Math.max(fit[0].h, fit[1].h), low = Math.max(fit[2].h, fit[3].h), h = Math.max(top + gap + low, one.size), y0 = (h - top - gap - low) / 2;
      fit.forEach((f, k) => { f.x = k === 0 || k === 3 ? x0 + left / 2 : x0 + left + gap + right / 2; f.y = k < 2 ? y0 + top / 2 : y0 + top + gap + low / 2; });
      four.h = h; four.cx = x0 + left + gap / 2; four.cy = y0 + top + gap / 2; one.y = h / 2; one.h = h;
    } else { stack(); one.y = turn.offsetHeight + gap / 2 + one.size / 2; one.h = one.y + one.size / 2; }
    apart(layers.marks); stage.classList.remove("sizing");
    // Room for the longest text, so the page under the figure never moves
    below.style.minHeight = ""; if (wide || joined) { let tall = 0; for (const s of steps) { below.replaceChildren(...say(s)); tall = Math.max(tall, below.offsetHeight); } below.style.minHeight = `${tall}px`; }
    show(held); pose();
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
      // The name goes with its ring and stands along the inside of its stretch
      const low = Math.cos(m) < 0, q = one.inner + 13, slant = (((m * DEG + (low ? 180 : 0)) + 540) % 360) - 180, nk = Math.min(0.8, ((one.inner + 13) * (c.to - c.from) * 0.92) / c.label.offsetWidth);
      c.mid.style.transform = `translate(${mix(f.x, one.x + q * Math.sin(m), go).toFixed(1)}px, ${mix(f.y, one.y - q * Math.cos(m), go).toFixed(1)}px) translate(-50%, -50%) rotate(${(slant * go).toFixed(2)}deg)`;
      c.label.style.transform = `translateY(${(((c.mid.offsetHeight - c.label.offsetHeight) / 2) * go).toFixed(1)}px) scale(${mix(1, nk, go).toFixed(3)})`; c.label.style.opacity = (one.named ? 1 : 1 - go) * (1 - quiet); c.asks.style.opacity = away; c.say.style.opacity = away;
      c.marks.setAttribute("transform", `translate(${f.x.toFixed(1)} ${f.y.toFixed(1)})`); c.marks.style.opacity = away;
      if (c.next) {
        const [x, y, deg] = wide ? [[four.cx, f.y, 0], [f.x, four.cy, 90], [four.cx, f.y, 180], [f.x, four.cy, 270]][k] : [f.x, f.ny, 90];
        c.next.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg})`); c.next.style.opacity = away;
      }
    });
    const end = four.fit.at(-1); four.again.setAttribute("x", wide ? end.x + 18 : end.x); four.again.setAttribute("y", wide ? four.cy : end.ny); four.again.style.opacity = away;
    layers.lines.setAttribute("transform", `translate(${one.x} ${one.y})`); layers.leaves.setAttribute("transform", `translate(${one.x} ${one.y})`);
    layers.lines.style.opacity = come; layers.leaves.style.opacity = come ? 1 : 0; stage.style.setProperty("--come", come.toFixed(3));
    stage.classList.toggle("joined", at > 0.5); root.classList.toggle("cy-one", at > 0.5);
    const d = (one.inner - 6) * 2, open = part(all, 0.35, 1); hub.style.width = hub.style.height = `${d}px`; hub.style.paddingBottom = wide ? `${d * 0.44}px` : ""; hub.style.transform = `translate(${one.x}px, ${one.y}px) translate(-50%, -50%) scale(${open.toFixed(3)})`; hub.style.opacity = open;
    turn.style.transform = wide ? `translate(${mix(four.cx, one.x, all).toFixed(1)}px, ${mix(four.cy, one.y + one.inner * 0.3, all).toFixed(1)}px) translate(-50%, -50%) scale(${mix(1, 0.78, all).toFixed(3)})` : `translate(${width / 2}px, 0) translateX(-50%)`;
  }
  function label() { says.textContent = wide ? (joined ? "Separate" : "Combine") : joined ? "Separate into four" : "Combine into one loop"; turn.classList.toggle("out", joined); }
  turn.onclick = () => {
    joined = !joined; if (typeof held === "string") held = null; label(); show(held);
    if (wide || joined) below.style.minHeight ||= `${below.offsetHeight}px`; else below.style.minHeight = "";
    cancelAnimationFrame(raf); if (still()) { at = joined ? 1 : 0; pose(); return; }
    let last = 0;
    const tick = (now) => { if (last) at = Math.min(1, Math.max(0, at + ((joined ? 1 : -1) * Math.min(40, now - last)) / MOVE)); last = now; pose(); if (at !== (joined ? 1 : 0)) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
  };
  // In the loop a finger or a click anywhere in a step's wedge chooses it, and a finger can slide around it
  const under = (e) => { const b = svg.getBoundingClientRect(), x = e.clientX - b.left - one.x, y = e.clientY - b.top - one.y, a = Math.atan2(x, -y), d = Math.hypot(x, y); return joined && d > one.inner && d < one.r + 14 ? steps.find((s) => [a, a + TAU].some((v) => v >= s.start && v < s.end)) : null; };
  let slide = false;
  svg.onclick = (e) => { const s = under(e); if (s && !slide) hold(s); slide = false; };
  svg.onpointerdown = (e) => { slide = false; if (e.pointerType !== "mouse") svg.dataset.down = ""; };
  svg.onpointermove = (e) => { if (!("down" in svg.dataset)) return; const s = under(e); if (s && s !== held) { slide = true; held = s; show(s); } };
  svg.onpointerup = svg.onpointercancel = () => delete svg.dataset.down;

  new ResizeObserver(() => { if (stage.clientWidth !== width) build(); }).observe(stage);
  // Each ring draws itself once, clockwise from the top, as it comes into view, and the button's arrows reach in once after them
  const watch = new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) { const c = cycles.find((o) => o.mid === e.target); if (c) c.path.classList.add("seen"); else turn.classList.add("hint"); watch.unobserve(e.target); } }, { threshold: 0.35 });
  for (const c of cycles) watch.observe(c.mid); watch.observe(turn);
  new MutationObserver(build).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
  document.fonts?.ready.then(build);
}
for (const root of document.querySelectorAll(".cy")) { const list = root.querySelector("details"); list.open = false; list.classList.add("n1-fold", "n1-more"); figure(root); }
