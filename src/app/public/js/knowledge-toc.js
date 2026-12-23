// src/app/public/js/knowledge-toc.js - "On this page" for a Knowledge Center document. It marks the section being
// read in both indexes, and on narrower screens docks the folded index under the top bar once the reader scrolls
// past it, widening it into a bar of its own. Without JavaScript both indexes are plain lists of links.

import { rings, segments, trackSections } from "/shared/page-index.js";

const side = document.querySelector(".kc-toc-side");
const fold = document.querySelector(".kc-toc-fold");
const bar = document.querySelector(".n1-bar");
const reduce = matchMedia("(prefers-reduced-motion: reduce)");

// ---- Which section is being read ----
const links = [...document.querySelectorAll(".kc-toc ol > li > a[href^='#']")];
const subLinks = [...document.querySelectorAll(".kc-toc-sub a[href^='#']")];
const ids = [...new Set(links.map((a) => decodeURIComponent(a.hash.slice(1))))];
const subIds = [...new Set(subLinks.map((a) => decodeURIComponent(a.hash.slice(1))))];
const heads = [];
const subHeads = [];
// With the script, only the section being read lists its questions; the lists stay whole without it
for (const nav of document.querySelectorAll(".kc-toc")) if (nav.querySelector(".kc-toc-sub")) nav.dataset.nest = "";
// A form or template written on the page (js/fill.js) redraws its text, headings included, so the same list finds them
// again, and a section its writer took out leaves the list. Once at the start too, for a draft put back before this ran
const find = () => {
  heads.splice(0, Infinity, ...ids.map((id) => document.getElementById(id)).filter(Boolean));
  subHeads.splice(0, Infinity, ...subIds.map((id) => document.getElementById(id)).filter(Boolean));
  for (const a of [...links, ...subLinks]) a.parentElement.hidden = !document.getElementById(decodeURIComponent(a.hash.slice(1)));
};
find();
document.addEventListener("kc:content", find);
const label = fold?.querySelector("summary span");
const count = label?.textContent ?? "";

// The bottom edge everything is measured from: the top bar, plus the docked index when it's showing
const topEdge = () => (bar?.getBoundingClientRect().bottom ?? 0) + (fold?.classList.contains("docked") ? fold.offsetHeight : 0);

let current = "";
let currentSub = "";
// Opens the list of the section being read and marks the question in it
function markSub(id, sub) {
  for (const a of links) a.parentElement.classList.toggle("is-open", decodeURIComponent(a.hash.slice(1)) === id);
  for (const a of subLinks) {
    const on = decodeURIComponent(a.hash.slice(1)) === sub;
    a.classList.toggle("is-current", on);
    if (on) a.setAttribute("aria-current", "location");
    else a.removeAttribute("aria-current");
  }
}
// Marks the section under the reading line in both indexes and names it on the docked bar
function mark() {
  if (!heads.length) return;
  const line = topEdge() + Math.min(180, innerHeight * 0.3);
  // The last heading above the reading line; none before the first section, and the last one at the very bottom
  let id = "";
  for (const h of heads) if (h.getBoundingClientRect().top <= line) id = h.id;
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) id = heads[heads.length - 1].id;
  // The question or version being read: the last one above the line that sits under the section being read
  let owner = "";
  for (const h of subHeads) {
    if (h.getBoundingClientRect().top > line) continue;
    const a = subLinks.find((x) => decodeURIComponent(x.hash.slice(1)) === h.id);
    if (a?.closest("ol > li")?.querySelector(":scope > a")?.hash.slice(1) === id) owner = h.id;
  }
  if (id === current && owner === currentSub) return;
  currentSub = owner;
  markSub(id, owner);
  if (id === current) return;
  current = id;
  for (const a of links) {
    const on = decodeURIComponent(a.hash.slice(1)) === id;
    a.classList.toggle("is-current", on);
    if (on) a.setAttribute("aria-current", "location");
    else a.removeAttribute("aria-current");
  }
  // The docked bar names the section; the resting fold keeps its count
  if (label) {
    const head = heads.find((h) => h.id === id);
    label.textContent = fold.classList.contains("docked") && head ? `${heads.indexOf(head) + 1} of ${heads.length} · ${head.textContent.trim()}` : count;
  }
  // Keep the marked entry visible inside a side index taller than the screen
  const active = side?.querySelector("a.is-current");
  if (active && side.scrollHeight > side.clientHeight) {
    const r = active.getBoundingClientRect(), s = side.getBoundingClientRect();
    if (r.top < s.top || r.bottom > s.bottom) side.scrollTop += r.top - s.top - s.height / 2;
  }
}

