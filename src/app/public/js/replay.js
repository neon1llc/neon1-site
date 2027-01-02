// src/app/public/js/replay.js - Plays a card's drawing each time the card comes back. A card is made ready again only once it is out of view,
// below, above, or off to the side of its row, so nothing restarts while it is being read; it plays when enough of the drawing shows.

// A sideways row leaves a sliver of the card before at its edge, so "out" allows a few pixels of it
const OUT = .05;

// card and drawing are elements; armed says the first showing plays, else one already on screen is left as it stands until it has gone
export function onReturn(card, drawing, { arm, play, ready = .6, armed = false }) {
  let waiting = armed, first = true;
  const rearm = () => { if (waiting) return; waiting = true; arm(); };
  new IntersectionObserver((hits) => {
    const h = hits[hits.length - 1];
    if (!h.isIntersecting || h.intersectionRatio < OUT) rearm();
  }, { threshold: [0, OUT] }).observe(card);
  new IntersectionObserver((hits) => {
    const h = hits[hits.length - 1];
    if (first && !h.isIntersecting) rearm();
    first = false;
    if (waiting && h.isIntersecting && h.intersectionRatio >= ready - .01) { waiting = false; play(); }
  }, { threshold: [0, ready] }).observe(drawing);
}

// ---- Hover ----
// A mouse that comes onto a drawing. When a panel closes over a resting pointer, or the page scrolls under it, the browser says the
// pointer entered, though it never moved: that is no hover, and a drawing that has played stays drawn
let at = null;
const note = (e) => { at = [e.clientX, e.clientY]; };
for (const type of ["pointermove", "pointerdown"]) addEventListener(type, note, { capture: true, passive: true });
export function onHover(el, run) {
  el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && !(at && at[0] === e.clientX && at[1] === e.clientY)) run(); });
}

// ---- One at a time ----
// Drawings in view together play one after another, in page order, on every page that has them: a wide window shows many at once, and all
// of them moving together pulls the eye apart. A drawing the visitor hovers plays at once, out of turn, and is taken off the line, so its
// turn doesn't play it a second time. run plays the drawing and resolves when it has finished
const waiting = [];
let now = null, gather = 0;
const AFTER = (a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
function advance() {
  if (now || !waiting.length) return;
  waiting.sort(AFTER);
  const job = now = waiting.shift();
  const done = () => { if (now !== job) return; clearTimeout(cap); now = null; advance(); };
  const cap = setTimeout(done, 8000); // a drawing that never reports the end of its run doesn't hold the others
  Promise.resolve(job.run()).then(done, done);
}
export function inTurn(el, run) {
  if (now?.el === el || waiting.some((j) => j.el === el)) return;
  waiting.push({ el, run });
  // Drawings that come into view together report a few frames apart, so they are all on the line before the first is chosen
  clearTimeout(gather);
  gather = setTimeout(advance, 120);
}
/** Is this drawing the one playing now */
export const playing = (el) => now?.el === el;
/** Takes a drawing off the line, or, if it is the one playing, lets the next one start */
export function leaveTurn(el) {
  const i = waiting.findIndex((j) => j.el === el);
  if (i >= 0) waiting.splice(i, 1);
  if (now?.el === el) { now = null; advance(); }
}
