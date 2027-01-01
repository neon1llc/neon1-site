// src/app/public/js/fill.js - A form or template in the knowledge center is its printed pages, written on in place.
// The page shows the document as the PDF prints it (scripts/doc-page.mjs, knowledge/sheet.css from print.css), cut into
// Letter pages with their footers (js/sheet.js) and fitted to the screen. Everything on those pages can be written:
// answers on the drawn lines, the title and dates, and any heading, sentence, list, checklist, table, or field, added
// or removed, and every field that takes writing carries a light wash on screen, as a PDF form's fields do in Acrobat.
// Example shows a filled-in example in their place, and Download PDF prints the pages on screen, one per sheet,
// through the browser's own Save as PDF, so nothing leaves the device; the washes and marks never print. The draft stays in this browser (localStorage neon1.fill.<document id>). Without scripts the pages still
// show, and the blank PDF is a link.
//
// The editor is TipTap on ProseMirror (js/vendor, MIT, made by scripts/vendor-editor.sh). Taken from: Google Docs and
// Word's print layout (one document on page sheets under a toolbar), Notion's checklists (Enter adds the next item,
// Backspace on an empty one removes it) and its two-press removal of a block (js/doc-blocks.js), GOV.UK's forms (the label above its answer), and Gmail's undo in place of a
// confirmation.

import { Editor, Extension, Plugin, PluginKey, Decoration, DecorationSet } from "./vendor/tiptap-3.35.2.min.js";
import { fromPage, extensions, carry, bones, setList, listAt, takesList, upgrade } from "./doc-model.js";
import { goPlace, writable } from "./doc-places.js";
import { GoingOn, HeadingIds, PlainPaste, Removing, add, canAdd, headAt, partAt, removePart, setHeading } from "./doc-blocks.js";
import { toolMenu } from "./tool-menu.js";
import { makeStage } from "./sheet-stage.js";
import { easeTheme } from "/shared/ui/prefs.js";

// The pages are cut by js/sheet.js, and were first cut before the first paint (js/sheet-fit.js)
const { paginate, fit, lineStart, gapLine, unpage, PHONE } = window.n1Sheet;
const sheet = document.querySelector(".kc-sheet[data-fill]");
const barH = () => parseFloat(getComputedStyle(document.querySelector(".n1-bar") ?? document.body).height) || 64; // the top bar grows with the desktop scale
const body = sheet?.querySelector(":scope > .doc");
const actions = document.querySelector(".kc-actions");

// Element builder: properties assigned, children appended
const make = (tag, props = {}, kids = []) => {
  const el = Object.assign(document.createElement(tag), props);
  for (const k of kids) el.append(k);
  return el;
};
// vb crops a button icon to its ink (stroke included), so the button's padding is the space you see on both sides. An
// unpainted box fills the crop, so the icon's geometry is its ink too, as a layout or a measure reads it
const icon = (d, vb = "0 0 24 24") => {
  const [x, y, w, h] = vb.split(" ");
  return `<svg viewBox="${vb}" aria-hidden="true"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="none"/><path d="${d}"/></svg>`;
};
const today = () => new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

