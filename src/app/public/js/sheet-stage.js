// src/app/public/js/sheet-stage.js - A form or template held close on a touch screen (js/fill.js): the document fills the
// screen in a frame of its own, which pans every way and zooms under two fingers, while the toolbar stays its own size at
// the foot or above the keyboard. The browser never zooms from here, so nothing has to chase it. Taken from: Word and
// Google Docs on a phone (the document zooms, the tools don't), and pdf.js's viewer (its own pinch: the drawing is scaled
// under the fingers and settled once they lift).

const MAX = 4;
// Let go under print size, a pinch goes on to the whole page when it is most of the way there, else back to print size
const GIVE = 0.8;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const touch = matchMedia("(pointer: coarse)");

// frame() is the element round the document shown, sheet() the document, least() the size at which it is whole on the page,
// dock the toolbar at the foot, and can() whether it is there (a wide window has it at the top). seen() brings the cursor into view. change() runs as the stage opens and closes
export function makeStage({ frame, sheet, least, can, dock, seen, change }) {
  const hold = document.createElement("div");
  hold.className = "kc-hold";
  const root = document.documentElement, vv = window.visualViewport;
  let on = false, size = 1, box = null, pinch = null, tween = 0, away = 0, coming = false, leaving = 0;
  // Whether the view is well short of the window, as a keyboard leaves it
  const short = () => !!vv && root.clientHeight - vv.height * vv.scale > 120;
  // The view can be its full height again and still be on its way back from where the keyboard had moved it
  const adrift = () => !!vv && vv.scale < 1.02 && vv.offsetTop > 1;
  const land = () => { clearTimeout(away); coming = false; leaving = 0; dock.classList.remove("is-away"); };
  const hide = (ms) => { dock.classList.add("is-away"); clearTimeout(away); away = setTimeout(() => (leaving && (short() || adrift()) && performance.now() - leaving < 1500 ? hide(100) : land()), ms); };

  // The room the document takes at this size. A transform takes none, so margins make up the difference
  const room = () => {
    const s = sheet(), inner = box.clientWidth - 2 * parseFloat(getComputedStyle(box).paddingLeft);
    // (one column is as wide as the screen, whatever size it is drawn at)
    if (box.classList.contains("kc-flow")) s.style.width = `${inner}px`;
    const w = s.offsetWidth, h = s.offsetHeight, free = inner - w * size;
    s.style.margin = `0 ${w * (size - 1)}px ${h * (size - 1)}px ${Math.max(0, free / 2)}px`;
  };
  // Draws at a size with a point of the document (px at print size) held at x, y on the screen
  const draw = (to, at, x, y) => {
    size = to;
    sheet().style.setProperty("--fit", String(to));
    room();
    const r = sheet().getBoundingClientRect();
    box.scrollLeft += r.left + at.x * to - x;
    box.scrollTop += r.top + at.y * to - y;
  };
  const under = (x, y) => {
    const s = sheet(), r = s.getBoundingClientRect(), k = r.width / s.offsetWidth;
    return { x: (x - r.left) / k, y: (y - r.top) / k };
  };

  const open = (to, x, y) => {
    if (on || !can()) return;
    const at = under(x, y);
    box = frame();
    const { marginTop, marginBottom } = getComputedStyle(box);
    hold.style.cssText = `height: ${box.offsetHeight}px; margin: ${marginTop} 0 ${marginBottom}`;
    box.before(hold);
    on = true;
    leaving = 0;
    box.classList.add("kc-stage");
    root.classList.add("kc-staged");
    change();
    place(true);
    draw(to, at, x, y);
  };
  // Back in the page, whole, with the same point under the fingers
  const close = (x, y, at = x === undefined ? null : under(x, y)) => {
    if (!on) return;
    stop();
    on = false;
    size = 1;
    const s = sheet();
    for (const p of ["margin", "width"]) s.style.removeProperty(p);
    box.classList.remove("kc-stage");
    for (const p of ["top", "height"]) box.style.removeProperty(p);
    root.classList.remove("kc-staged");
    hold.remove();
    change();
    // An iPhone whose keyboard is still going down draws what is fixed to the screen away from its place once the page
    // scrolls, and its view is whole for a moment before it slides back, so the toolbar comes back once the keyboard
    // has gone and the view has stood still
    coming = false;
    if (short() || adrift()) { leaving = performance.now(); hide(700); }
    if (at) scrollBy({ top: s.getBoundingClientRect().top + at.y * (s.getBoundingClientRect().height / s.offsetHeight) - y, behavior: "instant" });
  };

  // ---- Two fingers ----
  const stop = () => {
    cancelAnimationFrame(tween);
    pinch = null;
    const s = sheet();
    s.classList.remove("is-pinched");
    s.style.removeProperty("transform");
  };
  const two = (e) => {
    const [a, b] = e.touches;
    return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
  };
  // Where the document's corner sits with nothing moved: its frame may be scrolled by the browser meanwhile
  const corner = (p) => ({ x: p.left - (box.scrollLeft - p.sx), y: p.top - (box.scrollTop - p.sy) });
  const begin = (f) => {
    const r = sheet().getBoundingClientRect();
    pinch = { at: under(f.x, f.y), d: f.d, from: size, to: size, x: f.x, y: f.y, left: r.left, top: r.top, sx: box.scrollLeft, sy: box.scrollTop };
    sheet().classList.add("is-pinched");
  };
  const show = (to, x, y) => {
    const c = corner(pinch);
    Object.assign(pinch, { to, x, y });
    sheet().style.transform = `translate(${x - c.x - pinch.at.x * to}px, ${y - c.y - pinch.at.y * to}px) scale(${to})`;
  };
  const settle = () => {
    const p = pinch, min = least(), first = min < 0.95 ? 1 : min;
    const leave = p.to < (min < 0.95 ? min + (1 - min) * GIVE : min * 1.04), to = leave ? min : Math.min(MAX, Math.max(first, p.to));
    const end = () => {
      const { at, x, y } = p;
      if (leave) { document.activeElement?.closest?.(".kc-sheet") && document.activeElement.blur(); getSelection().removeAllRanges(); close(x, y, at); return; }
      stop();
      draw(to, at, x, y);
    };
    if (still.matches || Math.abs(to - p.to) < 0.01) return end();
    const t0 = performance.now(), v0 = p.to;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / 160), e = 1 - (1 - t) ** 3;
      show(v0 + (to - v0) * e, p.x, p.y);
      if (t < 1) tween = requestAnimationFrame(step);
      else end();
    };
    tween = requestAnimationFrame(step);
  };
  // A page the reader has already zoomed with the browser is left to the browser, or there would be no way back
  const free = () => (vv?.scale ?? 1) > 1.02;
  let start = null;
  const down = (e) => {
    start = null;
    if (e.touches.length !== 2 || free() || !can()) return;
    if (e.cancelable) e.preventDefault();
    if (pinch) { cancelAnimationFrame(tween); stop(); }
    start = two(e);
    if (on) begin(start);
  };
  const move = (e) => {
    if (e.touches.length !== 2 || !start) return;
    if (e.cancelable) e.preventDefault();
    const f = two(e);
    if (!on) {
      // Whole on the page, it opens once the fingers clearly part
      if (f.d < start.d * 1.05) return;
      open(least(), f.x, f.y);
      begin(f);
    }
    if (!pinch) return;
    const min = least(), to = pinch.from * f.d / pinch.d;
    // Past either end it gives a little, then holds
    show(to < min ? min * (to / min) ** 0.3 : to > MAX ? MAX * (to / MAX) ** 0.3 : to, f.x, f.y);
  };
  const up = (e) => {
    if (e.touches.length > 1) return;
    start = null;
    if (pinch) settle();
  };
  const watch = (el) => {
    el.addEventListener("touchstart", down, { passive: false });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", up);
    el.addEventListener("touchcancel", up);
    // Safari's own name for the pinch, which it would answer by zooming the page or showing its tabs
    for (const type of ["gesturestart", "gesturechange"]) el.addEventListener(type, (e) => { if (!free() && can()) e.preventDefault(); }, { passive: false });
  };
  vv?.addEventListener("resize", () => root.classList.toggle("kc-browser-zoom", free()));

  // ---- The foot of the screen ----
  // The keyboard is up when something is being written in and the view is well short of the window. Its height means
  // nothing otherwise: an iPhone can go on giving the old one after the keyboard has gone
  const writes = () => !!document.activeElement?.matches?.("[contenteditable=true], textarea, input:not([type=checkbox])");
  let was = "";
  // A view already short as the writing starts still has the last keyboard's height. The new one says its own as it comes;
  // one that never went says nothing, so after a moment the height counts
  let wrote = false, old = 0;
  const STALE = 600;
  vv?.addEventListener("resize", () => { old = 0; });
  // An iPhone moves the view about while its keyboard comes up and tells the page a few frames late, so the toolbar
  // waits until the view has stood still, or until it's clear that no keyboard is coming
  // (a slow one can still come once the toolbar shows at the foot, and it hides again for that)
  let began = -Infinity;
  const LATE = 2500;
  vv?.addEventListener("resize", () => { if (coming || writes() && touch.matches && performance.now() - began < LATE) { coming = true; hide(300); } });
  vv?.addEventListener("scroll", () => { if (coming) hide(300); });
  for (const type of ["resize", "scroll"]) vv?.addEventListener(type, () => { if (leaving) hide(300); });
  // (quiet: nothing to bring into view, since the point pressed is held where it was)
  const place = (quiet = false) => {
    const writing = writes(), now = performance.now();
    if (!writing) old = 0;
    else if (!wrote && short()) old = now;
    if (writing && !wrote && touch.matches) { coming = true; began = now; hide(700); }
    if (!writing && wrote) coming = false;
    wrote = writing;
    const k = vv?.scale ?? 1, keys = writing && short() && !(old && now - old < STALE), lifted = keys || k > 1.02;
    if (!coming && !leaving && (on || !(short() || adrift()))) land();
    dock.classList.toggle("is-lifted", keys);
    if (lifted) {
      dock.style.top = "0";
      dock.style.bottom = "auto";
      dock.style.width = `${vv.width * k}px`;
      dock.style.transform = `translate(${vv.offsetLeft}px, ${vv.offsetTop + vv.height - dock.offsetHeight / k}px) scale(${1 / k})`;
    } else for (const p of ["top", "bottom", "width", "transform"]) dock.style.removeProperty(p);
    if (!on) return;
    const top = keys ? vv.offsetTop : 0, tall = (keys ? vv.height * k : root.clientHeight) - dock.offsetHeight, fits = `${top} ${tall}`;
    box.style.top = `${top}px`;
    box.style.height = `${tall}px`;
    if (fits !== was) { was = fits; if (!pinch && !quiet) seen(); }
  };

  return {
    get on() { return on; },
    get size() { return size; },
    get pinching() { return !!pinch; },
    open, close, watch, place: () => place(),
    // A press opened it and the writing starts a moment later: the toolbar waits for that
    wait() { if (touch.matches && !writes()) { coming = true; hide(400); } },
    // The document grew or shrank, or the screen turned
    refit() {
      if (!on || pinch) return;
      sheet().style.setProperty("--fit", String(size));
      room();
      place();
    },
  };
}