// ---- Docking the folded index (narrow screens, where it's shown) ----
// One spacer holds the fold's place while it's docked, so the text doesn't jump when it leaves the flow. Docking
// starts the bar at the fold's own size and position, then eases it out to the full width. Undocking puts it back
// in the page the moment its place comes back under the top bar, still full width, and eases it to its resting
// size there, so scrolling on up never shows a gap where the bar was. A scroll back down mid-ease docks it again.
const spacer = document.createElement("div");
spacer.className = "kc-toc-spacer";
let docked = false;
let settling = 0; // the timer that ends an undock's easing back

// Ends an undock's easing early, so a new dock starts from a clean state
function stopSettling() {
  clearTimeout(settling);
  settling = 0;
  fold.classList.remove("settling", "bleed");
}

// Pins the fold under the top bar, leaving the spacer in its place
function dock() {
  stopSettling();
  const r = fold.getBoundingClientRect();
  // Its margins too: docked, the fold drops them, and the text below would rise by that much
  const { marginTop, marginBottom } = getComputedStyle(fold);
  spacer.style.height = `${fold.offsetHeight}px`;
  spacer.style.margin = `${marginTop} 0 ${marginBottom}`;
  fold.before(spacer);
  fold.classList.add("docked");
  fold.style.setProperty("--dock-top", `${bar?.getBoundingClientRect().bottom ?? 0}px`);
  fold.style.setProperty("--from-left", `${r.left}px`);
  fold.style.setProperty("--from-right", `${innerWidth - r.right}px`);
  current = ""; // the docked bar names the section, so mark() rewrites its label
  if (reduce.matches) return fold.classList.add("wide");
  fold.getBoundingClientRect(); // start from the resting size before easing out
  requestAnimationFrame(() => fold.classList.add("wide"));
}

// Returns the fold to the page and eases it back from full width
function undock() {
  fold.open = false;
  // Rejoin the page at once, in the spacer's place
  const r = spacer.getBoundingClientRect();
  fold.classList.remove("docked", "wide");
  spacer.remove();
  current = "";
  mark();
  if (reduce.matches) return;
  // Then ease from the bar's full width to the resting size, in place: negative margins reach the screen's edges
  fold.style.setProperty("--bleed-l", `${-r.left}px`);
  fold.style.setProperty("--bleed-r", `${r.right - document.documentElement.clientWidth}px`);
  fold.classList.add("settling", "bleed");
  fold.getBoundingClientRect(); // start from full width before easing back
  requestAnimationFrame(() => fold.classList.remove("bleed"));
  settling = setTimeout(stopSettling, 400);
}

// Docks or undocks as the fold's place crosses the top bar's foot
function place() {
  if (!fold) return;
  const shown = getComputedStyle(fold).display !== "none";
  const edge = bar?.getBoundingClientRect().bottom ?? 0;
  // While the fold is docked, its place in the page is the spacer's
  const top = (spacer.isConnected ? spacer : fold).getBoundingClientRect().top;
  if (!docked) {
    if (shown && top <= edge) { docked = true; dock(); }
  } else if (!shown || top > edge) {
    docked = false;
    undock();
  }
}

// ---- How far each section is read: the side list's line fills part by part over the rings, and the docked bar carries
// the same parts as one thin line along its foot (shared/page-index.js) ----
function showProgress() {
  const mini = rings(), line = fold && segments(heads.length, "kc-toc-line");
  side?.append(mini.el);
  fold?.querySelector("summary").append(line.el);
  const items = [...(side?.querySelectorAll("ol > li") ?? [])];
  trackSections(heads, ({ parts, current: at, done }) => {
    items.forEach((li, i) => li.style.setProperty("--p", (parts[i] ?? 0).toFixed(3)));
    mini.light(done, at >= 0);
    line?.fill(parts);
  }, { end: document.querySelector(".kc-text") ?? heads.at(-1), top: topEdge, line: (edge) => edge + Math.min(180, innerHeight * 0.3) });
}

// ---- Wiring ----
if (heads.length) {
  showProgress();
  let queued = false;
  // At most one place-and-mark per frame, however many scroll and resize events arrive
  const update = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; place(); mark(); });
  };
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
  // The page settling (fonts, or a form's sheet turning into its editor) moves the headings without a scroll
  if (window.ResizeObserver) new ResizeObserver(update).observe(document.querySelector(".kc-doc") ?? document.body);
  document.addEventListener("kc:content", update);
  // Choosing a section closes the list, docked or still in the page, before the browser measures the jump: left open, it docked
  // over the title it had just landed on
  fold?.addEventListener("click", (e) => { if (e.target.closest("a")) fold.open = false; });
  update();
}

// A table wide enough to scroll sideways takes keyboard focus, so arrow keys can scroll it
(() => {
  const set = () => document.querySelectorAll("article table, article pre").forEach((el) => {
    if (el.scrollWidth > el.clientWidth + 1) el.tabIndex = 0;
    else el.removeAttribute("tabindex");
  });
  set();
  addEventListener("resize", set);
})();
