// packages/ui/src/exits.js - What closes by its own animation goes once. changes.js fades out a picture of whatever is hidden or taken away after a
// press, and can't tell that the thing had just shrunk or faded away by itself, so it came back at full size and faded again (a case study,
// Neo's window, 1-2-2027). This watches for anything playing its own way out and marks it, and changes.js leaves what is marked alone.
// Apart from changes.js, which is in every product's first download: load it once the page is up, import("@neon1llc/ui/exits").


const LEAVING = Symbol.for("n1.leaving");
const LOOK = 2500; // how long after a press something may still be closing because of it, in ms
const KEEP = 250;  // how long after its last frame it still counts as having just left: a slow phone hides it a few frames late

// Whether this is how an animation ends: seen through, cut away, or shrunk or moved with the rest of what it belongs to
const gone = (frame) => !!frame && ((frame.opacity !== undefined && Number(frame.opacity) < 0.05) || /^inset\((?:(?!round).)*?\b(?:[5-9]\d|100)(?:\.\d+)?%/.test(frame.clipPath ?? "") || /^(?:matrix\(0|scale3?d?\(0(?:\.0\d*)?[,)])/.test(frame.transform ?? "") || /^0(?:\.0\d*)?(?: |$)/.test(frame.scale ?? ""));
const ends = new WeakMap();
const leaves = (a) => {
  if (!ends.has(a)) { const frames = a.effect.getKeyframes?.() ?? [], back = /reverse/.test(a.effect.getTiming().direction); ends.set(a, gone(back ? frames[0] : frames.at(-1))); }
  return ends.get(a);
};

let on = false;
/** Call once at startup, with or without easeChanges() */
export function watchExits() {
  if (on || typeof document === "undefined" || !document.getAnimations) return; on = true;
  let until = 0, looking = false; const marked = new Map(), held = new WeakMap(); // what is marked, and when its way out was last seen playing
  // What holds only this goes with it: a layer whose dark ground fades out is closing too
  const holders = (el) => { const out = [el], box = el.getBoundingClientRect(); for (let up = el.parentElement; up && up !== document.body && up !== document.documentElement; up = up.parentElement) { const b = up.getBoundingClientRect(); if (b.width * b.height > box.width * box.height * 1.1 + 1) break; out.push(up); } return out; };
  const look = () => {
    const now = performance.now();
    for (const a of document.getAnimations()) {
      const el = a.effect?.target; if (!el || a.effect.pseudoElement || a.playState !== "running" || a.effect.getComputedTiming().endTime === Infinity || !leaves(a)) continue;
      if (!held.has(a)) held.set(a, holders(el));
      for (const e of held.get(a)) if (e[LEAVING] === undefined || e[LEAVING] === true) { e[LEAVING] = true; marked.set(e, now); }
    }
    for (const [el, at] of marked) if (now - at > KEEP) { marked.delete(el); if (el[LEAVING] === true) delete el[LEAVING]; } else if (!document.hidden) until = Math.max(until, now + KEEP);
    if (now < until) requestAnimationFrame(look); else looking = false;
  };
  for (const type of ["pointerdown", "click", "keydown"]) addEventListener(type, () => { until = performance.now() + LOOK; if (!looking) { looking = true; requestAnimationFrame(look); } }, { capture: true, passive: true });
}
