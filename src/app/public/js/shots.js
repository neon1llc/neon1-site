// src/app/public/js/shots.js - The landing's 1NEON screens: one row that snaps to a screen and never ends.
//
// The row scrolls and snaps on its own (css/site.css); this wires the buttons and dots, says which screen is
// showing, and keeps a neighbor on both sides so Previous from the first screen reaches the last. No screen is
// copied or moved in the page: the first or last one is parked beside the current one with CSS order (--current),
// and the scroll position is corrected in the same step so nothing is seen to jump.

const root = document.querySelector(".shots");
const track = root?.querySelector(".shots-track");
if (track) {
  const slides = [...track.children];
  const n = slides.length;
  const names = slides.map((s) => s.dataset.name);
  const status = root.querySelector(".shots-status");
  const dots = root.querySelector(".shots-dots");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const how = () => (calm.matches || document.documentElement.dataset.motion === "off" ? "instant" : "smooth");
  if (!CSS.supports("order: sibling-count()")) track.style.setProperty("--children-count", n);

  const mid = (el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; };
  // The screens as they sit left to right, which differs from the page's order while one is parked
  const inSight = () => [...slides].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
  const nearest = () => { const c = mid(track); return slides.reduce((best, s) => (Math.abs(mid(s) - c) < Math.abs(mid(best) - c) ? s : best)); };
  const to = (slide, behavior = how()) => track.scrollBy({ left: mid(slide) - mid(track), behavior });

  let settled = -1, pending = null, held = 0;
  const mark = (i) => {
    slides.forEach((s, k) => s.classList.toggle("is-current", k === i));
    [...dots.children].forEach((d, k) => { if (k === i) d.setAttribute("aria-current", "true"); else d.removeAttribute("aria-current"); });
  };

  // Changes which end screen is parked, holding the given screen where it is on screen. Snapping is off for the step
  // (a browser may re-snap to another screen), and the row is locked for two frames where asked (iOS paints the new
  // order for a frame before the correction lands)
  function park(value, keep, lock) {
    const before = keep.getBoundingClientRect().left;
    track.style.scrollSnapType = "none";
    if (lock) track.style.overflowX = "hidden";
    if (value === null) track.style.setProperty("--current", "initial"); else track.style.setProperty("--current", value);
    const shift = keep.getBoundingClientRect().left - before;
    if (shift) track.scrollBy({ left: shift, behavior: "instant" });
    track.style.scrollSnapType = "";
    if (lock) requestAnimationFrame(() => requestAnimationFrame(() => { track.style.overflowX = ""; }));
  }

  // A scroll end that arrives while a requested move has yet to land belongs to an earlier scroll: acting on it would cancel the
  // move. If the move then never lands (a finger took over), the wait below settles wherever the row came to rest
  let wait = 0, touched = false;
  function settle(force) {
    clearTimeout(wait);
    if (pending && !force && Math.abs(mid(pending) - mid(track)) > 2) { wait = setTimeout(() => settle(true), 700); return; }
    // Until someone moves the row, a late layout (fonts, a phone's bars) must not leave it on another screen
    if (!touched && !pending) { if (Math.abs(mid(slides[settled]) - mid(track)) > 1) to(slides[settled], "instant"); return; }
    const now = nearest(), i = slides.indexOf(now);
    const lock = !held;
    pending = null;
    if (track.style.getPropertyValue("--current") !== String(i)) park(i, now, lock);
    mark(i);
    if (settled !== -1 && settled !== i) status.textContent = `${names[i]}, ${i + 1} of ${n}`;
    settled = i;
    if (held) { const step = held; held = 0; move(step); }
  }

  function move(step) {
    touched = true;
    // A marker's trip runs with every screen in page order, where an end has no neighbor: the press waits for it to land
    if (track.style.getPropertyValue("--current") === "initial") { held = step; return; }
    const row = inSight(), from = pending || nearest();
    const next = row[row.indexOf(from) + step];
    if (!next) return;
    pending = next;
    mark(slides.indexOf(next));
    to(next);
  }

  function jump(i) {
    touched = true;
    const now = nearest();
    if (slides[i] === now) return;
    // Every screen back in page order for the trip, so a far dot scrolls the long way through the ones between
    park(null, now, false);
    pending = slides[i];
    mark(i);
    to(slides[i]);
  }

  slides.forEach((s, i) => {
    const d = document.createElement("button");
    d.type = "button"; d.className = "shots-dot"; d.setAttribute("aria-label", `${names[i]}, ${i + 1} of ${n}`);
    d.addEventListener("click", () => jump(i));
    dots.append(d);
    // A dimmed neighbor comes forward when pressed
    s.addEventListener("click", () => { if (s !== nearest() && !pending) move(inSight().indexOf(s) - inSight().indexOf(nearest())); });
  });
  root.querySelectorAll("[data-shots]").forEach((b) => b.addEventListener("click", () => move(+b.dataset.shots)));

  let frame = 0;
  track.addEventListener("scroll", () => {
    if (pending || frame) return;
    frame = requestAnimationFrame(() => { frame = 0; if (!pending && touched) mark(slides.indexOf(nearest())); });
  }, { passive: true });
  if ("onscrollend" in window) track.addEventListener("scrollend", () => settle());
  else { let t = 0; track.addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(() => settle(), 140); }, { passive: true }); }

  // The first screen, centered, with the last one parked before it
  track.dataset.live = "";
  park(0, slides[0], false);
  to(slides[0], "instant");
  mark(0); settled = 0;
  for (const kind of ["pointerdown", "touchstart", "wheel", "keydown"]) root.addEventListener(kind, () => { touched = true; }, { passive: true });
  // The row is laid out again (a turned phone, a resized window): keep the settled screen in the middle
  new ResizeObserver(() => { if (!pending && Math.abs(mid(slides[settled]) - mid(track)) > 1) to(slides[settled], "instant"); }).observe(track);
}
