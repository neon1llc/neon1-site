// packages/ui/src/drop-arm.js - A mouse resting on an ordinary dropdown (a fold, a picker, a select) only turns its arrow toward the
// side the menu will open on: armDropdowns sets data-arm="down" or "up" on the trigger, and the stylesheet turns the arrow.
// A press opens it. Mouse only, and with reduced motion nothing turns. A navbar's dropdowns open on hover instead: drop-hover.js.
// No framework and no imports, so the site can copy it as it is.

// Room a menu is taken to need when nothing says, in px
const NEED = 240;

// A button that says whether it is open and holds the shared arrow is a dropdown too, wherever a product drew it
const PLAIN = "details > summary, select:not([multiple]):not([size]), [aria-haspopup][aria-expanded], [data-drop]";
const HELD = "button[aria-expanded]:has(.arr)";
const TRIGGERS = (() => { try { document.createElement("i").matches(HELD); return `${PLAIN}, ${HELD}`; } catch { return PLAIN; } })();
// A navbar's dropdowns open on hover (drop-hover.js), so they are never only armed
const HOVERS = ".n1-drop-on";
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
    return t && !t.closest(HOVERS) && !(o.skip && t.matches(o.skip)) && !t.matches(":disabled, [aria-disabled=true]") ? t : null;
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
