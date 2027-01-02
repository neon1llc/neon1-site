// packages/ui/src/changes.js - The moving half of the motion rule that CSS can't do (docs/DESIGN.md, "Motion"): folds open and shut, and what a
// press adds, takes away, or rewords comes and goes with an ease. With motion reduced (the device's setting, or html[data-motion="off"]) every one of
// them happens at once. Plain DOM, so the site, 1NEON, bright, and admin share it: call easeChanges() once at startup.
//   data-fold="own"      on a <details> its page moves by itself
//   data-held            on a new page that stays unseen until all of it is in: the page before it stays in view until this is taken off
//   data-motion-ok       on what must not be eased: a clock, streamed or typed words, anything that turns by itself


const root = () => document.documentElement;
/** Whether anything may move right now */
export const moving = () => typeof matchMedia === "function" && !matchMedia("print, (prefers-reduced-motion: reduce)").matches && root().dataset.motion !== "off";

// A named length and curve from tokens' neon1.css, in ms. A place can set its own (a fold with a quicker --t-open)
const length = (el, name, other) => { const v = getComputedStyle(el).getPropertyValue(name).trim(), n = parseFloat(v); return Number.isNaN(n) ? other : v.endsWith("ms") ? n : n * 1000; };
const curve = (name, other) => getComputedStyle(root()).getPropertyValue(name).trim() || other;
const SHUT = 0.85; // what closes is a little quicker than what opens (--shut)


// --- Folds -----------------------------------------------------------------------------------------
const folding = new WeakMap();
let ours = new WeakSet(); // folds this file just opened or shut, so the watcher below knows a script's from its own
const put = (d, open) => { if (d.open !== open) { ours.add(d); d.open = open; } };

/** Opens or shuts a <details> with its height eased, turning round from where it is when pressed midway */
export function fold(d, open) {
  if (!moving() || !d.animate || !d.checkVisibility?.()) { put(d, open); return; }
  const from = d.getBoundingClientRect().height, s = d.querySelector(":scope > summary"), css = getComputedStyle(d);
  folding.get(d)?.cancel();
  if (css.display === "contents") { foldFlat(d, open, [...d.children].filter((el) => el !== s)); return; }
  let to;
  if (open) { d.classList.remove("closing"); put(d, true); to = d.getBoundingClientRect().height; }
  else { d.classList.add("closing"); to = (s?.getBoundingClientRect().height ?? 0) + ["paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"].reduce((n, k) => n + (parseFloat(css[k]) || 0), 0); }
  // A long fold eases over what the window can show of it: over thousands of pixels its first frame would fill the window
  const room = Math.max(innerHeight - d.getBoundingClientRect().top, 0) + 40, big = Math.max(from, to), seen = Math.min(big, Math.max(room, Math.min(from, to)));
  const run = d.animate({ height: [`${from === big ? seen : from}px`, `${to === big ? seen : to}px`], overflow: ["clip", "clip"], boxSizing: ["border-box", "border-box"] }, { duration: length(d, "--t-open", 600) * (open ? 1 : SHUT), easing: curve("--ease-open", "ease") });
  folding.set(d, run);
  run.finished.then(() => { if (folding.get(d) !== run) return; folding.delete(d); if (!open) put(d, false); d.classList.remove("closing"); }, () => {});
}

// A fold whose box is given up to the row around it has no height to ease, so what it holds fades
function foldFlat(d, open, kids) {
  if (open) { d.classList.remove("closing"); put(d, true); for (const el of kids) easeIn(el); return; }
  d.classList.add("closing");
  const run = kids.map((el) => el.animate({ opacity: 0 }, { duration: length(d, "--t-base", 300) * SHUT, easing: curve("--ease", "ease") })).at(-1);
  const done = () => { if (folding.get(d) === run) { folding.delete(d); put(d, false); } d.classList.remove("closing"); };
  if (!run) { put(d, false); d.classList.remove("closing"); return; }
  folding.set(d, run); run.finished.then(done, () => {});
}

