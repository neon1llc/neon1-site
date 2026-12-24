// src/app/public/js/sheet.js - A document's printed pages on the screen. The sheet (.kc-sheet, from
// scripts/doc-page.mjs, styled by knowledge/sheet.css) is one column at the printed width; this cuts it into Letter
// pages, draws each page with its running footer, and scales the whole to fit the screen. Printing the sheet prints
// exactly these pages, one per sheet of paper, so what's saved as a PDF is what's on the screen. The blank PDFs of
// forms and templates are cut by the same function (breaks, run by scripts/knowledge-pdf.mjs), so a page breaks in the
// same place written on, downloaded, and printed blank (docs/design/documents.md "Pagination").
//
// A phone shows the same pages, fitted to its width, and brings them to print size to write on (js/fill.js). A reader
// who would rather have the document as one column of large text can switch to it (css/fill.css .kc-flow); it is
// still cut into the same pages when it's printed.
//
// Pages fall between blocks, never through one: a block that would cross the foot of a page moves to the next, and a
// heading or an introducing sentence moves with the block after it. A table that runs on repeats its column names. How
// a block moves is the caller's: js/fill.js moves the editor's blocks through its decorations, everything else gets a
// class and a CSS variable here.

const IN = 96;
export const PAGE = { w: 8.5 * IN, h: 11 * IN, top: 0.65 * IN, side: 0.75 * IN, bottom: 0.85 * IN };
const BODY = PAGE.h - PAGE.top - PAGE.bottom;
const GAP = 24;

// What never splits when it fits on a page; anything taller is cut between its own parts
const WHOLE = ".letterhead, .facts, .short, .signoff, .fields, .sign-blocks, aside.callout, figure, .steps > li, .bars, blockquote, pre, tr, li, h1, h2, h3, h4, p, dl, hr, img, svg, ul:has(> li.task)";
// A heading, or a sentence that introduces a list, table, or fields, goes to the next page with what follows it
const leads = (el) => /^H[1-4]$/.test(el.tagName) || el.matches("p.sign-party, p:has(+ ul, + ol, + table, + .fields), :is(p, .fields):has(+ .signoff, + .sign-blocks), .callout-title, .f-label, tr:has(> th):not(:has(> td))");
// A table's row of column names, or null
const headRow = (tr) => { const first = tr.closest("table").rows[0]; return first !== tr && [...first.cells].every((c) => c.tagName === "TH") ? first : null; };

// The space above a block that starts a new page
const pushOf = (el) => (el.classList.contains("kc-push") ? parseFloat(el.style.getPropertyValue("--push")) || 0 : 0);

// (An editor table's column widths, colgroup, measure as tall as the table, so they are no block of their own)
function units(root, out = []) {
  for (const el of root.children) {
    if (el.matches(".sheet-pages, .ProseMirror-gapcursor, .ProseMirror-trailingBreak, colgroup, script, style, template") || !el.getClientRects().length) continue;
    // (less its own push, or a short block pushed far would count as tall and be cut up)
    if (el.matches(WHOLE) && el.offsetHeight - pushOf(el) <= BODY * 0.85) out.push(el);
    else if (el.children.length) units(el, out);
    else out.push(el);
  }
  return out;
}

// Every block with its place as it would be with no pushes at all: its place now, less the pushes at or before it (a push
// is a transparent top border, so it moves the block's content and everything after, not its own top). Read once from
// the page, since each read after a change makes the browser lay the page out again; everything after is sums
function measure(sheet) {
  const box = sheet.getBoundingClientRect(), scale = box.width / sheet.offsetWidth || 1;
  let applied = 0;
  return units(sheet).map((el) => {
    const own = pushOf(el);
    const r = el.getBoundingClientRect(), row = el.tagName === "TR" ? headRow(el) : null;
    const u = { el, top: (r.top - box.top) / scale - applied, h: r.height / scale - own, head: row ? row.getBoundingClientRect().height / scale - pushOf(row) : 0, rank: /^H[23]$/.test(el.tagName) ? el.tagName : "", leads: leads(el) };
    applied += own;
    return u;
  });
}

// The pushes in place now, read from the page itself, since the editor redraws its blocks
const current = (sheet) => new Map([...sheet.querySelectorAll(".kc-push")].map((el) => [el, pushOf(el)]));

