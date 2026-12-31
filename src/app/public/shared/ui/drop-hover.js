// packages/ui/src/drop-hover.js - What a mouse resting on a dropdown does, once for every neon1 product. Two kinds:
//   armDropdowns: every ordinary dropdown (a fold, a picker, a select). Hover only turns the arrow toward the side the
//     menu will open on (data-arm="down" or "up" on the trigger; the stylesheet turns the arrow). A press opens it.
//   hoverMenu: a navbar's dropdowns. Hover opens the menu, and the arrow and panel move together.
// The waits and the safe triangle follow Floating UI's useHover and safePolygon (MIT) and Radix's Navigation Menu (MIT):
// open once the pointer has rested, no wait when moving between two menus, a grace before closing, and no close while the
// pointer is heading for the panel. Keys and state follow the W3C APG disclosure navigation: buttons with aria-expanded,
// Escape closes and gives focus back, focus leaving closes. Mouse only: touch and pen get a plain press.
// No framework and no imports, so the site can copy it as it is.

// How long the pointer rests on a trigger before its menu opens, in ms
const REST = 100;
// After a menu closes, the next one opens without that rest for this long
const SKIP = 300;
// How long a menu stays after the pointer leaves it, and how long a pointer may stand still inside the safe triangle
const GRACE = 200;
// A press right after hover opened the menu keeps it open: the visitor pressed what they thought was closed
const JUST = 400;
// Room a menu is taken to need when nothing says, in px
const NEED = 240;
// Slack around the safe triangle, in px
const SLACK = 2;

const TRIGGERS = "details.n1-fold > summary, select:not([multiple]):not([size]), [aria-haspopup][aria-expanded], [data-drop]";
const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const motionOff = (el) => still() || el.ownerDocument?.documentElement.dataset.motion === "off";

/**
 * The side a menu opens on: down when it fits below, up when it fits only above, down when it fits neither way.
 * `box` is the trigger's rectangle, `need` the menu's height, `view` the visible window ({ top, bottom }).
 */
export function dropSide(box, need, view) {
  const below = view.bottom - box.bottom, above = box.top - view.top;
  return below >= need || above < need ? "down" : "up";
}

// The visible window: under a fixed top bar when the caller names one, and above an open phone keyboard
const viewOf = (top = 0) => {
  const v = globalThis.visualViewport;
  return { top: Math.max(0, top), bottom: v ? v.offsetTop + v.height : globalThis.innerHeight };
};

/** Whether point p is inside the triangle a, b, c (each { x, y }), with `slack` px to spare */
export function inTriangle(p, a, b, c, slack = 0) {
  const side = (u, v, w) => (u.x - w.x) * (v.y - w.y) - (v.x - w.x) * (u.y - w.y);
  const d1 = side(p, a, b), d2 = side(p, b, c), d3 = side(p, c, a);
  if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true;
  if (!slack) return false;
  // Just outside: near enough to one edge
  const near = (u, v) => {
    const dx = v.x - u.x, dy = v.y - u.y, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.y - u.y) * dy) / len)) : 0;
    return Math.hypot(p.x - (u.x + t * dx), p.y - (u.y + t * dy)) <= slack;
  };
  return near(a, b) || near(b, c) || near(c, a);
}

// Whether a trigger's menu is open now
const isOpen = (t) => t.getAttribute("aria-expanded") === "true" || (t.localName === "summary" && t.parentElement?.open)
  || (t.localName === "select" && (() => { try { return t.matches(":open"); } catch { return false; } })());

/**
 * Hover turns each dropdown's arrow toward the side it will open on, without opening it. Sets data-arm on the trigger
 * while a mouse is over it; a press clears it, since the open menu's own rule holds the arrow from then on.
 * With reduced motion nothing turns. Returns how to stop.
 *   o.triggers  a selector for more triggers
 *   o.skip      a selector for triggers left alone (a navbar's, which hoverMenu opens)
 *   o.side      (trigger) => "down" | "up" | undefined, where the product already knows
 *   o.need      (trigger) => the menu's height in px
 *   o.top       () => the bottom of a fixed top bar
 */