function pressFold(e) {
  const s = e.target instanceof Element && e.target.closest("summary"), d = s && s.parentElement;
  if (!d || d.localName !== "details" || e.defaultPrevented || d.dataset.fold === "own" || !moving()) return;
  // A link or button inside the summary does its own work and leaves the fold alone
  const inner = e.target.closest("a, button, input, select, textarea, label"); if (inner && s.contains(inner)) return;
  e.preventDefault();
  const open = !d.open || d.classList.contains("closing");
  // Folds that share a name keep one open: the browser would shut the others in one frame, so they lend their name while they ease
  if (open && d.name) for (const o of document.querySelectorAll(`details[open][name="${CSS.escape(d.name)}"]`)) if (o !== d) { const { name } = o; o.removeAttribute("name"); fold(o, false); (folding.get(o)?.finished ?? Promise.resolve()).catch(() => {}).then(() => o.setAttribute("name", name)); }
  fold(d, open);
}


// --- What comes, goes, and is reworded ----------------------------------------------------------------
/** Where a check finds the picture that stands in for something already gone */
export const LEAVING = Symbol.for("n1.leaving");
const AFTER = 5000, WORDS = 2500, MOST = 90; // how long after a press a change is still its doing, in ms, and how many things ease at once
const SKIP = "[data-motion-ok], [contenteditable], textarea, select, canvas, head, script, style";
const NOT = new Set(["SCRIPT", "STYLE", "LINK", "META", "TEMPLATE", "OPTION", "BR", "SOURCE", "TRACK", "IFRAME"]);

const shown = (el) => el.isConnected && (el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) ?? true);
const PAINT = new Set(["offset", "computedOffset", "easing", "composite", "color", "backgroundColor", "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor", "boxShadow", "outlineColor", "outlineOffset", "textDecorationColor", "fill", "stroke", "filter"]);
// The page already brings it in by itself. A color on its way, or a glow that marks something new, doesn't
const own = (el) => el.getAnimations?.().some((a) => a.playState !== "finished" && (a.effect?.getKeyframes?.() ?? []).some((k) => Object.keys(k).some((key) => !PAINT.has(key)))) ?? false;
const pictured = () => { try { return root().matches(":active-view-transition"); } catch { return false; } }; // the browser is fading between two pictures

// A box that can't be a layer of its own (a ground that lies under a moving backdrop) opens up as it comes in, and its parts fade instead
let whole = "";
const parts = (el) => (whole && (el.matches(whole) || el.querySelector(whole)) ? [...el.children].flatMap(parts) : [el]);

// A part of a grid with nothing beside it has its line to itself, whichever columns it takes
const alone = (el, box) => box.height > 0 && ![...el.parentElement.children].some((o) => {
  if (o === el) return false;
  const b = o.getBoundingClientRect(); return b.height > 0 && b.bottom > box.top + 1 && b.top < box.bottom - 1 && !/^(absolute|fixed)$/.test(getComputedStyle(o).position);
});

// How a box in a column looks with its room taken away, or null where taking it away would show nothing: a box beside others, over the page, or taller
// than the window. The gap that came with it goes too, so what follows never jumps
function closed(el, box) {
  if (el.ownerSVGElement || !el.parentElement || box.height >= innerHeight) return null;
  const css = getComputedStyle(el), up = getComputedStyle(el.parentElement), grid = /grid/.test(up.display), flex = /flex/.test(up.display);
  if (/^(absolute|fixed)$/.test(css.position) || css.float !== "none" || /^(inline|table|contents|none|ruby)/.test(css.display)) return null;
  const across = (css.gridColumnStart === "1" && css.gridColumnEnd === "-1") || alone(el, box);
  if (flex ? !up.flexDirection.startsWith("column") : grid && !across && up.gridTemplateColumns.trim().includes(" ")) return null;
  const gap = grid || flex ? parseFloat(up.rowGap) || 0 : 0;
  return { height: "0px", minHeight: "0px", paddingBlock: "0px", marginBlockStart: "0px", marginBlockEnd: `${-gap}px`, borderBlockWidth: "0px", overflow: "clip", boxSizing: "border-box" };
}
const full = (box) => ({ height: `${box.height}px`, overflow: "clip", boxSizing: "border-box" });