// The pushes that keep every block off a page boundary: a Map of element to { px, head, page }, head being the
// room for the column names repeated above a row and page the page it starts
function plan(natural, gap, skip = new Set()) {
  const pitch = PAGE.h + gap;
  const pushes = new Map();
  const sections = [];
  let shift = 0;
  for (let i = 0; i < natural.length; i++) {
    const u = natural[i];
    const y = u.top + shift;
    const page = Math.floor(y / pitch);
    const end = page * pitch + PAGE.h - PAGE.bottom;
    const atTop = y <= page * pitch + PAGE.top + u.head + 1;
    // A section (a heading and what follows, to the next heading of its rank) that fits on a page starts a new one
    // rather than split, when that leaves at most a third of a page empty: an acceptance stays with its signatures
    if (u.rank && !atTop) {
      const next = natural.findIndex((n, k) => k > i && n.rank && n.rank <= u.rank);
      const last = natural[(next < 0 ? natural.length : next) - 1];
      const size = last.top + last.h - u.top;
      if (!skip.has(u.el) && y + size > end + 0.5 && size <= BODY && end - y <= BODY / (u.rank === "H2" ? 3 : 4)) {
        const px = (page + 1) * pitch + PAGE.top - y;
        pushes.set(u.el, { px, head: 0, page: page + 1 });
        sections.push(u.el);
        shift += px;
        continue;
      }
    }
    if (y + u.h <= end + 0.5 || u.h > BODY || atTop) continue;
    // Move the leading heading or sentence too, when it sits on the same page just above
    let first = i;
    while (first > 0 && natural[first - 1].leads && !pushes.has(natural[first - 1].el) && Math.floor((natural[first - 1].top + shift) / pitch) === page && natural[first - 1].top + shift > page * pitch + PAGE.top + 1) first--;
    const { el, top, head } = natural[first];
    const px = (page + 1) * pitch + PAGE.top + head - (top + shift);
    pushes.set(el, { px, head, page: page + 1 });
    shift += px;
  }
  const bottom = natural.length ? natural.at(-1).top + natural.at(-1).h + shift : 0;
  const pages = Math.max(1, Math.ceil((bottom + PAGE.bottom) / pitch));
  return { pushes, pages, sections, last: (bottom - (pages - 1) * pitch - PAGE.top) / BODY };
}

// The last-page guard the other PDFs have too (scripts/doc-page.mjs paginate): a last page under a quarter full undoes
// the newest section moves while undoing one saves a page
function guarded(sheet, gap) {
  const natural = measure(sheet);
  const skip = new Set();
  let best = plan(natural, gap, skip);
  while (best.last < 0.25 && best.sections.length) {
    skip.add(best.sections.at(-1));
    const next = plan(natural, gap, skip);
    if (next.pages >= best.pages) break;
    best = next;
  }
  // Undoing one move at a time can miss a page that only undoing every section move saves, as when two sections each
  // moved a third of a page; a page saved beats a section kept whole
  if (best.sections.length) {
    const all = new Set(skip);
    let flat = best;
    for (let k = 0; k < 12 && flat.sections.length; k++) {
      flat.sections.forEach((el) => all.add(el));
      flat = plan(natural, gap, all);
    }
    if (flat.pages < best.pages) best = flat;
  }
  return best;
}

// Sets the document a little snugger (print.css body.snug, here .kc-sheet.snug) and keeps that only when it saves a
// page: tried on any document of 2 pages up
function snugged(sheet, gap) {
  sheet.classList.remove("snug");
  const loose = guarded(sheet, gap);
  if (loose.pages < 2) return loose;
  sheet.classList.add("snug");
  const snug = guarded(sheet, gap);
  if (snug.pages < loose.pages) return snug;
  sheet.classList.remove("snug");
  return loose;
}

// Where a sheet laid out at the printed size breaks: the blocks that start each new page (scripts/knowledge-pdf.mjs)
export const breaks = (sheet) => [...snugged(sheet, 0).pushes.keys()];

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
  // Every page says which of how many it is. Written only when it changes, so typing redraws nothing here
  const set = (el, prop, value) => { if (el[prop] !== value) el[prop] = value; };
  [...layer.children].forEach((p, k) => {
    set(p.querySelector(".sheet-foot-n > span:last-child"), "textContent", `${k + 1} / ${count}`);
    set(p.style, "top", `${k * (PAGE.h + gap)}px`);
  });
  set(sheet.style, "height", `${count * (PAGE.h + gap) - gap}px`);
}

