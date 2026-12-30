// js/cycles-box.js - The one box that explains whatever is pointed at in a post's cycles (js/cycles.js): a cycle, a phase, a word it covers,
// the way back from a failed check, or what one cycle hands the next. On a computer it floats beside its target, and on a phone it takes
// the place in the page it is given. Pointing previews it, and pressing keeps it, with links to what it names.

const make = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === "button") e.type = "button"; return e; };
const and = (words) => words.flatMap((w, i) => (i ? [i === words.length - 1 ? (words.length > 2 ? ", and " : " and ") : ", ", w] : [w]));

// What the box says, as paragraphs. kind(what) names the sort of thing, and go(what) chooses another
export function words(what, { cycles, homes, uses, go }) {
  const link = (text, to) => { const e = make("button", "cy-link", text); e.onclick = () => go(to); return e; }, line = (...parts) => { const p = make("p"); p.append(...parts); return p; };
  const after = (c) => cycles[(cycles.indexOf(c) + 1) % cycles.length], top = (name, ...path) => { const p = line(...path); p.className = "cy-path"; const b = make("b", "cy-title", name); return [p, b]; };
  if (typeof what === "string") {
    const u = uses(what);
    return [...top(what, "Covered in"), line(...and(u.map((s) => link(`${s.word} (${s.c.name})`, s))), ".")];
  }
  if (what.steps) {
    const theirs = what.steps.filter((s) => s.person).map((s) => s.word);
    return [...top(what.name, `Cycle ${cycles.indexOf(what) + 1} of ${cycles.length}`), line(what.line), line(`${what.steps.length} phases, from `, link(what.steps[0].word, what.steps[0]), " to ", link(what.steps.at(-1).word, what.steps.at(-1)), `. ${theirs.length ? `A person decides at ${theirs.join(" and ")}.` : "AI runs all of them."}`), ...(what.hands ? [line("Then ", link(after(what).name, after(what)), ` gets: ${what.hands}`)] : [])];
  }
  if (what.hand) { const c = what.hand, to = after(c); return [...top(`${c.name} to ${to.name}`, "What is handed over"), line(c.hands), line("From ", link(c.name, c), " to ", link(to.name, to), ".")]; }
  if (what.fail) { const s = what.fail; return [...top(`${s.word} back to ${s.back.split(",")[0]}`, "When a check fails"), line(`If `, link(s.word, s), ` fails, the work goes back to ${s.back}. It moves on once ${s.word} passes.`)]; }
  const c = what.c, others = homes(what.word).filter((o) => o !== what);
  return [
    ...top(what.word, link(c.name, c), `, phase ${c.steps.indexOf(what) + 1} of ${c.steps.length}`), line(what.does),
    ...(what.person ? [line("A person decides here.")] : []), ...(what.back ? [line(`If it fails, the work goes back to ${what.back}.`)] : []),
    line("Covers ", ...and(what.covers.map((p) => link(p === "UI/UX" ? p : p.toLowerCase(), p))), "."), ...(others.length ? [line("Also a phase in ", ...and(others.map((o) => link(o.c.name, o))), ".")] : []),
  ];
}

// Stands the box beside its target, or just outside the figure level with it, where it covers the least of what is around it and never the target itself.
// keep is what stands around, each with how much covering it costs
export function place(box, stage, target, keep) {
  const S = stage.getBoundingClientRect(), t = target.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, gap = 10, cx = (t.left + t.right) / 2, cy = (t.top + t.bottom) / 2;
  const across = [cx - w / 2, t.left, t.right - w], down = [cy - h / 2, t.top, t.bottom - h];
  const spots = [...across.flatMap((x) => [[x, t.bottom + gap], [x, t.top - gap - h]]), ...down.flatMap((y) => [[t.right + gap, y], [t.left - gap - w, y], [S.right + gap, y], [S.left - gap - w, y]])];
  const shared = (x, y, b) => Math.max(0, Math.min(x + w, b.right) - Math.max(x, b.left)) * Math.max(0, Math.min(y + h, b.bottom) - Math.max(y, b.top));
  let best = null, least = Infinity;
  for (const [i, [x0, y]] of spots.entries()) {
    const x = Math.min(document.documentElement.clientWidth - w - 12, Math.max(12, x0));
    // Off the screen or over its own target costs far more than covering a neighbor
    const seen = Math.max(0, Math.min(y + h, innerHeight) - Math.max(y, 80)) / h, cost = i + shared(x, y, t) * 100 + (1 - seen) * w * h * 4 + keep.reduce((sum, [b, weight]) => sum + shared(x, y, b) * weight, 0);
    if (cost < least) { least = cost; best = [x - S.left, y - S.top]; }
  }
  box.style.transform = `translate(${best[0].toFixed(1)}px, ${best[1].toFixed(1)}px)`;
}