// `{}` ends at the look it has. One frame by itself is where an animation ends, so the new thing would show, fade out, and flash back
/** Fades in something that has just come into the page, making its room as it comes, or from the height of what it took the place of (`from`,
    Infinity to leave its room alone) */
export const easeIn = (top, from = 0) => {
  if (!moving()) return;
  for (const el of parts(top)) if (shown(el) && !own(el)) {
    const box = el.getBoundingClientRect(); if (box.bottom < 0 || box.top > 2 * innerHeight) continue; // what lies just below the window can be scrolled, or moved up, into it as it comes
    const shut = el === top && from < innerHeight ? closed(el, box) : null;
    el.animate(shut ? [{ opacity: 0, ...(from ? full({ height: from }) : shut) }, full(box)] : [{ opacity: 0 }, {}], { duration: length(el, "--t-base", 300), easing: curve("--ease", "ease") });
  }
};
const reword = (el) => { if (shown(el)) el.animate([el.ownerSVGElement ? { opacity: 0 } : { color: "transparent" }, {}], { duration: length(el, "--t-base", 300), easing: curve("--ease", "ease") }); };

// Something that changed its place in a list slides there from where it stood. Its old place is measured with a stand-in, before anyone sees either
function slide(el, next) {
  if (!shown(el) || own(el) || el.querySelector("iframe, video, canvas")) return;
  const to = el.getBoundingClientRect(), twin = el.cloneNode(false), was = el.style.getPropertyValue("display"), rank = el.style.getPropertyPriority("display");
  twin.removeAttribute("id"); twin.setAttribute("data-leaving", ""); Object.assign(twin.style, { visibility: "hidden", boxSizing: "border-box", width: `${to.width}px`, height: `${to.height}px` });
  el.style.setProperty("display", "none", "important"); el.parentNode.insertBefore(twin, next && next.parentNode === el.parentNode ? next : null);
  const from = twin.getBoundingClientRect(); twin.remove();
  if (was) el.style.setProperty("display", was, rank); else el.style.removeProperty("display");
  const x = from.x - to.x, y = from.y - to.y; if (Math.abs(x) + Math.abs(y) < 1 || (from.top > innerHeight && to.top > innerHeight) || (from.bottom < 0 && to.bottom < 0)) return;
  el.animate({ translate: [`${x}px ${y}px`, "0px 0px"] }, { duration: length(el, "--t-slow", 450), easing: curve("--ease", "ease") });
}

// Words taken away with nothing in their place (a count cleared with the search) fade where they stood
function unsay(el, was) {
  if (!shown(el) || own(el) || el[LEAVING]) return;
  const twin = el.cloneNode(false), to = el.getBoundingClientRect(); if (to.bottom < 0 || to.top > innerHeight || !to.width) return;
  for (const a of ["id", "name", "for", "role", "aria-live"]) twin.removeAttribute(a);
  twin.setAttribute("aria-hidden", "true"); twin.setAttribute("data-leaving", ""); twin.append(was); twin.inert = true;
  Object.assign(twin.style, { position: "fixed", left: "0", top: "0", margin: "0", boxSizing: "border-box", width: `${to.width}px`, pointerEvents: "none" });
  el.after(twin); const at = twin.getBoundingClientRect(); Object.assign(twin.style, { left: `${to.left - at.left}px`, top: `${to.top - at.top}px` });
  el[LEAVING] = twin; const away = () => { twin.remove(); delete el[LEAVING]; };
  twin.animate({ opacity: 0 }, { duration: length(el, "--t-base", 300) * SHUT, easing: curve("--ease", "ease"), fill: "forwards" }).finished.then(away, away);
}

