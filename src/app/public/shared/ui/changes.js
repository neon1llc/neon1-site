// packages/ui/src/changes.js - The moving half of the motion rule that CSS can't do (docs/DESIGN.md, "Motion"): folds open and shut, and what a
// press adds, takes away, or rewords comes and goes with an ease. With motion reduced (the device's setting, or html[data-motion="off"]) every one of
// them happens at once. Plain DOM, so the site, 1NEON, bright, and admin share it: call easeChanges() once at startup.
//   data-fold="own"      on a <details> its page moves by itself
//   data-motion-ok       on what must not be eased: a clock, streamed or typed words, anything that turns by itself


const root = () => document.documentElement;
/** Whether anything may move right now */
export const moving = () => typeof matchMedia === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches && root().dataset.motion !== "off";

// A named length and curve from tokens' neon1.css, in ms. A place can set its own (a fold with a quicker --t-open)
const length = (el, name, other) => { const v = getComputedStyle(el).getPropertyValue(name).trim(), n = parseFloat(v); return Number.isNaN(n) ? other : v.endsWith("ms") ? n : n * 1000; };
const curve = (name, other) => getComputedStyle(root()).getPropertyValue(name).trim() || other;
const SHUT = 0.85; // what closes is a little quicker than what opens (--shut)


// --- Folds -----------------------------------------------------------------------------------------
const folding = new WeakMap();

/** Opens or shuts a <details> with its height eased, turning round from where it is when pressed midway */
export function fold(d, open) {
  if (!moving() || !d.animate || !d.checkVisibility?.()) { d.open = open; return; }
  const from = d.getBoundingClientRect().height, s = d.querySelector(":scope > summary"), css = getComputedStyle(d);
  folding.get(d)?.cancel();
  if (css.display === "contents") { foldFlat(d, open, [...d.children].filter((el) => el !== s)); return; }
  let to;
  if (open) { d.classList.remove("closing"); d.open = true; to = d.getBoundingClientRect().height; }
  else { d.classList.add("closing"); to = (s?.getBoundingClientRect().height ?? 0) + ["paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"].reduce((n, k) => n + (parseFloat(css[k]) || 0), 0); }
  const run = d.animate({ height: [`${from}px`, `${to}px`], overflow: ["clip", "clip"], boxSizing: ["border-box", "border-box"] }, { duration: length(d, "--t-open", 600) * (open ? 1 : SHUT), easing: curve("--ease-open", "ease") });
  folding.set(d, run);
  run.finished.then(() => { if (folding.get(d) !== run) return; folding.delete(d); if (!open) d.open = false; d.classList.remove("closing"); }, () => {});
}

