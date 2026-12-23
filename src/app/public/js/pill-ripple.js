// js/pill-ripple.js - The pill's ripple for engines that can't bend a snapshot with a filter (Chrome and Firefox; js/pill-waves.js is Safari's). The landing's blocks
// (the wordmark, the line and its words, the ask, the links, the slogan, Neo's button) each become a view-transition group of their own, and each rides the same
// outgoing waves as the Safari filter makes, as a move and a swell on the compositor, so it runs at the display's rate while the page cross-fades behind them
const BLOCKS = ".hero .brand, .hero .pitch-for, .hero .pitch-ask-wrap, .hero .pitch-links, .hero .tagline, .n1chat-launch";
const WAVE = { rings: 6.5, chirp: 3.2, push: .03, swell: .05, steps: 36 }; // the rings across the screen's reach, how fast their wavelength grows outward, the move and the swell as shares of the shorter side and of a block
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const ripple = (root, ms) => {
  const W = innerWidth, H = innerHeight, reach = Math.hypot(W, H) / 2, named = [];
  document.querySelectorAll(BLOCKS).forEach((el, i) => { const n = "pillb" + i; el.style.viewTransitionName = n; named.push({ el, n, at: null }); });
  const centre = (el) => { const r = el.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < H ? [r.left + r.width / 2, r.top + r.height / 2] : null; };
  named.forEach((b) => { b.at = centre(b.el); }); // where each stands now; one that only shows in the new look is measured after the swap (see run)
  // One block's keyframes: the wave front runs out through r (0 at the middle, 1 at the reach); the block moves along the way the wave runs and swells as it passes
  const frames = (x, y) => {
    const dx = x - W / 2, dy = y - H / 2, r = Math.hypot(dx, dy) / reach || 1e-4, ux = dx / (r * reach), uy = dy / (r * reach), out = [];
    for (let i = 0; i <= WAVE.steps; i++) {
      const t = i / WAVE.steps, front = 1.4 * (1 - Math.pow(1 - t, 2.2));
      const shell = smooth(0, .18, front - r + .25) * (1 - smooth(.25, .6, front - r)) * (1 - smooth(.6, 1, t)) * smooth(0, .1, t); // calm before the front, a run of waves behind it, calm again at the end
      const phase = 2 * Math.PI * (WAVE.rings * Math.log(1 + WAVE.chirp * r) / Math.log(1 + WAVE.chirp) - 1.6 * front);
      const k = Math.sin(phase) * shell * (1 + WAVE.chirp * r) / (1 + WAVE.chirp), d = k * WAVE.push * Math.min(W, H);
      out.push({ translate: `${(ux * d).toFixed(2)}px ${(uy * d).toFixed(2)}px`, scale: String((1 + k * WAVE.swell).toFixed(4)), offset: t });
    }
    return out;
  };
  return {
    run: () => {
      const anims = named.map((b) => { b.at ||= centre(b.el); return b.at && root.animate(frames(...b.at), { duration: ms, easing: "linear", fill: "both", pseudoElement: `::view-transition-group(${b.n})` }); }).filter(Boolean);
      return Promise.all(anims.map((a) => a.finished.catch(() => {})));
    },
    end: () => named.forEach((b) => { b.el.style.viewTransitionName = ""; }),
  };
};
