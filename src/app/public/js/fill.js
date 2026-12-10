// src/app/public/js/fill.js - Forms and templates in the knowledge center are written on the page, like a document in
// a word processor. The whole document becomes editable: answers go on the drawn lines, and any heading, sentence,
// list, checklist, table, or field can be changed, added, or removed. Download PDF and Preview print what's on the
// page (js/fill-pdf.js, loaded on the first press). The draft stays in this browser (localStorage
// neon1.fill.<document id>) and never leaves it. Without scripts the page keeps its printed lines and the blank PDF.
//
// The editor is TipTap on ProseMirror (js/vendor, MIT, made by scripts/vendor-editor.sh). Taken from: Google Docs and
// Word (one document you type into under a toolbar; Tab past a table's last cell adds a row), Notion's checklists
// (Enter adds the next item, Backspace on an empty one removes it), GOV.UK's forms (the label above its answer), and
// Gmail's undo in place of a confirmation.

import { Editor } from "./vendor/tiptap-3.35.2.min.js";
import { fromPage, extensions } from "./doc-model.js";

const text = document.querySelector(".kc-text[data-fill]");
const actions = document.querySelector(".kc-actions");

const make = (tag, props = {}, kids = []) => {
  const el = Object.assign(document.createElement(tag), props);
  for (const k of kids) el.append(k);
  return el;
};
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

// ---- The editor ----
if (text && actions) {
  const docId = text.dataset.fill;
  const KEY = `neon1.fill.${docId}`;
  const original = fromPage(text);
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; } };
  const saved = read();
  const start = saved?.v === 2 && saved.doc ? saved.doc : original;
  const title = document.querySelector("h1")?.textContent.trim() ?? "Document";

  text.replaceChildren();
  const editor = new Editor({
    element: { mount: text },
    injectCSS: false,
    content: start,
    editorProps: { attributes: { class: "kc-text doc kc-editing", "data-fill": docId, "aria-label": title, spellcheck: "true" } },
    extensions: extensions(),
  });
  // "On this page" finds its headings again in the editor's copy of the document
  document.dispatchEvent(new CustomEvent("kc:content"));

  // ---- Saving: the whole document, a moment after each change ----
  let timer = 0;
  let dirty = saved?.v === 2;
  const write = () => {
    clearTimeout(timer);
    try {
      if (!dirty) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, JSON.stringify({ v: 2, doc: editor.getJSON() }));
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
    { id: "link", label: "Link", on: ["link"], run: (c) => {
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
  text.before(bar);
  syncTools();
  // On narrower screens the toolbar waits at the foot of the screen while writing, above the keyboard if one is open
  const writing = () => {
    const on = text.contains(document.activeElement) || bar.contains(document.activeElement);
    bar.classList.toggle("is-writing", on);
    document.documentElement.classList.toggle("kc-writing", on);
  };
  document.addEventListener("focusin", writing);
  document.addEventListener("focusout", () => setTimeout(writing, 0));
  const vv = window.visualViewport;
  const lift = () => { bar.style.bottom = vv ? `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px` : ""; };
  vv?.addEventListener("resize", lift);
  vv?.addEventListener("scroll", lift);

  // ---- The actions: the filled PDF first, then the example and the blank one, and a way to start over ----
  const blankLink = actions.querySelector("a[download]");
  const preview = actions.querySelector("a[target]:not(.kc-example)");
  const examples = [...actions.querySelectorAll(".kc-example")];
  const blankHref = blankLink?.getAttribute("href");
  const DOWN = "M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14";
  const OPEN = "M14 4h6v6M20 4l-9 9M18 14v5H5V6h5";
  const dl = make("button", { type: "button", className: "btn btn-primary", innerHTML: `${icon(DOWN)}Download PDF` });
  const pv = make("button", { type: "button", className: "btn btn-outline", innerHTML: `${icon(OPEN)}Preview` });
  const blank = make("a", { className: "btn btn-ghost kc-blank", href: blankHref ?? "#", textContent: "Blank PDF" });
  blank.setAttribute("download", "");
  const clear = make("button", { type: "button", className: "btn btn-ghost kc-clear", textContent: "Start over" });
  const status = make("p", { className: "helper kc-fill-status", role: "status" });
  status.setAttribute("aria-live", "polite");
  blankLink?.remove();
  preview?.remove();
  const quiet = make("div", { className: "kc-actions-quiet" }, [...examples, ...(blankHref ? [blank] : []), clear]);
  actions.prepend(dl, pv, quiet);
  actions.after(status);
  actions.classList.add("kc-actions-fill");

  // Starting over puts the printed document back and offers the draft again for a few seconds, instead of asking first
  let undo = null;
  let undoTimer = 0;
  const refresh = () => { clear.hidden = !dirty && !undo; };
  const reset = () => { undo = null; clear.textContent = "Start over"; status.textContent = ""; refresh(); };
  editor.on("update", () => {
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(() => { write(); document.dispatchEvent(new CustomEvent("kc:content")); }, 300);
    if (undo) { clearTimeout(undoTimer); reset(); }
    refresh();
  });
  refresh();
  clear.addEventListener("click", () => {
    clearTimeout(undoTimer);
    if (undo) {
      editor.commands.setContent(undo, { emitUpdate: false });
      dirty = true;
      write();
      reset();
      return;
    }
    undo = editor.getJSON();
    editor.commands.setContent(original, { emitUpdate: false });
    dirty = false;
    write();
    clear.textContent = "Undo";
    status.textContent = "Back to the printed version.";
    refresh();
    undoTimer = setTimeout(reset, 8000);
  });

  // ---- The PDF of what's written, built in the browser ----
  let lib = null;
  const pdf = async (mode) => {
    write();
    lib ??= import("./fill-pdf.js");
    const win = mode === "preview" ? window.open("", "_blank") : null;
    dl.disabled = pv.disabled = true;
    status.classList.remove("warn");
    status.textContent = "Making the PDF…";
    try {
      const { build } = await lib;
      const blob = await build(text, document.querySelector(".kc-doc-head"));
      const url = URL.createObjectURL(blob);
      if (win) win.location.href = url;
      else {
        const a = make("a", { href: url, download: `neon1-${docId.replace(/^(forms|templates)-/, "")}-filled.pdf` });
        document.body.append(a);
        a.click();
        a.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      status.textContent = "";
    } catch (err) {
      win?.close();
      status.textContent = "The PDF didn't build. Try again, or use the blank PDF.";
      status.classList.add("warn");
      console.error(err);
    } finally {
      dl.disabled = pv.disabled = false;
    }
  };
  dl.addEventListener("click", () => pdf("download"));
  pv.addEventListener("click", () => pdf("preview"));
}