// Takes a picture out of the page's flow and keeps it where it stood. A fixed box can still start from an ancestor's corner instead of the window's
const float = (k, b) => Object.assign(k.style, { position: "fixed", left: "0", top: "0", margin: "0", boxSizing: "border-box", width: `${b.width}px`, height: `${b.height}px`, maxWidth: "none", maxHeight: "none" });
const settle = (lifted) => { for (const [k, b, at] of lifted.map(([k, b]) => [k, b, k.getBoundingClientRect()])) Object.assign(k.style, { left: `${b.left - at.left}px`, top: `${b.top - at.top}px` }); };

// A page that left a moment before the next one came still has its picture in the flow, and would push the new one below it. Where nothing else
// stands under that parent, the picture lies over the new page instead. Returns the height it held, if there was such a picture
function yieldRoom(up, news) {
  const kids = [...(up?.children ?? [])].filter((k) => !NOT.has(k.nodeName)), late = kids.filter((k) => k.hasAttribute("data-leaving") && !/^(fixed|absolute)$/.test(getComputedStyle(k).position));
  if (!late.length || !kids.every((k) => news.includes(k) || k.hasAttribute("data-leaving"))) return null;
  const held = news.map((n) => [n, n.style.getPropertyValue("display"), n.style.getPropertyPriority("display")]);
  for (const [n] of held) n.style.setProperty("display", "none", "important");
  const lifted = late.map((k) => [k, k.getBoundingClientRect()]);
  for (const [n, was, rank] of held) if (was) n.style.setProperty("display", was, rank); else n.style.removeProperty("display");
  for (const [k, b] of lifted) float(k, b);
  settle(lifted);
  return lifted.reduce((sum, [, b]) => sum + b.height, 0);
}

// What waits for a held page to be whole. Each new page that takes a held one's place takes what waited for it too
const waiting = new Map();
function whenSeen(news, was, leave) {
  const next = news.find((n) => n.hasAttribute("data-held")), late = was.flatMap((el) => { const all = waiting.get(el) ?? []; waiting.delete(el); return all; });
  const all = [...late, ...(leave ? [leave] : [])];
  if (!next) { all.forEach((f) => f()); return; }
  if (waiting.has(next)) { waiting.get(next).push(...all); return; }
  waiting.set(next, all);
  const seen = new MutationObserver(() => { if (next.isConnected && next.hasAttribute("data-held")) return; seen.disconnect(); const now = waiting.get(next) ?? []; waiting.delete(next); now.forEach((f) => f()); });
  seen.observe(next, { attributes: true, attributeFilter: ["data-held"] });
  // Or it is taken away: a shape that stood in for the page
  if (next.parentNode) seen.observe(next.parentNode, { childList: true });
}

// The columns of a row that takes them from the table around it (subgrid), in px, so that the row keeps them once it is out of that table.
// Empty for any other row, and for one that takes only some of the table's columns
function columns(twin, css) {
  if (twin.localName === "tr") return [...twin.cells].map((c) => `${c.getBoundingClientRect().width}px`).join(" ");
  if (!css.gridTemplateColumns.startsWith("subgrid")) return "";
  const up = getComputedStyle(twin.parentElement), n = (v) => parseFloat(v) || 0, all = up.gridTemplateColumns.split(" ").filter((v) => v.endsWith("px")).map(n), box = twin.getBoundingClientRect().width;
  if (!all.length || Math.abs(all.reduce((a, b) => a + b, 0) + n(up.columnGap) * (all.length - 1) - box) > 1) return "";
  // Its own gap can be another than the table's, and its edge and padding come out of the first and the last column
  const gap = css.columnGap === "normal" ? n(up.columnGap) : n(css.columnGap), half = (n(up.columnGap) - gap) / 2;
  return all.map((w, i) => `${w + (i ? half : -n(css.paddingLeft) - n(css.borderLeftWidth)) + (i < all.length - 1 ? half : -n(css.paddingRight) - n(css.borderRightWidth))}px`).join(" ");
}

