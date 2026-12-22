// src/app/public/js/start.js - Draws the green part of each "Start wherever you are" picture and each service card's drawing: once as it first
// shows, then again on hover or focus. The pictures are complete without this; it only hides the green before the first draw when it can play it
// (motion allowed, picture below the fold). The four stops draw one at a time, in order; service cards draw as each shows.
const drawIn = (stops, serial) => {
  if (!stops.length) return;
  const root = document.documentElement;
  // Restarts a stop's draw from the start; the forced layout lets the animation run again
  const play = (s) => { s.classList.remove("wait", "draw", "done"); void s.getBoundingClientRect(); s.classList.add("draw"); [...s.querySelectorAll(".add")].pop()?.addEventListener("animationend", () => s.classList.add("done"), { once: true }); };
  // No drawing under reduced motion or with the site's motion switched off
  const less = matchMedia("(prefers-reduced-motion: reduce)");
  const still = () => less.matches || root.dataset.motion === "off";
  stops.forEach((s) => {
    s.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && !still()) play(s); });
    s.addEventListener("focusin", () => { if (!still() && s.matches(":has(:focus-visible)")) play(s); });
  });
  // A service card on the phone wheel or list is played by js/svc-motion.js, which sends these: play, reset (hidden until played), show (plain)
  stops.forEach((s) => {
    s.addEventListener("svc:play", () => { if (!still()) play(s); });
    s.addEventListener("svc:reset", () => { if (still()) return; s.classList.remove("draw", "done"); s.classList.add("wait"); });
    s.addEventListener("svc:show", () => s.classList.remove("wait", "draw"));
  });
  if (!still()) stops.forEach((s) => { if (s.closest("[data-svc-live]")) s.classList.add("wait"); }); // the wheel's cards start plain-hidden; it draws them
  if (still() || stops[0].getBoundingClientRect().top < innerHeight) return;
  stops.forEach((s) => s.classList.add("wait"));
  // The block's own fade-in (views.js) runs about 450ms after it shows, so the drawing starts after it
  // The four draw one after another, in order, however fast the page is scrolled past them: each waits for the one before to finish
  const queue = [];
  let busy = false;
  const next = () => {
    const s = queue.sort((a, b) => stops.indexOf(a) - stops.indexOf(b)).shift();
    if (!s) { busy = false; return; }
    busy = true;
    play(s);
    const last = [...s.querySelectorAll(".add")].pop();
    let done = false;
    const end = () => { if (done) return; done = true; clearTimeout(cap); last?.removeEventListener("animationend", end); next(); };
    const cap = setTimeout(end, 6000);
    if (last) last.addEventListener("animationend", end); else end();
  };
  const seen = new IntersectionObserver((hits) => hits.forEach((h) => {
    if (!h.isIntersecting) return;
    seen.unobserve(h.target);
    if (h.target.closest("[data-svc-live]")) return; // the wheel plays its own
    setTimeout(() => { if (!serial) { play(h.target); return; } queue.push(h.target); if (!busy) next(); }, 450);
  }), { threshold: 0.4 });
  stops.forEach((s) => seen.observe(s));
};
drawIn([...document.querySelectorAll(".start-list .stop")], true);
drawIn([...document.querySelectorAll(".svc-grid .svc:has(.svc-art)")]);
