// src/app/public/js/case-fig.js - Plays each client case's figure each time its card comes into view (js/replay.js, css/frame.css, docs/DESIGN.md).
// Bars fill, before then after. Several systems that became one merge into its name. Blocks that moved into one place drop into it and a
// ring closes around them. The markup is always the finished figure, so without this script or with less motion it is simply complete.

import { onReturn, inTurn, leaveTurn, playing } from "/js/replay.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
// Figures jump to their end state under reduced motion or with the site's motion off
const still = () => reduce.matches || document.documentElement.dataset.motion === "off";
const INOUT = "cubic-bezier(.65, 0, .35, 1)", SPRING = "cubic-bezier(.1, .8, .2, 1)"; // SPRING: quick at first, then slower, like a spring near its limit
const DASH = 14;
// A piece that comes down a row shows early; where it must first pass the value's own line (a narrow card, the value over its track), only once past it
const show = (dy) => (Math.abs(dy) > 50 ? [{ opacity: 0, offset: .55 }, { opacity: 1, offset: .9 }] : [{ opacity: 1, offset: .35 }]);

// Runs one step of animations together and resolves when all have ended; a canceled one ends its step too
const step = (list) => Promise.allSettled(list.map((a) => a.finished));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const box = (el, base) => { const r = el.getBoundingClientRect(); return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }; };
const make = (cls, text = "") => { const s = document.createElement("span"); s.className = cls; s.textContent = text; return s; };

// The systems above come down into the after row, join, and their borders turn into the dashes between their names; the names
// squeeze together as they fade, and the outcome opens out of the same width
async function merge(fig, alive) {
  const from = [...fig.querySelectorAll(".is-before .fig-block")], track = fig.querySelector(".is-after .fig-track"), end = track.querySelector(".fig-block");
  const stage = make("fig-stage"), shell = make("fig-shell"), line = make("fig-line");
  stage.setAttribute("aria-hidden", "true");
  from.forEach((b, i) => { if (i) line.append(make("fig-dash")); line.append(make("fig-word", b.textContent)); });
  stage.append(shell, line);
  track.append(stage);
  const base = stage.getBoundingClientRect(), at = from.map((b) => box(b, base));
  const words = [...line.querySelectorAll(".fig-word")], dashes = [...line.querySelectorAll(".fig-dash")];
  const gap = at[1].x - at[0].x - at[0].w, opts = (duration, easing = INOUT, delay = 0) => ({ duration, easing, delay, fill: "both" });
  // Where each word and dash starts, as a shift from its place in the finished line: a word at its block's middle, a dash standing on the border between two blocks
  const shift = (el, x) => x - (box(el, base).x + box(el, base).w / 2);
  const wx = words.map((w, i) => shift(w, at[i].x + at[i].w / 2)), dx = dashes.map((d, i) => shift(d, at[i].x + at[i].w + gap / 2));
  words.forEach((w, i) => (w.style.transform = `translateX(${wx[i]}px)`));
  dashes.forEach((d, i) => { d.style.transform = `translateX(${dx[i]}px) rotate(90deg) scaleX(${at[0].h / DASH})`; d.style.opacity = 0; });
  // One border per block until they meet
  const cells = at.map((b) => { const c = make("fig-cell"); c.style.left = b.x + "px"; c.style.width = b.w + "px"; stage.prepend(c); return c; });
  shell.style.opacity = 0;
  stage.classList.add("on");

  await step([stage.animate([{ transform: `translateY(${at[0].y}px)`, opacity: 0 }, ...show(at[0].y), { transform: "none", opacity: 1 }], opts(650))]);
  if (!alive()) return;
  // The inner edges grow across the gap until they touch; the outer ones stay
  await step(cells.map((c, i) => { const l = i ? gap / 2 : 0, r = i < cells.length - 1 ? gap / 2 : 0; return c.animate([{ left: at[i].x + "px", width: at[i].w + "px" }, { left: at[i].x - l + "px", width: at[i].w + l + r + "px" }], opts(320)); }));
  if (!alive()) return;
  cells.forEach((c) => c.remove());
  shell.style.opacity = 1;
  dashes.forEach((d) => (d.style.opacity = 1));
  await wait(120);
  // Counterclockwise from upright to flat, shrinking to a dash, while the names come together around them
  await step([
    ...dashes.map((d, i) => d.animate([{ transform: `translateX(${dx[i]}px) rotate(90deg) scaleX(${at[0].h / DASH})` }, { transform: "none" }], opts(850))),
    ...words.map((w, i) => w.animate([{ transform: `translateX(${wx[i]}px)` }, { transform: "none" }], opts(850))),
  ]);
  if (!alive()) return;
  await wait(380);
  // The squeeze, then the outcome from that same width
  const size = parseFloat(getComputedStyle(line).fontSize), tight = -.36 * size;
  const squeeze = line.animate([{ letterSpacing: "0px", gap: ".45em" }, { letterSpacing: tight + "px", gap: "0em" }], opts(520, SPRING));
  const fade = line.animate([{ opacity: 1 }, { opacity: 1, offset: .25 }, { opacity: 0 }], opts(420, "linear"));
  await step([squeeze, fade]);
  if (!alive()) return;
  const text = end.firstElementChild, narrow = line.getBoundingClientRect().width, full = text.getBoundingClientRect().width;
  const closed = Math.max(-.42 * size, Math.min(0, (narrow - full) / text.textContent.length));
  end.style.opacity = 1;
  stage.remove();
  await step([text.animate([{ letterSpacing: closed + "px" }, { letterSpacing: "0px" }], opts(750, SPRING)), text.animate([{ opacity: 0 }, { opacity: 1 }], opts(380, "ease-out"))]);
}

