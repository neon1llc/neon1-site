// src/app/public/js/land.js - A link to a card or a group inside a section of the home page (#repo-refmark,
// #service-cloud) lands on it: the group it sits in is opened, the card is scrolled to, and a ring marks it for a
// moment. js/views.js takes a link to a section itself, and js/cases.js a case's. A history entry that already has a
// remembered spot keeps it, so Back, Forward, and reload return to where the reader was.

const spot = () => window.n1Entry && window.n1Entry.get(window.n1Entry.id());

function target() {
  const id = decodeURIComponent(location.hash.slice(1)).split("?")[0];
  const el = id && !id.startsWith("case-") ? document.getElementById(id) : null;
  return el && !el.classList.contains("view") && el.closest(".view") ? el : null;
}

function put(el) {
  el.scrollIntoView({ block: el.getBoundingClientRect().height > innerHeight * 0.6 ? "start" : "center", behavior: "instant" });
}

// js/views.js re-lands on the section every frame for its first two seconds, and again as fonts load, so the card is
// put back after it, frame by frame, until then or until the reader touches the page
function land() {
  const el = target();
  if (!el) return;
  for (let d = el.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
  let touched = false;
  for (const ev of ["wheel", "touchstart", "pointerdown", "keydown"]) addEventListener(ev, () => { touched = true; }, { capture: true, passive: true, once: true });
  const until = performance.now() + 2300;
  (function hold() { if (touched || location.hash !== "#" + el.id) return; put(el); if (performance.now() < until) requestAnimationFrame(hold); })();
  el.classList.add("link-landed");
  setTimeout(() => el.classList.remove("link-landed"), 3600);
}

addEventListener("hashchange", () => { if (!spot()) requestAnimationFrame(land); });
if (target() && !spot()) requestAnimationFrame(land);
