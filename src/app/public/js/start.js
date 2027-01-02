// src/app/public/js/start.js - Draws the green part of each "Start wherever you are" picture, and of each service card's
// drawing, each time it comes into view (js/replay.js), then again on hover or focus. The pictures are complete without this; it only hides the green before the first draw when it can play it
// (motion allowed, picture below the fold). They draw one at a time, in page order; a hovered one draws at once.
import { onReturn, onHover, inTurn, leaveTurn, playing } from "/js/replay.js";

const root = document.documentElement;
// Restarts a drawing from the start (a stop, a service card, or a drawing alone in an opened card); the forced layout lets the animation run again
const play = (s) => { s.classList.remove("wait", "draw", "done"); void s.getBoundingClientRect(); s.classList.add("draw"); [...s.querySelectorAll(".add")].pop()?.addEventListener("animationend", () => s.classList.add("done"), { once: true }); };
// No drawing under reduced motion or with the site's motion switched off
const less = matchMedia("(prefers-reduced-motion: reduce)");
const still = () => less.matches || root.dataset.motion === "off";
// Resolves when the drawing's own strokes have finished
const drawn = (s) => Promise.allSettled(s.getAnimations({ subtree: true }).filter((a) => a.animationName === "start-draw").map((a) => a.finished));
const drawIn = (stops) => {
  if (!stops.length) return;
  const seen = new Set(); // hovered or focused since it came into view: its turn has been had
  const ask = (s) => {
    if (still()) return;
    seen.add(s);
    if (playing(s)) return;
    leaveTurn(s);
    play(s);
  };
  stops.forEach((s) => {
    onHover(s, () => ask(s));
    // Focus handed back by a closing card (js/cases.js) is no new visit
    s.addEventListener("focusin", () => { if (!("returned" in s.dataset) && s.matches(":has(:focus-visible)")) ask(s); });
  });
  // A service card on the phone wheel or list is played by js/svc-motion.js, which sends these: play, reset (hidden until played), show (plain)
  stops.forEach((s) => {
    s.addEventListener("svc:play", () => { if (!still()) play(s); });
    s.addEventListener("svc:reset", () => { if (still()) return; s.classList.remove("draw", "done"); s.classList.add("wait"); });
    s.addEventListener("svc:show", () => s.classList.remove("wait", "draw"));
  });
  if (!still()) stops.forEach((s) => { if (s.closest("[data-svc-live]")) s.classList.add("wait"); }); // the wheel's cards start plain-hidden; it draws them
  // Stops and service cards play on every return; one that is on screen as the page opens is left as it is until it has gone.
  // They draw one after another, however fast the page is scrolled past them (js/replay.js)
  const hold = (s) => { s.classList.remove("draw", "done"); s.classList.add("wait"); };
  stops.forEach((s) => {
    let due = 0, shown = false;
    const skip = () => still() || s.closest("[data-svc-live]"); // the wheel plays its own
    onReturn(s, s.querySelector(".stop-art, .svc-art"), {
      arm: () => {
        clearTimeout(due);
        seen.delete(s);
        leaveTurn(s);
        if (!skip()) hold(s);
      },
      // The first time, after the block's own fade-in (views.js, about 450ms)
      play: () => {
        due = setTimeout(() => {
          shown = true;
          if (skip() || seen.has(s)) return;
          inTurn(s, () => { play(s); return drawn(s); });
        }, shown ? 150 : 450);
      },
    });
  });
};
drawIn([...document.querySelectorAll(".start-list .stop")]);
drawIn([...document.querySelectorAll(".svc-grid .svc:has(.svc-art)")]);

// A tap or click on a drawing plays it again, without a cursor change, but only where the drawing is not on something that opens: a card or a stop
// opens or links on a tap, so those draw on first view, hover, and focus only. Here, the drawing in an opened card
const replay = (box, host) => box.addEventListener("click", (e) => {
  if (e.defaultPrevented || still()) return;
  const part = e.target.closest(host);
  const art = part && (part.matches(".svc-art, .stop-art") ? part : part.querySelector(".svc-art, .stop-art"));
  if (!art) return;
  const r = art.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
  e.preventDefault(); e.stopPropagation();
  play(art.closest(".svc, .stop") || art);
}, true);
const panel = document.querySelector(".case-body");
if (panel) replay(panel, ".svc-art");
// An opened service draws its drawing as the panel grows (js/cases.js sends this)
document.addEventListener("art:open", (e) => { if (!still()) { e.detail.classList.add("wait"); setTimeout(() => play(e.detail), 380); } });
