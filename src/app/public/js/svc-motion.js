// src/app/public/js/svc-motion.js - The parts of the phone service-card treatments that need a script (css/svc-motion.css):
// the stack's measured offsets, the rail's dots, the fold's one-open rule, and the chips' picker. "spot" is CSS alone. Every treatment
// leaves the cards as they are in the page, so without this script each is still the readable list.

const phone = matchMedia("(max-width: 640px)");
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
const name = (card) => card.querySelector("h3").textContent;

// Each card pins below the titles of the ones before it, so its offset is the sum of their title strips. The deck is on
// only while the last card, pinned, still ends inside the screen
function stack(grid, cards) {
  const lay = () => {
    grid.setAttribute("data-svc-live", ""); // measured in the deck's own padding
    let at = 0;
    for (const card of cards) {
      card.style.setProperty("--at", at + "px");
      const h = card.querySelector("h3");
      at += 2 * h.offsetTop + h.offsetHeight;
    }
    const last = cards.at(-1), top = document.querySelector(".n1-bar").getBoundingClientRect().bottom + at - (2 * last.querySelector("h3").offsetTop + last.querySelector("h3").offsetHeight);
    grid.toggleAttribute("data-svc-live", phone.matches && top + last.offsetHeight + 24 < innerHeight);
  };
  lay();
  new ResizeObserver(lay).observe(grid);
  addEventListener("resize", lay, { passive: true });
  document.fonts?.ready.then(lay);
}

function rail(grid, cards) {
  const dots = document.createElement("div");
  dots.className = "svc-dots";
  const mark = (i) => [...dots.children].forEach((d, k) => { if (k === i) d.setAttribute("aria-current", "true"); else d.removeAttribute("aria-current"); });
  cards.forEach((card, i) => {
    const d = document.createElement("button");
    d.type = "button"; d.className = "shots-dot"; d.setAttribute("aria-label", `${name(card)}, ${i + 1} of ${cards.length}`);
    d.addEventListener("click", () => card.scrollIntoView({ behavior: calm() ? "instant" : "smooth", inline: "center", block: "nearest" }));
    dots.append(d);
  });
  grid.after(dots);
  mark(0);
  const io = new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) mark(cards.indexOf(e.target)); }, { root: grid, threshold: 0.6 });
  cards.forEach((c) => io.observe(c));
}

function fold(grid, cards) {
  const set = (card, on) => { card.classList.toggle("is-open", on); card.querySelector(".open").setAttribute("aria-expanded", String(on)); };
  cards.forEach((c) => set(c, false));
  // Before js/cases.js hears it: a closed card opens in place, an open card's title closes it, and anything else on an open card goes on to its details
  grid.addEventListener("click", (e) => {
    if (!phone.matches) return;
    const card = e.target.closest(".svc");
    if (!card) return;
    const open = card.classList.contains("is-open");
    if (open && !e.target.closest("h3")) return;
    e.preventDefault(); e.stopPropagation();
    cards.forEach((c) => set(c, c === card && !open));
  }, true);
}

function chips(grid, cards) {
  const row = document.createElement("div");
  row.className = "svc-chips"; row.setAttribute("role", "group"); row.setAttribute("aria-label", "Choose a service");
  const show = (i) => {
    cards.forEach((c, k) => c.classList.toggle("is-off", k !== i));
    [...row.children].forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
  };
  cards.forEach((card, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "chip"; b.textContent = name(card);
    b.addEventListener("click", () => { if (document.startViewTransition && !calm()) document.startViewTransition(() => show(i)); else show(i); });
    row.append(b);
  });
  grid.before(row);
  show(0);
}

const KINDS = { stack, rail, fold, chips };
for (const grid of document.querySelectorAll(".svc-grid[data-svc-motion]")) KINDS[grid.dataset.svcMotion]?.(grid, [...grid.querySelectorAll(":scope > .svc")]);
