// js/cycles-box.js - The one box that explains whatever is pointed at in a post's cycles (js/cycles.js): a cycle, a phase, a tool or practice,
// a part of neon1, the way back from a failed check, or what one cycle hands the next. A phase's box says whose it is and how a person steers it. Pointing previews it, and pressing keeps it, with links to what it names.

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
// For a page written before its list said whose each phase is
const MOVES = { ai: "AI does it, and moves it on by itself.", person: "A person does it, and moves it on.", both: "AI and a person do it together." };
export function words(what, { cycles, homes, every, brief, seen, small, more, go }) {
  const link = (text, to) => { const e = make("button", "cy-link", text); e.onclick = () => (to.more ? more(to.more) : go(to)); return e; }, line = (...parts) => { const p = make("p"); p.append(...tied(parts)); return p; };
  const after = (c) => cycles[(cycles.indexOf(c) + 1) % cycles.length], top = (name, ...path) => { const p = line(...path); p.className = "cy-path"; const b = make("b", "cy-title", name); return [p, b]; };
  const list = (things, name, to = (t) => t) => and(things.map((t) => link(name(t), to(t))));
  // A row with its label, the same four in the same order as the list under the figure
  const row = (label, ...parts) => { const p = line(...parts), b = make("b", "cy-label", label); p.prepend(b, " "); p.classList.add("cy-row"); return p; };
  if (what.tool) return [...top(what.tool, `${what.kind[0].toUpperCase()}${what.kind.slice(1)}`), line(what.line), line("Used in ", ...list(what.phases, (s) => `${s.word} (${s.c.name})`), "."), line("Used by ", ...(every.includes(what) ? ["every part of neon1"] : list(what.parts, (p) => p.part)), ".")];
  if (what.part) {
    // Around the loop its tools are lit, so there a count will do
    const own = what.tools.filter((t) => !every.includes(t));
    return [...top(what.part, "Part of neon1"), line(what.line), brief ? line(`Uses ${what.tools.length} of the tools and practices around the loop.`) : line("Uses ", ...list(own, (t) => t.tool), `${own.length > 1 ? "," : ""} and the ${every.length} that every part uses.`)];
  }
  if (what.steps) {
    const at = (who) => what.steps.filter((s) => s.who === who || s.moves === who).map((s) => s.word).join(" and "), theirs = [at("person") && `A person's: ${at("person")}.`, at("both") && `Needs both: ${at("both")}.`].filter(Boolean).join(" ");
    return [...top(what.name, `Cycle ${cycles.indexOf(what) + 1} of ${cycles.length}`), line(what.line), line(`${what.steps.length} phases, from `, link(what.steps[0].word, what.steps[0]), " to ", link(what.steps.at(-1).word, what.steps.at(-1)), `. ${theirs || "AI does every one."} A person can steer any of them, or send it back.`), ...(what.hands ? [line("Then ", link(after(what).name, after(what)), ` gets: ${what.hands}`)] : [])];
  }
  if (what.hand) { const c = what.hand, to = after(c); return [...top(`${c.name} to ${to.name}`, "What is handed over"), line(c.hands), line("From ", link(c.name, c), " to ", link(to.name, to), ".")]; }
  if (what.fail) { const s = what.fail; return [...top(`${s.word} back to ${s.back.split(",")[0]}`, "When a check fails"), line(`If `, link(s.word, s), ` fails, AI sends the work back to ${s.back}. It moves on once ${s.word} passes.`)]; }
  const c = what.c, others = homes(what.word).filter((o) => o !== what), before = what.before;
  return [
    ...top(what.word, link(c.name, c), `, phase ${c.steps.indexOf(what) + 1} of ${c.steps.length}`), line(what.does),
    row("Who", `${what.whose || MOVES[what.moves]}${what.note ? ` ${what.note}` : ""}`),
    row("Steering", "A person can steer it at any point, or send it back to ", link(before.c === c ? before.word : before.c.name, before.c === c ? before : before.c), `.${what.back ? ` A failed check sends it back to ${what.back}.` : ""}`),
    ...(small ? [] : [row("Covers", `${and(what.covers.map((p) => (p === "UI/UX" ? p : p.toLowerCase()))).join("").replace(/^./, (l) => l.toUpperCase())}.`)]), ...(what.tools.length ? [row("Uses", ...list(what.tools, (t) => t.tool), ".")] : []),
    ...(others.length && !seen && !small ? [row("Also in", ...and(others.map((o) => link(o.c.name, o))), ".")] : []), ...(small ? [line(link("More in the whole map in words", { more: what }))] : []),
  ];
}

// Stands the box at a corner or side of the figure, or of as much of it as is on the screen, where it hides the least. It stays where it was when that is
// as good, so it doesn't jump about. keep is what stands around, each with how much covering it costs, and covering the target costs the most
export function place(box, stage, target, keep) {
  const S = stage.getBoundingClientRect(), t = target.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, top = Math.max(S.top, 88), low = Math.max(top, Math.min(S.bottom, innerHeight - 12) - h);
  const shared = (x, y, b) => Math.max(0, Math.min(x + w, b.right) - Math.max(x, b.left)) * Math.max(0, Math.min(y + h, b.bottom) - Math.max(y, b.top));
  let best = null, least = Infinity;
  for (const spot of [[1, 1], [0, 1], [1, 0], [0, 0], [1, 0.5], [0, 0.5]]) {
    // On the left the box may stand out into the page's empty margin, clear of the launcher in the corner, so it covers less of the figure
    const out = !spot[0] && S.left - 12 > w / 3, x = spot[0] ? S.right - w : out ? Math.max(12, S.left - w - 12) : S.left, y = top + (low - (out && spot[1] === 1 ? 76 : 0) - top) * spot[1], cost = (String(spot) === box.dataset.spot ? 0 : 400) + shared(x, y, t) * 100 + keep.reduce((sum, [b, weight]) => sum + shared(x, y, b) * weight, 0);
    if (cost < least) { least = cost; best = [x - S.left, y - S.top, spot]; }
  }
  box.dataset.spot = best[2]; box.style.transform = `translate(${best[0].toFixed(1)}px, ${best[1].toFixed(1)}px)`;
}
