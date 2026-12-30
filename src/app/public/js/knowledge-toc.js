// src/app/public/js/knowledge-toc.js - "On this page" for a Knowledge Center document. It marks the section being
// read in both indexes, and on narrower screens docks the folded index under the top bar once the reader scrolls
// past it, widening it into a bar of its own. Without JavaScript both indexes are plain lists of links.

import { rings, segments, trackSections } from "/shared/page-index.js";

const side = document.querySelector(".kc-toc-side");
const fold = document.querySelector(".kc-toc-fold");
const bar = document.querySelector(".n1-bar");
const reduce = matchMedia("(prefers-reduced-motion: reduce)");

// ---- Which section is being read ----
const hashOf = (a) => decodeURIComponent(a.hash.slice(1));
const lists = [...document.querySelectorAll(".kc-toc > ol")];
let links = [...document.querySelectorAll(".kc-toc ol > li > a[href^='#']")];
const subLinks = [...document.querySelectorAll(".kc-toc-sub a[href^='#']")];
const ids = [...new Set(links.map(hashOf))];
const subIds = [...new Set(subLinks.map(hashOf))];
const heads = [];
const subHeads = [];
// With the script, only the section being read lists its questions; the lists stay whole without it
for (const nav of document.querySelectorAll(".kc-toc")) if (nav.querySelector(".kc-toc-sub")) nav.dataset.nest = "";
// A form or template written on the page (js/fill.js) redraws its text, headings included, so there the list is made
// from the headings the page has now: one its writer added, renamed, moved, or took out is so here too
const rows = new Map(lists.map((ol) => [ol, new Map([...ol.children].map((li) => [hashOf(li.firstElementChild), li]))]));
// Sections that carry their own number show it in the list's number column, in place of the count of the sections
const NUMBER = /^(\d+)\.\s+/;
const follow = (written) => {
  const now = [...written.querySelectorAll("h2[id]")].filter((h) => h.textContent.trim());
  heads.splice(0, Infinity, ...now);
  const numbered = now.some((h) => NUMBER.test(h.textContent.trim()));
  for (const [ol, had] of rows) {
    const want = now.map((h) => {
      let li = had.get(h.id);
      if (!li) {
        li = document.createElement("li");
        const a = document.createElement("a");
        a.href = `#${encodeURIComponent(h.id)}`;
        li.append(a);
        had.set(h.id, li);
      }
      const whole = h.textContent.trim(), a = li.firstElementChild;
      const name = whole.replace(NUMBER, "");
      if (numbered) a.dataset.n = NUMBER.exec(whole)?.[1] ?? "";
      else delete a.dataset.n;
      if (a.textContent.trim() !== name) a.textContent = name;
      return li;
    });
    if (want.length !== ol.children.length || want.some((li, i) => ol.children[i] !== li)) ol.replaceChildren(...want);
  }
  links = lists.flatMap((ol) => [...ol.querySelectorAll(":scope > li > a")]);
};
const find = () => {
  const written = document.querySelector(".kc-editing");
  if (written) return follow(written);
  heads.splice(0, Infinity, ...ids.map((id) => document.getElementById(id)).filter(Boolean));
  subHeads.splice(0, Infinity, ...subIds.map((id) => document.getElementById(id)).filter(Boolean));
  for (const a of [...links, ...subLinks]) a.parentElement.hidden = !document.getElementById(hashOf(a));
};
find();
document.addEventListener("kc:content", find);
// The editor can redraw a heading at any time, and one that has left the page measures as if at its top
const fresh = () => { if (heads.some((h) => !h.isConnected) || subHeads.some((h) => !h.isConnected)) find(); };
const label = fold?.querySelector("summary span");
const shipped = label?.textContent ?? "", shippedCount = heads.length;
const count = () => (heads.length === shippedCount ? shipped : `${heads.length} section${heads.length === 1 ? "" : "s"}`);

// The bottom edge everything is measured from: the top bar, plus the docked index when it's showing, or a form's
// toolbar where it is held under the bar (js/fill.js)
const topEdge = () => {
  const edge = bar?.getBoundingClientRect().bottom ?? 0, tools = document.querySelector(".kc-dock");
  if (tools && getComputedStyle(tools).position === "sticky") { const r = tools.getBoundingClientRect(); if (r.top <= edge + 1 && r.bottom > edge) return r.bottom; }
  return edge + (fold?.classList.contains("docked") ? fold.offsetHeight : 0);
};

