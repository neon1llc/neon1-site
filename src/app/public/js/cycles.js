// js/cycles.js - Draws the cycles figure (css/cycles.css) from the list inside it. A step turns the ring to face its branches, the center opens
// everything the cycle covers, and Shared lights where one word is used across the cycles. The list is the only source: nothing is written twice.

const NS = "http://www.w3.org/2000/svg", TAU = Math.PI * 2;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
const make = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === "button") e.type = "button"; return e; };
const draw = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const put = (e, x, y) => (e.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`);
const ease = (t) => 1 - (1 - t) ** 3;

// The words as the page's list holds them
const read = (root) => [...root.querySelectorAll("[data-cycle]")].map((c) => ({
  name: c.querySelector("[data-name]").textContent, line: c.querySelector("[data-line]").textContent,
  steps: [...c.querySelectorAll("[data-step]")].map((s) => ({ word: s.querySelector("[data-word]").textContent, does: s.querySelector("[data-does]").textContent, pieces: [...s.querySelectorAll("[data-piece]")].map((p) => p.textContent) })),
}));

function figure(root) {
  const cycles = read(root), tabs = make("div", "cy-tabs"), body = make("div"), say = make("p", "cy-say");
  tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", "Cycles"); say.setAttribute("aria-live", "polite");
  root.prepend(tabs, say, body);
  let clean = () => {};
  const tell = (lead, rest = "") => { say.replaceChildren(make("b", "", lead), ` ${rest}`); };

  function ring(cycle) {
    const stage = make("div", "cy-stage"), svg = draw("svg", { "aria-hidden": "true" }), pile = make("div", "cy-pile"), hub = make("button", "cy-hub"), n = cycle.steps.length;
    hub.append(make("b", "", cycle.name), make("span", "", "show all")); hub.setAttribute("aria-expanded", "false");
    const steps = cycle.steps.map((s, i) => { const b = make("button", `cy-step${i ? "" : " first"}`, s.word); b.setAttribute("aria-expanded", "false"); return b; });
    stage.append(svg, hub, ...steps); body.replaceChildren(stage, pile);
    // open is a step's number, "all", or null; at is where the drawing stands now, which every frame moves toward where it should
    const coarse = matchMedia("(pointer: coarse)").matches;
    let spread = true, open = null, at = null, raf = 0, lap = 0, pieces = [], lit = null, wide = true;
    // Large text on a phone: the words keep the largest size at which no two meet, whichever way the ring is turned, and the center's stay inside it
    const fit = (w, most) => {
      stage.style.removeProperty("--cy-fit"); stage.style.removeProperty("--cy-hub-fit");
      const wide = steps.map((s) => s.offsetWidth), tall = parseFloat(getComputedStyle(steps[0]).fontSize) * 1.15, turns = [0, ...steps.map((_, i) => TAU / 2 - (i * TAU) / n)];
      const reach = (k) => Math.min(most, w / 2 - (Math.max(...wide) * k) / 2);
      const meet = (k) => turns.some((t) => steps.some((_, i) => { const j = (i + 1) % n, a = t + (i * TAU) / n, b = t + (j * TAU) / n, r = reach(k); return Math.abs(Math.sin(a) - Math.sin(b)) * r < ((wide[i] + wide[j]) * k) / 2 && Math.abs(Math.cos(a) - Math.cos(b)) * r < tall * k; }));
      let k = 1; while (k > 0.5 && meet(k)) k -= 0.02;
      if (k < 1) stage.style.setProperty("--cy-fit", k.toFixed(2));
      const room = Math.min(reach(k) * 1.02, 132) * 0.8 / hub.firstChild.offsetWidth; if (room < 1) stage.style.setProperty("--cy-hub-fit", room.toFixed(2));
    };
    const size = () => {
      const w = stage.clientWidth; wide = w >= 560; spread = wide && !coarse; fit(w, wide ? 158 : 150);
      const half = Math.max(...steps.map((s) => s.offsetWidth)) / 2, r = Math.min(wide ? 158 : 150, w / 2 - half);
      const rows = spread ? Math.ceil(new Set(cycle.steps.flatMap((s) => s.pieces)).size / 2) : 0, under = typeof open === "number" && !wide ? cycle.steps[open].pieces.length * 44 + 28 : 0;
      const h = Math.max(2 * r + 56, open === "all" ? rows * 24 + 16 : 0) + under;
      const turn = typeof open === "number" ? (wide ? TAU / 4 : TAU / 2) - (open * TAU) / n : 0;
      return { w, h, x: typeof open === "number" && wide ? half + r : w / 2, y: (h - under) / 2, r: open === "all" && spread ? Math.min(r, 132) : r, turn };
    };
    const spot = (i, g = at) => { const a = g.turn + (i * TAU) / n; return [g.x + g.r * Math.sin(a), g.y - g.r * Math.cos(a), a]; };
    const paint = () => {
      const g = at; svg.replaceChildren();
      steps.forEach((s, i) => { const [x, y] = spot(i); put(s, x, y); });
      const d = Math.min(g.r * 1.02, 132); hub.style.width = hub.style.height = `${d}px`; put(hub, g.x, g.y);
      // Each arrow runs along the ring from the edge of one word to the edge of the next
      const inside = (i, a) => { const [x, y] = spot(i), px = g.x + g.r * Math.sin(a), py = g.y - g.r * Math.cos(a); return Math.abs(px - x) < steps[i].offsetWidth / 2 + 3 && Math.abs(py - y) < 15; };
      steps.forEach((_, i) => {
        const j = (i + 1) % n; let a = spot(i)[2], b = a + TAU / n;
        while (inside(i, a) && a < b) a += 0.01; while (inside(j, b) && b > a) b -= 0.01;
        if ((b - a) * g.r < 9) return;
        const p = (t, r = g.r) => `${g.x + r * Math.sin(t)} ${g.y - r * Math.cos(t)}`, k = 5 / g.r;
        svg.append(draw("path", { class: "cy-arc", d: `M${p(a)}A${g.r} ${g.r} 0 0 1 ${p(b)}M${p(b - k, g.r - 4.5)}L${p(b)}L${p(b - k, g.r + 4.5)}` }));
      });
      for (const q of pieces) if (!q.off) for (const i of q.steps) {
        const [x, y] = spot(i), left = q.x < g.x, sx = open === "all" ? x + ((left ? -1 : 1) * steps[i].offsetWidth) / 2 : wide ? x + steps[i].offsetWidth / 2 + 4 : x, sy = open === "all" || wide ? y : y + 16;
        const path = open === "all" || wide ? `M${sx} ${sy}C${(sx + q.x) / 2} ${sy} ${(sx + q.x) / 2} ${q.y} ${q.x} ${q.y}` : `M${sx} ${sy}V${sy + 8}Q${sx} ${sy + 16} ${sx - 8} ${sy + 16}H${q.x - 6}Q${q.x - 14} ${sy + 16} ${q.x - 14} ${sy + 24}V${q.y - 8}Q${q.x - 14} ${q.y} ${q.x - 6} ${q.y}H${q.x}`;
        const line = draw("path", { class: "cy-link", d: path }); if (typeof open === "number" || lit === q.name || lit === i) line.classList.add("on"); svg.append(line);
      }
      if (lap) { const a = g.turn + lap * TAU; svg.append(draw("circle", { class: "cy-lap", r: 4.5, cx: g.x + g.r * Math.sin(a), cy: g.y - g.r * Math.cos(a) })); }
    };
    function light() {
      const on = (q) => lit === q.name || q.steps.includes(lit);
      for (const q of pieces) { q.el.classList.toggle("on", lit !== null && on(q)); q.el.classList.toggle("dim", lit !== null && !on(q)); if (open === "all") q.el.setAttribute("aria-pressed", lit === q.name); }
      steps.forEach((s, i) => { const yes = lit === i || (typeof lit === "string" && pieces.some((q) => q.name === lit && q.steps.includes(i))); s.classList.toggle("on", open === i || yes); s.classList.toggle("dim", open === "all" && lit !== null && !yes); });
    }
    function words() {
      if (typeof open === "number") return tell(`${cycle.steps[open].word}.`, cycle.steps[open].does);
      if (typeof lit === "number") return tell(`${cycle.steps[lit].word}.`, cycle.steps[lit].does);
      if (lit !== null) return tell(`${lit}:`, pieces.find((q) => q.name === lit).steps.map((i) => cycle.steps[i].word.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " and $1") + ".");
      tell(cycle.line, open === "all" ? "Press a word to see what it connects to." : "Press a step, or the center for everything.");
    }
    // Everything that a step or the whole cycle covers, set in place at once; only the ring travels
    function branch(g) {
      for (const q of pieces) q.el.remove(); pieces = []; pile.replaceChildren();
      stage.classList.toggle("cy-map", open === "all");
      if (open === null) return;
      const names = open === "all" ? [...new Set(cycle.steps.flatMap((s) => s.pieces))] : cycle.steps[open].pieces;
      pieces = names.map((name) => ({ name, el: make(open === "all" ? "button" : "span", "cy-piece in", name), steps: open === "all" ? cycle.steps.flatMap((s, i) => (s.pieces.includes(name) ? [i] : [])) : [open] }));
      if (open === "all" && !spread) { pile.append(...pieces.map((q) => q.el)); pieces.forEach((q, i) => { q.off = true; q.el.style.setProperty("--i", i / 2); }); }
      else if (open === "all") {
        // Each piece sits on the side of the ring its steps are on, at about their height, so the lines cross as little as they can
        const mean = (q, k) => q.steps.reduce((t, i) => t + spot(i, g)[k], 0) / q.steps.length, by = [...pieces].sort((a, b) => mean(a, 0) - mean(b, 0)), cut = Math.ceil(by.length / 2);
        [by.slice(0, cut), by.slice(cut)].forEach((side, right) => side.sort((a, b) => mean(a, 1) - mean(b, 1)).forEach((q, k) => {
          stage.append(q.el); const w = q.el.offsetWidth; q.y = g.h / 2 + (k - (side.length - 1) / 2) * 24; q.x = right ? g.w - Math.max(w, 118) : Math.max(w, 118); q.el.style.setProperty("--i", k); put(q.el, right ? q.x + w / 2 : q.x - w / 2, q.y);
        }));
      } else pieces.forEach((q, k) => {
        stage.append(q.el); const w = q.el.offsetWidth, [sx, sy] = spot(open, g);
        if (wide) { q.x = sx + steps[open].offsetWidth / 2 + 78; q.y = g.y + (k - (pieces.length - 1) / 2) * 44; } else { q.x = g.w / 2 - 50; q.y = sy + 62 + k * 44; }
        q.el.style.setProperty("--i", k + 5); put(q.el, q.x + w / 2, q.y);
      });
      if (open === "all") for (const q of pieces) { q.el.onclick = () => { lit = lit === q.name ? null : q.name; light(); words(); paint(); }; }
    }
    function go(move = true) {
      const to = size(), from = at ?? to; lit = null; lap = 0; stage.style.height = `${to.h}px`; branch(to);
      hub.setAttribute("aria-expanded", open === "all"); hub.lastChild.textContent = open === null ? "show all" : "close";
      steps.forEach((s, i) => s.setAttribute("aria-expanded", open === i)); stage.classList.toggle("cy-spread", open === "all" && spread);
      light(); words(); cancelAnimationFrame(raf);
      // The short way around
      const turn = ((((to.turn - from.turn) % TAU) + TAU * 1.5) % TAU) - TAU / 2, t0 = performance.now(), ms = move && !still() ? 620 : 0;
      const tick = (now) => {
        const k = ms ? Math.min(1, Math.max(0, now - t0) / ms) : 1, e = ease(k), mix = (a, b) => a + (b - a) * e;
        at = { w: to.w, h: to.h, x: mix(from.x, to.x), y: mix(from.y, to.y), r: mix(from.r, to.r), turn: from.turn + turn * e }; paint();
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      tick(t0);
    }
    const choose = (what) => { open = open === what || (what === "all" && open !== null) ? null : what; go(); };
    hub.onclick = () => choose("all");
    steps.forEach((s, i) => (s.onclick = () => { if (open !== "all") return choose(i); lit = lit === i ? null : i; light(); words(); paint(); }));
    stage.onkeydown = (e) => { if (e.key === "Escape" && open !== null) { const back = typeof open === "number" ? steps[open] : hub; open = null; go(); back.focus(); } };
    let width = 0; const watch = new ResizeObserver(() => { if (stage.clientWidth !== width) { width = stage.clientWidth; go(false); } }); watch.observe(stage);
    // One lap the first time it's seen, to show which way it goes
    const seen = new IntersectionObserver(([e]) => { if (!e.isIntersecting || still()) return; seen.disconnect(); const t0 = performance.now(); const run = (now) => { if (open !== null || !stage.isConnected) return; lap = Math.max(0, now - t0) / 4200; if (lap >= 1) lap = 0; paint(); if (lap || now - t0 < 50) raf = requestAnimationFrame(run); }; raf = requestAnimationFrame(run); }, { threshold: 0.6 });
    seen.observe(stage);
    document.fonts?.ready.then(() => stage.isConnected && open === null && !lap && go(false));
    clean = () => { cancelAnimationFrame(raf); watch.disconnect(); seen.disconnect(); };
  }

  function shared() {
    const box = make("div", "cy-shared"), heads = make("div", "cy-heads"), segs = []; heads.append(make("span"));
    cycles.forEach((c, k) => {
      const d = make("div"), svg = draw("svg", { viewBox: "0 0 80 80", "aria-hidden": "true" }), n = c.steps.length;
      c.steps.forEach((s, i) => { const p = (a) => `${40 + 33 * Math.sin(a)} ${40 - 33 * Math.cos(a)}`, m = (i * TAU) / n, h = TAU / n / 2 - 0.06, e = draw("path", { class: "cy-seg", d: `M${p(m - h)}A33 33 0 0 1 ${p(m + h)}` }); segs.push({ k, s, e }); svg.append(e); });
      d.append(svg, c.name); heads.append(d);
    });
    const rows = [], hint = () => tell("The same words run through every cycle.", "Press one to see where.");
    const group = (title, of) => {
      const uses = new Map(); cycles.forEach((c, k) => c.steps.forEach((s) => of(s).forEach((w) => uses.set(w, (uses.get(w) ?? new Set()).add(k)))));
      const list = [...uses].filter(([, u]) => u.size > (title.startsWith("Steps") ? 1 : 2)).sort((a, b) => b[1].size - a[1].size);
      box.append(make("p", "cy-group", title));
      for (const [word, u] of list) {
        const row = make("button", "cy-row"), ks = [...u]; row.append(make("span", "", word));
        cycles.forEach((_, k) => { const c = make("span", `cy-cell${u.has(k) ? " has" : ""}`); if (k >= Math.min(...ks) && k <= Math.max(...ks)) c.classList.add("run", ...(k === Math.min(...ks) ? ["from"] : []), ...(k === Math.max(...ks) ? ["to"] : [])); row.append(c); });
        row.setAttribute("aria-pressed", "false"); row.setAttribute("aria-label", `${word}: ${ks.map((k) => cycles[k].name).join(", ")}`);
        row.onclick = () => {
          const on = row.getAttribute("aria-pressed") !== "true"; for (const r of rows) r.setAttribute("aria-pressed", r === row && on);
          for (const g of segs) g.e.classList.toggle("on", on && of(g.s).includes(word));
          if (!on) return hint();
          tell(`${word}.`, title.startsWith("Steps") ? `A step in ${ks.map((k) => cycles[k].name.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " and $1")}.` : ks.map((k) => `${cycles[k].name}: ${cycles[k].steps.filter((s) => of(s).includes(word)).map((s) => s.word.toLowerCase()).join(", ")}`).join(". ") + ".");
        };
        rows.push(row); box.append(row);
      }
    };
    box.append(heads); group("Steps in two or more", (s) => [s.word]); group("Covered in three or more", (s) => s.pieces);
    body.replaceChildren(box); hint(); clean = () => {};
  }

  const views = [...cycles.map((c) => [c.name, () => ring(c)]), ["Shared", shared]];
  const buttons = views.map(([name, show]) => { const b = make("button", "", name); b.onclick = () => { clean(); for (const o of buttons) o.setAttribute("aria-pressed", o === b); show(); }; return b; });
  tabs.append(...buttons); buttons[0].click();
}
for (const root of document.querySelectorAll(".cy")) { root.querySelector("details").open = false; figure(root); }
