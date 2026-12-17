// src/app/public/js/start.js - Draws the green part of each "Start wherever you are" picture: once as the stop first shows, then again on hover or focus.
// The pictures are complete without this; it only hides the green before the first draw when it can play it (motion allowed, stop below the fold).
(() => {
  const stops = [...document.querySelectorAll(".start-list .stop")];
  if (!stops.length) return;
  const root = document.documentElement;
  const play = (s) => { s.classList.remove("wait", "draw"); void s.getBoundingClientRect(); s.classList.add("draw"); };
  const less = matchMedia("(prefers-reduced-motion: reduce)");
  const still = () => less.matches || root.dataset.motion === "off";
  stops.forEach((s) => {
    s.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && !still()) play(s); });
    s.addEventListener("focusin", () => { if (!still() && s.matches(":has(:focus-visible)")) play(s); });
  });
  if (still() || stops[0].getBoundingClientRect().top < innerHeight) return;
  stops.forEach((s) => s.classList.add("wait"));
  // The block's own fade-in (views.js) runs about 450ms after it shows, so the drawing starts after it
  const seen = new IntersectionObserver((hits) => hits.forEach((h) => {
    if (!h.isIntersecting) return;
    seen.unobserve(h.target);
    setTimeout(() => play(h.target), 450 + stops.indexOf(h.target) * 90);
  }), { threshold: 0.4 });
  stops.forEach((s) => seen.observe(s));
})();