export function armDropdowns(root = document, o = {}) {
  const pick = o.triggers ? `${TRIGGERS}, ${o.triggers}` : TRIGGERS;
  let armed = null;
  const clear = () => { if (armed) { delete armed.dataset.arm; armed = null; } };
  const find = (e) => {
    const t = e.target instanceof Element ? e.target.closest(pick) : null;
    return t && !(o.skip && t.matches(o.skip)) && !t.matches(":disabled, [aria-disabled=true]") ? t : null;
  };
  const over = (e) => {
    if (e.pointerType !== "mouse") return;
    const t = find(e);
    if (t === armed) return;
    clear();
    if (!t || isOpen(t) || motionOff(t)) return;
    // A fold opens in the page's flow, always down
    const fold = t.localName === "summary";
    const need = o.need?.(t) ?? (Number(t.dataset.dropNeed) || (t.localName === "select" ? Math.min(t.options.length * t.getBoundingClientRect().height, 320) : NEED));
    t.dataset.arm = fold ? "down" : (o.side?.(t) ?? dropSide(t.getBoundingClientRect(), need, viewOf(o.top?.())));
    armed = t;
  };
  const out = (e) => { if (armed && !(e.relatedTarget instanceof Node && armed.contains(e.relatedTarget))) clear(); };
  root.addEventListener("pointerover", over);
  root.addEventListener("pointerout", out);
  root.addEventListener("pointerdown", clear, true);
  return () => {
    clear();
    root.removeEventListener("pointerover", over);
    root.removeEventListener("pointerout", out);
    root.removeEventListener("pointerdown", clear, true);
  };
}

/**
 * A navbar's dropdowns. Each trigger inside `nav` is a button with aria-expanded and aria-controls naming its panel;
 * an open panel carries data-open, which the stylesheet shows, and the arrow turns on aria-expanded. One is open at a time.
 * Returns { close, stop }.
 *   o.triggers  the triggers' selector (button[aria-controls][aria-expanded])
 *   o.onChange  (trigger | null) => told what is open now
 */
