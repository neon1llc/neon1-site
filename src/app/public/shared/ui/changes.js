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
const AFTER = 5000, WORDS = 1200, MOST = 40; // how long after a press a change is still its doing, in ms, and how many things ease at once
const SKIP = "[data-motion-ok], [contenteditable], textarea, select, svg, canvas, head, script, style";
const NOT = new Set(["SCRIPT", "STYLE", "LINK", "META", "TEMPLATE", "OPTION", "BR", "SOURCE", "TRACK", "IFRAME"]);

const shown = (el) => el.isConnected && (el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) ?? true);
const own = (el) => el.getAnimations?.().some((a) => a.playState !== "finished") ?? false; // the page already eases it
const pictured = () => { try { return root().matches(":active-view-transition"); } catch { return false; } }; // the browser is fading between two pictures

// A box that can't be a layer of its own (a ground that lies under a moving backdrop) opens up, and its parts fade instead
let whole = "";
const parts = (el) => (whole && (el.matches(whole) || el.querySelector(whole)) ? [...el.children].flatMap(parts) : [el]);
/** Fades in something that has just come into the page */
export const easeIn = (top) => { if (!moving()) return; for (const el of parts(top)) if (shown(el) && !own(el)) el.animate([{ opacity: 0 }], { duration: length(el, "--t-base", 300), easing: curve("--ease", "ease") }); };
const reword = (el) => { if (shown(el) && !own(el)) el.animate([{ color: "transparent" }], { duration: length(el, "--t-base", 300), easing: curve("--ease", "ease") }); };

// A picture of what went, fading where it stood. What lay over the page fades in place. What stood in it also gives its room back, unless something
// new has that room (`news`): then the picture lies over it, and the two cross
function go(el, parent, next, news) {
  if (!parent.isConnected || el[LEAVING] || el.matches("iframe, video, canvas") || el.querySelector("iframe, video, canvas") || (whole && (el.matches(whole) || el.querySelector(whole)))) return;
  const twin = el.cloneNode(true), top = el.localName === "dialog";
  twin.hidden = false; twin.inert = true; twin.setAttribute("aria-hidden", "true"); twin.setAttribute("data-leaving", "");
  for (const x of [twin, ...twin.querySelectorAll("*")]) for (const a of ["id", "name", "for", "autofocus"]) x.removeAttribute(a);
  if (top) { twin.setAttribute("open", ""); Object.assign(twin.style, { position: "fixed", zIndex: "2147483000", margin: "auto" }); }
  const held = news.map((n) => [n, n.style.getPropertyValue("display"), n.style.getPropertyPriority("display")]);
  // Measured as the page stood before: the new out of the way, the old back in its place
  for (const [n] of held) n.style.setProperty("display", "none", "important");
  parent.insertBefore(twin, next && next.parentNode === parent ? next : null);
  if (top && getComputedStyle(twin).top === "auto") twin.style.insetBlock = "0";
  const css = getComputedStyle(twin), gone = css.display === "none", over = css.position === "fixed" || css.position === "absolute", box = twin.getBoundingClientRect();
  for (const [n, was, rank] of held) if (was) n.style.setProperty("display", was, rank); else n.style.removeProperty("display");
  if (gone || !box.width || !box.height || box.bottom < 0 || box.top > innerHeight) { twin.remove(); return; }
  for (const a of twin.getAnimations({ subtree: true })) if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
  const around = getComputedStyle(parent), row = /flex|grid/.test(around.display) && !around.flexDirection.startsWith("column"), frames = [{}, { opacity: 0 }];
  if (!over && news.length) {
    Object.assign(twin.style, { position: "fixed", left: "0", top: "0", margin: "0", boxSizing: "border-box", width: `${box.width}px`, height: `${box.height}px`, maxWidth: "none", maxHeight: "none" });
    const at = twin.getBoundingClientRect(); Object.assign(twin.style, { left: `${box.left - at.left}px`, top: `${box.top - at.top}px` });
  } else if (!over && !row && css.display !== "inline" && !/^table/.test(css.display) && box.height < innerHeight) {
    Object.assign(frames[0], { height: `${box.height}px`, overflow: "clip" }); Object.assign(frames[1], { height: "0px", minHeight: "0px", paddingBlock: "0px", marginBlock: "0px", borderBlockWidth: "0px", overflow: "clip" }); twin.style.boxSizing = "border-box";
  }
  twin.style.pointerEvents = "none"; el[LEAVING] = twin;
  const away = () => { twin.remove(); delete el[LEAVING]; };
  twin.animate(frames, { duration: length(root(), "--t-base", 300) * SHUT, easing: curve("--ease", "ease"), fill: "forwards" }).finished.then(away, away);
}

