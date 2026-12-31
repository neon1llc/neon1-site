// src/app/public/js/knowledge-groups.js - The Knowledge Center index's long shelves. The page's "On this page" bar is js/section-bar.js.

// A long shelf on a phone opens to all its cards from its "more" button (scripts/knowledge.mjs, css/knowledge.css)
const alls = [...document.querySelectorAll(".kc-all")];
if (alls.length) {
  document.documentElement.classList.add("kc-js");
  for (const b of alls) {
    b.hidden = false;
    b.addEventListener("click", () => {
      const shelf = b.closest(".kc-shelf");
      const open = !shelf.classList.contains("unfolded");
      shelf.classList.toggle("unfolded", open);
      b.setAttribute("aria-expanded", String(open));
      b.textContent = open ? "Fewer" : b.dataset.label || b.textContent;
    });
    b.dataset.label = b.textContent;
  }
}