export function hoverMenu(nav, o = {}) {
  const pick = o.triggers ?? "button[aria-controls][aria-expanded]";
  const scope = nav.getRootNode();
  const panelOf = (t) => (scope.getElementById ? scope.getElementById(t.getAttribute("aria-controls")) : null);
  const triggerOf = (el) => (el instanceof Element ? el.closest(pick) : null);
  let cur = null, opening = 0, closing = 0, closedAt = -Infinity, hoveredAt = -Infinity, apex = null, lastDown = "mouse";
  const now = () => performance.now();

  const set = (t, byHover = false) => {
    clearTimeout(opening); clearTimeout(closing); opening = closing = 0; apex = null;
    if (t === cur) return;
    if (cur) {
      cur.setAttribute("aria-expanded", "false");
      delete panelOf(cur)?.dataset.open;
      closedAt = now();
    }
    cur = t;
    if (t) {
      t.setAttribute("aria-expanded", "true");
      const p = panelOf(t);
      if (p) p.dataset.open = "";
      hoveredAt = byHover ? now() : -Infinity;
    }
    o.onChange?.(t);
  };
  const close = (refocus = false) => { const t = cur; set(null); if (refocus) t?.focus({ preventScroll: true }); };
  const later = () => { clearTimeout(closing); closing = setTimeout(() => set(null), GRACE); };

  // The pointer is on its way from the trigger to the panel: inside the triangle from where it left to the panel's near corners
  const heading = (e) => {
    const p = cur && apex && panelOf(cur);
    if (!p) return false;
    const r = p.getBoundingClientRect();
    return inTriangle({ x: e.clientX, y: e.clientY }, apex, { x: r.left, y: r.top }, { x: r.right, y: r.top }, SLACK);
  };

  const over = (e) => {
    if (e.pointerType !== "mouse") return;
    const t = triggerOf(e.target), p = cur && panelOf(cur);
    if (p && e.target instanceof Node && p.contains(e.target)) { clearTimeout(closing); closing = 0; apex = null; return; }
    if (!t || t.disabled) return;
    if (t === cur) { clearTimeout(closing); closing = 0; apex = null; return; }
    clearTimeout(opening);
    // Crossing another trigger on the way to an open panel doesn't switch; resting on it does
    const wait = cur ? (heading(e) ? GRACE : 0) : (now() - closedAt < SKIP ? 0 : REST);
    if (wait) opening = setTimeout(() => set(t, true), wait); else set(t, true);
  };
  const out = (e) => {
    if (e.pointerType !== "mouse") return;
    const t = triggerOf(e.target), to = e.relatedTarget instanceof Node ? e.relatedTarget : null;
    if (t && !(to && t.contains(to))) { clearTimeout(opening); opening = 0; }
    if (!cur) return;
    const p = panelOf(cur);
    if (to && (cur.contains(to) || p?.contains(to))) return;
    if (t === cur) apex = { x: e.clientX, y: e.clientY };
    later();
  };
  // While the pointer keeps moving inside the triangle the menu stays; stopping there, or leaving it, lets the grace run out
  const move = (e) => { if (cur && apex && closing && e.pointerType === "mouse" && heading(e)) later(); };

  const down = (e) => {
    lastDown = e.pointerType || "mouse";
    if (!cur) return;
    const path = e.composedPath?.() ?? [e.target], p = panelOf(cur);
    if (!path.includes(cur) && !(p && path.includes(p))) set(null);
  };
  const click = (e) => {
    const t = triggerOf(e.target);
    if (t) {
      // A mouse press on a menu hover just opened leaves it open; any other press, a key, or a tap toggles
      if (t === cur && e.detail > 0 && lastDown === "mouse" && now() - hoveredAt < JUST) return;
      set(t === cur ? null : t);
      return;
    }
    // A link chosen inside the panel: the menu has done its job
    if (cur && e.target instanceof Element && panelOf(cur)?.contains(e.target) && e.target.closest("a[href]")) set(null);
  };
  const key = (e) => {
    if (!cur) return;
    if (e.key === "Escape") { e.stopPropagation(); close(true); }
    // Down from an open trigger steps into its panel
    else if (e.key === "ArrowDown" && scope.activeElement === cur) {
      const first = panelOf(cur)?.querySelector("a[href], button:not(:disabled)");
      if (first) { e.preventDefault(); first.focus(); }
    }
  };
  const focusOut = (e) => {
    if (!cur) return;
    const to = e.relatedTarget instanceof Node ? e.relatedTarget : null;
    if (to && !cur.contains(to) && !panelOf(cur)?.contains(to)) set(null);
  };
  const leave = () => set(null);

  const doc = nav.ownerDocument, win = doc.defaultView;
  nav.addEventListener("pointerover", over);
  nav.addEventListener("pointerout", out);
  nav.addEventListener("click", click);
  nav.addEventListener("keydown", key);
  nav.addEventListener("focusout", focusOut);
  doc.addEventListener("pointermove", move, { passive: true });
  doc.addEventListener("pointerdown", down, true);
  win?.addEventListener("blur", leave);
  win?.addEventListener("resize", leave);
  return {
    close,
    stop() {
      set(null);
      nav.removeEventListener("pointerover", over);
      nav.removeEventListener("pointerout", out);
      nav.removeEventListener("click", click);
      nav.removeEventListener("keydown", key);
      nav.removeEventListener("focusout", focusOut);
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerdown", down, true);
      win?.removeEventListener("blur", leave);
      win?.removeEventListener("resize", leave);
    },
  };
}
