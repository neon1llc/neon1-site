// src/app/public/js/scroll-memory.js - Back, Forward, and reload put a page back at the exact spot it was left, on every generated page
// (Knowledge Center, blog, forms) and on the home page when it runs without Motion. The home page's steered scrolling keeps its own
// memory by view in js/views.js, in the same record.
//
// The spots are kept and put back by neon1's shared scroll memory (shared/ui/scroll.js, from @neon1llc/ui), the same one admin, bright,
// and 1NEON use. Each history entry has an id (js/theme.js); a new link has no record, so it opens at its top or at its #fragment.
// What is this site's own: a spot keeps the page's width and the fraction of the way down (a turned phone uses the fraction), a
// #fragment entry with no record goes to its fragment, and the home page shows itself once it has landed.

import { createScrollMemory } from "/shared/ui/scroll.js";

if ("scrollRestoration" in history && window.n1Entry && !window.__n1ScrollMemory) {
  window.__n1ScrollMemory = true;
  const root = document.documentElement;
  // Scrollable height (never zero) and a guard that accepts only a saved spot with a numeric y
  const room = () => Math.max(1, root.scrollHeight - innerHeight);
  const valid = (m) => (m && typeof m.y === "number" ? m : undefined);
  // The same record theme.js reads and writes (window.n1Entry). The browser's own restoration goes off: a #fragment URL made it
  // jump to the fragment, smoothly on this site, and that jump could win over the restored spot
  const memory = createScrollMemory({ storageKey: "n1.entries", stillMs: 1500, giveUpMs: 4000 });
  memory.attach();

  const read = () => { const y = Math.round(scrollY); return { y, f: y / room(), w: innerWidth }; };
  const aim = (m) => (m.w === innerWidth ? m.y : Math.round(m.f * room()));
  // The entry in hand. Kept here, not read from history.state when saving, because Safari already points history.state at the
  // page being returned to while the page being left is still on screen
  let here, stop;
  const hold = (id, target) => {
    stop?.();
    here = id;
    stop = memory.follow(id, { target, read, aim, current: () => history.state?.eid === id });
  };

  hold(n1Entry.id(), valid(memory.get(n1Entry.id())));
  // The home page holds itself blank (js/viewport.js, "arriving") while it waits to land; show it once it has
  const show = () => root.classList.remove("arriving");
  requestAnimationFrame(() => requestAnimationFrame(show));
  addEventListener("load", () => requestAnimationFrame(() => setTimeout(show, 0)));

  // ---- Coming back: from the browser's cache, or between entries of this same page (#fragment links) ----
  // An entry never scrolled takes its fragment, else the top
  const fragmentY = () => {
    const id = decodeURIComponent(location.hash.slice(1)).split("?")[0], el = id && document.getElementById(id);
    if (!el) return 0;
    const px = (v) => parseFloat(v) || 0;
    return Math.round(el.getBoundingClientRect().top + scrollY - px(getComputedStyle(root).scrollPaddingTop) - px(getComputedStyle(el).scrollMarginTop));
  };
  addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    const id = n1Entry.id();
    hold(id, valid(memory.get(id)));
  });
  const step = () => {
    const next = n1Entry.id();
    if (next === here) return; // popstate and hashchange both arrive for one move
    // A case card's entry belongs to the home page's case links (js/views.js), which put the card on screen
    if (history.state && history.state.card) return hold(next);
    hold(next, valid(memory.get(next)) || { y: fragmentY(), f: 0, w: innerWidth });
  };
  addEventListener("popstate", step);
  // A script that pushed an entry (a Knowledge Center group link) has already put the page where it wants it
  addEventListener("n1:entry", () => hold(n1Entry.id()));
  addEventListener("hashchange", step);
}
