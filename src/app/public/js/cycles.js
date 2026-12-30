// js/cycles.js - Draws a post's cycles (css/cycles.css) as rings in a chain, from the list inside the figure: each step a word on its ring,
// the first at 12 o'clock. A filled step is a person's, and a dashed arrow shows where a failed check sends the work back.

const NS = "http://www.w3.org/2000/svg", TAU = Math.PI * 2;
const make = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === "button") e.type = "button"; return e; };
const draw = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const and = (words) => words.join(", ").replace(/, ([^,]*)$/, words.length > 2 ? ", and $1" : " and $1");
const COUNT = ["", "one", "two", "three", "four", "five", "six"];
const head = (x, y, turn) => ({ transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)})`, d: "M-4 -4.5L2 0L-4 4.5" });

function figure(root) {
  const text = (e, q) => e.querySelector(q).textContent, stage = make("div", "cy-stage"), below = make("div", "cy-say");
  const cycles = [...root.querySelectorAll("[data-cycle]")].map((c) => ({ name: text(c, "[data-name]"), line: text(c, "[data-line]"), steps: [...c.querySelectorAll("[data-step]")].map((s) => ({ word: text(s, "[data-word]"), does: text(s, "[data-does]"), covers: [...s.querySelectorAll("[data-piece]")].map((p) => p.textContent), person: "person" in s.dataset, back: s.dataset.back ?? "" })) }));
  const steps = cycles.flatMap((c) => c.steps.map((s) => Object.assign(s, { c }))), homes = (word) => steps.filter((s) => s.word === word);

  for (const c of cycles) {
    c.el = make("div", "cy-ring"); c.el.role = "group"; c.el.ariaLabel = `${c.name}: ${c.line}`;
    c.dial = make("div", "cy-dial"); c.svg = draw("svg", { "aria-hidden": "true" }); c.mid = make("div", "cy-mid"); c.mid.append(make("b", "", c.name), make("span", "", c.line)); c.say = make("div", "cy-say"); c.next = make("span", "cy-next"); c.next.ariaHidden = "true";
    c.dial.append(c.svg, c.mid);
    c.steps.forEach((s, i) => {
      s.el = make("button", s.person ? "cy-step cy-person" : "cy-step"); s.el.append(make("span", "", s.word)); s.el.ariaPressed = "false"; s.el.tabIndex = i ? -1 : 0;
      if (s.person) s.el.append(make("span", "kc-sr", ", a person decides"));
      s.el.onclick = () => { held = held === s ? null : s; show(held); };
      s.el.onpointerenter = (e) => e.pointerType === "mouse" && show(s); s.el.onpointerleave = (e) => e.pointerType === "mouse" && show(held);
      s.el.onkeydown = (e) => { const go = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!go) return; e.preventDefault(); const to = c.steps[(i + go + c.steps.length) % c.steps.length]; s.el.tabIndex = -1; to.el.tabIndex = 0; to.el.focus(); };
      c.dial.append(s.el);
    });
    c.el.append(c.dial, c.say, c.next); stage.append(c.el);
  }
  const key = make("p", "cy-key"), ai = make("span"), one = make("span"), two = make("span"), dash = draw("svg", { viewBox: "0 0 34 12", "aria-hidden": "true" });
  dash.append(draw("path", { class: "cy-back", d: "M2 6H29" }), draw("path", { class: "cy-back cy-tip", ...head(30, 6, 0) }));
  ai.append(make("i", "cy-mark cy-plain"), "AI does the work"); one.append(make("i", "cy-mark"), "A person decides"); two.append(dash, "A failed check goes back"); key.append(ai, one, two);
  root.prepend(key, stage, below);

  let held = null, width = 0, wide = false;
  // The steps that stand in more than one cycle, said once while nothing is pressed
  const shared = [...new Set(steps.map((s) => s.word))].filter((w) => homes(w).length > 1), counts = [...new Set(shared.map((w) => homes(w).length))].sort((a, b) => b - a);
  const rest = make("p"); if (shared.length) rest.append(`Choose a step to see what it asks for. ${counts.map((n) => { const w = shared.filter((x) => homes(x).length === n); return `${and(w)} ${w.length > 1 ? "are" : "is"} in ${n === cycles.length ? "all " : ""}${COUNT[n] ?? n}`; }).join(". ")}.`);

  function say(s) {
    const lines = [make("p"), make("p")], others = homes(s.word).filter((o) => o !== s).map((o) => o.c.name);
    lines[0].append(make("b", "", `${s.word}.`), ` ${s.does}`);
    lines[1].append([s.person ? "A person decides." : "", s.back ? `If it fails, back to ${s.back}.` : "", others.length ? `Also a step in ${and(others)}.` : "", `Covers ${and(s.covers.map((p) => (p === "UI/UX" ? p : p.toLowerCase())))}.`].filter(Boolean).join(" "));
    return lines;
  }
  function show(s) {
    for (const o of steps) { o.el.classList.toggle("on", o === s); o.el.classList.toggle("same", Boolean(s) && o !== s && o.word === s.word); o.el.ariaPressed = String(o === held); o.chord?.classList.toggle("on", o === s); }
    if (wide) below.replaceChildren(...(s ? say(s) : [rest]));
    else { below.replaceChildren(rest); if (s) { s.c.say.replaceChildren(...say(s)); } else for (const c of cycles) c.say.replaceChildren(); }
  }

  // The smallest ring on which no two words, and no word and the name in the middle, touch
  function radius(c) {
    const n = c.steps.length, H = matchMedia("(pointer: coarse)").matches ? 44 : 34, size = c.steps.map((s) => s.el.offsetWidth), mw = c.mid.offsetWidth / 2 + 4, mh = (c.mid.offsetHeight + c.steps[0].el.firstChild.offsetHeight) / 2 + 3;
    for (let r = 72; ; r += 2) {
      const at = c.steps.map((_, i) => [r * Math.sin((i / n) * TAU), -r * Math.cos((i / n) * TAU)]);
      if (r > 400 || at.every(([x, y], i) => { const j = (i + 1) % n, [u, v] = at[j]; return (Math.abs(x - u) >= (size[i] + size[j]) / 2 + 6 || Math.abs(y - v) >= H) && (Math.abs(x) >= size[i] / 2 + mw || Math.abs(y) >= mh); })) return { r, at, w: 2 * Math.max(...at.map(([x], i) => Math.abs(x) + size[i] / 2)), h: 2 * r + H };
    }
  }
  function build() {
    width = stage.clientWidth; if (!width) return;
    stage.classList.remove("wide"); stage.style.setProperty("--cy-k", 1);
    let fit = cycles.map(radius);
    const shrink = (fits, least) => { for (let k = 1; ; k -= 0.04) { stage.style.setProperty("--cy-k", k.toFixed(2)); fit = cycles.map(radius); if (fits() || k <= least) return fits(); } };
    // Two by two, clockwise, where both columns fit with a little less type, and one under another where they don't
    wide = cycles.length === 4 && shrink(() => Math.max(fit[0].w, fit[3].w) + Math.max(fit[1].w, fit[2].w) + parseFloat(getComputedStyle(stage).rowGap) <= width, 0.8); stage.classList.toggle("wide", wide);
    if (!wide) shrink(() => Math.max(...fit.map((f) => f.w)) <= width, 0.7);
    cycles.forEach((c, k) => {
      const { r, at, w, h } = fit[k], n = c.steps.length, cx = w / 2, cy = h / 2, pt = (a, q) => [cx + q * Math.sin(a), cy - q * Math.cos(a)], xy = (a, q) => pt(a, q).map((v) => v.toFixed(1)).join(" ");
      c.dial.style.width = `${w}px`; c.dial.style.height = `${h}px`; c.svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      c.svg.replaceChildren(draw("path", { class: "cy-line", pathLength: 1, d: `M${xy(0, r)}A${r} ${r} 0 0 1 ${xy(Math.PI, r)}A${r} ${r} 0 0 1 ${xy(0, r)}` }));
      c.steps.forEach((s, i) => {
        s.el.style.left = `${cx + at[i][0]}px`; s.el.style.top = `${cy + at[i][1]}px`;
        // The arrow stands halfway along the part of the ring the two words leave open
        const a = (i / n) * TAU, step = TAU / n, clear = (o, dir) => { const box = o.el.offsetWidth / 2 + 3, from = c.steps.indexOf(o) * step; let d = 0; while (d < step && Math.abs(r * (Math.sin(from + dir * d) - Math.sin(from))) < box && Math.abs(r * (Math.cos(from + dir * d) - Math.cos(from))) < 17) d += 0.01; return d; };
        const m = a + (clear(s, 1) + step - clear(c.steps[(i + 1) % n], -1)) / 2;
        c.svg.append(draw("path", { class: "cy-tip", ...head(...pt(m, r), (m * 360) / TAU) }));
        const t = c.steps.findIndex((o) => o.word === s.back.split(",")[0]); s.chord = null; if (t < 0) return;
        const to = (t / n) * TAU, far = a - to, q = r - 20, near = far < TAU / 4, start = near ? a - 0.06 : a, end = near ? to + 0.2 : to, [ex, ey] = pt(end, near ? q : r - 24);
        const bend = near ? [pt((a + to) / 2, r * 0.6), pt((a + to) / 2, r * 0.6)] : [pt(a - far * 0.25, r * 0.68), pt(to + far * 0.28, r * 0.81)];
        s.chord = draw("g", { class: "cy-chord" }); s.chord.append(draw("path", { class: "cy-back", d: `M${xy(start, near ? q : r - 24)}C${bend.flat().map((v) => v.toFixed(1)).join(" ")} ${ex.toFixed(1)} ${ey.toFixed(1)}` }), draw("path", { class: "cy-back cy-tip", ...head(ex, ey, (Math.atan2(ey - bend[1][1], ex - bend[1][0]) * 360) / TAU) }));
        c.svg.append(s.chord);
      });
      const last = k === cycles.length - 1, turn = wide ? [0, 90, 180, 270][k] : 90, arrow = draw("svg", { viewBox: "0 0 28 28" });
      if (wide || !last) { arrow.append(draw("path", { class: "cy-line", d: "M3 14H25", transform: `rotate(${turn} 14 14)` }), draw("path", { class: "cy-line", d: "M18 7L25 14L18 21", transform: `rotate(${turn} 14 14)` })); c.next.replaceChildren(arrow); } else c.next.replaceChildren();
      if (last) c.next.append(make("span", "", wide ? "Repeat" : `Repeat, from ${cycles[0].name}`));
    });
    // Room for the longest text, so the page under the figure never moves
    below.style.minHeight = ""; if (wide) { let tall = 0; for (const s of steps) { below.replaceChildren(...say(s)); tall = Math.max(tall, below.offsetHeight); } below.style.minHeight = `${tall}px`; }
    for (const c of cycles) c.say.replaceChildren(); show(held);
  }
  new ResizeObserver(() => { if (stage.clientWidth !== width) build(); }).observe(stage);
  // Each ring draws itself once, clockwise from the top, as it comes into view
  const watch = new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) { e.target.classList.add("seen"); watch.unobserve(e.target); } }, { threshold: 0.35 });
  for (const c of cycles) watch.observe(c.el);
  new MutationObserver(build).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
  document.fonts?.ready.then(build);
}
for (const root of document.querySelectorAll(".cy")) { const list = root.querySelector("details"); list.open = false; list.classList.add("n1-fold", "n1-more"); figure(root); }
