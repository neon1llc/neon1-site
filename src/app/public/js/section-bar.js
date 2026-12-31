// src/app/public/js/section-bar.js - The section bar ("On this page"), one for every page with sections: the Knowledge Center's index, its
// documents, the blog, and its posts (scripts/page-shell.mjs writes it, css/knowledge.css draws it). It rests in the page as an inset
// box, and once it reaches the site's bar it holds there and eases out edge to edge, naming the section being read, with its group
// where the page has groups ("3 of 9 · FOR YOU / Templates and forms"). Its foot carries how far each section is read. The list
// marks the section being read and reaches every heading, the nested ones too. Without JavaScript it is a fold of plain links.

import { segments, trackSections } from "/shared/page-index.js";
import { fold as easeFold } from "/shared/ui/changes.js";

const nav = document.querySelector(".sec-bar");
const fold = nav?.querySelector("details");
const siteBar = document.querySelector(".n1-bar");

if (fold) {
  const inner = nav.querySelector(".sec-bar-in"), list = fold.querySelector(":scope > ol, :scope > ul");
  const label = fold.querySelector("summary span");
  const hashOf = (a) => decodeURIComponent(a.hash.slice(1));
  // Where a section's name is drawn: a heading is its own, and a block of the page (a group, a shelf, a month) has one inside
  const titleOf = (el) => (/^H\d$/.test(el.tagName) ? el : el.querySelector(".kc-group-head, h2, h3") ?? el);

  // ---- The rows: sections, the groups over them, and the entries nested under a section ----
  // A page with groups nests each group's sections under its name (scripts/page-shell.mjs)
  const ROWS = ":scope > li:not(.sec-group) > a[href^='#'], :scope > .sec-group > ul > li > a[href^='#']";
  let links = [...list.querySelectorAll(ROWS)];
  const subLinks = [...list.querySelectorAll(".sec-sub a[href^='#']")];
  const ids = [...new Set(links.map(hashOf))], subIds = [...new Set(subLinks.map(hashOf))];
  // The sections on the page now, in order, as { id, el, title }, and the nested headings
  const heads = [], subHeads = [], titles = [];
  const rows = new Map(links.map((a) => [hashOf(a), a.parentElement]));
  // Sections that carry their own number show it in the list's number column, in place of the count of the sections
  const NUMBER = /^(\d+)\.\s+/;
  // A form or template written on the page (js/fill.js) redraws its text, headings included, so there the list is made
  // from the headings the page has now: one its writer added, renamed, moved, or took out is so here too
  const follow = (written) => {
    const now = [...written.querySelectorAll("h2[id]")].filter((h) => h.textContent.trim());
    heads.splice(0, Infinity, ...now.map((h) => ({ id: h.id, el: h, title: h })));
    const numbered = now.some((h) => NUMBER.test(h.textContent.trim()));
    const want = now.map((h) => {
      let li = rows.get(h.id);
      if (!li) {
        li = document.createElement("li");
        const a = document.createElement("a");
        a.href = `#${encodeURIComponent(h.id)}`;
        li.append(a);
        rows.set(h.id, li);
      }
      const whole = h.textContent.trim(), a = li.firstElementChild;
      const name = whole.replace(NUMBER, "");
      if (numbered) a.dataset.n = NUMBER.exec(whole)?.[1] ?? "";
      else delete a.dataset.n;
      if (a.textContent.trim() !== name) a.textContent = name;
      return li;
    });
    if (want.length !== list.children.length || want.some((li, i) => list.children[i] !== li)) list.replaceChildren(...want);
    links = [...list.querySelectorAll(":scope > li > a")];
  };
  const find = () => {
    const written = document.querySelector(".kc-editing");
    if (written) follow(written);
    else {
      const at = (id) => { const el = document.getElementById(id); return el && { id, el, title: titleOf(el) }; };
      heads.splice(0, Infinity, ...ids.map(at).filter(Boolean));
      subHeads.splice(0, Infinity, ...subIds.map((id) => document.getElementById(id)).filter(Boolean));
      for (const a of [...links, ...subLinks]) a.parentElement.hidden = !document.getElementById(hashOf(a));
    }
    titles.splice(0, Infinity, ...heads.map((h) => h.title));
  };
  find();
  document.addEventListener("kc:content", find);
  // The editor can redraw a heading at any time, and one that has left the page measures as if at its top
  const fresh = () => { if (heads.some((h) => !h.el.isConnected) || subHeads.some((h) => !h.isConnected)) find(); };
  const shipped = label?.textContent ?? "", shippedCount = heads.length;
  const count = () => (heads.length === shippedCount ? shipped : `${heads.length} section${heads.length === 1 ? "" : "s"}`);
  // A section's group is the one it is listed under
  const groupOf = (a) => a.closest(".sec-group")?.firstElementChild.firstChild?.textContent.trim() ?? "";
  const nameOf = (a) => [...a.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
  // The group before the section's name; a phone, with no room for both, keeps the section (css/knowledge.css)
  const groupMark = (g) => { const i = document.createElement("i"); i.append(Object.assign(document.createElement("b"), { textContent: g }), " / "); return i; };

  // ---- Held under the site's bar ----
  const stickTop = () => parseFloat(getComputedStyle(nav).top) || 0;
  let stuck = false;
  // Stuck once it has reached its place under the site's bar. The bar then runs edge to edge: how far that is from its resting
  // box depends on where the page put it, so it is measured
  const place = () => {
    const r = inner.getBoundingClientRect(), wide = document.documentElement.clientWidth;
    nav.style.setProperty("--sec-l", `${Math.max(0, r.left).toFixed(1)}px`);
    nav.style.setProperty("--sec-r", `${Math.max(0, wide - r.right).toFixed(1)}px`);
    const now = getComputedStyle(nav).position === "sticky" && nav.getBoundingClientRect().top <= stickTop() + 1 && scrollY > 0;
    if (now === stuck) return false;
    stuck = now;
    nav.classList.toggle("is-stuck", now);
    return true;
  };
  // The bottom edge everything is measured from: the site's bar, plus this one once it holds under it, or a form's toolbar where
  // that is held under both (js/fill.js)
  const topEdge = () => {
    const edge = (siteBar?.getBoundingClientRect().bottom ?? 0) + (stuck ? nav.offsetHeight : 0), tools = document.querySelector(".kc-dock");
    if (tools && getComputedStyle(tools).position === "sticky") { const r = tools.getBoundingClientRect(); if (r.top <= edge + 1 && r.bottom > edge) return r.bottom; }
    return edge;
  };

  // ---- Which section is being read ----
  // How far under what is fixed at the top a title counts as reached: about one heading, so the section named is the
  // one whose title is there, however short the one before it
  const READ = 56;
  let current = null, currentSub = "";
  // The section last chosen from the list. The end of a page can stop one short of the top, so it counts as the one being
  // read until the reader moves the page
  let chosen = "";
  for (const type of ["wheel", "touchmove", "keydown", "pointerdown"]) addEventListener(type, () => { chosen = ""; }, { passive: true });
  const shown = (el) => el.getClientRects().length > 0;
  const set = (a, on) => { if (on) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current"); };
  // Marks the section under the reading line in the list and names it on the bar
  function mark() {
    fresh();
    if (!heads.length) return;
    const line = topEdge() + READ;
    // The last title above the reading line; none before the first section, and the last one at the very bottom
    const seen = heads.filter((h) => shown(h.title));
    let id = "";
    for (const h of seen) if (h.title.getBoundingClientRect().top <= line) id = h.id;
    if (seen.length && scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2) id = seen.at(-1).id;
    if (chosen && seen.some((h) => h.id === chosen)) id = chosen;
    // The question or version being read: the last one above the line that sits under the section being read
    let owner = "";
    for (const h of subHeads) {
      if (h.getBoundingClientRect().top > line) continue;
      const a = subLinks.find((x) => hashOf(x) === h.id);
      if (a && hashOf(a.closest(".sec-sub").parentElement.firstElementChild) === id) owner = h.id;
    }
    // Held under the site's bar, it names the section; resting in the page, it keeps its count
    if (label) {
      const at = stuck ? heads.findIndex((h) => h.id === id) : -1;
      if (at < 0) { if (label.textContent !== count()) label.textContent = count(); }
      else {
        const a = links.find((x) => hashOf(x) === id), title = heads[at].title.textContent.trim();
        const g = a ? groupOf(a) : "", name = a ? nameOf(a) : title;
        const text = NUMBER.test(title) ? title : `${at + 1} of ${heads.length} · ${g ? `${g} / ` : ""}${name}`;
        if (label.textContent !== text) label.replaceChildren(...(NUMBER.test(title) ? [title] : [`${at + 1} of ${heads.length} · `, ...(g ? [groupMark(g)] : []), name]));
      }
    }
    if (id === current && owner === currentSub) return;
    currentSub = owner;
    // The list of the section being read is open, with the question in it marked
    for (const a of links) a.parentElement.classList.toggle("is-open", hashOf(a) === id);
    for (const a of subLinks) set(a, hashOf(a) === owner);
    if (id === current) return;
    current = id;
    for (const a of links) set(a, hashOf(a) === id);
    // Keep the marked row in sight inside an open list taller than its box
    const active = links.find((a) => a.hasAttribute("aria-current"));
    if (active && fold.open && list.scrollHeight > list.clientHeight) {
      const r = active.getBoundingClientRect(), l = list.getBoundingClientRect();
      if (r.top < l.top || r.bottom > l.bottom) list.scrollTop += r.top - l.top - l.height / 2;
    }
  }

  // ---- How far each section is read: one thin line along the bar's foot, a part per section (shared/page-index.js) ----
  let line = null;
  // The line has as many parts as the page has sections, which its writer can change
  const parted = () => {
    if (line?.el.childElementCount === heads.length) return line;
    line?.el.remove();
    line = segments(heads.length, "sec-line");
    line.el.dataset.motionOk = "follows the page's scroll"; // a live reading, not a change of state
    fold.querySelector("summary").append(line.el);
    return line;
  };
  // Has the parts measured again after a change that scrolls nothing: the bar taking hold, a heading's new name, a choice
  const redraw = () => dispatchEvent(new Event("resize"));

  // ---- Wiring ----
  let queued = false;
  // At most one place-and-mark per frame, however many scroll and resize events arrive
  const update = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; const moved = place(); mark(); if (moved) redraw(); });
  };
  if (heads.length > 2) trackSections(titles, ({ parts, current: at }) => {
    // One just chosen is where the reader is, wherever the end of the page let it land
    const on = chosen ? heads.findIndex((h) => h.id === chosen) : -1;
    parted().fill(on < 0 || on === at ? parts : parts.map((p, i) => (i < on ? 1 : i > on || p === 1 ? 0 : p)));
  }, { end: document.querySelector(".kc-text") ?? document.querySelector(".kc-body") ?? titles.at(-1), top: () => { fresh(); return topEdge(); }, line: (edge) => edge + READ });
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
  if (document.fonts) document.fonts.ready.then(update);
  // The page settling (fonts, or a form's sheet turning into its editor) moves the titles without a scroll
  if (window.ResizeObserver) new ResizeObserver(update).observe(nav.parentElement);
  document.addEventListener("kc:content", () => { update(); redraw(); });

  // Choosing a row closes the list. The jump is the browser's own, so the address, Back, and the spot kept for each (js/scroll-memory.js)
  // work as for any link; the section's scroll margin lands its title under the bars (css/knowledge.css)
  list.addEventListener("click", (e) => {
    const a = e.target.closest("a[href^='#']");
    if (!a) return;
    easeFold(fold, false);
    // A group (a year, a part of the Knowledge Center) counts as its first section, so the bar names where the reader went
    const first = a.hasAttribute("data-group") ? a.closest(".sec-group")?.querySelector(":scope > ul a[href^='#']") : a;
    chosen = links.includes(first) ? hashOf(first) : "";
    redraw();
  });
  // Outside a press, or Escape, shuts the list (the theme switch is the exception, so the list stays open as the page changes theme)
  document.addEventListener("click", (e) => { if (fold.open && !nav.contains(e.target) && !e.target.closest(".theme-sw")) easeFold(fold, false); });
  // Focus leaving the bar (Tab past the last row) shuts it, so it never stays open over the page behind
  nav.addEventListener("focusout", (e) => { if (fold.open && e.relatedTarget && !nav.contains(e.relatedTarget)) easeFold(fold, false); });
  // A list taller than its box is cut through the middle of a row, never between two, so it plainly goes on
  const cut = () => {
    list.style.maxHeight = "";
    if (!fold.open || list.scrollHeight <= list.clientHeight + 1) return;
    const box = list.getBoundingClientRect(), last = [...list.querySelectorAll("a[href^='#']")].filter(shown).map((x) => x.getBoundingClientRect()).filter((r) => r.top - box.top + r.height / 2 <= list.clientHeight).at(-1);
    if (last) list.style.maxHeight = `${Math.round(last.top - box.top + list.scrollTop + last.height * 0.55)}px`;
  };
  fold.addEventListener("toggle", cut);
  addEventListener("resize", cut);
  // The arrow keys walk the open list from the bar or from any row, and Home and End reach its ends
  const STEP = { ArrowDown: 1, ArrowUp: -1, Home: 0, End: 0 };
  addEventListener("keydown", (e) => {
    if (!fold.open) return;
    if (e.key === "Escape") { easeFold(fold, false); fold.querySelector("summary").focus(); return; }
    if (!(e.key in STEP) || !nav.contains(document.activeElement) || e.altKey || e.ctrlKey || e.metaKey) return;
    const rows = [...fold.querySelectorAll("a[href^='#']")].filter(shown), at = rows.indexOf(document.activeElement);
    const to = e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : Math.min(rows.length - 1, Math.max(0, at + STEP[e.key]));
    e.preventDefault();
    rows[to]?.focus();
  });
  place();
  mark();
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
