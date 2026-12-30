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