// Pictures of what went, each fading where it stood. What lay over the page fades in place. What stood in it also gives its room
// back, unless something new has that room (`by`, what came under each parent): then the picture lies over it, and the two cross. `went` is by parent a
// list of [what went, what came after it]. Everything that went anywhere is put back and measured together: a list and the tools over it can change
// in one press, and each alone would be measured where the other had already moved it. A whole month of days costs one layout.
// Returns by parent the height of the one thing that went, if it had a row of its own
function go(went, by) {
  const twins = new Map(), all = [...went].filter(([parent]) => parent.isConnected), lifted = [], left = new Map([...went.keys()].map((up) => [up, null]));
  // A page nobody had seen yet leaves no picture
  for (const [, list] of all) for (const [el] of list) if (!el[LEAVING] && !el.hasAttribute("data-held") && !el.matches("iframe, video, canvas") && !el.querySelector("iframe, video, canvas")) {
    const twin = el.cloneNode(true), top = el.localName === "dialog"; twins.set(el, twin);
    twin.hidden = false; twin.inert = true; twin.setAttribute("aria-hidden", "true"); twin.setAttribute("data-leaving", "");
    for (const x of twin.querySelectorAll("[data-leaving]")) x.remove(); // a picture in the picture would play twice
    for (const x of [twin, ...twin.querySelectorAll("*")]) for (const a of ["id", "name", "for", "autofocus"]) x.removeAttribute(a);
    if (el.popover) twin.popover = "manual"; // shown below, so it stays over everything, a dialog's edge too, and shuts nothing else
    if (top) { twin.setAttribute("open", ""); Object.assign(twin.style, { position: "fixed", zIndex: "2147483000", margin: "auto" }); }
  }
  const held = [...by.values()].flat().map((n) => [n, n.style.getPropertyValue("display"), n.style.getPropertyPriority("display")]);
  // Measured as the page stood before: the new out of the way, the old back in its place, last first, since what came after one may have gone too
  for (const [n] of held) n.style.setProperty("display", "none", "important");
  for (const [parent, list] of all) for (const [el, next] of [...list].reverse()) { const twin = twins.get(el), at = twins.get(next) ?? next; if (twin) { parent.insertBefore(twin, at && at.parentNode === parent ? at : null); if (twin.popover) twin.showPopover(); } }
  for (const [el, twin] of twins) if (el.localName === "dialog" && getComputedStyle(twin).top === "auto") twin.style.insetBlock = "0";
  const look = ([el, twin]) => {
    // Put back, its own way in would play again: it stands where that ended
    for (const a of twin.getAnimations({ subtree: true })) if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
    const css = getComputedStyle(twin), over = css.position === "fixed" || css.position === "absolute", box = twin.getBoundingClientRect(), contents = css.display === "contents";
    const flat = (e) => [...e.children].flatMap((k) => (getComputedStyle(k).display === "contents" ? flat(k) : [k]));
    // What gave its box up to the row around it has only its parts to fade
    const kids = contents ? flat(twin).map((k) => [k, k.getBoundingClientRect()]).filter(([, b]) => b.width && b.height && b.bottom > 0 && b.top < innerHeight) : [[twin, box]];
    const unseen = contents ? !kids.length : css.display === "none" || (!box.width && !box.height) || box.bottom < 0 || box.top > 2 * innerHeight; // what came above it can have pushed it below the window for a moment
    return { el, twin, over, box, contents, kids, unseen, room: over || contents || unseen ? null : closed(twin, box), cols: unseen ? "" : columns(twin, css) };
  };
  const seen = all.map(([parent, list]) => ({ parent, list, news: by.get(parent) ?? [], of: list.filter(([el]) => twins.has(el)).map(([el]) => look([el, twins.get(el)])) }));
  for (const [n, was, rank] of held) if (was) n.style.setProperty("display", was, rank); else n.style.removeProperty("display");
  for (const { news, of } of seen) for (const s of of) {
    if (s.unseen) { s.twin.remove(); continue; }
    if (s.over || !news.length || s.el.ownerSVGElement) continue; // a part of a drawing takes no room
    if (s.cols) Object.assign(s.twin.style, { gridTemplateColumns: s.cols, display: "grid" }); // a row out of its table keeps its columns
    for (const [k, b] of s.kids) { float(k, b); lifted.push([k, b]); }
  }
  settle(lifted);
  const time = { duration: length(root(), "--t-base", 300) * SHUT, easing: curve("--ease", "ease"), fill: "forwards" };
  for (const { parent, list, news, of } of seen) {
    for (const { el, twin, box, kids, room, unseen } of of) {
      if (unseen) continue;
      const shut = news.length ? null : room;
      twin.style.pointerEvents = "none"; el[LEAVING] = twin; if (list.length === 1 && room) left.set(parent, box.height);
      const away = () => { twin.remove(); delete el[LEAVING]; };
      whenSeen(news, [], () => { kids.map(([k]) => k.animate(shut ? [full(box), { opacity: 0, ...shut }] : [{}, { opacity: 0 }], time)).at(-1).finished.then(away, away); });
    }
    whenSeen(news, list.map(([el]) => el));
  }
  return left;
}

