// src/app/public/js/matrix-effects.js - Start the landing's Matrix effects when that family is chosen.

let starting = null;
const barH = () => parseFloat(getComputedStyle(document.querySelector(".n1-bar") ?? document.body).height) || 64; // the top bar grows with the desktop scale

// The files the start needs, so a switch can have them in hand before it holds the page still for its transition
const parts = () => Promise.all([import("/shared/rain.js"), import("/js/white-rabbit.js")]);
export const fetched = () => parts().catch(() => {});
// One instance owns the rain controls and rabbit for the lifetime of this page; every caller gets the same start, so the pill can wait for it
export const start = () => (starting ||= begin().catch((e) => { starting = null; throw e; }));
async function begin() {
  const [{ rain, controls, TEXT }, { whiteRabbit }] = await parts();
  const header = document.querySelector("header");
  const canvas = document.getElementById("rain"), lens = document.getElementById("lens"), ctl = document.querySelector(".rainctl");
  const menu = document.getElementById("menu");
  const veil = document.querySelector(".veil"), reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let egg = null;
  header.dataset.lensRadius = "0";
  const r = rain({
    canvas,
    lens,
    panes: () => document.querySelectorAll(".hero-pane, header.n1-bar, .rainctl button"),
    lensOff: () => header.classList.contains("light"),
    // Still while the phone menu is up, from its entrance to the end of its fade out, so drawing doesn't compete with either
    idle: () => !document.documentElement.dataset.effects || document.body.classList.contains("woke") || menu?.hidden === false,
    rabbit: {
      every: [7000, 10000],
      ok: () => !!egg && egg.ready(),
      avoid: () => document.querySelectorAll(".hero-pane, header a, header button, .rainctl"),
    },
  });
  controls(ctl, r);
  egg = whiteRabbit({ rain: r, root: document.getElementById("whiteRabbit") });

  // Everything is measured to where the first section meets the bar, which is where its link lands. A share of the window's height is
  // not that place on a phone: the first screen is as tall as the window with its toolbar out, and the window grows when that slides away
  const page = document.querySelector(".awake"), CLEAR = barH(); // the bar turns once the fade is behind it, a bar's height before the section arrives

  // Scroll state controls the rain veil, header, and its first-screen family switch
  function onScroll() {
    if (!document.documentElement.dataset.effects) {
      document.body.classList.add("woke");
      header.classList.add("light");
      header.toggleAttribute("data-top", window.n1FirstScreen ? window.n1FirstScreen() : scrollY < innerHeight * 0.6);
      ctl.inert = true;
      return;
    }
    const left = page.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
    const t = left <= 2 ? 1 : Math.max(0, Math.min(1, scrollY / Math.max(1, scrollY + left - CLEAR)));
    canvas.style.opacity = lens.style.opacity = String(0.6 * (1 - t));
    veil.style.opacity = String(1 - t);
    // The controls leave as soon as the page scrolls, before the next section's cards are under them, and return with the rain
    const gone = t > 0.04;
    ctl.style.opacity = String(Math.max(0, 1 - t * 12).toFixed(3));
    ctl.style.pointerEvents = gone ? "none" : "auto";
    ctl.inert = gone;
    header.classList.toggle("light", t >= 1);
    header.toggleAttribute("data-top", t < 1);
    document.body.classList.toggle("woke", t >= 1);
    if (!r.running) r.refract();
  }
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onScroll, { passive: true });
  document.addEventListener("n1:theme", onScroll);
  document.addEventListener("n1:menu", (e) => { if (!e.detail.open) onScroll(); });
  // The controls appear already as this spot wants them: shown first, they would fade out on a page opened further down
  ctl.style.transition = "none";
  onScroll();
  ctl.classList.add("on");
  void ctl.offsetWidth;
  ctl.style.transition = "";

  // Decode the landing wordmark only for visitors who allow motion
  if (!reduce.matches) {
    const spans = [...document.querySelectorAll(".brand .dec")];
    const finals = spans.map((el) => el.textContent), total = finals.join("").length;
    let tick = 0;
    const timer = setInterval(() => {
      let n = 0;
      spans.forEach((el, si) => { el.textContent = [...finals[si]].map((ch) => (n++ < tick / 4 ? ch : TEXT[(Math.random() * TEXT.length) | 0])).join(""); });
      if (++tick > total * 4) { clearInterval(timer); spans.forEach((el, si) => (el.textContent = finals[si])); }
    }, 45);
  }
}