// How far under what is fixed at the top a heading counts as reached: about one heading, so the section named is the
// one whose heading is there, however short the one before it
const READ = 56;
let current = null;
let currentSub = "";
// The section last chosen from a list. The end of a page can stop one short of the top, so it counts as the one being
// read until the reader moves the page
let chosen = "";
for (const type of ["wheel", "touchmove", "keydown", "pointerdown"]) addEventListener(type, () => { chosen = ""; }, { passive: true });
// Opens the list of the section being read and marks the question in it
function markSub(id, sub) {
  for (const a of links) a.parentElement.classList.toggle("is-open", hashOf(a) === id);
  for (const a of subLinks) {
    const on = hashOf(a) === sub;
    a.classList.toggle("is-current", on);
    if (on) a.setAttribute("aria-current", "location");
    else a.removeAttribute("aria-current");
  }
}
// Marks the section under the reading line in both indexes and names it on the docked bar
function mark() {
  fresh();
  if (!heads.length) return;
  const line = topEdge() + READ;
  // The last heading above the reading line; none before the first section, and the last one at the very bottom
  let id = "";
  for (const h of heads) if (h.getBoundingClientRect().top <= line) id = h.id;
  if (scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2) id = heads[heads.length - 1].id;
  if (chosen && heads.some((h) => h.id === chosen)) id = chosen;
  // The question or version being read: the last one above the line that sits under the section being read
  let owner = "";
  for (const h of subHeads) {
    if (h.getBoundingClientRect().top > line) continue;
    const a = subLinks.find((x) => hashOf(x) === h.id);
    if (a?.closest("ol > li")?.querySelector(":scope > a")?.hash.slice(1) === id) owner = h.id;
  }
  // The docked bar names the section; the resting fold keeps its count
  if (label) {
    const at = fold.classList.contains("docked") ? heads.findIndex((h) => h.id === id) : -1;
    const title = at < 0 ? "" : heads[at].textContent.trim();
    const name = at < 0 ? count() : NUMBER.test(title) ? title : `${at + 1} of ${heads.length} · ${title}`;
    if (label.textContent !== name) label.textContent = name;
  }
  if (id === current && owner === currentSub) return;
  currentSub = owner;
  markSub(id, owner);
  if (id === current) return;
  current = id;
  for (const a of links) {
    const on = hashOf(a) === id;
    a.classList.toggle("is-current", on);
    if (on) a.setAttribute("aria-current", "location");
    else a.removeAttribute("aria-current");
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
  fold.style.setProperty("--from-left", `${r.left}px`);
  fold.style.setProperty("--from-right", `${innerWidth - r.right}px`);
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

// Has the parts measured again after a change that scrolls nothing: the bar docking, a heading's new name, a choice
const redraw = () => dispatchEvent(new Event("resize"));

// Docks or undocks as the fold's place crosses the top bar's foot
function place() {
  if (!fold) return;
  const shown = getComputedStyle(fold).display !== "none";
  const edge = bar?.getBoundingClientRect().bottom ?? 0;
  // While the fold is docked, its place in the page is the spacer's
  const top = (spacer.isConnected ? spacer : fold).getBoundingClientRect().top;
  if (!docked) {
    if (shown && top <= edge) { docked = true; dock(); redraw(); }
  } else if (shown && top <= edge) {
    // The sizes can change while it is held (the preferences panel), and its place in the page changes with them
    if (!fold.open) spacer.style.height = `${fold.offsetHeight}px`;
  } else {
    docked = false;
    undock();
    redraw();
  }
}

// ---- How far each section is read: the side list's line fills part by part over the rings, and the docked bar carries
// the same parts as one thin line along its foot (shared/page-index.js) ----
function showProgress() {
  const mini = rings();
  side?.append(mini.el);
  let line = null;
  // The line has as many parts as the page has sections, which its writer can change
  const parted = () => {
    if (!fold || line?.el.childElementCount === heads.length) return line;
    line?.el.remove();
    line = segments(heads.length, "kc-toc-line");
    fold.querySelector("summary").append(line.el);
    return line;
  };
  trackSections(heads, ({ parts, current: at, done }) => {
    // One just chosen is where the reader is, wherever the end of the page let it land
    const on = chosen ? heads.findIndex((h) => h.id === chosen) : -1;
    const read = on < 0 || on === at ? parts : parts.map((p, i) => (i < on ? 1 : i > on || p === 1 ? 0 : p));
    [...(side?.querySelectorAll(":scope > ol > li") ?? [])].forEach((li, i) => li.style.setProperty("--p", (read[i] ?? 0).toFixed(3)));
    mini.light(done, at >= 0);
    parted()?.fill(read);
  }, { end: document.querySelector(".kc-text") ?? heads.at(-1), top: () => { fresh(); return topEdge(); }, line: (edge) => edge + READ });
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
  document.addEventListener("kc:content", () => { update(); redraw(); });
  // Choosing a section closes the list, docked or still in the page, before the browser measures the jump: left open, it docked
  // over the title it had just landed on
  fold?.addEventListener("click", (e) => { if (e.target.closest("a")) fold.open = false; });
  for (const nav of [side, fold]) nav?.addEventListener("click", (e) => {
    const a = e.target.closest("a[href^='#']");
    if (!a) return;
    chosen = links.includes(a) ? hashOf(a) : "";
    redraw();
  });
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
