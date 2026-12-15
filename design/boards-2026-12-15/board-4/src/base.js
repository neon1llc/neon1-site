// board-4/src/base.js - The shared frame's behavior: look and mode switches, the pane menu, folds, appear, and the footer year.


// Look and mode: two independent switches; changing one keeps the other
(() => {
  const root = document.documentElement;
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked: the choice lasts this page */ } };
  const sync = () => {
    document.querySelectorAll("[data-sw='style']").forEach((b) => {
      b.setAttribute("aria-checked", String(root.dataset.style === "matrix"));
    });
    document.querySelectorAll("[data-sw='mode']").forEach((b) => {
      b.setAttribute("aria-checked", String(root.dataset.mode === "dark"));
    });
    document.dispatchEvent(new CustomEvent("n1:look"));
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-sw]");
    if (!b) return;
    if (b.dataset.sw === "style") { root.dataset.style = root.dataset.style === "matrix" ? "sentinel" : "matrix"; save("neon1.style", root.dataset.style); }
    else { root.dataset.mode = root.dataset.mode === "dark" ? "light" : "dark"; save("neon1.mode", root.dataset.mode); }
    sync();
  });
  sync();
})();


// The menu: Esc and outside press close it, Tab stays inside, focus returns to the button
(() => {
  const btn = document.getElementById("menuBtn"), menu = document.getElementById("menu");
  if (!btn || !menu) return;
  const main = document.querySelectorAll("main, footer.site-foot, .neo-launch");
  const set = (open, refocus = true) => {
    menu.classList.toggle("open", open);
    document.body.classList.toggle("menu-open", open);
    btn.setAttribute("aria-expanded", String(open));
    btn.textContent = open ? "close" : "menu";
    main.forEach((el) => { el.inert = open; });
    if (open && refocus) menu.querySelector("a")?.focus({ preventScroll: true });
    else if (!open && refocus) btn.focus({ preventScroll: true });
  };
  btn.addEventListener("click", () => set(!menu.classList.contains("open")));
  menu.addEventListener("click", (e) => { if (e.target === menu || e.target.closest("a")) set(false, !e.target.closest("a")); });
  document.addEventListener("keydown", (e) => {
    if (!menu.classList.contains("open")) return;
    if (e.key === "Escape") set(false);
    if (e.key === "Tab") {
      const f = [btn, ...menu.querySelectorAll("a")], i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f.at(-1).focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
  if (new URLSearchParams(location.search).get("menu") === "open") set(true, false);
})();


// Folds: the panel and its arrow open and close together, reversing from where they are
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  document.querySelectorAll("details.fold").forEach((d) => {
    const sum = d.querySelector("summary"), body = d.querySelector(".fold-body");
    if (!sum || !body) return;
    let anim = null;
    sum.addEventListener("click", (e) => {
      if (reduce.matches || document.documentElement.dataset.motion === "off") return;
      e.preventDefault();
      const opening = !d.open || d.dataset.closing === "1";
      const from = body.getBoundingClientRect().height;
      anim?.cancel();
      if (opening) { d.open = true; d.dataset.closing = ""; }
      else d.dataset.closing = "1";
      const to = opening ? body.scrollHeight : 0;
      sum.querySelector(".arr")?.style.setProperty("transform", opening ? "rotate(90deg)" : "rotate(180deg)");
      body.style.overflow = "hidden";
      anim = body.animate([{ height: `${opening && !from ? 0 : from}px` }, { height: `${to}px` }], { duration: 600, easing: "cubic-bezier(.16,1,.3,1)" });
      anim.onfinish = () => {
        body.style.overflow = ""; anim = null;
        if (!opening) { d.open = false; d.dataset.closing = ""; }
        sum.querySelector(".arr")?.style.removeProperty("transform");
      };
    });
  });
})();


// Appear: content eases in once as it scrolls into view; everything is visible without this
(() => {
  const els = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window)) { els.forEach((el) => el.classList.add("in")); return; }
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
  }), { rootMargin: "0px 0px -8% 0px" });
  els.forEach((el) => io.observe(el));
})();


// Footer year
document.querySelectorAll("[data-year]").forEach((el) => { el.textContent = String(new Date().getFullYear()); });
