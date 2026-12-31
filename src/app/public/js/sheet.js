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
// Pages fall between blocks, not through one: a block that would cross the foot of a page moves to the next, and a
// heading or an introducing sentence moves with the block after it. Only a paragraph too long for a page is cut, between
// two of its lines. A table that runs on repeats its column names. How
// a block moves is the caller's: js/fill.js moves the editor's blocks through its decorations, everything else gets a
// class and a CSS variable here.

// A plain script, so js/sheet-fit.js can cut the pages before the first paint. Everything goes out on window.n1Sheet
(() => {
const IN = 96;
const PAGE = { w: 8.5 * IN, h: 11 * IN, top: 0.65 * IN, side: 0.75 * IN, bottom: 0.85 * IN };
const BODY = PAGE.h - PAGE.top - PAGE.bottom;
// Between pages on the screen: one ruled line of an answer (css/fill.css --row), so its lines and its page breaks fall
// the same with the gaps as without them, on paper
const GAP = 26 / 72 * IN;

// What never splits when it fits on a page; anything taller is cut between its own parts
const WHOLE = ".letterhead, .facts, .short, .signoff, .fields, .sign-blocks, aside.callout, figure, .steps > li, .bars, blockquote, pre, tr, li, h1, h2, h3, h4, p, dl, hr, img, svg, ul:has(> li.task)";
// A heading, or a sentence that introduces a list, table, or fields, goes to the next page with what follows it
const leads = (el) => /^H[1-4]$/.test(el.tagName) || el.matches("p.sign-party, p:has(+ ul, + ol, + table, + .fields), :is(p, .fields):has(+ .signoff, + .sign-blocks), .callout-title, .f-label, tr:has(> th):not(:has(> td))");
// A table's row of column names, or null
const headRow = (tr) => { const first = tr.closest("table").rows[0]; return first !== tr && [...first.cells].every((c) => c.tagName === "TH") ? first : null; };

// What sits side by side, and how a block's own blocks are drawn
const BESIDE = ".fields, .sign-blocks, tr";
const BLOCK = /^(block|flex|grid|table|list-item)/;

// The blocks of a sheet in reading order: { els } to keep whole, { el, lines } a paragraph to cut between its lines, or
// { cols } blocks side by side, each with units of its own (a row of fields or cells taller than a page's worth).
// (An editor table's column widths, colgroup, measure as tall as the table, so they are no block of their own)
function units(root, out = []) {
  const rows = [], beside = root.matches(BESIDE);
  for (const el of root.children) {
    if (el.matches(".sheet-pages, .sheet-margins, .kc-rules, .kc-gap, .ProseMirror-gapcursor, .ProseMirror-trailingBreak, colgroup, script, style, template") || !el.getClientRects().length) continue;
    const last = rows.at(-1);
    if (beside && last && Math.abs(last[0].getBoundingClientRect().top - el.getBoundingClientRect().top) < 1) last.push(el);
    else rows.push([el]);
  }
  for (const els of rows) {
    const [el] = els, h = el.offsetHeight, fits = h <= BODY * 0.85;
    if (els.length > 1) out.push(fits && root.tagName !== "TR" ? { els } : { els, cols: els.map((e) => units(e)) });
    else if (fits && el.matches(`${WHOLE}, .f`)) out.push({ els });
    else if ([...el.children].some((k) => !k.matches(".kc-gap") && BLOCK.test(getComputedStyle(k).display))) units(el, out);
    else out.push(!fits && el.textContent.trim() ? { el, lines: true } : { els });
  }
  return out;
}

// Each unit with its place on the sheet as it is with nothing moved (css/fill.css .kc-measure takes every push and gap
// away while this reads), so what was done before never changes what is done now: the pages on the screen, the ones
// printed, and the ones after a reload are cut from the same numbers
function measure(sheet) {
  const box = sheet.getBoundingClientRect(), scale = box.width / sheet.offsetWidth || 1;
  const read = (list) => list.map((u) => {
    const el = u.el ?? u.els[0], r = el.getBoundingClientRect(), row = el.tagName === "TR" ? headRow(el) : null;
    const out = { ...u, el, top: (r.top - box.top) / scale, h: r.height / scale, head: row ? row.getBoundingClientRect().height / scale : 0, rank: /^H[23]$/.test(el.tagName) ? el.tagName : "", leads: !u.cols && leads(el) };
    const answer = el.closest(".f-answer");
    if (answer) Object.assign(out, { rule: parseFloat(getComputedStyle(answer).lineHeight), begins: answer.contains(el) && (box.top + out.top * scale - answer.getBoundingClientRect().top) / scale < 8 });
    if (u.lines) out.lines = lineTops(el).map((y) => (y - box.top) / scale);
    if (u.cols) out.cols = u.cols.map(read);
    return out;
  });
  return read(units(sheet));
}

// Where each line of a paragraph starts, on the screen
function lineTops(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  const k = el.getBoundingClientRect().height / el.offsetHeight || 1, lh = parseFloat(getComputedStyle(el).lineHeight) * k, tops = [];
  for (const r of range.getClientRects()) {
    if (!r.height) continue;
    const top = (r.top + r.bottom - lh) / 2;
    if (!tops.length || top > tops.at(-1) + lh / 2) tops.push(top);
  }
  return tops;
}
// The place in a paragraph's text where its line n starts, as { node, offset }: the first letter on that line
function lineStart(el, n) {
  const y = lineTops(el)[n], range = document.createRange(), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const under = (node, at) => {
    range.setStart(node, at);
    range.setEnd(node, at + 1);
    const r = [...range.getClientRects()].at(-1);
    return !!r && (r.top + r.bottom) / 2 > y;
  };
  while (walk.nextNode()) {
    const node = walk.currentNode;
    if (!node.data || !under(node, node.data.length - 1)) continue;
    let lo = 0, hi = node.data.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (under(node, mid)) hi = mid; else lo = mid + 1; }
    return { node, offset: lo };
  }
  return null;
}

// What keeps every block off a page boundary. pushes: a Map of element to { px, head, page }, head being the room for
// the column names repeated above a row and page the page it starts. gaps: the paragraphs cut between lines, each
// { el, line, px }, px the space put before that line
function plan(natural, gap, skip = new Set()) {
  const pitch = PAGE.h + gap;
  const pushes = new Map(), gaps = [], sections = [];
  // Places units one under another, moved down by shift so far, and returns the shift after the last
  // An answer's drawn lines go on in step across a page, so the writing stays on them
  const step = (u, px) => (u.rule && !u.begins ? Math.ceil(px / u.rule - 0.01) * u.rule : px);
  const run = (list, shift) => {
    for (let i = 0; i < list.length; i++) {
      const u = list[i];
      const y = u.top + shift;
      const page = Math.floor(y / pitch);
      const end = page * pitch + PAGE.h - PAGE.bottom;
      const atTop = y <= page * pitch + PAGE.top + u.head + 1;
      // A section (a heading and what follows, to the next heading of its rank) that fits on a page starts a new one
      // rather than split, when that leaves at most a third of a page empty: an acceptance stays with its signatures
      if (u.rank && !atTop) {
        const next = list.findIndex((n, k) => k > i && n.rank && n.rank <= u.rank);
        const last = list[(next < 0 ? list.length : next) - 1];
        const size = last.top + last.h - u.top;
        if (!skip.has(u.el) && y + size > end + 0.5 && size <= BODY && end - y <= BODY / (u.rank === "H2" ? 3 : 4)) {
          const px = (page + 1) * pitch + PAGE.top - y;
          pushes.set(u.el, { px, head: 0, page: page + 1 });
          sections.push(u.el);
          shift += px;
          continue;
        }
      }
      if (y + u.h <= end + 0.5) continue;
      if (u.cols) {
        // Each column is cut on its own, and the row ends where the longest of them does
        // (it starts on the next page when only a label and a line or two of it would fit on this one)
        if (end - y < 1.25 * IN && !atTop) {
          const push = { px: (page + 1) * pitch + PAGE.top + u.head - y, head: u.head, page: page + 1 };
          for (const e of u.els[0].tagName === "TD" || u.els[0].tagName === "TH" ? [u.els[0].parentElement] : u.els) pushes.set(e, push);
          shift += push.px;
        }
        const foot = (c) => (c.length ? c.at(-1).top + c.at(-1).h : u.top), from = shift;
        shift = Math.max(...u.cols.map((c) => foot(c) + run(c, from))) - Math.max(...u.cols.map(foot));
        continue;
      }
      if (u.lines) {
        const lh = u.lines[1] - u.lines[0] || u.h;
        for (let n = 0; n < u.lines.length; n++) {
          const at = u.lines[n] + shift, on = Math.floor(at / pitch);
          if (at + lh <= on * pitch + PAGE.h - PAGE.bottom + 0.5) continue;
          const px = step(n ? { ...u, begins: false } : u, (on + 1) * pitch + PAGE.top - at);
          if (n) gaps.push({ el: u.el, line: n, px });
          else pushes.set(u.el, { px, head: 0, page: on + 1, ruled: !!u.rule });
          shift += px;
        }
        continue;
      }
      if (u.h > BODY || atTop) continue;
      // Move the leading heading or sentence too, when it sits on the same page just above
      let first = i;
      while (first > 0 && list[first - 1].leads && !pushes.has(list[first - 1].el) && Math.floor((list[first - 1].top + shift) / pitch) === page && list[first - 1].top + shift > page * pitch + PAGE.top + 1) first--;
      const { els, el, top, head } = list[first];
      const px = step(list[first], (page + 1) * pitch + PAGE.top + head - (top + shift));
      const push = { px, head, page: page + 1, ruled: !!list[first].rule };
      for (const e of els ?? [el]) pushes.set(e, push);
      shift += px;
    }
    return shift;
  };
  const shift = run(natural, 0);
  const bottom = natural.length ? natural.at(-1).top + natural.at(-1).h + shift : 0;
  const pages = Math.max(1, Math.ceil((bottom + PAGE.bottom) / pitch));
  return { pushes, gaps, pages, sections, last: (bottom - (pages - 1) * pitch - PAGE.top) / BODY };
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
const breaks = (sheet) => [...snugged(sheet, 0).pushes.keys()];

// The pages: a white Letter page each behind the text, and over it the margins at its head and at its foot, with the
// running footer
function drawPages(sheet, count, gap) {
  const layer = (name) => {
    let el = sheet.querySelector(`:scope > .${name}`);
    if (!el) {
      el = document.createElement("div");
      el.className = name;
      el.setAttribute("aria-hidden", "true");
      sheet.prepend(el);
    }
    return el;
  };
  const margins = layer("sheet-margins"), pages = layer("sheet-pages");
  const { footKind, footDoc, footEdition, initials } = sheet.dataset;
  while (pages.children.length > count) { pages.lastChild.remove(); margins.lastChild.remove(); }
  while (pages.children.length < count) {
    const page = document.createElement("div"), edge = document.createElement("div");
    page.className = "sheet-page";
    edge.className = "sheet-edge";
    edge.innerHTML = `<div class="sheet-margin sheet-margin-top"></div><div class="sheet-margin sheet-margin-foot"><div class="sheet-foot"><span class="sheet-foot-doc"><span></span><span></span></span><b class="sheet-foot-slogan">1 is glad to be of service.</b><span class="sheet-foot-n"><span></span><span></span></span></div></div><div class="sheet-gap"></div>`;
    const [what, doc] = edge.querySelectorAll(".sheet-foot-doc > span");
    if (footKind) what.textContent = footKind; else what.remove();
    doc.textContent = footDoc ?? "";
    edge.querySelector(".sheet-foot-n > span").textContent = footEdition ?? "";
    if (initials) {
      edge.querySelector(".sheet-foot-doc").insertAdjacentHTML("beforeend", `<span class="sheet-foot-initials"><b>Initials</b> <span></span> <em></em> neon1 <em></em></span>`);
      edge.querySelector(".sheet-foot-initials span").textContent = initials;
    }
    pages.append(page);
    margins.append(edge);
  }
  // Every page says which of how many it is. Written only when it changes, so typing redraws nothing here
  const set = (el, prop, value) => { if (el[prop] !== value) el[prop] = value; };
  [...pages.children].forEach((p, k) => {
    const y = k * (PAGE.h + gap), edge = margins.children[k], [head, foot, between] = edge.children;
    // (the edition can change under a drawn page: a draft from an earlier one, js/fill.js)
    set(edge.querySelector(".sheet-foot-n > span:first-child"), "textContent", footEdition ?? "");
    set(edge.querySelector(".sheet-foot-n > span:last-child"), "textContent", `${k + 1} / ${count}`);
    set(p.style, "top", `${y}px`);
    set(head.style, "top", `${y}px`);
    set(foot.style, "top", `${y + PAGE.h - PAGE.bottom}px`);
    set(between.style, "top", `${y + PAGE.h + 1}px`);
    set(between.style, "display", gap && k < count - 1 ? "" : "none");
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

// The space between two lines of a paragraph that goes on on the next page
function gapLine(px) {
  const el = document.createElement("span");
  el.className = "kc-gap";
  el.contentEditable = "false";
  el.style.setProperty("--gap-h", `${px}px`);
  return el;
}

// The default move, for a sheet nobody writes on: a class and its size on each moved block, which css/fill.css turns
// into space above it, and a gap inside each cut paragraph. Says whether anything changed
const moveByClass = (sheet) => (pushes, gaps) => {
  const now = JSON.stringify([[...pushes.values()], gaps.map(({ line, px }) => [line, px])]);
  if (sheet.dataset.moved === now) return false;
  sheet.dataset.moved = now;
  for (const el of sheet.querySelectorAll(".kc-gap")) { const p = el.parentNode; el.remove(); p.normalize(); }
  for (const el of sheet.querySelectorAll(".kc-push")) if (!pushes.has(el)) { el.classList.remove("kc-push"); el.style.removeProperty("--push"); el.style.removeProperty("--head"); }
  for (const [el, { px, head }] of pushes) { el.classList.add("kc-push"); el.style.setProperty("--push", `${px}px`); el.style.setProperty("--head", `${head}px`); }
  for (const { el, line, px } of [...gaps].reverse()) {
    const at = lineStart(el, line);
    if (at) at.node.splitText(at.offset).before(gapLine(px));
  }
  return true;
};

// A frame narrower than this is a phone's: its pages are too small to write on as they are
const PHONE = 600;

// How tall each sheet's writing was when it was last laid out
const heights = new WeakMap();

// Lays a sheet out as pages, and says whether anything moved. move(pushes, gaps) puts the space in and says whether
// that changed anything; it is asked while the sheet is drawn without any, so it can find a gap's place (lineStart).
// flow shows one column of large text instead of pages. quick keeps the snug setting as it is, for the frames while
// someone types: trying both settings lays the whole document out twice more
function paginate(sheet, { move, flow = false, quick = false, gap = sheet.closest(".kc-printing") ? 0 : GAP } = {}) {
  const apply = move ?? moveByClass(sheet);
  sheet.parentElement.classList.toggle("kc-flow", flow);
  if (flow) {
    apply(new Map(), []);
    for (const el of sheet.querySelectorAll(":scope > :is(.sheet-pages, .sheet-margins)")) el.remove();
    sheet.style.removeProperty("height");
    sheet.classList.remove("snug");
    return true;
  }
  // Writing that leaves the document as tall as it was moves nothing, which is nearly every key
  const tall = () => [...sheet.children].reduce((sum, el) => sum + (el.matches(".sheet-pages, .sheet-margins") ? 0 : el.offsetHeight), 0);
  if (quick && heights.get(sheet) === tall()) return false;
  sheet.classList.add("kc-measure");
  const next = quick ? guarded(sheet, gap) : snugged(sheet, gap);
  const moved = apply(next.pushes, next.gaps);
  sheet.classList.remove("kc-measure");
  drawPages(sheet, next.pages, gap);
  if (moved) settle(sheet, next, gap, apply);
  drawHeads(sheet, next.pushes);
  heights.set(sheet, tall());
  return moved;
}

// A moved block's margins can fold differently from where it was measured, so where each landed is checked against the
// top of its page and the difference made up
function settle(sheet, { pushes, gaps }, gap, apply) {
  const box = sheet.getBoundingClientRect(), k = box.width / sheet.offsetWidth || 1;
  const seen = new Set();
  let made = 0, off = false;
  for (const [el, p] of pushes) {
    // (blocks side by side share one push)
    if (seen.has(p) || p.ruled) continue;
    seen.add(p);
    const miss = p.page * (PAGE.h + gap) + PAGE.top + p.head - ((el.getBoundingClientRect().top - box.top) / k + p.px) - made;
    if (Math.abs(miss) < 0.05 || Math.abs(miss) > PAGE.top || p.px + miss < 0) continue;
    p.px += miss;
    made += miss;
    off = true;
  }
  if (!off) return;
  sheet.classList.add("kc-measure");
  apply(pushes, gaps);
  sheet.classList.remove("kc-measure");
}

// Fits the sheet to its frame's width, never larger than print size, or to the scale asked for
function fit(sheet, scale) {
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

// Takes the space out again, so the editor reads the document as sent
function unpage(sheet) {
  moveByClass(sheet)(new Map(), []);
  // (no empty attribute left: a draft is matched to its edition by this markup)
  for (const el of sheet.querySelectorAll('.doc [class=""], .doc [style=""]')) for (const name of ["class", "style"]) if (el.getAttribute(name) === "") el.removeAttribute(name);
  delete sheet.dataset.moved;
}

window.n1Sheet = { PAGE, PHONE, breaks, fit, gapLine, lineStart, paginate, unpage };
})();