function watch() {
  let pressed = -1e9, typed = -1e9;
  const now = () => performance.now();
  for (const type of ["pointerdown", "pointerup", "click", "keydown", "submit", "change"]) addEventListener(type, () => { pressed = now(); }, { capture: true, passive: true });
  addEventListener("input", (e) => { if (e.target instanceof Element && e.target.matches("input:not([type=checkbox], [type=radio], [type=range], [type=color]), textarea, [contenteditable]")) typed = now(); }, { capture: true, passive: true });
  const seer = new MutationObserver((list) => {
    const mine = ours; ours = new WeakSet();
    const since = now() - pressed; if (since > AFTER || !moving() || pictured()) return;
    const added = new Set(), gone = new Map(), words = new Set(), hushed = new Map(), shutting = new Set();
    const live = now() - typed < 400; // results and counts that follow the typing are live values, not changes of state
    // A fold a script opened or shut goes back to where it stood, and moves from there. One that shuts waits until what left it is back, or it would start short
    const shuts = [];
    for (const d of new Set(list.filter((r) => r.attributeName === "open" && r.target.localName === "details" && !mine.has(r.target) && !folding.has(r.target)).map((r) => r.target))) {
      const { open } = d, was = list.find((r) => r.target === d && r.attributeName === "open").oldValue !== null;
      if (open !== was && d.dataset.fold !== "own" && !d.closest(SKIP) && d.isConnected) { d.open = was; if (open) fold(d, true); else shuts.push(d); }
    }
    for (const r of list) {
      const at = r.target.nodeType === 1 ? r.target : r.target.parentElement; if (!at || at.closest(SKIP) || at.closest("[data-leaving]")) continue;
      if (r.type === "characterData") { if (since < WORDS && !live) words.add(at); continue; }
      if (r.type === "attributes") {
        // A dialog's mark is `open`, everything else's is `hidden`
        // Shut and opened again in the same moment is no change, so what counts is how it stood first
        const shut = r.attributeName === "open", is = at.hasAttribute(r.attributeName), was = list.find((o) => o.target === at && o.attributeName === r.attributeName).oldValue !== null; if (is === was || (shut && at.localName !== "dialog")) continue;
        if (is === shut) added.add(at); else { gone.set(at, r); if (shut) shutting.add(at); }
        continue;
      }
      for (const n of r.addedNodes) if (n.nodeType === 1) { if (!NOT.has(n.nodeName) && !n.hasAttribute("data-leaving") && !n.matches(SKIP)) added.add(n); } else if (n.nodeType === 3 && n.data.trim() && since < WORDS && !live) words.add(at);
      if (!live && since < WORDS) { const lost = [...r.removedNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(""); if (lost.trim()) { if (at.textContent.trim()) words.add(at); else hushed.set(at, lost); } } // the rest of a sentence that lost some words fades in as its new self
      for (const n of r.removedNodes) if (n.nodeType === 1 && !NOT.has(n.nodeName) && !n.hasAttribute("data-leaving") && !n.matches(SKIP) && !gone.has(n)) gone.set(n, r);
    }
    // Moved, not come or gone: a sorted row, a card carried to another column. Nor is what was hidden, or in and out before anyone saw it, such as a script's probe
    const was = new Set(gone.keys()), moved = [...gone].filter(([n, r]) => r.type === "childList" && n.parentNode === r.target && added.has(n) && !n.hidden);
    if (moved.length <= 8) for (const [n, r] of moved) slide(n, r.nextSibling);
    for (const [n, r] of gone) if (r.type === "childList" && (n.isConnected || n.hidden || added.has(n))) gone.delete(n);
    const news = [...added].filter((n) => n.isConnected && !(was.has(n) && !gone.has(n)) && ![...added].some((o) => o !== n && o.contains(n)));
    // What arrives in a fold on its way open is part of where it is going
    for (const d of new Set(news.map((k) => k.closest("details")))) if (d && folding.has(d) && d.open && !d.classList.contains("closing")) fold(d, true);
    const left = new Map(), by = new Map(); // by parent: the height of the one thing that went, and what came
    for (const n of news) by.set(n.parentElement, [...(by.get(n.parentElement) ?? []), n]);
    if (!live) {
      const went = new Map();
      for (const [el, r] of [...gone].slice(0, MOST)) {
        const flag = r.type === "attributes", parent = flag ? el.parentNode : r.target;
        // Still drawn: its own way out is playing. A dialog taken out of the page was shut long before unless it says open, or shut in this same change
        if (!parent || (flag ? getComputedStyle(el).display !== "none" : el.localName === "dialog" && !el.open && !shutting.has(el))) continue;
        went.set(parent, [...(went.get(parent) ?? []), [el, flag ? el.nextSibling : r.nextSibling]]);
      }
      for (const [parent, tall] of go(went, by)) left.set(parent, tall);
    }
    for (const [up, kids] of by) if (!live && !left.has(up)) { const room = yieldRoom(up, kids); if (room !== null) left.set(up, room); }
    for (const d of shuts) fold(d, false);
    // Many at once under one roof come as one
    let n = 0;
    for (const [up, kids] of by) { if (live) break; if (kids.length > 8 && up && kids.length === up.childElementCount) { easeIn(up, Infinity); n++; } else for (const k of kids) if (n++ < MOST) { const was = left.get(up); easeIn(k, !left.has(up) ? 0 : was && kids.length === 1 ? was : Infinity); } }
    for (const el of words) if (el.isConnected && !news.some((x) => x.contains(el))) reword(el);
    if (hushed.size <= 8) for (const [el, was] of hushed) unsay(el, was);
    ours = new WeakSet(); seer.takeRecords(); // the pictures put in above are not changes themselves
  });
  seer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "open"], attributeOldValue: true });
}

let on = false;
/** Call once at startup. `flat` names boxes that can't fade as one, so what they hold does */
export function easeChanges({ flat = "" } = {}) {
  if (on || typeof document === "undefined") return; on = true; whole = flat;
  document.addEventListener("click", pressFold);
  if (document.body) watch(); else addEventListener("DOMContentLoaded", watch, { once: true });
}
