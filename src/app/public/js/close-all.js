// src/app/public/js/close-all.js - One bar under a group of dropdowns that closes them all. Put data-close-all on the element that
// holds a group of .n1-fold dropdowns. The bar shows only while one of them is open and takes no room otherwise. A press
// closes them over the time the phone's service cards take to roll up, fading the bar on the same time, and returns to the
// top of the group's section as its menu link does, keyboard focus with it. The look is .n1-slab (shared/neon1.css).
const T = 1.25; // seconds, the services' roll-up (js/svc-motion.js)
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";

for (const group of document.querySelectorAll("[data-close-all]")) {
  const bar = Object.assign(document.createElement("button"), { type: "button", className: "n1-slab n1-closeall", innerHTML: '<span class="arr" aria-hidden="true"></span>' });
  bar.setAttribute("aria-label", "Close all");
  const open = () => [...group.querySelectorAll("details.n1-fold[open]:not(.closing)")];
  const sync = () => bar.toggleAttribute("data-on", open().length > 0);
  sync(); // before it is in the page, so a fold already open shows the bar without a fade
  group.append(bar);
  new MutationObserver(sync).observe(group, { subtree: true, attributes: true, attributeFilter: ["open", "class"] });

  bar.addEventListener("click", () => {
    const still = calm();
    bar.style.setProperty("--closeall-t", `${T}s`);
    for (const d of open().reverse()) {
      // A dropdown hidden inside a closed one has nothing to animate
      if (still || !window.n1Fold || d.parentElement.closest("details:not([open])")) { d.open = false; continue; }
      d.style.setProperty("--t-open", `${T / 0.85}s`); // a close runs at 0.85 of --t-open
      window.n1Fold(d, false);
      setTimeout(() => d.style.removeProperty("--t-open"), T * 1000 + 200);
    }
    setTimeout(() => bar.style.removeProperty("--closeall-t"), T * 1000 + 200);
    sync();

    const view = group.closest(".view");
    if (view) {
      // A real press on a link to the section, so it lands, is addressed, and takes focus exactly as the menu's link does
      const link = Object.assign(document.createElement("a"), { href: `#${view.id}`, hidden: true });
      document.body.append(link);
      link.click();
      link.remove();
      return;
    }
    scrollTo({ top: 0, behavior: still ? "auto" : "smooth" });
    const title = document.querySelector("main h1");
    if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
  });
}