if (sheet && body && actions) {
  const docId = sheet.dataset.fill;
  const KEY = `neon1.fill.${docId}`;
  // Someone already reading keeps their place: the heading nearest the top of the screen stays there while the pages are cut (layout, below)
  const HEADS = "h1, h2, h3, h4";
  let held = scrollY > 0 ? [...sheet.querySelectorAll(HEADS)].map((h, n) => ({ n, top: h.getBoundingClientRect().top })).sort((a, b) => Math.abs(a.top - 120) - Math.abs(b.top - 120))[0] : null;
  // (measured on the pages as they stand, before the editor reads the document without them)
  unpage(sheet);
  const original = fromPage(body);
  // Which edition of the document a draft was written on, so one from an earlier edition is moved, not shown as it was
  let rev = 0;
  for (let i = 0; i < original.length; i++) rev = (rev * 31 + original.charCodeAt(i)) | 0;
  // The edition each page's foot names (data-foot-edition, scripts/doc-page.mjs), and what the writing shown was made
  // from: wording kept from an earlier edition prints under that edition, or under none when its draft never said
  const current = { rev, edition: sheet.dataset.footEdition ?? "" };
  let made = current;
  const from = (origin) => { made = origin; sheet.dataset.footEdition = origin.edition ?? ""; };
  const numbered = (line) => line?.match(/Edition (\S+)/)?.[1];
  const read = () => { try { const draft = JSON.parse(localStorage.getItem(KEY) ?? "null"); upgrade(draft?.doc); return draft; } catch { return null; } };

  // ---- The title block: the title and the day it was filled in are written in place ----
  // The title is written in a span inside its heading, which stays a heading to a screen reader
  // (js/sheet-fit.js has put it there already)
  const title = sheet.querySelector(".titles h1 > .kc-title");
  const head = {
    title,
    filled: sheet.querySelector(".titles .filled .blank"),
  };
  const headOriginal = Object.fromEntries(Object.entries(head).map(([k, el]) => [k, el?.textContent ?? ""]));
  const LABELS = { title: "Title", filled: "Filled in" };
  for (const [k, el] of Object.entries(head)) {
    if (!el) continue;
    el.contentEditable = "plaintext-only";
    if (el.contentEditable !== "plaintext-only") el.contentEditable = "true";
    el.classList.add("kc-head-field");
    el.setAttribute("role", "textbox");
    el.setAttribute("aria-label", LABELS[k]);
    // One line each: Enter moves on into the document, as Tab does from the last of them
    el.addEventListener("keydown", (e) => {
      const on = e.key === "Tab" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && el === (head.filled ?? head.title);
      if (e.key !== "Enter" && !on) return;
      e.preventDefault();
      if (!goPlace(editor, 0)) editor.commands.focus("start");
    });
    el.addEventListener("input", () => changed());
  }

  // The whole "Filled in" line takes the press, since the space it prints is lower than a finger
  head.filled?.parentElement.addEventListener("click", () => head.filled.focus());

  // ---- Pages: each block the editor draws is moved past a page's foot by a decoration, never by touching its DOM ----
  const pages = new PluginKey("pages");
  const Pages = Extension.create({
    name: "pages",
    addProseMirrorPlugins: () => [new Plugin({
      key: pages,
      state: { init: () => DecorationSet.empty, apply: (tr, set) => tr.getMeta(pages) ?? set.map(tr.mapping, tr.doc) },
      props: { decorations: (state) => pages.getState(state) },
    })],
  });
  const nodeAt = (el) => {
    try {
      const $p = editor.state.doc.resolve(editor.view.posAtDOM(el, 0));
      for (let d = $p.depth; d > 0; d--) if (editor.view.nodeDOM($p.before(d)) === el) return $p.before(d);
    } catch { /* not the editor's */ }
    return null;
  };
  const move = (pushes, gaps) => {
    const decos = [];
    for (const el of sheet.querySelectorAll(".kc-push")) if (!body.contains(el) && !pushes.has(el)) { el.classList.remove("kc-push"); el.style.removeProperty("--push"); el.style.removeProperty("--head"); }
    for (const [el, { px, head }] of pushes) {
      const pos = body.contains(el) ? nodeAt(el) : null;
      if (pos === null) { el.classList.add("kc-push"); el.style.setProperty("--push", `${px}px`); el.style.setProperty("--head", `${head}px`); continue; }
      const style = `--push: ${px}px; --head: ${head}px`;
      decos.push(Decoration.node(pos, pos + editor.state.doc.nodeAt(pos).nodeSize, { class: "kc-push", style }, { key: style }));
    }
    for (const { el, line, px } of gaps) {
      const at = lineStart(el, line);
      if (at) decos.push(Decoration.widget(editor.view.posAtDOM(at.node, at.offset), () => gapLine(px), { side: -1, ignoreSelection: true, key: `gap ${px}` }));
    }
    // Nothing is redrawn when everything is already where it belongs
    const key = (list) => list.map((d) => `${d.from} ${d.to} ${d.spec.key}`).sort().join();
    if (key(pages.getState(editor.state).find()) === key(decos)) return false;
    editor.view.dispatch(editor.state.tr.setMeta(pages, DecorationSet.create(editor.state.doc, decos)).setMeta("addToHistory", false));
    return true;
  };

  body.replaceChildren();
  // The line being typed stays clear of what is fixed over the page: the top bar, the section bar held under it, and the toolbar above,
  // and on narrower screens the toolbar at the foot. Read at each scroll, since a zoom or a turn of the phone changes them
  const room = {
    left: 5, right: 5,
    get top() {
      if (stage.on || (window.visualViewport?.scale ?? 1) > 1.01) return 8;
      const held = document.querySelector(".sec-bar.is-stuck");
      return barH() + (held?.offsetHeight ?? 0) + (docked.matches ? 0 : bar.offsetHeight) + 8;
    },
    get bottom() { return docked.matches && !stage.on ? dock.getBoundingClientRect().height + 8 : 8; },
  };
  const editor = new Editor({
    element: { mount: body },
    injectCSS: false,
    content: original,
    editorProps: { scrollMargin: room, scrollThreshold: room, attributes: { class: "doc kc-editing", "aria-label": head.title?.textContent.trim() || "Document", "aria-description": "Tab goes to the next place to write. Escape, then Tab, leaves the document.", spellcheck: "true" } },
    extensions: [...extensions(), Removing, GoingOn, PlainPaste, HeadingIds, Pages],
  });

  // Only text and elements that come or go are writing. An attribute changed on the page is someone else's: an extension that
  // recolors pages (Dark Reader, which DuckDuckGo on an iPhone runs for its forced dark mode) marks what the editor draws, the
  // editor took each mark for an edit and drew the part again, and the two never stopped, so the page froze as it opened
  const watcher = editor.view.domObserver, take = watcher.registerMutation.bind(watcher);
  watcher.registerMutation = (change, added) => (change.type === "attributes" ? null : take(change, added));
  // 20 ms after it takes the cursor, the editor puts it back at the document's start unless the browser has told it where the
  // press landed. A busy page (Firefox on a phone) tells it later than that, so the place is read right after the press
  editor.view.dom.addEventListener("mousedown", () => setTimeout(() => editor.view.domSel?.onSelectionChange()));

  // ---- The draft: what was written here before ----
  // A draft is shown as it was left when it was written on this edition, or when its writer changed the document's own
  // text. Otherwise its answers move into the document as it is now. Anything this editor can't read counts only for
  // the answers in it, so an old or broken draft never leaves the page blank
  const blank = editor.getJSON();
  const blankBones = bones(blank);
  const reads = (doc) => { try { editor.schema.nodeFromJSON(doc).check(); return true; } catch { return false; } };
  const setDoc = (doc) => editor.chain().setMeta("addToHistory", false).setContent(doc, { emitUpdate: false }).run();
  const setHead = (values) => { for (const [k, el] of Object.entries(head)) if (el) el.textContent = values?.[k] ?? headOriginal[k]; };
  const headNow = () => Object.fromEntries(Object.entries(head).filter(([k, el]) => el && el.textContent !== headOriginal[k]).map(([k, el]) => [k, el.textContent]));
  // Puts a saved draft on the page and says whether anything in it was written
  const restore = (draft) => {
    from(current);
    if (!draft?.doc?.content?.length) return false;
    const readable = reads(draft.doc);
    const asLeft = readable && (draft.rev === rev || draft.own);
    const moved = asLeft ? null : carry(draft.doc, blank, readable);
    const doc = moved ? moved.doc ?? draft.doc : draft.doc;
    // (the title and date are the writer's own whatever the edition, even with nothing else written)
    if (moved?.doc && !moved.count && !Object.keys(draft.head ?? {}).length) return false;
    // (the draft's own text, from an edition other than this one)
    const named = (line) => numbered(line) ?? line;
    if (doc === draft.doc && draft.rev !== rev && (draft.edition === undefined || named(draft.edition) !== named(current.edition))) from({ rev: draft.rev, edition: draft.edition });
    setDoc(doc);
    setHead(draft.head);
    return true;
  };
  // What was last read from the browser's storage, or written to it, as text: anything else there is another tab's
  const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  let known = stored();
  let dirty = restore(read());

  const wrap = sheet.parentElement;
  // Whether lines of writing are set at whole pixels here (css/fill.css --step)
  const probe = make("div", { style: "position: absolute; visibility: hidden; font: 14px/34.6667px sans-serif; white-space: pre", textContent: "1\n2\n3\n4" });
  document.body.append(probe);
  document.documentElement.classList.toggle("kc-whole-lines", probe.getBoundingClientRect().height < 137);
  probe.remove();
  const unsaved = make("p", { className: "kc-viewing", textContent: "This browser isn\u2019t keeping your writing. Download the PDF before you leave." });
  unsaved.setAttribute("role", "status");

  // A form's map of its parts, under the title (scripts/doc-page.mjs parts), names the sections it has now. One added
  // without a number has none here either
  const map = sheet.querySelector(".parts");
  const syncMap = () => {
    if (!map) return;
    const names = [];
    editor.state.doc.descendants((n) => {
      if (n.type.name === "heading" && n.attrs.level === 2 && n.textContent.trim()) names.push([n.textContent.trim(), /\bplain\b/.test(n.attrs.class ?? "")]);
      return !n.isTextblock;
    });
    while (map.children.length > names.length) map.lastChild.remove();
    names.forEach(([name, plain], i) => {
      const li = map.children[i] ?? map.appendChild(make("li"));
      if (li.textContent !== name) li.textContent = name;
      li.classList.toggle("plain", plain);
    });
    map.hidden = !names.length;
  };

  // ---- Laying out: after each change, when fonts arrive, and when the screen changes size ----
  let shown = sheet;
  let queued = false;
  let typed = false;
  let settle = 0;
  const printing = () => document.documentElement.classList.contains("kc-printing");
  const frame = () => shown.parentElement;
  // A phone shows the pages whole and brings them to print size to write on, or shows one column when asked to
  const phone = () => frame().clientWidth < PHONE;
  const VIEW = "neon1.fill.view";
  let column = false;
  try { column = (window.neon1Display?.() ?? localStorage).getItem(VIEW) === "column"; } catch { /* storage blocked: the pages */ }
  // The next layout brings the writing back into view
  let follows = false;
  // While printing, the pages laid out for paper stay as they are: the printer's own resizes don't redo them.
  // Each frame of typing only moves what no longer fits; the rest, trying the snugger setting and telling the page's
  // index about its headings, waits for a pause
  const layout = () => {
    clearTimeout(settle);
    if (queued || printing()) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (printing()) return;
      syncMap();
      const quick = typed;
      typed = false;
      const flow = column && phone();
      const at = !quick && editor.isFocused && editor.view.coordsAtPos(editor.state.selection.head), seen = at && at.top > 0 && at.bottom < (window.visualViewport?.height ?? innerHeight);
      const moved = paginate(shown, { flow, quick, ...(shown === sheet && { move }) });
      if (stage.on) stage.refit();
      else fit(shown);
      // A line pushed onto the next page while it is being typed takes the screen with it
      if (quick && editor.isFocused || seen && moved) editor.view.dispatch(editor.state.tr.scrollIntoView());
      if (follows) bringBack();
      follows = false;
      if (quick) settle = setTimeout(layout, 600);
      else document.dispatchEvent(new CustomEvent("kc:content"));
      syncView();
      if (held) {
        const now = sheet.querySelectorAll(HEADS)[held.n]?.getBoundingClientRect().top;
        if (now !== undefined) scrollBy({ top: now - held.top, behavior: "instant" });
        held = null;
      }
    });
  };
  // Only a new width lays the pages out again. It is the frame's own width: pinching to zoom changes the window's on
  // an iPhone, and laying every page out again in the middle of a pinch is what froze the page
  let width = wrap.clientWidth;
  new ResizeObserver(() => {
    if (stage.on) return stage.refit();
    const w = frame().clientWidth;
    if (w && w !== width) { width = w; follows = true; layout(); }
  }).observe(wrap.parentElement);
  sheet.addEventListener("load", layout, true);

  // Where the writing is on the screen: the cursor, or the blank or title being filled in
  const writingAt = () => {
    if (editor.isFocused) return editor.view.coordsAtPos(editor.state.selection.head);
    return sheet.contains(document.activeElement) ? document.activeElement.getBoundingClientRect() : null;
  };
  // Brings the writing to the middle of what is on the screen, when it isn't on it
  const bringBack = () => {
    const c = writingAt(), v = window.visualViewport;
    if (!c) return;
    if (stage.on) {
      const r = frame().getBoundingClientRect();
      if (c.left < r.left + 16 || c.left > r.right - 48) frame().scrollLeft += c.left - r.left - 24;
      if (c.top < r.top + room.top || c.bottom > r.bottom - room.bottom) frame().scrollTop += (c.top + c.bottom) / 2 - (r.top + r.bottom) / 2;
      return;
    }
    const above = v?.offsetTop ?? 0, tall = v?.height ?? innerHeight;
    if (c.top - above < room.top || c.bottom - above > tall - room.bottom) scrollBy({ top: c.top - above - (room.top + tall - room.bottom) / 2, behavior: "instant" });
  };
  // On a phone the document is written on held close, in a frame of its own under the toolbar (js/sheet-stage.js)
  const dock = document.querySelector(".kc-dock") ?? make("div", { className: "kc-dock" });
  // Once it has been, the whole page keeps a short toolbar while the document is on the screen (writing(), below)
  let rests = false, near = true;
  const stage = makeStage({
    frame, dock,
    can: () => docked.matches,
    sheet: () => shown,
    least: () => (column && phone() ? 1 : Math.min(1, frame().clientWidth / shown.offsetWidth)),
    seen: () => { if (shown === sheet) bringBack(); },
    change: () => { if (stage.on) rests = true; else { fit(shown); if (frame().clientWidth !== width) layout(); } syncView(); },
  });
  stage.watch(wrap);
  // An iPhone zooms the window into any field whose text is under 16px as it takes the cursor (the editor's own is 16px
  // in css/fill.css, its blocks their printed size). The pages have their own zoom, so the blank pressed is 16px for that moment, held at its printed size so nothing around it moves
  const pin = (el) => {
    if (!el.matches("textarea.blank, .kc-head-field") || parseFloat(getComputedStyle(el).fontSize) >= 16) return;
    const { width, height } = getComputedStyle(el);
    for (const [k, v] of Object.entries({ "font-size": "16px", width, height, "min-width": "0" })) el.style.setProperty(k, v, "important");
    setTimeout(() => { for (const k of ["font-size", "width", "height", "min-width"]) el.style.removeProperty(k); }, 700);
  };
  // The first press on a page brings it to print size around the finger, as Word's page view does on a phone. A box is
  // ticked where it is. It waits for the cursor, which the press puts down before the page changes size
  sheet.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" && !column) pin(e.target); });
  const press = (e) => {
    if (stage.on || !phone() || (window.visualViewport?.scale ?? 1) > 1.02 || e.target.closest(shown === sheet ? "input.check, li.task > label" : "a[href]")) return;
    requestAnimationFrame(() => {
      stage.open(1, e.clientX, e.clientY);
      // The cursor goes to the start of an empty line, which can be left of the finger
      if (shown === sheet) setTimeout(bringBack, 60);
    });
  };
  sheet.addEventListener("click", press);

  // ---- Saving: the whole document, a moment after each change ----
  let timer = 0;
  const write = () => {
    clearTimeout(timer);
    timer = 0;
    try {
      const doc = editor.getJSON();
      if (!dirty) localStorage.removeItem(KEY);
      else {
        const own = bones(doc) !== blankBones;
        localStorage.setItem(KEY, JSON.stringify({ v: 5, ...(own ? made : current), own, doc, head: headNow() }));
      }
      known = stored();
      unsaved.remove();
    } catch {
      // Storage full or blocked: the page still works, and says what to do before leaving it
      if (dirty && !unsaved.isConnected) wrap.before(unsaved);
    }
  };
  // Only writing not yet saved is saved on the way out, so a page left open never overwrites newer writing from another
  addEventListener("pagehide", () => { if (timer) write(); });
  // The same document written in another tab, or before coming Back to this one, shows here too. A phone puts a tab in
  // the back to sleep and tells it nothing, so it looks again as it wakes, before anything is written in it
  const follow = () => {
    if (timer || editor.view.composing || stored() === known) return;
    known = stored();
    const draft = read(), { from, to } = editor.state.selection;
    if (JSON.stringify([draft?.doc ?? blank, draft?.head ?? {}]) === JSON.stringify([editor.getJSON(), headNow()])) return;
    dirty = restore(draft);
    if (!dirty) { setDoc(blank); setHead(); }
    // (setting the document put the cursor at its end)
    const end = editor.state.doc.content.size;
    editor.commands.setTextSelection({ from: Math.min(from, end), to: Math.min(to, end) });
    refresh();
    layout();
  };
  addEventListener("storage", (e) => { if (e.key === KEY) follow(); });
  addEventListener("pageshow", (e) => { if (e.persisted) { follow(); layout(); } });
  addEventListener("focus", follow);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) follow(); });

  // ---- The toolbar: what a word processor offers that a form needs ----
  const P = window.n1Icons;
  // A menu is one button that opens over the toolbar (js/tool-menu.js): the bullets, the numbers, everything else a
  // document can hold, and in a table its rows and columns
  const counts = !!sheet.querySelector(".fam-form");
  const listItem = (id, label, list) => ({ id, label, run: () => { const h = headAt(editor.state, counts); if (h) setHeading(editor, h, counts); setList(editor, list); }, can: () => takesList(editor.state) || !!headAt(editor.state, counts), on: () => listAt(editor.state)?.style === list });
  const headItem = (id, label, kind) => ({ id, label, run: () => setHeading(editor, kind, counts), on: () => headAt(editor.state, counts) === kind });
  const part = (id, label, what = id) => ({ id, label, run: () => add(editor, what), can: () => canAdd(editor.state, what) });
  const tableItem = (id, label, run, adds) => ({ id, label, run: () => { run(editor.chain().focus()).run(); if (adds) writable(editor); } });
  const MENUS = {
    bullets: [[null, [listItem("curves", "Curves", "bullets"), listItem("bullets", "Dots", "dots"), listItem("task", "Checklist", "checks")]]],
    numbers: [[null, [listItem("numbers", "Numbers", "numbers"), listItem("steps", "Connected steps", "steps"), headItem("numbered", "Numbered heading", "numbered")]]],
    add: [
      ["Text", [headItem("h", "Heading", "heading"), headItem("sub", "Subheading", "sub"), headItem("small", "Small heading", "small"), part("quote", "Quote"), part("line", "Line")]],
      ["To fill in", [part("field", "Field"), part("beside", "Field beside"), part("long", "Long answer"), part("blank", "Blank"), part("choice", "Yes or no"), part("signatures", "Signatures")]],
      ["Blocks", [part("table", "Table"), part("figures", "Key figures"), part("note", "Note"), part("warning", "Warning"), part("danger", "Important")]],
    ],
    table: [[null, [
      // Enter at the end of the last cell adds a row, and a phone's keys have no Shift and Enter
      tableItem("lineAdd", "Add a line in the cell", (c) => c.splitBlock()),
      tableItem("rowAdd", "Add a row", (c) => c.addRowAfter(), true), tableItem("rowDel", "Remove the row", (c) => c.deleteRow()),
      tableItem("colAdd", "Add a column", (c) => c.addColumnAfter(), true), tableItem("colDel", "Remove the column", (c) => c.deleteColumn()),
      tableItem("trash", "Remove the table", (c) => c.deleteTable()),
    ]]],
  };
  // An address typed without its beginning is a site's, or a person's, never a page of this one, as in Google Docs and Word
  const address = (t) => (/^([a-z][a-z\d+.-]*:|[/#?])/i.test(t) && !/^[\w-]+(\.[\w-]+)+:\d/.test(t) ? t : /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(t) ? `mailto:${t}` : `https://${t}`);
  const tools = [
    { id: "undo", label: "Undo", run: (c) => c.undo(), can: () => editor.can().undo() },
    { id: "redo", label: "Redo", run: (c) => c.redo(), can: () => editor.can().redo() },
    "|",
    { id: "bullets", label: "Bullets", menu: "bullets" },
    { id: "numbers", label: "Numbers", menu: "numbers" },
    { id: "plus", label: "Add", menu: "add" },
    { id: "table", label: "Table", menu: "table", inside: true },
    { id: "trash", label: "Remove", part: true },
    "|",
    { id: "bold", label: "Bold", run: (c) => c.toggleBold(), on: ["bold"] },
    { id: "italic", label: "Italic", run: (c) => c.toggleItalic(), on: ["italic"] },
    { id: "link", label: "Add link", on: ["link"], run: (c) => {
      const href = prompt("Link address", editor.getAttributes("link").href ?? "");
      if (href === null) return c;
      return href.trim() ? c.extendMarkRange("link").setLink({ href: address(href.trim()) }) : c.extendMarkRange("link").unsetLink();
    } },
  ];
  const docked = matchMedia("(max-width: 1139px)");
  const bar = dock.querySelector(".kc-tools") ?? make("div", { className: "kc-tools", role: "toolbar" });
  bar.setAttribute("aria-label", "Formatting");
  const drawn = [...bar.children];
  bar.replaceChildren();
  const buttons = [];
  dock.append(bar);
  // A press never takes the cursor out of the document, or a phone's keyboard away
  bar.addEventListener("mousedown", (e) => e.preventDefault());
  const menu = toolMenu({ dock, bar, below: () => !docked.matches, back: () => editor.view.focus() });
  for (const t of tools) {
    if (t === "|") { bar.append(make("span", { className: "kc-tools-sep" })); continue; }
    const b = drawn.find((el) => el.dataset.tool === t.id) ?? make("button", { type: "button", className: "kc-tool", title: t.label, innerHTML: icon(P[t.id]) });
    b.setAttribute("aria-label", t.label);
    if (t.on) b.setAttribute("aria-pressed", "false");
    if (t.menu) menu.on(b, t.label, MENUS[t.menu].map(([name, items]) => [name, items.map((i) => ({ ...i, icon: icon(P[i.id]) }))]));
    else b.addEventListener("click", () => { if (t.part) removePart(editor); else t.run(bar.classList.contains("is-resting") ? editor.chain() : editor.chain().focus()).run(); });
    b.dataset.tool = t.id;
    buttons.push([b, t]);
    bar.append(b);
  }
  // On a phone the toolbar starts with the page's size: whole, or print size
  const lens = make("button", { type: "button", className: "kc-tool kc-lens" });
  lens.addEventListener("click", () => {
    const c = writingAt(), r = frame().getBoundingClientRect(), x = c?.left ?? r.left + r.width / 2, y = c?.top ?? innerHeight / 2;
    if (!stage.on) return stage.open(1, x, y);
    if (sheet.contains(document.activeElement)) document.activeElement.blur();
    stage.close(x, y);
  });
  const lensSep = make("span", { className: "kc-tools-sep" });
  bar.prepend(lens, lensSep);
  // Remove waits for the cursor to be put somewhere: until then there's nothing someone chose to take out
  let entered = false;
  const syncTools = ({ transaction: tr } = {}) => {
    const inTable = editor.isActive("table"), here = partAt(editor.state);
    for (const [b, t] of buttons) {
      if (t.inside) b.hidden = !inTable;
      if (t.on) b.setAttribute("aria-pressed", String(editor.isActive(...t.on)));
      if (t.menu) b.classList.toggle("is-on", ["bullets", "numbers"].includes(t.menu) && MENUS[t.menu].some(([, items]) => items.some((i) => i.on?.())));
      if (t.can) b.disabled = !t.can();
      // Names what it takes out: the part the cursor is in. (A table's is in its own menu)
      if (t.part) {
        b.hidden = !entered || !here || inTable && here.name !== "blank";
        if (here) { b.title = `Remove the ${here.name}`; b.setAttribute("aria-label", b.title); }
      }
    }
    // (laying the pages out again leaves an open menu open)
    if (tr?.docChanged || tr?.selectionSet) menu.close();
  };
  editor.on("transaction", syncTools);
  editor.on("focus", () => { entered = true; syncTools(); });
  wrap.before(dock);
  syncTools();
  // On narrower screens the toolbar waits at the foot of the screen while writing, above the keyboard if one is open
  const writing = () => {
    const on = stage.on || shown === sheet && sheet.contains(document.activeElement) || dock.contains(document.activeElement);
    if (on && stage.on && !stage.pinching && !dock.classList.contains("is-writing")) stage.wait();
    const rest = !on && rests && near && !column && docked.matches && phone();
    bar.classList.toggle("is-resting", rest);
    dock.classList.toggle("is-writing", on || rest);
    document.documentElement.classList.toggle("kc-writing", on || rest);
    lift();
  };
  const nearing = new IntersectionObserver((list) => { for (const e of list) if (e.target === frame()) near = e.isIntersecting; writing(); });
  nearing.observe(wrap);
  // A keyboard comes and goes over half a second and says so late, or not at all, so the foot is looked at again
  // through that time as well as when the view says it changed
  const watchFoot = () => { writing(); for (const ms of [120, 350, 700, 1100]) setTimeout(lift, ms); };
  document.addEventListener("focusin", watchFoot);
  document.addEventListener("focusout", () => setTimeout(watchFoot, 0));
  let lifting = 0;
  const lift = () => { lifting ||= requestAnimationFrame(() => { lifting = 0; if (docked.matches) stage.place(); }); };
  window.visualViewport?.addEventListener("resize", lift);
  window.visualViewport?.addEventListener("scroll", lift);
  addEventListener("resize", lift);
  docked.addEventListener("change", () => { menu.close(); if (!docked.matches) { stage.close(); dock.removeAttribute("style"); } lift(); });

  // ---- The actions: download the pages, see an example, start over. The page is the document and always takes
  // writing, so there's no preview to switch to; untouched, it downloads as the blank ----
  // The page arrives with them laid out (scripts/knowledge.mjs): the download link saves the blank until it's taken
  // over here, and Start over joins the examples once there's writing to clear
  const save = actions.querySelector("a[download]");
  const quiet = actions.querySelector(".kc-actions-quiet");
  const examples = [...quiet.querySelectorAll(".kc-example")];
  const clear = make("button", { type: "button", className: "btn btn-ghost kc-clear", textContent: "Start over" });
  // Read out, not shown: the button's own label already says what starting over did
  const status = make("p", { className: "kc-sr", role: "status" });
  status.setAttribute("aria-live", "polite");
  for (const a of examples) a.querySelector(".kc-sr")?.remove();
  clear.hidden = true;
  quiet.insertBefore(clear, quiet.querySelector(".kc-view"));
  // A phone can have the document as one column of large text instead, and remembers it
  const view = quiet.querySelector(".kc-view") ?? make("button", { type: "button", className: "btn btn-ghost kc-view" });
  view.addEventListener("click", () => {
    column = !column;
    try { const look = window.neon1Display?.() ?? localStorage; if (column) look.setItem(VIEW, "column"); else look.removeItem(VIEW); } catch { /* this visit only */ }
    easeTheme(layout); // the page's whole shape changes, so one picture fades into the other
  });
  quiet.append(view);
  const syncView = () => {
    const small = stage.on || phone(), size = !stage.on ? "Zoom in to write" : column ? "Back to the page" : "Show the whole page";
    view.hidden = !small;
    view.textContent = column ? "Page view" : "One column";
    lens.hidden = lensSep.hidden = !small || column && !stage.on;
    bar.hidden = shown !== sheet && lens.hidden;
    if (lens.title !== size) { lens.title = size; lens.setAttribute("aria-label", size); lens.innerHTML = icon(P[stage.on ? "zoomOut" : "zoomIn"]); }
    writing();
  };
  // The editor's own blocks take their pages at once, so no frame shows them without
  paginate(sheet, { flow: column && phone(), move });
  fit(sheet);
  syncView();
  layout();
  document.fonts?.ready.then(layout);
  actions.after(status);

  // Starting over puts the printed document back and offers the draft again for a few seconds, instead of asking first
  let undo = null;
  let undoTimer = 0;
  // Wording kept from an earlier edition says so, and offers this one
  const older = make("p", { className: "kc-viewing" });
  older.setAttribute("role", "status");
  const olderLine = make("span");
  const edition = numbered(current.edition);
  const newer = edition ? `edition ${edition}` : "the newer edition";
  const use = make("button", { type: "button", className: "btn btn-ghost", textContent: `Use ${newer}` });
  older.append(olderLine, use);
  const syncOlder = () => {
    if (made === current || shown !== sheet) return older.remove();
    const was = numbered(made.edition);
    const line = `You started this on ${was ? `edition ${was}` : "an earlier edition"}. This page is now ${edition ? `edition ${edition}` : "a newer edition"}.`;
    if (olderLine.textContent !== line) olderLine.textContent = line;
    if (!older.isConnected) wrap.before(older);
  };
  const refresh = () => { clear.hidden = shown !== sheet || (!dirty && !undo); syncOlder(); };
  const reset = () => { undo = null; clear.textContent = "Start over"; status.textContent = ""; refresh(); };
  // A filled-in document carries the day it was filled in, until someone writes another: on its Filled in line, or in
  // its own Date field when it asks for one
  const stamp = () => {
    if (head.filled) {
      if (!head.filled.textContent.trim() && document.activeElement !== head.filled) head.filled.textContent = today();
      return;
    }
    let found = false;
    editor.state.doc.descendants((n, pos) => {
      if (found || n.type.name !== "field") return !found;
      if (n.firstChild.textContent.trim() !== "Date") return false;
      found = true;
      const at = pos + 1 + n.firstChild.nodeSize, { from } = editor.state.selection;
      if (!n.lastChild.textContent && !(editor.isFocused && from >= at && from <= at + n.lastChild.nodeSize)) editor.view.dispatch(editor.state.tr.insertText(today(), at + 2).setMeta("addToHistory", false).setMeta("preventUpdate", true));
      return false;
    });
  };
  const changed = () => {
    const first = !dirty;
    dirty = true;
    if (first || head.filled) stamp();
    clearTimeout(timer);
    timer = setTimeout(write, 300);
    if (undo) { clearTimeout(undoTimer); reset(); }
    refresh();
    typed = true;
    layout();
  };
  editor.on("update", changed);
  refresh();
  // Puts other writing in place of what's shown. Between editions it is no step for the toolbar's Undo, which would
  // bring one edition's wording back under the other's number
  const swap = (doc, values, origin) => {
    if (origin === made) editor.commands.setContent(doc, { emitUpdate: false });
    else setDoc(doc);
    from(origin);
    setHead(values);
  };
  // Replaces the writing and offers it back for a few seconds, instead of asking first
  const replace = (doc, values, origin, said, kept) => {
    clearTimeout(undoTimer);
    undo = { doc: editor.getJSON(), head: headNow(), made };
    swap(doc, values, origin);
    dirty = kept;
    write();
    clear.textContent = "Undo";
    status.textContent = `${said} Undo brings your writing back.`;
    refresh();
    layout();
    undoTimer = setTimeout(reset, 8000);
  };
  // Answers move to their places in this edition; one whose place is gone goes to the end, under its old label.
  // The button goes with its line, so focus moves to Undo
  use.addEventListener("click", () => {
    replace(carry(editor.getJSON(), blank, false).doc, headNow(), current, `Now on ${newer}.`, true);
    clear.focus();
  });
  clear.addEventListener("click", () => {
    if (!undo) return replace(blank, undefined, current, "Started over.", false);
    clearTimeout(undoTimer);
    swap(undo.doc, undo.head, undo.made);
    dirty = true;
    write();
    reset();
    layout();
  });

  // ---- Examples: a filled-in example's pages, shown in place of these ----
  let exWrap = null;
  // The newest press wins, whatever order the examples arrive in
  let asked = 0;
  const banner = make("p", { className: "kc-viewing" });
  const back = make("button", { type: "button", className: "btn btn-ghost", textContent: "Back to yours" });
  const unreached = make("p", { className: "kc-viewing", textContent: "The example can\u2019t be reached. Check your connection, then try again." });
  unreached.setAttribute("role", "status");
  const showOwn = () => {
    asked++;
    stage.close();
    exWrap?.remove();
    exWrap = null;
    banner.remove();
    wrap.hidden = false;
    bar.classList.remove("is-viewing");
    bar.hidden = false;
    shown = sheet;
    for (const a of examples) a.removeAttribute("aria-current");
    refresh();
    layout();
  };
  // Back to yours goes with its banner, so focus returns to the example that was open
  back.addEventListener("click", () => {
    const from = examples.find((a) => a.hasAttribute("aria-current")) ?? examples[0];
    showOwn();
    from.focus({ preventScroll: true });
  });
  for (const a of examples) {
    a.removeAttribute("target");
    a.addEventListener("click", async (e) => {
      e.preventDefault();
      const mine = ++asked;
      unreached.remove();
      try {
        // The bar's loading line follows the page's arrival (js/frame.js)
        const page = fetch(a.getAttribute("href").replace(/[^/]+\.pdf$/, "sheet.json"));
        const res = await (window.n1Load?.hold(page) ?? page);
        if (!res.ok) throw new Error(String(res.status));
        const { html, title } = await res.json();
        if (mine !== asked) return;
        stage.close();
        exWrap?.remove();
        exWrap = make("div", { className: "kc-sheet-wrap kc-example-wrap" });
        exWrap.innerHTML = html;
        wrap.after(exWrap);
        wrap.hidden = true;
        // Nothing here is written on: the toolbar goes, or on a phone keeps only the page's size
        bar.classList.add("is-viewing");
        banner.replaceChildren(make("span", { textContent: title }), back);
        exWrap.before(banner);
        shown = exWrap.querySelector(".kc-sheet");
        shown.addEventListener("click", press);
        stage.watch(exWrap);
        nearing.observe(exWrap);
        for (const x of examples) x.toggleAttribute("aria-current", x === a);
        refresh();
        layout();
        banner.scrollIntoView({ block: "nearest" });
      } catch (err) {
        if (mine !== asked) return;
        // No connection: the page stays, since leaving it would only show the browser's own error. (fetch says so with a TypeError)
        if (err instanceof TypeError) (shown === sheet ? wrap : exWrap).before(unreached);
        else location.href = a.getAttribute("href");
      }
    });
  }

  // ---- Saving the pages: the browser prints them as they are, one page to a sheet, no gaps ----
  const path = [];
  // The pages are laid out without the gaps between them and printed as one drawing, Letter page after Letter page, so
  // the printer has no breaks of its own to make (css/fill.css)
  const root = document.documentElement;
  // Safari, and every browser on an iPhone, puts its own margins round a page and cuts it where its paper ends, which
  // isn't where ours do. There each page prints as a box of its own: a copy of the sheet that shows that page alone, at
  // the size that fits inside those margins and the date and address Safari prints in them (iOS 18: 0.76 does, 0.8 doesn't). Its ruled lines are drawn as boxes, since a printed
  // gradient comes out black there
  const OWN_PAPER = CSS.supports("font: -apple-system-body");
  let papers = null, rules = null;
  // Everywhere else the ruled lines of a long answer are boxes laid over the sheet: a printed gradient drops a line now
  // and then, where it falls between two of the printer's or the PDF viewer's own pixels
  const ruled = () => {
    const box = shown.getBoundingClientRect(), k = box.width / shown.offsetWidth;
    rules = make("div", { className: "kc-rules", ariaHidden: "true" });
    for (const a of shown.querySelectorAll(".f-answer")) {
      const r = a.getBoundingClientRect(), row = parseFloat(getComputedStyle(a).lineHeight);
      for (let y = row; y < a.clientHeight - row / 2; y += row) rules.append(make("i", { className: "kc-rule", style: `left: ${(r.left - box.left) / k}px; top: ${(r.top - box.top) / k + y}px; width: ${r.width / k}px` }));
    }
    shown.append(rules);
  };
  const paper = () => {
    const rules = [...shown.querySelectorAll(".f-answer")].map((a) => ({ row: parseFloat(getComputedStyle(a).lineHeight), tall: a.clientHeight }));
    const typed = [...shown.querySelectorAll("textarea, input")];
    const copy = shown.cloneNode(true);
    copy.querySelectorAll("textarea, input").forEach((el, i) => { if (el.type === "checkbox") el.checked = typed[i].checked; else el.value = typed[i].value; });
    copy.querySelectorAll(".f-answer").forEach((a, i) => {
      a.style.backgroundImage = "none";
      for (let y = rules[i].row; y < rules[i].tall - rules[i].row / 2; y += rules[i].row) a.append(make("i", { className: "kc-rule", style: `top: ${y}px` }));
    });
    for (const el of copy.querySelectorAll("[contenteditable]")) el.removeAttribute("contenteditable");
    papers = make("div", { className: "kc-papers", ariaHidden: "true" });
    const count = shown.querySelectorAll(".sheet-page").length;
    for (let n = 0; n < count; n++) {
      const one = n ? copy.cloneNode(true) : copy;
      if (n) one.querySelectorAll("textarea, input").forEach((el, i) => { if (el.type === "checkbox") el.checked = typed[i].checked; else el.value = typed[i].value; });
      one.style.setProperty("--n", n);
      const clip = make("div", { className: "kc-paper-page kc-sheet-wrap" }), page = make("div", { className: "kc-paper" });
      clip.append(one);
      page.append(clip);
      papers.append(page);
    }
    document.body.append(papers);
  };
  // A browser that never says printing ended (some apps' built-in ones) is back at the first touch or key on the page
  const BACK = ["pointerdown", "keydown"];
  const before = () => {
    if (timer) write();
    stage.close();
    root.classList.add("kc-printing");
    for (const n of path.splice(0)) n.classList.remove("kc-print-path");
    for (let n = shown; n && n !== document.body; n = n.parentElement) { n.classList.add("kc-print-path"); path.push(n); }
    paginate(shown, shown === sheet ? { move, gap: 0 } : { gap: 0 });
    papers?.remove();
    papers = null;
    rules?.remove();
    rules = null;
    if (OWN_PAPER) paper(); else ruled();
    root.classList.toggle("kc-own-paper", !!papers);
    for (const e of BACK) addEventListener(e, after, { capture: true, once: true });
  };
  const after = () => {
    for (const e of BACK) removeEventListener(e, after, { capture: true });
    root.classList.remove("kc-printing", "kc-own-paper");
    papers?.remove();
    rules?.remove();
    papers = rules = null;
    for (const n of path.splice(0)) n.classList.remove("kc-print-path");
    layout();
  };
  addEventListener("beforeprint", before);
  addEventListener("afterprint", after);
  save.addEventListener("click", (e) => {
    e.preventDefault();
    document.title = `neon1 ${head.title?.textContent.trim() || docId}${shown === sheet ? "" : " example"}`;
    // Laid out for paper here too, for a browser that prints without saying it's about to
    before();
    window.print();
  });
  // js/sheet-fit.js watches for this: without it the page says it didn't finish loading
  sheet.dataset.ready = "";
}
