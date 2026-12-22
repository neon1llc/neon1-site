// src/app/public/js/sheet.js - A document's printed pages on the screen. The sheet (.kc-sheet, from
// scripts/doc-page.mjs, styled by knowledge/sheet.css) is one column at the printed width; this cuts it into Letter
// pages the way the PDF printer does (scripts/doc-page.mjs paginate, docs/design/documents.md "Pagination"), draws
// each page with its running footer, and scales the whole to fit the screen. Printing the sheet prints exactly these
// pages, one per sheet of paper, so what's saved as a PDF is what's on the screen.
//
// On a phone a Letter page would be too small to read or write on, so there the same document flows at the screen's
// width and is cut into pages when it's printed (css/fill.css .kc-flow).
//
// Pages fall between blocks, never through one: a block that would cross the foot of a page moves to the next, and a
// heading or an introducing sentence moves with the block after it. How a block moves is the caller's: js/fill.js
// moves the editor's blocks through its decorations, everything else gets a class and a CSS variable here.

const IN = 96;
export const PAGE = { w: 8.5 * IN, h: 11 * IN, top: 0.65 * IN, side: 0.75 * IN, bottom: 0.85 * IN };
const BODY = PAGE.h - PAGE.top - PAGE.bottom;
const GAP = 24;

// What never splits when it fits on a page; anything taller is cut between its own parts
const WHOLE = ".letterhead, .facts, .short, .signoff, .fields, .sign-blocks, aside.callout, figure, .steps > li, .bars, blockquote, pre, tr, li, h1, h2, h3, h4, p, dl, hr, img, svg, ul:has(> li.task)";
// A heading, or a sentence that introduces a list, table, or fields, goes to the next page with what follows it
const leads = (el) => /^H[1-4]$/.test(el.tagName) || el.matches("p.sign-party, p:has(+ ul, + ol, + table, + .fields), :is(p, .fields):has(+ .signoff, + .sign-blocks), .callout-title, .f-label");

// (An editor table's column widths, colgroup, measure as tall as the table, so they are no block of their own)
function units(root, out = []) {
  for (const el of root.children) {
    if (el.matches(".sheet-pages, .ProseMirror-gapcursor, .ProseMirror-trailingBreak, colgroup, script, style, template") || !el.getClientRects().length) continue;
    if (el.matches(WHOLE) && el.offsetHeight <= BODY * 0.85) out.push(el);
    else if (el.children.length) units(el, out);
    else out.push(el);
  }
  return out;
}

// Each block's top and height within the sheet, without the scaling
const topIn = (el, sheet) => {
  let y = 0;
  for (let n = el; n && n !== sheet; n = n.offsetParent) y += n.offsetTop;
  return y;
};

// The pushes in place now, read from the page itself, since the editor redraws its blocks
const current = (sheet) => new Map([...sheet.querySelectorAll(".kc-push")].map((el) => [el, parseFloat(el.style.getPropertyValue("--push")) || 0]));

// The pushes that keep every block off a page boundary: [[element, px], ...]
function plan(sheet, gap, now, skip = new Set()) {
  const pitch = PAGE.h + gap;
  const list = units(sheet);
  const pushes = new Map();
  const sections = [];
  // Where each block would sit with no pushes at all: its place now, less the pushes at or before it
  // (a push is a transparent top border, so it moves the block's content and everything after, not its own top)
  let applied = 0;
  const natural = list.map((el) => {
    const own = now.get(el) ?? 0;
    const u = { el, top: topIn(el, sheet) - applied, h: el.offsetHeight - own };
    applied += own;
    return u;
  });
  let shift = 0;
  for (let i = 0; i < natural.length; i++) {
    const u = natural[i];
    const y = u.top + shift;
    const page = Math.floor(y / pitch);
    const end = page * pitch + PAGE.h - PAGE.bottom;
    const atTop = y <= page * pitch + PAGE.top + 1;
    // A section (a heading and what follows, to the next heading of its rank) that fits on a page starts a new one
    // rather than split, when that leaves at most a third of a page empty: an acceptance stays with its signatures
    if (/^H[23]$/.test(u.el.tagName) && !atTop) {
      const next = natural.findIndex((n, k) => k > i && /^H[23]$/.test(n.el.tagName) && n.el.tagName <= u.el.tagName);
      const last = natural[(next < 0 ? natural.length : next) - 1];
      const size = last.top + last.h - u.top;
      if (!skip.has(u.el) && y + size > end + 0.5 && size <= BODY && end - y <= BODY / (u.el.tagName === "H2" ? 3 : 4)) {
        const push = (page + 1) * pitch + PAGE.top - y;
        pushes.set(u.el, push);
        sections.push(u.el);
        shift += push;
        continue;
      }
    }
    if (y + u.h <= end + 0.5 || u.h > BODY || atTop) continue;
    // Move the leading heading or sentence too, when it sits on the same page just above
    let first = i;
    while (first > 0 && leads(natural[first - 1].el) && !pushes.has(natural[first - 1].el) && Math.floor((natural[first - 1].top + shift) / pitch) === page && natural[first - 1].top + shift > page * pitch + PAGE.top + 1) first--;
    const from = natural[first].top + shift;
    const push = (page + 1) * pitch + PAGE.top - from;
    pushes.set(natural[first].el, push);
    shift += push;
  }
  const bottom = natural.length ? natural.at(-1).top + natural.at(-1).h + shift : 0;
  const pages = Math.max(1, Math.ceil((bottom + PAGE.bottom) / pitch));
  return { pushes, pages, sections, last: (bottom - (pages - 1) * pitch - PAGE.top) / BODY };
}

