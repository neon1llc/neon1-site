// js/cycles.js - Draws a post's cycles (css/cycles.css) as one loop, from the list inside the figure. A light runs from step to step until
// someone takes over. Around the loop stands what each step covers, and a word used in several places is joined across the middle.

const NS = "http://www.w3.org/2000/svg", TAU = Math.PI * 2, DEG = 180 / Math.PI, STAY = 3600;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
const make = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === "button") e.type = "button"; return e; };
const draw = (tag, attrs = {}, text = "") => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text) e.textContent = text; return e; };
const and = (words) => words.join(", ").replace(/, ([^,]*)$/, words.length > 2 ? ", and $1" : " and $1");

let figures = 0;
function figure(root) {
  const id = `cy${++figures}`, cycles = [...root.querySelectorAll("[data-cycle]")].map((c) => ({ name: c.querySelector("[data-name]").textContent, line: c.querySelector("[data-line]").textContent }));
  const steps = [...root.querySelectorAll("[data-cycle]")].flatMap((c, k) => [...c.querySelectorAll("[data-step]")].map((s) => ({ c: k, word: s.querySelector("[data-word]").textContent, does: s.querySelector("[data-does]").textContent, pieces: [...s.querySelectorAll("[data-piece]")].map((p) => p.textContent) })));
  const uses = (word) => steps.flatMap((s, i) => (s.pieces.includes(word) ? [i] : []));

  const stage = make("div", "cy-stage"), svg = draw("svg", { role: "group", "aria-label": `The loop: ${and(cycles.map((c) => c.name))}` }), hub = make("button", "cy-hub");
  const kicker = make("span", "cy-kicker"), title = make("b"), does = make("span", "cy-does"), icon = make("i"), act = make("span", "kc-sr"), under = make("div", "cy-under"), chips = make("div", "cy-chips"), said = make("p"), links = make("p", "cy-links");
  hub.append(kicker, " ", title, " ", does, " ", icon, act); under.append(said, chips, links); stage.append(svg, hub); root.prepend(make("p", "cy-key", "Each line joins two steps that use the same word."), stage, under);

  // The words that run through more than one cycle, with the steps that use each, the widest-reaching first
  const reach = (word) => new Set(uses(word).map((i) => steps[i].c)).size, common = [...new Set(steps.flatMap((s) => s.pieces))].filter((w) => reach(w) > 1).sort((a, b) => reach(b) - reach(a));
  const shared = make("div", "cy-shared"), head = make("div", "cy-row cy-head"), rows = make("ul");
  head.ariaHidden = "true"; head.append(make("span"), ...cycles.map((c) => make("span", "", c.name)));
  for (const w of common) {
    const li = make("li"), b = make("button", "cy-row"); b.dataset.word = w;
    const where = make("span", "cy-in"); b.append(make("b", "", w), where); where.append(...cycles.map((c, k) => make("span", "", uses(w).filter((i) => steps[i].c === k).map((i) => steps[i].word).join(", "))));
    b.onclick = () => { hold(w); stage.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" }); };
    b.onpointerenter = (e) => e.pointerType === "mouse" && look({ word: w }); b.onpointerleave = () => { if (peek) look(null); };
    li.append(b); rows.append(li);
  }
  shared.append(make("p", "cy-title", "Words the cycles share"), head, rows);
  if (common.length) under.after(shared);

  // cur is the step the light is on, word a piece being looked at, run whether the light travels by itself
  let cur = 0, word = null, peek = null, run = !still(), g = null, nodes = [], bead = null, seen = false, raf = 0, t0 = 0, width = 0;
  const pt = (r, a) => [g.x + r * Math.sin(a), g.y - r * Math.cos(a)], xy = (r, a) => pt(r, a).map((v) => v.toFixed(1)).join(" ");
  // Words stand along the spokes, turned on the left half so none is upside down
  const spoke = (r, a, inward) => { const left = a % TAU > Math.PI, [x, y] = pt(r, a); return { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(a * DEG + (left ? 90 : -90)).toFixed(2)})`, "text-anchor": left === inward ? "start" : "end", dy: ".35em" }; };

  function build() {
    const w = stage.clientWidth, wide = w >= 560; if (!w) return;
    stage.classList.toggle("wide", wide); svg.replaceChildren(); nodes = [];
    const longest = (cls, words) => { const probe = draw("text", { class: cls }); svg.append(probe); const n = Math.max(...words.map((t) => { probe.textContent = t; return probe.getComputedTextLength(); })); const px = parseFloat(getComputedStyle(probe).fontSize); probe.remove(); return [n, px]; };
    stage.style.setProperty("--cy-step-k", 1); stage.style.setProperty("--cy-piece-k", 1); stage.style.setProperty("--cy-name-k", 1);
    const weight = (s) => (wide ? s.pieces.length + 0.5 : 1), total = steps.reduce((t, s) => t + weight(s), 0), gap = wide ? 0.075 : 0.09, unit = (TAU - gap * cycles.length) / total;
    // Large text shrinks only as far as the room between two spokes, or between the ring and the middle, asks for
    const [pw, ph] = longest("cy-piece", steps.flatMap((s) => s.pieces)), [sw, sh] = longest("cy-step on", steps.map((s) => s.word));
    let pk = 1;
    if (wide) { pk = Math.min(1, (w * 0.2) / pw); while (pk > 0.5 && (w / 2 - pw * pk - 16) * unit < ph * pk * 1.12) pk -= 0.02; }
    const r = wide ? w / 2 - pw * pk - 18 : w / 2 - 12, inner = r * (wide ? 0.5 : 0.39), named = w >= 310;
    let sk = Math.min(1, (r - 14 - inner - (named ? 20 : 2)) / sw); if (!wide) while (sk > 0.5 && (r * 0.62) * unit < sh * sk * 1.05) sk -= 0.02;
    const nameK = Math.min(1, ...cycles.map((c, k) => { const probe = draw("text", { class: "cy-name" }, c.name); svg.append(probe); const n = probe.getComputedTextLength(); probe.remove(); return ((inner + 8) * (steps.filter((s) => s.c === k).reduce((t, s) => t + weight(s), 0) * unit) * 0.96) / n; }));
    stage.style.setProperty("--cy-piece-k", pk.toFixed(2)); stage.style.setProperty("--cy-step-k", sk.toFixed(2)); stage.style.setProperty("--cy-name-k", nameK.toFixed(2));
    const h = w; g = { x: w / 2, y: h / 2, r, inner, wide };
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`); stage.style.height = `${h}px`; hub.style.width = hub.style.height = `${(inner - 6) * 2}px`; hub.style.left = `${w / 2}px`; hub.style.top = `${h / 2}px`;

    const threads = draw("g"), arcs = draw("g"), spokes = draw("g"), defs = draw("defs"); svg.append(defs, threads, arcs, spokes);
    let a = gap / 2;
    cycles.forEach((c, k) => {
      const from = a;
      steps.forEach((s, i) => {
        if (s.c !== k) return;
        const span = weight(s) * unit, mid = a + span / 2; s.a = mid; s.from = a; s.to = a + span; a += span;
        const el = draw("g", { class: "cy-spoke", role: "button", tabindex: -1, "aria-label": `${c.name}, ${s.word}: ${s.does}` });
        // The whole wedge answers to a finger, not only the letters
        const wedge = draw("path", { class: "cy-wedge", d: `M${xy(inner + 18, s.from)}L${xy(r + 4, s.from)}A${r + 4} ${r + 4} 0 0 1 ${xy(r + 4, s.to)}L${xy(inner + 18, s.to)}Z` });
        el.append(wedge, draw("circle", { class: "cy-dot", r: wide ? 4 : 3, cx: pt(r, mid)[0], cy: pt(r, mid)[1] }), draw("text", { class: "cy-step", ...spoke(r - 11, mid, true) }, s.word));
        s.el = el; spokes.append(el);
        s.pieces.forEach((name, j) => {
          const pa = mid + (j - (s.pieces.length - 1) / 2) * (wide ? unit : 0.045), item = { name, i, a: pa };
          if (wide) {
            const p = draw("g", { class: "cy-leaf", role: "button", tabindex: -1, "aria-label": `${name}, in ${and(uses(name).map((n) => steps[n].word))}` }), t = draw("text", { class: "cy-piece" }, name);
            p.append(draw("path", { class: "cy-tick", d: `M${xy(r + 5, mid)}Q${xy(r + 9, mid)} ${xy(r + 13, pa)}` }), t); item.el = p; item.text = t; spokes.append(p); item.set = (d) => { for (const [key, v] of Object.entries(spoke(r + 16, pa + d, false))) t.setAttribute(key, v); }; item.set(0);
          } else { const [cx, cy] = pt(r + 7, pa); item.el = draw("circle", { class: "cy-leaf cy-speck", r: 1.6, cx, cy }); spokes.append(item.el); }
          nodes.push(item);
        });
      });
      // The cycle's own stretch of the loop, ending in an arrow that hands over to the next
      const tip = a - 0.004, back = 6 / r;
      c.arc = draw("path", { class: "cy-arc", d: `M${xy(r, from)}A${r} ${r} 0 ${tip - from > Math.PI ? 1 : 0} 1 ${xy(r, tip)}M${xy(r - 5, tip - back)}L${xy(r, tip)}L${xy(r + 5, tip - back)}` }); arcs.append(c.arc);
      const m = (from + a) / 2, low = m > Math.PI / 2 && m < Math.PI * 1.5, nr = inner + 8, [p, q] = low ? [a, from] : [from, a];
      defs.append(draw("path", { id: `${id}-${k}`, d: `M${xy(nr, p)}A${nr} ${nr} 0 ${a - from > Math.PI ? 1 : 0} ${low ? 0 : 1} ${xy(nr, q)}` }));
      const name = draw("text", { class: "cy-name", dy: ".35em" }), along = draw("textPath", { href: `#${id}-${k}`, startOffset: "50%", "text-anchor": "middle" }, c.name); name.append(along); c.el = name; if (named) spokes.append(name);
      name.onclick = () => take(steps.findIndex((s) => s.c === k));
      a += gap;
    });
    // One thread for each pair of steps that use a word, from mark to mark, bent toward the middle the farther apart they are
    for (const name of new Set(nodes.map((n) => n.name))) {
      const at = uses(name).map((i) => steps[i].a);
      at.forEach((from, j) => { const to = at[(j + 1) % at.length]; if (at.length < 2 || (at.length === 2 && j)) return; let d = Math.abs(from - to); d = Math.min(d, TAU - d); const m = Math.atan2(Math.sin(from) + Math.sin(to), Math.cos(from) + Math.cos(to)), el = draw("path", { class: "cy-thread", d: `M${xy(r, from)}Q${xy(r * (1 - d / Math.PI) * 0.9, m)} ${xy(r, to)}` }); threads.append(el); (g.threads ??= []).push({ name, el }); });
    }
    bead = draw("circle", { class: "cy-bead", r: wide ? 7 : 6 }); arcs.append(bead);
    steps.forEach((s, i) => { s.el.onclick = () => take(i); s.el.onfocus = () => { if (s.el.matches(":focus-visible")) take(i); }; if (wide) { s.el.onpointerenter = (e) => e.pointerType === "mouse" && look({ step: i }); } });
    if (wide) for (const n of nodes) { n.el.onclick = () => hold(n.name); n.el.onfocus = () => { if (n.el.matches(":focus-visible")) hold(n.name, true); }; n.el.onpointerenter = (e) => e.pointerType === "mouse" && look({ word: n.name }); }
    // The middle's own words shrink to stay inside their circle
    let hk = 1; const chord = (inner - 6) * 2; for (const s of steps) { title.textContent = s.word; does.textContent = s.does; stage.style.setProperty("--cy-hub-k", hk); while (hk > 0.4 && Math.hypot(Math.max(title.offsetWidth, does.offsetWidth), hub.scrollHeight > hub.clientHeight ? chord : icon.offsetTop + 12 - kicker.offsetTop) > chord * 1.04) stage.style.setProperty("--cy-hub-k", (hk -= 0.04).toFixed(2)); }
    // Room for the longest text, so the page under the figure never moves as the light travels
    const keep = [cur, word, peek]; under.style.minHeight = ""; let tall = 0; word = peek = null;
    steps.forEach((s, i) => { cur = i; show(); tall = Math.max(tall, under.offsetHeight); });
    [cur, word, peek] = keep; under.style.minHeight = `${tall}px`;
    show(); place();
  }

  const place = (k = 0) => { const s = steps[cur], n = steps[(cur + 1) % steps.length], to = n.a + (cur + 1 === steps.length ? TAU : 0), [x, y] = pt(g.r, s.a + (to - s.a) * k); bead.setAttribute("cx", x); bead.setAttribute("cy", y); };
  function show() {
    const w = peek ? peek.word : word, i = peek?.step ?? cur, s = steps[i], at = w ? uses(w) : [i], names = w ? [w] : s.pieces;
    const ends = w ? at : names.flatMap(uses);
    steps.forEach((t, n) => { t.el.classList.toggle("on", at.includes(n)); t.el.classList.toggle("end", ends.includes(n)); t.el.setAttribute("tabindex", n === cur ? 0 : -1); if (!w && n === i) t.el.setAttribute("aria-current", "step"); else t.el.removeAttribute("aria-current"); });
    for (const n of nodes) { n.el.classList.toggle("on", w ? n.name === w : n.i === i); n.el.classList.toggle("twin", !w && n.i !== i && names.includes(n.name)); }
    for (const t of g.threads ?? []) t.el.classList.toggle("on", names.includes(t.name));
    cycles.forEach((c, k) => { const on = at.some((n) => steps[n].c === k); c.arc.classList.toggle("on", on); c.el.classList.toggle("on", on); });
    bead.classList.toggle("off", Boolean(word));
    const where = and(at.map((n) => steps[n].word));
    kicker.textContent = w ? "Found in" : cycles[s.c].name; title.textContent = w ? (g.wide ? w : `${at.length} step${at.length > 1 ? "s" : ""}`) : s.word; does.textContent = w ? `${where}.` : s.does;
    if (!g.wide && !(w && chips.dataset.of === String(cur))) { chips.dataset.of = cur; chips.replaceChildren(...steps[cur].pieces.map((name) => { const b = make("button", "", name); b.onclick = () => hold(name); return b; })); }
    // What the lit lines mean, in words
    const others = names.map((n) => [n, uses(n).filter((o) => o !== i).map((o) => steps[o].word)]).filter(([, o]) => o.length);
    const says = w ? [make("b", "", w), at.length > 1 ? ` joins ${and(at.map((n) => `${steps[n].word} (${cycles[steps[n].c].name})`))}.` : ` is only in ${where}.`]
      : others.length ? others.flatMap(([n, o], j) => [j ? " " : "", make("b", "", n), ` is also in ${and(o)}.`]) : [`No other step uses ${s.word}'s words.`];
    // On a phone the first line gives what the step does, or what a pressed word joins
    said.replaceChildren(...(w && !g.wide ? says : [s.does])); links.replaceChildren(...(w && !g.wide ? [] : says));
    for (const b of rows.querySelectorAll("button")) b.setAttribute("aria-pressed", b.dataset.word === w);
    for (const b of chips.children) b.setAttribute("aria-pressed", b.textContent === w);
    act.textContent = run ? "Pause the loop" : "Play the loop"; hub.classList.toggle("run", run);
  }
  const pause = () => { run = false; peek = null; };
  const take = (i) => { pause(); cur = i; word = null; show(); place(); };
  const hold = (name, keep = false) => { pause(); word = word === name && !keep ? null : name; show(); place(); };
  const look = (what) => { peek = what; show(); };

  function tick(now) {
    raf = 0; if (!seen || !g || still()) return;
    if (run && !peek) {
      if (!t0) t0 = now; let k = (now - t0) / STAY;
      if (k >= 1) { t0 = now; k = 0; cur = (cur + 1) % steps.length; show(); }
      // The light rests on a step, then moves to the next in the last third
      const m = Math.max(0, (k - 0.68) / 0.32); place(m * m * (3 - 2 * m));
    } else t0 = 0;
    // Each word sways a little on its own beat
    if (g.wide) nodes.forEach((n, j) => { if ((j + Math.round(now / 16)) % 3 === 0) n.set(Math.sin(now / 1900 + j * 1.7) * 0.0055); });
    raf = requestAnimationFrame(tick);
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };

  hub.onclick = () => { run = !run; word = peek = null; t0 = 0; show(); place(); if (still() && run) take((cur + 1) % steps.length); wake(); };
  stage.onpointerleave = () => { if (peek) look(null); };
  hub.onpointerenter = () => { if (peek) look(null); };
  // On a phone the loop turns like a dial: slide around it and the step under the finger lights
  let slide = false;
  svg.onpointerdown = (e) => { slide = e.pointerType !== "mouse"; };
  svg.onpointermove = (e) => { if (!slide) return; const b = svg.getBoundingClientRect(), x = e.clientX - b.left - g.x, y = e.clientY - b.top - g.y, a = (Math.atan2(x, -y) + TAU) % TAU; if (Math.hypot(x, y) < g.inner) return; const i = steps.findIndex((s) => a >= s.from && a < s.to); if (i >= 0 && i !== cur) take(i); };
  svg.onpointerup = svg.onpointercancel = () => (slide = false);
  stage.onkeydown = (e) => {
    const n = steps.length, leaf = nodes.findIndex((o) => o.el === document.activeElement), go = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (document.activeElement === hub && !go) return;
    if (leaf >= 0) { if (e.key === "Escape" || e.key === "ArrowDown") { e.preventDefault(); cur = nodes[leaf].i; steps[cur].el.focus(); take(cur); } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); nodes[(leaf + go + nodes.length) % nodes.length].el.focus(); } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); hold(nodes[leaf].name); } return; }
    if (e.key === "ArrowUp" && g.wide) { e.preventDefault(); nodes.find((o) => o.i === cur).el.focus(); } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); take((cur + go + n) % n); steps[cur].el.focus(); }
  };
  new ResizeObserver(() => { if (stage.clientWidth !== width) { width = stage.clientWidth; build(); } }).observe(stage);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }, { threshold: 0.2 }).observe(stage);
  // The site's text size and motion switches
  new MutationObserver(() => { if (still()) run = false; build(); wake(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["style", "data-motion"] });
  document.fonts?.ready.then(build);
}
for (const root of document.querySelectorAll(".cy")) { const list = root.querySelector("details"); list.open = false; list.classList.add("n1-fold", "n1-more"); figure(root); }