// What ran on the servers drops out of them into the cloud one piece at a time, the ring closes around the pieces, and the link reaches out from it
async function gather(fig, alive) {
  const from = [...fig.querySelectorAll(".is-before .fig-block")], ring = fig.querySelector(".fig-ring"), blocks = [...ring.querySelectorAll(".fig-block")], link = fig.querySelector(".fig-link");
  const base = ring.getBoundingClientRect(), src = from.map((b) => box(b, base)), opts = (duration, delay = 0, easing = INOUT) => ({ duration, delay, easing, fill: "both" });
  const drops = blocks.map((b, i) => {
    const s = src[Math.round(i * (src.length - 1) / Math.max(1, blocks.length - 1))], t = box(b, base);
    return b.animate([{ transform: `translate(${s.x + s.w / 2 - t.x - t.w / 2}px, ${s.y - t.y}px)`, opacity: 0 }, ...show(s.y - t.y), { transform: "none", opacity: 1 }], opts(700, i * 180));
  });
  await step(drops);
  if (!alive()) return;
  await step([ring.querySelector("rect").animate([{ strokeDashoffset: 1, opacity: 1 }, { strokeDashoffset: 0, opacity: 1 }], opts(800))]);
  if (!alive() || !link) return;
  await step([link.animate([{ clipPath: "inset(0 100% 0 0)", opacity: 1 }, { clipPath: "inset(0 0 0 0)", opacity: 1 }], opts(450))]);
}

// The finished figure, with nothing left over from a play
function finish(fig) {
  fig.querySelectorAll(".fig-stage").forEach((s) => s.remove());
  fig.querySelectorAll(".fig-track *").forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  fig.querySelectorAll(".is-after .fig-block").forEach((b) => b.style.removeProperty("opacity"));
  fig.dataset.fig = "in";
}

// The run a figure is on: a newer one, or the card leaving, ends it
const runs = new WeakMap();
const end = (fig) => { runs.get(fig)?.(); runs.delete(fig); };

// Plays a figure's gather or merge; a figure with neither just shows its end state, its bars filling from the stylesheet
async function play(fig) {
  end(fig);
  const run = fig.querySelector(".fig-ring") ? gather : fig.dataset.merge !== undefined ? merge : null;
  if (!run) { fig.dataset.fig = "in"; return; }
  if (still()) { finish(fig); return; }
  // A width change or motion turned off part way ends the play on the finished figure, since every distance was measured at the start
  let on = true;
  const width = fig.clientWidth, stop = () => { if (on) { on = false; finish(fig); } };
  const watch = new ResizeObserver(() => { if (fig.clientWidth !== width) stop(); });
  watch.observe(fig);
  reduce.addEventListener("change", stop);
  runs.set(fig, stop);
  fig.dataset.fig = "play";
  try { await run(fig, () => on && fig.isConnected); } finally { stop(); watch.disconnect(); reduce.removeEventListener("change", stop); }
}

// Back to the start, ready to play again; only ever called while the card is out of view
function rest(fig) {
  end(fig);
  if (still()) return;
  finish(fig);
  fig.dataset.fig = "";
}

// The card may still be fading in (css/site.css .reveal-on), so a figure waits for that
if ("IntersectionObserver" in window && !still()) {
  document.querySelectorAll(".case .case-fig").forEach((fig) => {
    const card = fig.closest(".case");
    let turn = 0; // a card that leaves while its figure is still waiting doesn't play it
    let seen = false; // hovered since it came into view: its turn has been had
    // Its run, through the last of its bars: a figure with only bars fills them from the stylesheet
    const run = () => Promise.resolve(play(fig)).then(() => Promise.allSettled(fig.getAnimations({ subtree: true }).map((a) => a.finished)));
    // Hovered while it waits its turn: it plays at once
    card.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse" || still() || fig.dataset.fig !== "" || playing(fig)) return;
      seen = true; leaveTurn(fig); run();
    });
    fig.dataset.fig = "";
    onReturn(card, fig, {
      armed: true,
      arm: () => { turn++; seen = false; leaveTurn(fig); rest(fig); },
      play: () => {
        const mine = ++turn, t0 = performance.now();
        (function look() {
          if (mine !== turn) return;
          if (+getComputedStyle(card).opacity >= .95 || performance.now() - t0 > 3000) document.fonts.ready.then(() => { if (mine === turn && !seen) inTurn(fig, run); });
          else requestAnimationFrame(look);
        })();
      },
    });
  });
}