function watch() {
  let pressed = -1e9, typed = -1e9;
  const now = () => performance.now();
  for (const type of ["pointerdown", "pointerup", "click", "keydown", "submit", "change"]) addEventListener(type, () => { pressed = now(); }, { capture: true, passive: true });
  addEventListener("input", (e) => { if (e.target instanceof Element && e.target.matches("input, textarea, [contenteditable]")) typed = now(); }, { capture: true, passive: true });
  const seer = new MutationObserver((list) => {
    const since = now() - pressed; if (since > AFTER || !moving() || pictured()) return;
    const added = new Set(), gone = new Map(), words = new Set();
    const live = now() - typed < 400; // results and counts that follow the typing are live values, not changes of state
    for (const r of list) {
      const at = r.target.nodeType === 1 ? r.target : r.target.parentElement; if (!at || at.closest(SKIP) || at.closest("[data-leaving]")) continue;
      if (r.type === "characterData") { if (since < WORDS && !live) words.add(at); continue; }
      if (r.type === "attributes") {
        // A dialog's mark is `open`, everything else's is `hidden`
        const shut = r.attributeName === "open", is = at.hasAttribute(r.attributeName), was = r.oldValue !== null; if (is === was || (shut && at.localName !== "dialog")) continue;
        if (is === shut) added.add(at); else gone.set(at, r);
        continue;
      }
      for (const n of r.addedNodes) if (n.nodeType === 1) { if (!NOT.has(n.nodeName) && !n.hasAttribute("data-leaving") && !n.matches(SKIP)) added.add(n); } else if (n.nodeType === 3 && n.data.trim() && since < WORDS && !live) words.add(at);
      for (const n of r.removedNodes) if (n.nodeType === 1 && !NOT.has(n.nodeName) && !n.hasAttribute("data-leaving") && !n.matches(SKIP)) gone.set(n, r);
    }
    // Moved, not come or gone: a sorted row, a card carried to another column
    const was = new Set(gone.keys());
    for (const [n, r] of gone) if (r.type === "childList" && n.isConnected) gone.delete(n);
    const news = [...added].filter((n) => n.isConnected && !(was.has(n) && !gone.has(n)) && ![...added].some((o) => o !== n && o.contains(n)));
    if (!live) {
      let n = 0;
      for (const [el, r] of gone) {
        if (n++ >= MOST) break;
        const flag = r.type === "attributes", parent = flag ? el.parentNode : r.target;
        // Still drawn: its own way out is playing. A dialog taken out of the page was already shut unless it still says open
        if (!parent || (flag ? getComputedStyle(el).display !== "none" : el.localName === "dialog" && !el.open)) continue;
        go(el, parent, flag ? el : r.nextSibling, news.filter((x) => x.parentNode === parent));
      }
    }
    // Many at once under one roof come as one
    const by = new Map(); for (const n of news) by.set(n.parentElement, [...(by.get(n.parentElement) ?? []), n]);
    let n = 0;
    for (const [up, kids] of by) { if (live) break; if (kids.length > 8 && up && kids.length === up.childElementCount) { easeIn(up); n++; } else for (const k of kids) if (n++ < MOST) easeIn(k); }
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
