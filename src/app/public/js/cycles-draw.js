// js/cycles-draw.js - What a post's cycles (js/cycles.js) are drawn with: the figure's sizes, its one arrow, and the button's arrows

const NS = "http://www.w3.org/2000/svg", TAU = Math.PI * 2, DEG = 360 / TAU, MOVE = 1300;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
const make = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === "button") e.type = "button"; return e; };
const draw = (tag, attrs = {}, text = "") => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text) e.textContent = text; return e; };
const and = (words) => words.join(", ").replace(/, ([^,]*)$/, words.length > 2 ? ", and $1" : " and $1");
const COUNT = ["", "one", "two", "three", "four", "five", "six"];
// Every arrow in the figure ends in this head: neon1's 45 degree arms, HEAD long each way, with the point at x, y
const HEAD = 4, GO = 12, wing = (h) => `M-${h} -${h}L0 0L-${h} ${h}`, DOT = 7, DASH = 13;
// An arrow between two words is a mark of its own. It starts GAP clear of the first word's letters and underline and stops GAP clear of the next
// word's, with its head at its very end. Where two or three run between the same words they stand LANE apart about the middle of the way, start
// level, and stop level. None is shorter than LEAST: a ring grows, or its type shrinks, until every one has that. A figure too narrow for two
// rings side by side draws every one of them a size smaller
const ROOMY = { gap: 10, lane: 13, least: 26, head: HEAD }, TIGHT = { gap: 8, lane: 11, least: 20, head: 3.5 };
// The box stands beside a figure whose container holds a figure SIDE wide and the box's column, BOX with its gutter
const SIDE = 700, BOX = 344;
// Round the one loop the same arrows run from each phase's mark to the next, a size smaller as the words are: SPACE clear of both marks
const HEAD1 = 3.5, LANE1 = 11, SPACE = 5, LEAST1 = 24;
// A dotted or dashed line is measured so that it starts and ends on a whole dot or dash
const whole = (len, who) => (who === "both" ? Math.max(1, Math.round((len + 5) / DASH)) * DASH - 5 : who === "ai" ? len : Math.max(1, Math.round(len / DOT)) * DOT + 0.1);
const head = (x, y, turn, h = HEAD) => ({ transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)})`, d: wing(h) });
// One arrow round a middle: its line from angle a to angle b at radius q, its head at b, and one at a too where it points both ways. A dotted
// line's dots stop short of a head, so none stands between its arms
function arrow(who, q, a, b, both = false, h = HEAD) {
  const pt = (at) => [q * Math.sin(at), -q * Math.cos(at)], f1 = (v) => v.map((x) => x.toFixed(1)).join(" "), way = b > a ? 1 : -1, short = who === "person" ? ((h + 2) / q) * way : 0, from = both ? a + short : a, to = b - short;
  const g = draw("g", { class: "cy-arrow-of" }); g.dataset.who = who;
  g.append(draw("path", { class: `cy-way cy-w-${who}`, pathLength: whole(Math.abs(to - from) * q, who).toFixed(1), d: `M${f1(pt(from))}A${q.toFixed(1)} ${q.toFixed(1)} 0 0 ${way > 0 ? 1 : 0} ${f1(pt(to))}` }), draw("path", { class: "cy-tip", ...head(...pt(b), b * DEG + (way > 0 ? 0 : 180), h) }));
  if (both) g.append(draw("path", { class: "cy-tip", ...head(...pt(a), a * DEG + (way > 0 ? 180 : 0), h) }));
  return g;
}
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

// How a box leaves: it fades as it stands, words and all, out of reach, and `stop` calls it back when something new is to be said in it. It
// plays itself out, so easeChanges() (shared/ui/changes.js) leaves it be
const parting = (box) => {
  let fade = null;
  const stop = () => { fade?.cancel(); fade = null; box.inert = false; }, gone = () => { stop(); box.remove(); box.replaceChildren(); };
  box[Symbol.for("n1.leaving")] = true;
  return { stop, go: () => {
    if (fade) return;
    if (!box.isConnected || still()) { gone(); return; }
    box.inert = true;
    fade = box.animate({ opacity: 0 }, { duration: 1000 * parseFloat(getComputedStyle(box).getPropertyValue("--t-fast")), easing: "ease", fill: "forwards" });
    fade.onfinish = gone;
  } };
};

// A button whose words change goes to its new width over the same time as the figure under it, so it never jumps
const widen = (button, change) => {
  const was = button.offsetWidth; change();
  const now = button.offsetWidth;
  if (was && now !== was && !still()) button.animate({ width: [`${was}px`, `${now}px`] }, { duration: 1000 * parseFloat(getComputedStyle(button).getPropertyValue("--t-base")), easing: "ease" });
};

export { parting, widen, TAU, DEG, MOVE, still, make, draw, and, COUNT, GO, ROOMY, TIGHT, SIDE, BOX, HEAD1, LANE1, SPACE, LEAST1, whole, head, arrow, part, ease, mix, arrows };
