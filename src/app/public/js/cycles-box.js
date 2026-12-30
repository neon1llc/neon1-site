// js/cycles-box.js - The one box that explains whatever is pointed at in a post's cycles (js/cycles.js): a cycle, a phase, a tool or practice,
// a part of neon1, the way back from a failed check, or what one cycle hands the next. It has a place of its own under the figure. Pointing previews it, and pressing keeps it, with links to what it names.

const make = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === "button") e.type = "button"; return e; };
const and = (words) => words.flatMap((w, i) => (i ? [i === words.length - 1 ? (words.length > 2 ? ", and " : " and ") : ", ", w] : [w]));

// A link is a button, and a line may break after it, even before its comma. So the two are tied, and a long name still wraps inside its button
const tied = (parts) => {
  const out = [];
  for (let part of parts) {
    const mark = typeof part === "string" && out.at(-1)?.tagName === "BUTTON" && part.match(/^[,.;:!?)]+/)?.[0];
    if (mark) { const pair = make("span", "cy-tied"); pair.append(out.pop(), mark); out.push(pair); part = part.slice(mark.length); }
    out.push(part);
  }
  return out;
};

// What the box says, as paragraphs. kind(what) names the sort of thing, and go(what) chooses another
export function words(what, { cycles, homes, every, brief, seen, go }) {
  const link = (text, to) => { const e = make("button", "cy-link", text); e.onclick = () => go(to); return e; }, line = (...parts) => { const p = make("p"); p.append(...tied(parts)); return p; };
  const after = (c) => cycles[(cycles.indexOf(c) + 1) % cycles.length], top = (name, ...path) => { const p = line(...path); p.className = "cy-path"; const b = make("b", "cy-title", name); return [p, b]; };
  const list = (things, name, to = (t) => t) => and(things.map((t) => link(name(t), to(t))));
  if (what.tool) return [...top(what.tool, `${what.kind[0].toUpperCase()}${what.kind.slice(1)}`), line(what.line), line("Used in ", ...list(what.phases, (s) => `${s.word} (${s.c.name})`), "."), line("Used by ", ...(every.includes(what) ? ["every part of neon1"] : list(what.parts, (p) => p.part)), ".")];
  if (what.part) {
    // Around the loop its tools are lit, so there a count will do
    const own = what.tools.filter((t) => !every.includes(t));
    return [...top(what.part, "Part of neon1"), line(what.line), brief ? line(`Uses ${what.tools.length} of the tools and practices around the loop.`) : line("Uses ", ...list(own, (t) => t.tool), `${own.length > 1 ? "," : ""} and the ${every.length} that every part uses.`)];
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
    line(`Covers ${and(what.covers.map((p) => (p === "UI/UX" ? p : p.toLowerCase()))).join("")}.`), ...(what.tools.length ? [line("Uses ", ...list(what.tools, (t) => t.tool), ".")] : []), ...(others.length && !seen ? [line("Also a phase in ", ...and(others.map((o) => link(o.c.name, o))), ".")] : []),
  ];
}

// Stands the box at a corner or side of the figure, or of as much of it as is on the screen, where it hides the least. It stays where it was when that is
// as good, so it doesn't jump about. keep is what stands around, each with how much covering it costs, and covering the target costs the most
export function place(box, stage, target, keep) {
  const S = stage.getBoundingClientRect(), t = target.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, top = Math.max(S.top, 88), low = Math.max(top, Math.min(S.bottom, innerHeight - 12) - h);
  const shared = (x, y, b) => Math.max(0, Math.min(x + w, b.right) - Math.max(x, b.left)) * Math.max(0, Math.min(y + h, b.bottom) - Math.max(y, b.top));
  let best = null, least = Infinity;
  for (const spot of [[1, 1], [0, 1], [1, 0], [0, 0], [1, 0.5], [0, 0.5]]) {
    const x = spot[0] ? S.right - w : S.left, y = top + (low - top) * spot[1], cost = (String(spot) === box.dataset.spot ? 0 : 400) + shared(x, y, t) * 100 + keep.reduce((sum, [b, weight]) => sum + shared(x, y, b) * weight, 0);
    if (cost < least) { least = cost; best = [x - S.left, y - S.top, spot]; }
  }
  box.dataset.spot = best[2]; box.style.transform = `translate(${best[0].toFixed(1)}px, ${best[1].toFixed(1)}px)`;
}
