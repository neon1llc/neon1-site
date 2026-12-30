// src/app/public/js/shots.js - The landing's product screens (1NEON and bright): rows that snap to a screen and never end, and the large view of them.
//
// The row scrolls and snaps on its own (css/site.css); this wires the buttons and dots, says which screen is
// showing, and keeps a neighbor on both sides so Previous from the first screen reaches the last. No screen is
// copied or moved in the page: the first or last one is parked beside the current one with CSS order (--current),
// and the scroll position is corrected in the same step so nothing is seen to jump.

import { edgePan } from "/shared/ui/edge-pan.js";

for (const root of document.querySelectorAll(".shots")) wire(root);

function wire(root) {
  const track = root.querySelector(".shots-track");
  const slides = [...track.children];
  const n = slides.length;
  const names = slides.map((s) => s.dataset.name);
  const status = root.querySelector(".shots-status");
  const dots = root.querySelector(".shots-dots");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  // Instant scrolls under reduced motion or the site's motion switch
  const how = () => (calm.matches || document.documentElement.dataset.motion === "off" ? "instant" : "smooth");
  if (!CSS.supports("order: sibling-count()")) track.style.setProperty("--children-count", n);

  // Horizontal centers, used to find the screen nearest the row's middle
  const mid = (el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; };
  // The screens as they sit left to right, which differs from the page's order while one is parked
  const inSight = () => [...slides].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
  const nearest = () => { const c = mid(track); return slides.reduce((best, s) => (Math.abs(mid(s) - c) < Math.abs(mid(best) - c) ? s : best)); };
  const to = (slide, behavior = how()) => track.scrollBy({ left: mid(slide) - mid(track), behavior });

  let settled = -1, pending = null, held = 0;
  // Highlights screen i and its dot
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

  // Steps left or right from the screen showing, or from one still on its way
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

  // A dot goes straight to its screen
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
    s.addEventListener("click", () => {
      if (pending) return;
      if (s === nearest()) enlarge(i, opens || track); else move(inSight().indexOf(s) - inSight().indexOf(nearest()));
    });
  });
  root.querySelectorAll("[data-shots]").forEach((b) => b.addEventListener("click", () => move(+b.dataset.shots)));

  // ---- The large view (css/site.css .shots-view) ----
  // Built when first opened. Opening adds a history entry, so Back closes it as it does a case study; Esc, the close button, and a
  // press on the screen or the space around it close it too. Two presses close together zoom to that point and back
  const view = document.createElement("dialog");
  view.className = "shots-view"; view.setAttribute("aria-label", `${root.dataset.of} screens, larger`);
  view.innerHTML = `<div class="sv-track" tabindex="0" role="region" aria-label="Enlarged screens"></div><button class="chip arrow sv-close" type="button" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    <div class="sv-bar"><button class="chip arrow" type="button" data-sv="-1" aria-label="Previous screen"><span class="arr" aria-hidden="true"></span></button><p class="sv-name" aria-live="polite"></p><button class="chip arrow" type="button" data-sv="1" aria-label="Next screen"><span class="arr arr-next" aria-hidden="true"></span></button></div>`;
  const row = view.firstElementChild, label = view.querySelector(".sv-name");
  let at = 0, pushed = false, opener = null, big = [], stops = [];
  // A zoomed screen also pans while the mouse rests at its edges, unless motion is off or 1NEON's edge panning is
  const resting = () => {
    let off = false;
    try { off = localStorage.getItem("n1.edge-pan") === "off"; } catch { /* storage blocked */ }
    return off || how() === "instant";
  };

  // Zooms a large screen between 1x and 4x, keeping the pressed point under the finger
  const zoom = (slide, z, px = slide.clientWidth / 2, py = slide.clientHeight / 2) => {
    const img = slide.firstElementChild, box = slide.getBoundingClientRect(), was = img.getBoundingClientRect();
    const fx = (box.left + px - was.left) / was.width, fy = (box.top + py - was.top) / was.height; // the point of the picture under the press
    z = Math.min(4, Math.max(1, z));
    slide.dataset.z = z; slide.style.setProperty("--z", z); slide.classList.toggle("is-zoomed", z > 1);
    const now = img.getBoundingClientRect();
    slide.scrollLeft += now.left + fx * now.width - (box.left + px);
    slide.scrollTop += now.top + fy * now.height - (box.top + py);
  };
  // Current zoom, the screen to show (wrapping at the ends), and its spoken name; leaving a screen resets its zoom
  const zoomOf = (slide) => +slide.dataset.z || 1;
  const show = (i, behavior = how()) => { at = (i + n) % n; row.scrollTo({ left: big[at].offsetLeft, behavior }); name(); };
  const name = () => { label.textContent = `${names[at]}, ${at + 1} of ${n}`; big.forEach((s, k) => { if (k !== at && zoomOf(s) > 1) zoom(s, 1); }); };

  // Opens the large view on screen i and remembers the control to return focus to
  function enlarge(i, from) {
    // The picture each screen shows now (its light or dark one)
    row.replaceChildren(...slides.map((s) => {
      const src = [...s.querySelectorAll("img")].find((img) => getComputedStyle(img).display !== "none");
      const slide = document.createElement("div"), img = document.createElement("img");
      slide.className = "sv-slide";
      img.src = src.currentSrc || src.src; img.alt = src.alt; img.width = src.width; img.height = src.height; img.draggable = false;
      slide.append(img);
      return slide;
    }));
    big = [...row.children];
    stops.forEach((stop) => stop());
    stops = big.map((slide) => edgePan(slide, { off: resting }));
    if (!view.isConnected) document.body.append(view);
    opener = from;
    view.showModal();
    show(i, "instant");
    history.pushState({ ...history.state, shots: true }, "");
    pushed = true;
  }
  // Every way out ends here: the row behind moves to the screen last seen, and focus goes back to what opened the view
  view.addEventListener("close", () => {
    stops.forEach((stop) => stop());
    stops = [];
    if (pushed) { pushed = false; history.back(); }
    if (slides[at] !== nearest()) jump(at);
    opener?.focus({ preventScroll: true });
  });
  addEventListener("popstate", () => { if (view.open) { pushed = false; view.close(); } });
  view.querySelector(".sv-close").addEventListener("click", () => view.close());
  view.querySelectorAll("[data-sv]").forEach((b) => b.addEventListener("click", () => show(at + +b.dataset.sv)));
  view.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); show(at + (e.key === "ArrowLeft" ? -1 : 1)); }
    else if (e.key === "+" || e.key === "=") zoom(big[at], zoomOf(big[at]) * 1.5);
    else if (e.key === "-") zoom(big[at], zoomOf(big[at]) / 1.5);
  });
  let rowFrame = 0;
  row.addEventListener("scroll", () => {
    if (rowFrame) return;
    rowFrame = requestAnimationFrame(() => { rowFrame = 0; const i = Math.round(row.scrollLeft / row.clientWidth); if (i !== at && big[i]) { at = i; name(); } });
  }, { passive: true });

  // One press closes (after a moment, in case a second follows); two zoom. A drag that panned is not a press
  let last = 0, lastXY = [0, 0], closing = 0, panned = false;
  row.addEventListener("click", (e) => {
    const slide = e.target.closest(".sv-slide");
    if (!slide || panned) { panned = false; return; }
    const box = slide.getBoundingClientRect(), twice = e.timeStamp - last < 320 && Math.hypot(e.clientX - lastXY[0], e.clientY - lastXY[1]) < 32;
    last = e.timeStamp; lastXY = [e.clientX, e.clientY];
    clearTimeout(closing);
    if (twice) { last = 0; zoom(slide, zoomOf(slide) > 1 ? 1 : 2, e.clientX - box.left, e.clientY - box.top); }
    else if (zoomOf(slide) === 1) closing = setTimeout(() => view.close(), 330);
  });
  // A trackpad pinch and Ctrl with the wheel arrive as the same event
  row.addEventListener("wheel", (e) => {
    const slide = e.target.closest(".sv-slide");
    if (!slide || !e.ctrlKey) return;
    e.preventDefault();
    const box = slide.getBoundingClientRect();
    zoom(slide, zoomOf(slide) * Math.exp(-e.deltaY / 120), e.clientX - box.left, e.clientY - box.top);
  }, { passive: false });
  // Two fingers
  let pinch = null;
  const span = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  row.addEventListener("touchstart", (e) => { if (e.touches.length === 2) { clearTimeout(closing); pinch = { d: span(e.touches), z: zoomOf(big[at]) }; } }, { passive: true });
  row.addEventListener("touchmove", (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const box = big[at].getBoundingClientRect();
    zoom(big[at], pinch.z * span(e.touches) / pinch.d, (e.touches[0].clientX + e.touches[1].clientX) / 2 - box.left, (e.touches[0].clientY + e.touches[1].clientY) / 2 - box.top);
    panned = true;
  }, { passive: false });
  row.addEventListener("touchend", (e) => { if (e.touches.length < 2) pinch = null; if (!e.touches.length) setTimeout(() => { panned = false; }, 0); }, { passive: true });
  // A mouse drags a zoomed screen about
  let drag = null;
  row.addEventListener("pointerdown", (e) => { const slide = e.target.closest(".sv-slide.is-zoomed"); if (slide && e.pointerType === "mouse") drag = { slide, x: e.clientX, y: e.clientY }; });
  row.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) panned = true;
    drag.slide.scrollBy(-dx, -dy); drag.x = e.clientX; drag.y = e.clientY;
  });
  addEventListener("pointerup", () => { drag = null; });

  const opens = root.querySelector("[data-shots-open]");
  opens?.addEventListener("click", () => enlarge(slides.indexOf(nearest()), opens));
  track.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === track) enlarge(slides.indexOf(nearest()), track); });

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
  // iOS Safari can show a row it laid out off screen one screen off, with the first dot still lit. Until someone moves the row,
  // set it again each time it comes into sight; the two locked frames make Safari paint the order it was given
  const sight = new IntersectionObserver(([e]) => {
    if (touched) return sight.disconnect();
    if (e.isIntersecting && !pending) { park(settled, slides[settled], true); to(slides[settled], "instant"); }
  }, { threshold: [0, .5] });
  sight.observe(track);
  // The row is laid out again (a turned phone, a resized window): keep the settled screen in the middle
  new ResizeObserver(() => { if (!pending && Math.abs(mid(slides[settled]) - mid(track)) > 1) to(slides[settled], "instant"); }).observe(track);
}