// A table that runs onto a page has its column names again above its first row there, as the printer repeats them
function drawHeads(sheet, pushes) {
  const pages = [...sheet.querySelectorAll(":scope > .sheet-pages > .sheet-page")];
  const want = new Map();
  for (const [el, { head, page }] of pushes) if (head && pages[page]) want.set(pages[page], headRow(el));
  for (const page of pages) {
    const row = want.get(page), old = page.querySelector(".sheet-head");
    if (!row) { old?.remove(); continue; }
    const box = sheet.getBoundingClientRect(), k = box.width / sheet.offsetWidth || 1, r = row.getBoundingClientRect();
    const copy = document.createElement("div");
    copy.className = "sheet-head doc";
    copy.style.left = `${((r.left - box.left) / k).toFixed(2)}px`;
    copy.style.width = `${(r.width / k).toFixed(2)}px`;
    const table = document.createElement("table"), tr = table.insertRow();
    for (const c of row.cells) {
      const th = document.createElement("th");
      th.className = c.className;
      th.textContent = c.textContent;
      th.style.width = `${(c.getBoundingClientRect().width / k).toFixed(2)}px`;
      tr.append(th);
    }
    copy.append(table);
    if (old?.outerHTML === copy.outerHTML) continue;
    old?.remove();
    page.append(copy);
  }
}

// The default move: a class and --push on each pushed element, which css/fill.css turns into space above it
const moveByClass = (sheet) => (pushes) => {
  for (const el of sheet.querySelectorAll(".kc-push")) if (!pushes.has(el)) { el.classList.remove("kc-push"); el.style.removeProperty("--push"); el.style.removeProperty("--head"); }
  for (const [el, { px, head }] of pushes) { el.classList.add("kc-push"); el.style.setProperty("--push", `${px}px`); el.style.setProperty("--head", `${head}px`); }
};

// A frame narrower than this is a phone's: its pages are too small to write on as they are
export const PHONE = 600;

// Lays a sheet out as pages, and says whether anything moved. move(pushes) applies the pushes (a Map of element to
// { px, head }) and returns nothing. flow shows one column of large text instead of pages. quick keeps the snug setting as it is, for the frames while
// someone types: trying both settings lays the whole document out twice more
export function paginate(sheet, { move, flow = false, quick = false, gap = sheet.closest(".kc-printing") ? 0 : GAP } = {}) {
  const apply = move ?? moveByClass(sheet);
  sheet.parentElement.classList.toggle("kc-flow", flow);
  if (flow) {
    if (current(sheet).size) apply(new Map());
    sheet.querySelector(":scope > .sheet-pages")?.remove();
    sheet.style.removeProperty("height");
    sheet.classList.remove("snug");
    return true;
  }
  let next = quick ? guarded(sheet, gap) : snugged(sheet, gap), moved = false;
  // A second pass checks the first: a moved block's margins can fold differently, so it measures what was done
  for (let pass = 0; pass < 3; pass++) {
    const now = current(sheet);
    drawPages(sheet, next.pages, gap);
    if (next.pushes.size === now.size && [...next.pushes].every(([el, { px }]) => Math.abs((now.get(el) ?? -1) - px) < 0.5)) break;
    apply(next.pushes);
    moved = true;
    next = guarded(sheet, gap);
  }
  drawHeads(sheet, next.pushes);
  return moved;
}

// Fits the sheet to its frame's width, never larger than print size, or to the scale asked for
export function fit(sheet, scale) {
  const wrap = sheet.parentElement;
  if (wrap.classList.contains("kc-flow")) {
    sheet.style.setProperty("--fit", "1");
    wrap.style.removeProperty("height");
    return 1;
  }
  scale ??= Math.min(1, wrap.clientWidth / PAGE.w);
  sheet.style.setProperty("--fit", String(scale));
  wrap.style.height = `${sheet.offsetHeight * scale}px`;
  return scale;
}
