// packages/ui/src/edge-pan.js - A surface pans when the mouse rests in a band along its edges, and both ways in a corner:
// still at the band's inner line, fastest at the outer edge. The squared ramp and the wait before moving follow
// hello-pangea/dnd (Apache-2.0) and tldraw's edge scrolling. Speed is in screen pixels a second, so it is the same at
// every zoom and refresh rate. A resting mouse waits a moment; something held pans at once. Mouse and trackpad only.
// The product says when resting is off (its own switch, or reduced motion): then it works only while dragging.
// No framework and no imports, so the site can copy it as it is.


// The band's width: a share of the side, kept between these pixels
const SHARE = 0.12, LEAST = 40, MOST = 112;
// Speed at the outer edge, in screen pixels a second
const TOP_SPEED = 1100;
// How long a resting mouse waits, and how long the speed takes to build, in ms
const WAIT = 250, BUILD = 300;
// A browser's own drag repeats its place many times a second; silent this long, the pointer has gone
const STALE = 200;

/** Pixels a second along one axis: negative toward the start, positive toward the end, 0 outside the bands or the box */
export function edgeSpeed(at, from, to) {
  const size = to - from;
  if (size <= 0 || at < from || at > to) return 0;
  const band = Math.min(Math.max(size * SHARE, LEAST), MOST, size / 3);
  const near = at - from, far = to - at;
  const depth = Math.max(0, 1 - Math.min(near, far) / band);
  return (near < far ? -1 : 1) * TOP_SPEED * depth * depth;
}

const page = () => (document.documentElement.classList.contains("body-scrolls") ? document.body : (document.scrollingElement ?? document.documentElement));
const CONTROLS = "a, button, input, select, textarea, label, summary";
const OVERLAY = "dialog[open], [role=dialog], [role=menu], [aria-haspopup][aria-expanded=true]";
const TYPING = "textarea, [contenteditable=true], input:not([type=checkbox]):not([type=radio]):not([type=button])";

// A menu, dialog, or text field is open, so the pointer is busy with it. A dialog that holds the surface itself doesn't count
const busy = (el) => Boolean(document.activeElement?.matches(TYPING))
  || [...document.querySelectorAll(OVERLAY)].some((o) => !o.contains(el) && o.getClientRects().length > 0 && getComputedStyle(o).visibility !== "hidden");