// The same last-page guard as the printer (scripts/doc-page.mjs paginate): a last page under a quarter full undoes
// the newest section moves while undoing one saves a page
function guarded(sheet, gap, now) {
  const skip = new Set();
  let best = plan(sheet, gap, now, skip);
  while (best.last < 0.25 && best.sections.length) {
    skip.add(best.sections.at(-1));
    const next = plan(sheet, gap, now, skip);
    if (next.pages >= best.pages) break;
    best = next;
  }
  // Undoing one move at a time can miss a page that only undoing every section move saves, as when two sections each
  // moved a third of a page; a page saved beats a section kept whole, so the printer makes the same try
  if (best.sections.length) {
    const all = new Set(skip);
    let flat = best;
    for (let k = 0; k < 12 && flat.sections.length; k++) {
      flat.sections.forEach((el) => all.add(el));
      flat = plan(sheet, gap, now, all);
    }
    if (flat.pages < best.pages) best = flat;
  }
  return best;
}

// The pages behind the text: a white Letter page each, with the running footer on its foot
function drawPages(sheet, count, gap) {
  let layer = sheet.querySelector(":scope > .sheet-pages");
  if (!layer) {
    layer = document.createElement("div");
    layer.className = "sheet-pages";
    layer.setAttribute("aria-hidden", "true");
    sheet.prepend(layer);
  }
  const { footKind, footDoc, footEdition, initials } = sheet.dataset;
  while (layer.children.length > count) layer.lastChild.remove();
  while (layer.children.length < count) {
    const page = document.createElement("div");
    page.className = "sheet-page";
    page.innerHTML = `<div class="sheet-foot"><span class="sheet-foot-doc"><span></span><span></span></span><b class="sheet-foot-slogan">1 is glad to be of service.</b><span class="sheet-foot-n"><span></span><span></span></span></div>`;
    const [what, doc] = page.querySelectorAll(".sheet-foot-doc > span");
    if (footKind) what.textContent = footKind; else what.remove();
    doc.textContent = footDoc ?? "";
    page.querySelector(".sheet-foot-n > span").textContent = footEdition ?? "";
    if (initials) {
      page.querySelector(".sheet-foot-doc").insertAdjacentHTML("beforeend", `<span class="sheet-foot-initials"><b>Initials</b> <span></span> <em></em> neon1 <em></em></span>`);
      page.querySelector(".sheet-foot-initials span").textContent = initials;
    }
    layer.append(page);
  }
  // Every page says which of how many it is, so each page's number is rewritten whenever the count changes
  [...layer.children].forEach((p, k) => { p.querySelector(".sheet-foot-n > span:last-child").textContent = `${k + 1} / ${count}`; });
  [...layer.children].forEach((p, k) => { p.style.top = `${k * (PAGE.h + gap)}px`; });
  sheet.style.height = `${count * (PAGE.h + gap) - gap}px`;
}

// The default move: a class and --push on each pushed element, which knowledge/sheet.css turns into space above it
const moveByClass = (sheet) => (pushes) => {
  for (const el of sheet.querySelectorAll(".kc-push")) if (!pushes.has(el)) { el.classList.remove("kc-push"); el.style.removeProperty("--push"); }
  for (const [el, px] of pushes) { el.classList.add("kc-push"); el.style.setProperty("--push", `${px}px`); }
};

// The narrowest frame that shows pages: under it their smallest text would be drawn at under 6px
const PAGES_FROM = 600;

// Lays a sheet out as pages. move(pushes) applies the pushes (a Map of element to px) and returns nothing
export function paginate(sheet, { move, gap = sheet.closest(".kc-printing") ? 0 : GAP } = {}) {
  const apply = move ?? moveByClass(sheet);
  const flow = !sheet.closest(".kc-printing") && sheet.parentElement.clientWidth < PAGES_FROM;
  sheet.parentElement.classList.toggle("kc-flow", flow);
  if (flow) {
    if (current(sheet).size) apply(new Map());
    sheet.querySelector(":scope > .sheet-pages")?.remove();
    sheet.style.removeProperty("height");
    sheet.classList.remove("snug");
    return;
  }
  // Set the document a little snugger (print.css body.snug, here .kc-sheet.snug) and keep that only when it saves a
  // page, as the printer does. The printer also tries it when its real page count beats its estimate, which happens
  // here whenever pages break between blocks rather than through them, so this tries it on any document of 2 pages up
  sheet.classList.remove("snug");
  const loose = guarded(sheet, gap, current(sheet));
  if (loose.pages >= 2) {
    sheet.classList.add("snug");
    if (guarded(sheet, gap, current(sheet)).pages >= loose.pages) sheet.classList.remove("snug");
  }
  // A second pass checks the first: a moved block's margins can fold differently, so it measures what was done
  for (let pass = 0; pass < 3; pass++) {
    const now = current(sheet);
    const { pushes, pages } = guarded(sheet, gap, now);
    const same = pushes.size === now.size && [...pushes].every(([el, px]) => Math.abs((now.get(el) ?? -1) - px) < 0.5);
    drawPages(sheet, pages, gap);
    if (same) return;
    apply(pushes);
  }
}

// Fits the sheet to its frame's width, never larger than print size; pinching zooms the page as usual
export function fit(sheet) {
  const wrap = sheet.parentElement;
  if (wrap.classList.contains("kc-flow")) {
    sheet.style.setProperty("--fit", "1");
    wrap.style.removeProperty("height");
    return;
  }
  const scale = Math.min(1, wrap.clientWidth / PAGE.w);
  sheet.style.setProperty("--fit", String(scale));
  wrap.style.height = `${sheet.offsetHeight * scale}px`;
}