// A fold whose box is given up to the row around it has no height to ease, so what it holds fades
function foldFlat(d, open, kids) {
  if (open) { d.classList.remove("closing"); d.open = true; for (const el of kids) easeIn(el); return; }
  d.classList.add("closing");
  const run = kids.map((el) => el.animate({ opacity: 0 }, { duration: length(d, "--t-base", 300) * SHUT, easing: curve("--ease", "ease") })).at(-1);
  const done = () => { if (folding.get(d) === run) { folding.delete(d); d.open = false; } d.classList.remove("closing"); };
  if (!run) { d.open = false; d.classList.remove("closing"); return; }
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
const AFTER = 5000, WORDS = 2500, MOST = 40; // how long after a press a change is still its doing, in ms, and how many things ease at once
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

// How a box in a column looks with its room taken away, or null where taking it away would show nothing: a box beside others, over the page, or taller
// than the window. The gap that came with it goes too, so what follows never jumps
function closed(el, box) {
  if (el.ownerSVGElement || !el.parentElement || box.height >= innerHeight) return null;
  const css = getComputedStyle(el), up = getComputedStyle(el.parentElement), grid = /grid/.test(up.display), flex = /flex/.test(up.display);
  if (/^(absolute|fixed)$/.test(css.position) || css.float !== "none" || /^(inline|table|contents|none|ruby)/.test(css.display)) return null;
  if (flex ? !up.flexDirection.startsWith("column") : grid && up.gridTemplateColumns.trim().includes(" ")) return null;
  const gap = grid || flex ? parseFloat(up.rowGap) || 0 : 0;
  return { height: "0px", minHeight: "0px", paddingBlock: "0px", marginBlockStart: "0px", marginBlockEnd: `${-gap}px`, borderBlockWidth: "0px", overflow: "clip", boxSizing: "border-box" };
}
const full = (box) => ({ height: `${box.height}px`, overflow: "clip", boxSizing: "border-box" });

/** Fades in something that has just come into the page, making its room as it comes, or from the height of what it took the place of (`from`,
    Infinity to leave its room alone) */
export const easeIn = (top, from = 0) => {
  if (!moving()) return;
  for (const el of parts(top)) if (shown(el) && !own(el)) {
    const box = el.getBoundingClientRect(); if (box.bottom < 0 || box.top > innerHeight) continue;
    const shut = el === top && from < innerHeight ? closed(el, box) : null;
    el.animate(shut ? [{ opacity: 0, ...(from ? full({ height: from }) : shut) }, full(box)] : [{ opacity: 0 }], { duration: length(el, "--t-base", 300), easing: curve("--ease", "ease") });
  }
};
const reword = (el) => { if (shown(el)) el.animate([el.ownerSVGElement ? { opacity: 0 } : { color: "transparent" }], { duration: length(el, "--t-base", 300), easing: curve("--ease", "ease") }); };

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

// A picture of what went, fading where it stood. What lay over the page fades in place. What stood in it also gives its room back, unless something
// new has that room (`news`): then the picture lies over it, and the two cross
function go(el, parent, next, news) {
  if (!parent.isConnected || el[LEAVING] || el.matches("iframe, video, canvas") || el.querySelector("iframe, video, canvas")) return;
  const twin = el.cloneNode(true), top = el.localName === "dialog";
  twin.hidden = false; twin.inert = true; twin.setAttribute("aria-hidden", "true"); twin.setAttribute("data-leaving", "");
  for (const x of [twin, ...twin.querySelectorAll("*")]) for (const a of ["id", "name", "for", "autofocus"]) x.removeAttribute(a);
  if (top) { twin.setAttribute("open", ""); Object.assign(twin.style, { position: "fixed", zIndex: "2147483000", margin: "auto" }); }
  const held = news.map((n) => [n, n.style.getPropertyValue("display"), n.style.getPropertyPriority("display")]);
  // Measured as the page stood before: the new out of the way, the old back in its place
  for (const [n] of held) n.style.setProperty("display", "none", "important");
  parent.insertBefore(twin, next && next.parentNode === parent ? next : null);
  if (top && getComputedStyle(twin).top === "auto") twin.style.insetBlock = "0";
  const css = getComputedStyle(twin), none = css.display === "none", over = css.position === "fixed" || css.position === "absolute", box = twin.getBoundingClientRect();
  for (const [n, was, rank] of held) if (was) n.style.setProperty("display", was, rank); else n.style.removeProperty("display");
  if (none || (!box.width && !box.height) || box.bottom < 0 || box.top > innerHeight) { twin.remove(); return; }
  for (const a of twin.getAnimations({ subtree: true })) if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
  const shut = over ? null : closed(twin, box), frames = [{}, { opacity: 0 }];
  if (el.ownerSVGElement) { /* a part of a drawing takes no room */ } else if (!over && news.length) {
    // A row out of its table keeps its columns
    if (twin.localName === "tr") Object.assign(twin.style, { gridTemplateColumns: [...twin.cells].map((c) => `${c.getBoundingClientRect().width}px`).join(" "), display: "grid" });
    Object.assign(twin.style, { position: "fixed", left: "0", top: "0", margin: "0", boxSizing: "border-box", width: `${box.width}px`, height: `${box.height}px`, maxWidth: "none", maxHeight: "none" });
    const at = twin.getBoundingClientRect(); Object.assign(twin.style, { left: `${box.left - at.left}px`, top: `${box.top - at.top}px` });
  } else if (shut) { Object.assign(frames[0], full(box)); Object.assign(frames[1], shut); }
  twin.style.pointerEvents = "none"; el[LEAVING] = twin;
  const away = () => { twin.remove(); delete el[LEAVING]; };
  twin.animate(frames, { duration: length(root(), "--t-base", 300) * SHUT, easing: curve("--ease", "ease"), fill: "forwards" }).finished.then(away, away);
  return shut ? box.height : 0;
}

function watch() {
  let pressed = -1e9, typed = -1e9;
  const now = () => performance.now();
  for (const type of ["pointerdown", "pointerup", "click", "keydown", "submit", "change"]) addEventListener(type, () => { pressed = now(); }, { capture: true, passive: true });
  addEventListener("input", (e) => { if (e.target instanceof Element && e.target.matches("input, textarea, [contenteditable]")) typed = now(); }, { capture: true, passive: true });
  const seer = new MutationObserver((list) => {
    const since = now() - pressed; if (since > AFTER || !moving() || pictured()) return;
    const added = new Set(), gone = new Map(), words = new Set(), shutting = new Set();
    const live = now() - typed < 400; // results and counts that follow the typing are live values, not changes of state
    for (const r of list) {
      const at = r.target.nodeType === 1 ? r.target : r.target.parentElement; if (!at || at.closest(SKIP) || at.closest("[data-leaving]")) continue;
      if (r.type === "characterData") { if (since < WORDS && !live) words.add(at); continue; }
      if (r.type === "attributes") {
        // A dialog's mark is `open`, everything else's is `hidden`
        const shut = r.attributeName === "open", is = at.hasAttribute(r.attributeName), was = r.oldValue !== null; if (is === was || (shut && at.localName !== "dialog")) continue;
        if (is === shut) added.add(at); else { gone.set(at, r); if (shut) shutting.add(at); }
        continue;
      }
      for (const n of r.addedNodes) if (n.nodeType === 1) { if (!NOT.has(n.nodeName) && !n.hasAttribute("data-leaving") && !n.matches(SKIP)) added.add(n); } else if (n.nodeType === 3 && n.data.trim() && since < WORDS && !live) words.add(at);
      for (const n of r.removedNodes) if (n.nodeType === 1 && !NOT.has(n.nodeName) && !n.hasAttribute("data-leaving") && !n.matches(SKIP) && !gone.has(n)) gone.set(n, r);
    }
    // Moved, not come or gone: a sorted row, a card carried to another column. Nor is what was hidden, or in and out before anyone saw it, such as a script's probe
    const was = new Set(gone.keys()), moved = [...gone].filter(([n, r]) => r.type === "childList" && n.parentNode === r.target && added.has(n) && !n.hidden);
    if (moved.length <= 8) for (const [n, r] of moved) slide(n, r.nextSibling);
    for (const [n, r] of gone) if (r.type === "childList" && (n.isConnected || n.hidden || added.has(n))) gone.delete(n);
    const news = [...added].filter((n) => n.isConnected && !(was.has(n) && !gone.has(n)) && ![...added].some((o) => o !== n && o.contains(n)));
    const left = new Map(); // the height of the one thing that went from under each parent
    if (!live) {
      let n = 0;
      for (const [el, r] of gone) {
        if (n++ >= MOST) break;
        const flag = r.type === "attributes", parent = flag ? el.parentNode : r.target;
        // Still drawn: its own way out is playing. A dialog taken out of the page was shut long before unless it says open, or shut in this same change
        if (!parent || (flag ? getComputedStyle(el).display !== "none" : el.localName === "dialog" && !el.open && !shutting.has(el))) continue;
        const tall = go(el, parent, flag ? el : r.nextSibling, news.filter((x) => x.parentNode === parent)); left.set(parent, left.has(parent) ? null : tall);
      }
    }
    // Many at once under one roof come as one
    const by = new Map(); for (const n of news) by.set(n.parentElement, [...(by.get(n.parentElement) ?? []), n]);
    let n = 0;
    for (const [up, kids] of by) { if (live) break; if (kids.length > 8 && up && kids.length === up.childElementCount) { easeIn(up, Infinity); n++; } else for (const k of kids) if (n++ < MOST) { const was = left.get(up); easeIn(k, !left.has(up) ? 0 : was && kids.length === 1 ? was : Infinity); } }
    for (const el of words) if (el.isConnected && !news.some((x) => x.contains(el))) reword(el);
    seer.takeRecords(); // the pictures put in above are not changes themselves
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