/** Pans `el` from its edges, and the page up and down while part of `el` is off screen. Returns how to stop */
export function edgePan(el, o = {}) {
  let x = 0, y = 0, id = 1, down = false, inside = false, native = 0, stepping = false;
  let frame = 0, last = 0, since = 0;
  // Parts of a pixel not yet moved, which a scroll position would round away
  let restX = 0, restY = 0;

  const halt = () => { cancelAnimationFrame(frame); frame = 0; since = 0; restX = 0; restY = 0; };

  // The part of the surface on screen, below the top bar
  const view = () => {
    const r = el.getBoundingClientRect(), bar = Math.max(0, o.top?.() ?? 0);
    const pin = o.pinned?.() ?? { left: 0, top: 0 };
    return { r, bar, left: Math.max(r.left + pin.left, 0), right: Math.min(r.right, innerWidth), top: Math.max(r.top + pin.top, bar), bottom: Math.min(r.bottom, innerHeight) };
  };

  // Scrolls by whole pixels and says how far it really went
  const scroll = (dx, dy, held) => {
    // A surface that moves itself, such as a canvas with no end
    if (o.pan) return o.pan(dx, dy);
    const max = held ? o.limit?.() : undefined;
    const left = el.scrollLeft, top = el.scrollTop;
    if (dx) el.scrollLeft = dx > 0 && max ? Math.max(left, Math.min(max.x, left + dx)) : left + dx;
    if (dy && el.scrollHeight > el.clientHeight + 1) el.scrollTop = dy > 0 && max ? Math.max(top, Math.min(max.y, top + dy)) : top + dy;
    const movedX = el.scrollLeft - left;
    let movedY = el.scrollTop - top;
    // What the surface can't take moves the page, only as far as brings the surface's own edge into view
    if (dy && !movedY) {
      const { r, bar } = view();
      const hidden = dy > 0 ? Math.max(0, r.bottom - innerHeight) : Math.max(0, bar - r.top);
      const sc = page(), was = sc.scrollTop;
      if (hidden >= 1) sc.scrollTop = was + Math.sign(dy) * Math.min(Math.abs(dy), Math.ceil(hidden));
      movedY = sc.scrollTop - was;
    }
    return [movedX, movedY];
  };

  const step = (now) => {
    frame = 0;
    const held = native > 0 ? now - native < STALE : Boolean(o.dragging?.());
    if (!el.isConnected || !inside || (!held && (down || o.off?.()))) return halt();
    const v = view();
    let sx = edgeSpeed(x, v.left, v.right), sy = edgeSpeed(y, v.top, v.bottom);
    // Both axes need the pointer on the surface, not just level with one of its edges
    if (x < v.r.left || x > v.r.right || y < v.r.top || y > v.r.bottom) sx = sy = 0;
    if (sx === 0 && sy === 0) return halt();
    if (!held) {
      const over = document.elementFromPoint(x, y);
      if (!over || !el.contains(over) || over.closest(o.controls ?? CONTROLS) || busy(el)) return halt();
    }
    if (!since) since = now;
    const wait = held ? 0 : WAIT;
    const build = Math.min(1, Math.max(0, (now - since - wait) / BUILD));
    const dt = Math.min(50, now - last) / 1000;
    last = now;
    if (build > 0) {
      restX += sx * build * dt;
      restY += sy * build * dt;
      const dx = Math.trunc(restX), dy = Math.trunc(restY);
      restX -= dx;
      restY -= dy;
      if (dx || dy) {
        const [mx, my] = scroll(dx, dy, held);
        if (mx || my) {
          // What follows may send the pointer's place again, which must not start a second run of frames
          stepping = true;
          o.onPan?.(mx, my, { clientX: x, clientY: y, pointerId: id });
          stepping = false;
        }
        // It can't go further either way the pointer asks
        else if ((dx || !sx) && (dy || !sy)) return halt();
      }
    }
    frame = requestAnimationFrame(step);
  };

  const at = (cx, cy) => {
    x = cx; y = cy; inside = true;
    if (!frame && !stepping) { last = performance.now(); frame = requestAnimationFrame(step); }
  };
  const move = (e) => {
    if (e.pointerType !== "mouse") { inside = false; return; }
    native = 0;
    id = e.pointerId;
    down = e.buttons !== 0;
    at(e.clientX, e.clientY);
  };
  const press = () => { down = true; if (!o.dragging?.()) halt(); };
  const release = () => { down = false; };
  const over = (e) => {
    if (!o.carries || !e.dataTransfer?.types.includes(o.carries)) return;
    native = performance.now();
    at(e.clientX, e.clientY);
  };
  const gone = () => { inside = false; native = 0; halt(); };
  const out = (e) => { if (!e.relatedTarget) gone(); };

  addEventListener("pointermove", move);
  addEventListener("pointerdown", press);
  addEventListener("pointerup", release);
  addEventListener("dragover", over);
  addEventListener("dragend", gone);
  addEventListener("drop", gone);
  addEventListener("blur", gone);
  document.addEventListener("mouseout", out);
  return () => {
    halt();
    removeEventListener("pointermove", move);
    removeEventListener("pointerdown", press);
    removeEventListener("pointerup", release);
    removeEventListener("dragover", over);
    removeEventListener("dragend", gone);
    removeEventListener("drop", gone);
    removeEventListener("blur", gone);
    document.removeEventListener("mouseout", out);
  };
}
