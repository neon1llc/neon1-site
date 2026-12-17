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
// Backspace on an empty one removes it), GOV.UK's forms (the label above its answer), and Gmail's undo in place of a
// confirmation.

import { Editor, Extension, Plugin, PluginKey, Decoration, DecorationSet } from "./vendor/tiptap-3.35.2.min.js";
import { fromPage, extensions } from "./doc-model.js";
import { paginate, fit } from "./sheet.js";

const sheet = document.querySelector(".kc-sheet[data-fill]");
const body = sheet?.querySelector(":scope > .doc");
const actions = document.querySelector(".kc-actions");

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
  const original = fromPage(body);
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; } };
  const saved = read();
  const draft = saved?.v === 3 || saved?.v === 2 ? saved : null;

  // ---- The title block: the title and the day it was filled in are written in place ----
  const head = {
    title: sheet.querySelector(".titles h1"),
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
    if (draft?.head?.[k] != null) el.textContent = draft.head[k];
    // One line each: Enter moves on into the document
    el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); editor.commands.focus("start"); } });
    el.addEventListener("input", () => changed());
  }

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
  const move = (pushes) => {
    const decos = [];
    for (const el of sheet.querySelectorAll(".kc-push")) if (!body.contains(el) && !pushes.has(el)) { el.classList.remove("kc-push"); el.style.removeProperty("--push"); }
    for (const [el, px] of pushes) {
      const pos = body.contains(el) ? nodeAt(el) : null;
      if (pos === null) { el.classList.add("kc-push"); el.style.setProperty("--push", `${px}px`); continue; }
      decos.push(Decoration.node(pos, pos + editor.state.doc.nodeAt(pos).nodeSize, { class: "kc-push", style: `--push: ${px}px` }));
    }
    editor.view.dispatch(editor.state.tr.setMeta(pages, DecorationSet.create(editor.state.doc, decos)).setMeta("addToHistory", false));
  };

  body.replaceChildren();
  // The line being typed stays clear of what is fixed over the page: the top bar and the docked index or toolbar above,
  // and on narrower screens the toolbar at the foot. Read at each scroll, since a zoom or a turn of the phone changes them
  const room = {
    left: 5, right: 5,
    get top() {
      if ((window.visualViewport?.scale ?? 1) > 1.01) return 8;
      const under = docked.matches ? document.querySelector(".kc-toc-fold.docked > summary") : bar;
      return 64 + (under?.offsetHeight ?? 0) + 8;
    },
    get bottom() { return docked.matches ? bar.getBoundingClientRect().height + 8 : 8; },
  };
  const editor = new Editor({
    element: { mount: body },
    injectCSS: false,
    content: draft?.doc ?? original,
    editorProps: { scrollMargin: room, scrollThreshold: room, attributes: { class: "doc kc-editing", "aria-label": head.title?.textContent.trim() || "Document", spellcheck: "true" } },
    extensions: [...extensions(), Pages],
  });

  // ---- Laying out: after each change, when fonts arrive, and when the screen changes size ----
  let shown = sheet;
  let queued = false;
  let typed = false;
  // While printing, the pages laid out for paper stay as they are: the printer's own resizes don't redo them
  const layout = () => {
    if (queued || document.documentElement.classList.contains("kc-printing")) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      paginate(shown, shown === sheet ? { move } : {});
      fit(shown);
      // A line pushed onto the next page while it is being typed takes the screen with it
      if (typed && editor.isFocused) editor.view.dispatch(editor.state.tr.scrollIntoView());
      typed = false;
      // "On this page" finds its headings again in the redrawn pages
      document.dispatchEvent(new CustomEvent("kc:content"));
    });
  };
  layout();
  document.fonts?.ready.then(layout);
  // Only a new width moves the page breaks: a phone's bars showing and hiding as it scrolls change just the height
  let width = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; layout(); } });
  sheet.addEventListener("load", layout, true);

  // ---- Saving: the whole document, a moment after each change ----
  let timer = 0;
  let dirty = !!draft;
  const headNow = () => Object.fromEntries(Object.entries(head).map(([k, el]) => [k, el?.textContent ?? ""]));
  const write = () => {
    clearTimeout(timer);
    try {
      if (!dirty) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, JSON.stringify({ v: 3, doc: editor.getJSON(), head: headNow() }));
    } catch { /* storage blocked: the page still works, it just won't remember */ }
  };
  addEventListener("pagehide", write);

  // ---- The toolbar: what a word processor offers that a form needs ----
  const P = {
    undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
    redo: "m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
    bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7zm0 7h7a3.5 3.5 0 0 1 0 7H7z",
    italic: "M10 5h8M6 19h8M14 5l-4 14",
    link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
    h: "M6 5v14M18 5v14M6 12h12",
    ul: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
    ol: "M10 6h10M10 12h10M10 18h10M4 4h1v4M4 10.5a1 1 0 0 1 2 .5L4 14h2M4 16h2l-1 1.5a1 1 0 1 1-1 1.5",
    task: "M4 5h5v5H4zM13 7.5h7M4 14l2 2 3.5-3.5M13 16.5h7",
    field: "M4 6h6M4 11h16v5H4z",
    table: "M3 5h18v14H3zM3 10h18M3 15h18M9 5v14M15 5v14",
    rowAdd: "M3 4h18v9H3zM3 8.5h18M12 16v5M9.5 18.5h5",
    colAdd: "M3 3h9v18H3zM7.5 3v18M16 12h5M18.5 9.5v5",
    rowDel: "M3 4h18v9H3zM3 8.5h18M9.5 18.5h5",
    colDel: "M3 3h9v18H3zM7.5 3v18M16 12h5",
  };
  const tools = [
    { id: "undo", label: "Undo", run: (c) => c.undo(), can: () => editor.can().undo() },
    { id: "redo", label: "Redo", run: (c) => c.redo(), can: () => editor.can().redo() },
    "|",
    { id: "bold", label: "Bold", run: (c) => c.toggleBold(), on: ["bold"] },
    { id: "italic", label: "Italic", run: (c) => c.toggleItalic(), on: ["italic"] },
    { id: "link", label: "Add link", on: ["link"], run: (c) => {
      const href = prompt("Link address", editor.getAttributes("link").href ?? "");
      if (href === null) return c;
      return href.trim() ? c.extendMarkRange("link").setLink({ href: href.trim() }) : c.extendMarkRange("link").unsetLink();
    } },
    "|",
    { id: "h", label: "Heading", run: (c) => c.toggleHeading({ level: 2 }), on: ["heading", { level: 2 }] },
    { id: "ul", label: "Bulleted list", run: (c) => c.toggleBulletList(), on: ["bulletList"] },
    { id: "ol", label: "Numbered list", run: (c) => c.toggleOrderedList(), on: ["orderedList"] },
    { id: "task", label: "Checklist", run: (c) => c.toggleTaskList(), on: ["taskList"] },
    { id: "field", label: "Add a field", run: (c) => c.insertContent({ type: "fields", content: [{ type: "field", content: [{ type: "fieldLabel" }, { type: "fieldAnswer" }] }] }) },
    { id: "table", label: "Add a table", run: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }), outside: true },
    { id: "rowAdd", label: "Add a row", run: (c) => c.addRowAfter(), inside: true },
    { id: "colAdd", label: "Add a column", run: (c) => c.addColumnAfter(), inside: true },
    { id: "rowDel", label: "Remove the row", run: (c) => c.deleteRow(), inside: true },
    { id: "colDel", label: "Remove the column", run: (c) => c.deleteColumn(), inside: true },
  ];
  const bar = make("div", { className: "kc-tools", role: "toolbar" });
  bar.setAttribute("aria-label", "Formatting");
  const buttons = [];
  for (const t of tools) {
    if (t === "|") { bar.append(make("span", { className: "kc-tools-sep" })); continue; }
    const b = make("button", { type: "button", className: "kc-tool", title: t.label, innerHTML: icon(P[t.id]) });
    b.setAttribute("aria-label", t.label);
    if (t.on) b.setAttribute("aria-pressed", "false");
    // A press never takes the cursor out of the document
    b.addEventListener("pointerdown", (e) => e.preventDefault());
    b.addEventListener("click", () => t.run(editor.chain().focus()).run());
    buttons.push([b, t]);
    bar.append(b);
  }
  let wasInTable = false;
  const syncTools = () => {
    const inTable = editor.isActive("table");
    for (const [b, t] of buttons) {
      if (t.inside) b.hidden = !inTable;
      if (t.outside) b.hidden = inTable;
      if (t.on) b.setAttribute("aria-pressed", String(editor.isActive(...t.on)));
      if (t.can) b.disabled = !t.can();
    }
    // Stepping into a table brings its row and column tools into view on a toolbar that scrolls sideways
    if (inTable && !wasInTable) buttons.find(([, t]) => t.inside)?.[0].scrollIntoView({ block: "nearest", inline: "center" });
    wasInTable = inTable;
  };
  editor.on("transaction", syncTools);
  const wrap = sheet.parentElement;
  wrap.before(bar);
  syncTools();
  // On narrower screens the toolbar waits at the foot of the screen while writing, above the keyboard if one is open
  const writing = () => {
    const on = sheet.contains(document.activeElement) || bar.contains(document.activeElement);
    bar.classList.toggle("is-writing", on);
    if (on) lift();
    document.documentElement.classList.toggle("kc-writing", on);
  };
  document.addEventListener("focusin", writing);
  document.addEventListener("focusout", () => setTimeout(writing, 0));
  // It holds the foot of what's on screen, not of the page: above the keyboard, and when the reader pinches in it
  // stays at its own size along the zoomed view's foot, as Google Docs' mobile toolbar does (visualViewport gives the
  // view's place and zoom inside the page; the bar is drawn 1/zoom smaller across zoom times the width)
  const vv = window.visualViewport;
  const docked = matchMedia("(max-width: 1139px)");
  const lift = () => {
    if (!vv || !docked.matches) { bar.style.removeProperty("width"); bar.style.removeProperty("transform"); return; }
    const k = vv.scale;
    bar.style.width = `${vv.width * k}px`;
    bar.style.transform = `translate(${vv.offsetLeft}px, ${vv.offsetTop + vv.height - bar.offsetHeight / k}px) scale(${1 / k})`;
  };
  vv?.addEventListener("resize", lift);
  vv?.addEventListener("scroll", lift);
  docked.addEventListener("change", lift);
  lift();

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
  quiet.append(clear);
  actions.after(status);

  // Starting over puts the printed document back and offers the draft again for a few seconds, instead of asking first
  let undo = null;
  let undoTimer = 0;
  const refresh = () => { clear.hidden = !dirty && !undo; };
  const reset = () => { undo = null; clear.textContent = "Start over"; status.textContent = ""; refresh(); };
  const changed = () => {
    dirty = true;
    // A filled-in document carries the day it was filled in, until someone writes another
    if (head.filled && !head.filled.textContent.trim() && document.activeElement !== head.filled) head.filled.textContent = today();
    clearTimeout(timer);
    timer = setTimeout(write, 300);
    if (undo) { clearTimeout(undoTimer); reset(); }
    refresh();
    typed = true;
    layout();
  };
  editor.on("update", changed);
  refresh();
  const setHead = (values) => { for (const [k, el] of Object.entries(head)) if (el) el.textContent = values[k] ?? ""; };
  clear.addEventListener("click", () => {
    clearTimeout(undoTimer);
    if (undo) {
      editor.commands.setContent(undo.doc, { emitUpdate: false });
      setHead(undo.head);
      dirty = true;
      write();
      reset();
      layout();
      return;
    }
    undo = { doc: editor.getJSON(), head: headNow() };
    editor.commands.setContent(original, { emitUpdate: false });
    setHead(headOriginal);
    dirty = false;
    write();
    clear.textContent = "Undo";
    status.textContent = "Started over. Undo brings your writing back.";
    refresh();
    layout();
    undoTimer = setTimeout(reset, 8000);
  });

  // ---- Examples: a filled-in example's pages, shown in place of these ----
  let exWrap = null;
  const banner = make("p", { className: "kc-viewing" });
  const back = make("button", { type: "button", className: "btn btn-ghost", textContent: "Back to yours" });
  const showOwn = () => {
    exWrap?.remove();
    exWrap = null;
    banner.remove();
    wrap.hidden = false;
    bar.hidden = false;
    shown = sheet;
    for (const a of examples) a.removeAttribute("aria-current");
    layout();
  };
  back.addEventListener("click", showOwn);
  for (const a of examples) {
    a.removeAttribute("target");
    a.addEventListener("click", async (e) => {
      e.preventDefault();
      try {
        const res = await fetch(a.getAttribute("href").replace(/[^/]+\.pdf$/, "sheet.json"));
        if (!res.ok) throw new Error(String(res.status));
        const { html, title } = await res.json();
        exWrap?.remove();
        exWrap = make("div", { className: "kc-sheet-wrap kc-example-wrap" });
        exWrap.innerHTML = html;
        wrap.after(exWrap);
        wrap.hidden = true;
        bar.hidden = true;
        banner.replaceChildren(make("span", { textContent: title }), back);
        exWrap.before(banner);
        shown = exWrap.querySelector(".kc-sheet");
        for (const x of examples) x.toggleAttribute("aria-current", x === a);
        layout();
        banner.scrollIntoView({ block: "nearest" });
      } catch {
        location.href = a.getAttribute("href");
      }
    });
  }

  // ---- Saving the pages: the browser prints them as they are, one page to a sheet, no gaps ----
  const path = [];
  // The pages are laid out for paper first, then kc-paper turns each moved block into a new sheet of paper; laying
  // out again with that on would measure the paper's layout, not the page's (some browsers fire beforeprint twice)
  const root = document.documentElement;
  const before = () => {
    write();
    root.classList.remove("kc-paper");
    root.classList.add("kc-printing");
    for (const n of path.splice(0)) n.classList.remove("kc-print-path");
    for (let n = shown; n && n !== document.body; n = n.parentElement) { n.classList.add("kc-print-path"); path.push(n); }
    paginate(shown, shown === sheet ? { move, gap: 0 } : { gap: 0 });
    root.classList.add("kc-paper");
  };
  const after = () => {
    root.classList.remove("kc-printing", "kc-paper");
    for (const n of path.splice(0)) n.classList.remove("kc-print-path");
    layout();
  };
  addEventListener("beforeprint", before);
  addEventListener("afterprint", after);
  save.addEventListener("click", (e) => {
    e.preventDefault();
    document.title = `neon1 ${head.title?.textContent.trim() || docId}${shown === sheet ? "" : " example"}`;
    window.print();
  });
}
