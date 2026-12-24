// src/app/public/js/doc-model.js - The document model every neon1 document is written in: what the printed page's
// markup means (scripts/doc-page.mjs and forms-lib.mjs draw it from the corpus Markdown), as the editor's schema. It
// reads that markup and writes the same markup back, so knowledge/print.css styles the page being written exactly as
// it styles the PDF. Nothing here knows any one document: a new form or template, or a new kind of block, is handled by
// the markup it produces and the node that reads it. Pipeline and rules: docs/design/documents.md.

import { Node, Extension, mergeAttributes, StarterKit, TableKit, TaskList, TaskItem, Placeholder, TextSelection, Plugin, PluginKey, Decoration, DecorationSet } from "./vendor/tiptap-3.35.2.min.js";

// Element builder: properties assigned, children appended
const make = (tag, props = {}, kids = []) => {
  const el = Object.assign(document.createElement(tag), props);
  for (const k of kids) el.append(k);
  return el;
};

// ---- The printed document, as the HTML the editor reads ----
// scripts/forms-lib.mjs draws a field as a label over one or more empty lines; here it becomes a label over an answer
// as tall as those lines. Checklists become task lists, and the outbound-link arrow wrappers fall away (the link keeps
// its class, so the arrow is still drawn)
export function fromPage(root) {
  const doc = root.cloneNode(true);
  for (const el of doc.querySelectorAll(".kc-sr")) el.remove();
  for (const el of doc.querySelectorAll("span.ext-end, span.lc, span.field")) el.replaceWith(...el.childNodes);
  for (const f of doc.querySelectorAll(".f")) {
    const lines = Math.max(1, f.querySelectorAll(".f-line").length);
    const out = make("div", { className: "f", innerHTML: `<span class="f-label">${f.querySelector(".f-label")?.innerHTML ?? ""}</span><div class="f-answer"><p>${f.querySelector(".f-filled")?.innerHTML ?? ""}</p></div>` });
    // As many lines as print, so the page breaks where the PDF's do; an answer that runs longer adds lines
    out.dataset.lines = String(lines);
    out.dataset.kind = [...f.classList].filter((c) => c !== "f").join(" ");
    f.replaceWith(out);
  }
  for (const ul of doc.querySelectorAll("ul")) {
    if (!ul.querySelector(":scope > li.task")) continue;
    ul.dataset.type = "taskList";
    for (const li of [...ul.querySelectorAll(":scope > li")]) {
      const label = li.querySelector("label") ?? li;
      const box = label.querySelector("input[type=checkbox]");
      const checked = !!box?.hasAttribute("checked");
      box?.remove();
      const item = make("li", { innerHTML: `<p>${label.innerHTML.trim()}</p>` });
      item.dataset.type = "taskItem";
      item.dataset.checked = String(checked);
      li.replaceWith(item);
    }
  }
  return doc.innerHTML;
}

// ---- A draft against the document it was written on ----
const textOf = (n) => n.text ?? (n.content ?? []).map(textOf).join("");
const EMPTY = () => [{ type: "paragraph" }];
const isEmpty = (nodes) => !(nodes ?? []).some((n) => textOf(n).trim() || (n.content ?? []).length);

// An answer holds paragraphs and lists. In a draft from before it could take lists its text sat in it directly, so it
// goes into a paragraph here
export function upgrade(doc) {
  const walk = (n) => {
    if (n.type === "fieldAnswer" && (n.content ?? []).every((k) => ["text", "hardBreak", "blank", "check"].includes(k.type))) n.content = [{ type: "paragraph", ...(n.content?.length ? { content: n.content } : {}) }];
    else (n.content ?? []).forEach(walk);
  };
  if (doc) walk(doc);
  return doc;
}

// Every place to write in a document (as the editor's JSON), each under a name that stays the same from one edition to
// the next: the field's label, the words around a blank, the row and column of a cell, the words of a checklist item.
// A name used more than once is numbered in order
function places(doc) {
  const seen = new Map(), out = new Map();
  // Records a place under its normalized name, numbering repeats in order
  const add = (name, at) => {
    const key = name.replace(/\s+/g, " ").trim().toLowerCase(), n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    out.set(`${key} ${n}`, { name: name.trim(), ...at });
  };
  // Walks the document tree, carrying the nearby words, the signing party, and the table cell down to each place
  const walk = (n, around, party, cell = "") => {
    const kids = n.content ?? [];
    if (n.type === "sign") party = textOf(kids[0] ?? {});
    if (n.type === "field") {
      const [label, answer] = kids;
      if (answer) add(`${party} ${textOf(label ?? {})}`, { filled: !isEmpty(answer.content), get: () => answer.content, set: (v) => { answer.content = v; } });
    } else if (n.type === "taskItem") add(`task ${textOf(kids[0] ?? {})}`, { filled: !!n.attrs?.checked, get: () => n.attrs?.checked, set: (v) => { n.attrs = { ...n.attrs, checked: v }; } });
    else if (n.type === "blank") add(`blank ${cell} ${around}`, { filled: !!n.attrs?.value?.trim(), get: () => n.attrs?.value, set: (v) => { n.attrs = { ...n.attrs, value: v }; } });
    if (n.type === "table") {
      const heads = (kids[0]?.content ?? []).map(textOf);
      kids.forEach((row) => (row.content ?? []).forEach((c, i) => walk(c, "", party, `${i ? textOf(row.content[0]) : ""} ${heads[i] ?? ""}`)));
      return;
    }
    const text = ["paragraph", "heading"].includes(n.type) && textOf(n).trim() ? textOf(n) : around;
    kids.forEach((k, i) => {
      if (k.type === "check") add(`choice ${cell} ${textOf(kids[i + 1] ?? {})}`, { filled: !!k.attrs?.on, get: () => k.attrs?.on, set: (v) => { k.attrs = { ...k.attrs, on: v }; } });
      else walk(k, text, party, cell);
    });
  };
  walk(doc, "", "");
  return out;
}

// A document without what was written in its places, as one string: two with the same bones differ only in answers
export function bones(doc) {
  const bare = structuredClone(doc);
  for (const p of places(bare).values()) if (p.filled) p.set(Array.isArray(p.get()) ? EMPTY() : typeof p.get() === "boolean" ? false : "");
  return JSON.stringify(bare);
}

// Moves what was written in an earlier edition into the document as it is now: { doc, count } with how many answers it
// had. When some have no place left, doc is null and the draft is best shown as it was; one that can't be shown
// (readable is false) gets them at the end instead, each under its old label
export function carry(from, to, readable) {
  const doc = structuredClone(to), now = places(doc);
  let count = 0;
  const left = [];
  for (const [key, p] of places(from)) {
    if (!p.filled) continue;
    count++;
    const home = now.get(key);
    if (home) home.set(p.get());
    else left.push(p);
  }
  if (left.length && readable) return { doc: null, count };
  for (const p of left) doc.content.push({ type: "paragraph", content: [{ type: "text", text: `${p.name}: ${Array.isArray(p.get()) ? textOf({ content: p.get() }) : p.get() === true ? "yes" : p.get()}` }] });
  return { doc, count };
}

// ---- What a form is made of, beyond ordinary text ----
// Global classes, so the page's styles (callout kinds, steps, compare tables) and the PDF keep reading them
const Classes = Extension.create({
  name: "classes",
  addGlobalAttributes: () => [
    { types: ["paragraph", "heading", "bulletList", "orderedList", "listItem", "blockquote", "table", "tableCell", "tableHeader"], attributes: { class: { default: null } } },
    { types: ["heading"], attributes: { id: { default: null } } },
  ],
});
const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes: () => ({ class: { default: "callout note" } }),
  parseHTML: () => [{ tag: "aside.callout", priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => ["aside", HTMLAttributes, 0],
});
// A row of fields, each a label over its answer. An answer drawn over several lines takes paragraphs, and any answer lists
const Fields = Node.create({
  name: "fields",
  group: "block",
  content: "field+",
  parseHTML: () => [{ tag: "div.fields", priority: 60 }],
  renderHTML: () => ["div", { class: "fields" }, 0],
});
const Field = Node.create({
  name: "field",
  content: "fieldLabel fieldAnswer",
  isolating: true,
  addAttributes: () => ({
    lines: { default: 1, parseHTML: (el) => Number(el.dataset.lines) || 1, renderHTML: (a) => ({ "data-lines": Math.min(a.lines, 8) }) },
    kind: { default: "", parseHTML: (el) => el.dataset.kind ?? "", renderHTML: () => ({}) },
  }),
  parseHTML: () => [{ tag: "div.f", priority: 60 }],
  renderHTML: ({ node, HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { class: `f ${node.attrs.kind}`.trim() }), 0],
});
const FieldLabel = Node.create({
  name: "fieldLabel",
  content: "text*",
  marks: "",
  isolating: true,
  parseHTML: () => [{ tag: "span.f-label", priority: 60 }],
  renderHTML: () => ["span", { class: "f-label" }, 0],
});
const FieldAnswer = Node.create({
  name: "fieldAnswer",
  content: "(paragraph | bulletList | orderedList | taskList)+",
  isolating: true,
  parseHTML: () => [{ tag: "span.f-answer", priority: 60 }, { tag: "div.f-answer", priority: 60 }],
  // The answer is the printed line itself, so the page's line and the PDF's are one
  renderHTML: () => ["div", { class: "f-line f-answer" }, 0],
});
// A signer's fields (name, title, signature, date), kept on one page together (scripts/forms-lib.mjs signoff)
const Signoff = Node.create({
  name: "signoff",
  group: "block",
  content: "block+",
  parseHTML: () => [{ tag: "div.signoff", priority: 60 }],
  renderHTML: () => ["div", { class: "signoff" }, 0],
});
// Signature blocks: one per party, side by side, each a name over its fields
const SignBlocks = Node.create({
  name: "signBlocks",
  group: "block",
  content: "sign+",
  parseHTML: () => [{ tag: "div.sign-blocks", priority: 60 }],
  renderHTML: () => ["div", { class: "sign-blocks" }, 0],
});
const Sign = Node.create({
  name: "sign",
  content: "signParty field+",
  isolating: true,
  parseHTML: () => [{ tag: "div.sign", priority: 60 }],
  renderHTML: () => ["div", { class: "sign" }, 0],
});
const SignParty = Node.create({
  name: "signParty",
  content: "inline*",
  parseHTML: () => [{ tag: "p.sign-party", priority: 60 }],
  renderHTML: () => ["p", { class: "sign-party" }, 0],
});
// A blank in a sentence or a table cell: a small box in the line, as wide as what's typed
const blankName = (input) => {
  const cell = input.closest("td, th");
  if (cell) {
    const row = cell.parentElement;
    const col = [...row.children].indexOf(cell);
    const head = cell.closest("table").querySelector("tr")?.children[col]?.textContent.trim() ?? "";
    const first = col > 0 ? row.children[0].textContent.trim() : "";
    return [first, head].filter(Boolean).join(", ") || "Cell";
  }
  return input.closest("p, li")?.textContent.trim().slice(0, 60) || "Blank";
};
const Blank = Node.create({
  name: "blank",
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,
  addAttributes: () => ({
    value: { default: "", parseHTML: (el) => el.dataset.value ?? "", renderHTML: (a) => ({ "data-value": a.value }) },
    // Alone in its paragraph, item, or cell, a blank is a whole line to write on (forms-lib marks it blank-line)
    line: { default: false, parseHTML: (el) => el.classList.contains("blank-line"), renderHTML: () => ({}) },
  }),
  parseHTML: () => [{ tag: "span.blank", priority: 60 }],
  renderHTML: ({ node, HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes, { class: node.attrs.line ? "blank blank-line" : "blank" })],
  addNodeView: () => ({ node, getPos, editor }) => {
    const input = make("input", { type: "text", className: "blank f-inline", size: 1, value: node.attrs.value, autocomplete: "off" });
    input.addEventListener("input", () => {
      const pos = getPos();
      if (typeof pos === "number") editor.view.dispatch(editor.view.state.tr.setNodeMarkup(pos, undefined, { value: input.value }));
    });
    // The document's cursor follows into the box, so the toolbar offers what fits there (a table's rows, say)
    input.addEventListener("focus", () => {
      const pos = getPos();
      if (typeof pos === "number") editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.near(editor.view.state.doc.resolve(pos + 1))));
    });
    // Enter leaves the box for the text after it
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const pos = getPos();
      if (typeof pos === "number") editor.chain().focus().setTextSelection(pos + 1).run();
    });
    // A blank alone in its paragraph, item, or cell is a full-width line, as it prints; words written around it
    // put it back in the sentence
    const solo = () => {
      const pos = getPos();
      if (typeof pos === "number") input.classList.toggle("blank-line", editor.state.doc.resolve(pos).parent.childCount === 1);
    };
    requestAnimationFrame(() => { input.setAttribute("aria-label", blankName(input)); solo(); });
    return {
      dom: input,
      update: (n) => {
        if (n.type.name !== "blank") return false;
        if (input.value !== n.attrs.value) input.value = n.attrs.value;
        solo();
        return true;
      },
      stopEvent: () => true,
      ignoreMutation: () => true,
    };
  },
});

// A choice's box, ticked in place. Boxes in one cell or sentence answer one question, so ticking one clears the rest
const Check = Node.create({
  name: "check",
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,
  addAttributes: () => ({ on: { default: false, parseHTML: (el) => el.classList.contains("on"), renderHTML: () => ({}) } }),
  parseHTML: () => [{ tag: "span.check", priority: 60 }],
  renderHTML: ({ node }) => ["span", { class: node.attrs.on ? "check on" : "check" }],
  addNodeView: () => ({ node, getPos, editor }) => {
    const input = make("input", { type: "checkbox", className: "check", checked: node.attrs.on });
    input.classList.toggle("on", node.attrs.on);
    input.addEventListener("change", () => {
      const pos = getPos();
      if (typeof pos !== "number") return;
      const { state } = editor.view, $pos = state.doc.resolve(pos), tr = state.tr;
      $pos.parent.forEach((n, at) => {
        const here = $pos.start() + at;
        if (n.type.name === "check" && n.attrs.on !== (here === pos && input.checked)) tr.setNodeMarkup(here, undefined, { on: here === pos && input.checked });
      });
      editor.view.dispatch(tr);
    });
    requestAnimationFrame(() => {
      const row = input.closest("tr")?.children[0]?.textContent.trim();
      const word = input.nextSibling?.textContent?.trim() ?? "";
      input.setAttribute("aria-label", [row, word].filter(Boolean).join(", ") || "Choice");
    });
    return {
      dom: input,
      update: (n) => {
        if (n.type.name !== "check") return false;
        input.checked = n.attrs.on;
        input.classList.toggle("on", n.attrs.on);
        return true;
      },
      stopEvent: () => true,
      ignoreMutation: () => true,
    };
  },
});

// On a phone a table to write in, or of three or more columns, shows each row as a group (css/fill.css .kc-flow), each
// cell under its column's name, written here since a stylesheet can't read it from another row. A first column with
// nothing to write in is the row's own name
const cellNames = (doc) => {
  const decos = [];
  doc.descendants((table, at) => {
    if (table.type.name !== "table") return true;
    const heads = [];
    table.firstChild.forEach((c) => heads.push(c.type.name === "tableHeader" ? c.textContent.trim() : ""));
    const writes = new Set();
    table.forEach((row) => row.forEach((cell, _, c) => cell.descendants((n) => { if (n.type.name === "blank") writes.add(c); })));
    if (heads.length < 3 && !writes.size) return false;
    table.forEach((row, rowAt, r) => {
      if (r) row.forEach((cell, cellAt, c) => {
        const pos = at + 1 + rowAt + 1 + cellAt;
        if (heads[c] && (c || writes.has(0))) decos.push(Decoration.node(pos, pos + cell.nodeSize, { "data-label": heads[c] }));
      });
    });
    return false;
  });
  return DecorationSet.create(doc, decos);
};
const CellNames = Extension.create({
  name: "cellNames",
  addProseMirrorPlugins: () => [new Plugin({
    key: new PluginKey("cellNames"),
    state: { init: (_, state) => cellNames(state.doc), apply: (tr, set) => (tr.docChanged ? cellNames(tr.doc) : set) },
    props: { decorations(state) { return this.getState(state); } },
  })],
});

// ---- List styles: every way neon1 draws a list, each one a choice in the toolbar (js/fill.js) ----
// A style is a list node and the class the printed page's styles read (shared/doc.css, knowledge/print.css), so what is
// picked here prints as the same list does in any document. A new style is a line here and its rule in those files
export const LISTS = {
  bullets: { type: "bulletList", class: null },
  numbers: { type: "orderedList", class: null },
  steps: { type: "orderedList", class: "steps" },
  checks: { type: "taskList", class: null },
};
const styleOf = (node) => Object.keys(LISTS).find((k) => LISTS[k].type === node.type.name && (LISTS[k].class === "steps") === /\bsteps\b/.test(node.attrs.class ?? "")) ?? null;
// The innermost list around the selection: { node, pos, style }, or null
export function listAt(state) {
  const { $from, to } = state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const style = $from.end(d) >= to && styleOf($from.node(d));
    if (style) return { node: $from.node(d), pos: $from.before(d), style };
  }
  return null;
}
// Whether a list can go here: anywhere but a field's label and a signer's name
export const takesList = (state) => !["fieldLabel", "signParty"].includes(state.selection.$from.parent.type.name);
// Gives the lines selected a list style: the style they already have turns them back into plain text, one kind of
// list becomes another in place, and lines beside a list never join it, since it may be of another style
export function setList(editor, style) {
  if (!takesList(editor.state)) return false;
  const want = LISTS[style], here = listAt(editor.state), chain = editor.chain().focus();
  if (here?.style === style) return chain.liftListItem(style === "checks" ? "taskItem" : "listItem").run();
  if (here && here.style !== "checks" && style !== "checks") {
    return chain.command(({ tr, state }) => { tr.setNodeMarkup(here.pos, state.schema.nodes[want.type], { class: want.class }); return true; }).run();
  }
  // A checklist's items are of another kind, so its lines go back to text and are wrapped again
  return chain.clearNodes().wrapInList(want.type, want.class ? { class: want.class } : {}).run();
}
// A step that opens in bold prints that lead on a line of its own (shared/doc.css), without the space after it. The
// stylesheet can't tell a lead from bold further along, so the item says when it has one
const stepLeads = (doc) => {
  const decos = [];
  doc.descendants((list, at) => {
    if (styleOf(list) !== "steps") return !list.isTextblock;
    list.forEach((item, itemAt) => {
      const text = item.firstChild, pos = at + 1 + itemAt;
      if (!text?.firstChild?.marks.some((m) => m.type.name === "bold")) return;
      decos.push(Decoration.node(pos, pos + item.nodeSize, { "data-lead": "" }));
      let end = 0;
      text.forEach((n, off) => { if (end === off && n.marks.some((m) => m.type.name === "bold")) end = off + n.nodeSize; });
      const next = text.nodeAt(end);
      if (next?.isText && next.text.startsWith(" ") && next.text.trim()) decos.push(Decoration.inline(pos + 2 + end, pos + 3 + end, { class: "lead-gap" }));
    });
    return true;
  });
  return DecorationSet.create(doc, decos);
};
const StepLeads = Extension.create({
  name: "stepLeads",
  addProseMirrorPlugins: () => [new Plugin({
    key: new PluginKey("stepLeads"),
    state: { init: (_, state) => stepLeads(state.doc), apply: (tr, set) => (tr.docChanged ? stepLeads(tr.doc) : set) },
    props: { decorations(state) { return this.getState(state); } },
  })],
});

// Enter moves from a label to its answer and from a one-line answer to the next field; an answer drawn over several
// lines, and a list in any answer, takes a new line instead. Backspace at the start of a field's text never merges it
// into the one before
const FieldKeys = Extension.create({
  name: "fieldKeys",
  addKeyboardShortcuts() {
    const editor = this.editor;
    // Where in a field the cursor is: its label or party name, or its answer (and whether in a list there)
    const inField = () => {
      const { $from } = editor.state.selection;
      if (["fieldLabel", "signParty"].includes($from.parent.type.name)) return { $from, end: $from.after() };
      for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === "fieldAnswer") return { $from, end: $from.after(d), field: $from.node(d - 1), list: $from.depth > d + 1, first: $from.index(d) === 0 };
      return null;
    };
    // The next place to write: from an answer that's the next answer or text, never the next field's label
    const nextText = (from, skipLabels) => {
      let found = null;
      editor.state.doc.nodesBetween(from, editor.state.doc.content.size, (n, pos) => {
        if (found !== null) return false;
        if (skipLabels && (n.type.name === "fieldLabel" || n.type.name === "signParty")) return false;
        if (n.isTextblock && pos >= from) { found = pos + 1; return false; }
        return true;
      });
      return found;
    };
    return {
      Enter: () => {
        const at = inField();
        if (!at || at.list || at.field?.attrs.lines > 1) return false;
        const to = nextText(at.end, !!at.field);
        if (to !== null) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, to)).scrollIntoView());
        return true;
      },
      Backspace: () => {
        const at = inField();
        return !!at && !at.list && at.first !== false && editor.state.selection.empty && at.$from.parentOffset === 0;
      },
    };
  },
});

// Everything the editor knows: ordinary text from TipTap's kit, then neon1's blocks
// The answer the caret is in carries has-focus, so css/fill.css can outline the field being written. Focus lands on the
// editor as a whole, so :focus-within can't tell one answer from another (TipTap's Focus extension, in a few lines)
const FocusedAnswer = Extension.create({
  name: "focusedAnswer",
  addProseMirrorPlugins: () => [new Plugin({
    key: new PluginKey("focusedAnswer"),
    props: {
      decorations(state) {
        const { $from } = state.selection;
        for (let d = $from.depth; d > 0; d--) {
          if ($from.node(d).type.name === "fieldAnswer") return DecorationSet.create(state.doc, [Decoration.node($from.before(d), $from.after(d), { class: "has-focus" })]);
        }
        return DecorationSet.empty;
      },
    },
  })],
});

// The editor's extensions: headings 2-4, links that don't open on click, fixed tables, tasks, placeholders, and the document's own nodes (fields, blanks, signing blocks)
export const extensions = () => [
  StarterKit.configure({ heading: { levels: [2, 3, 4] }, codeBlock: false, link: { openOnClick: false, autolink: true, HTMLAttributes: { target: null, rel: null } } }),
  TableKit.configure({ table: { resizable: false, renderWrapper: false, View: null } }),
  TaskList,
  TaskItem.configure({ nested: true, HTMLAttributes: { class: "task" } }),
  Placeholder.configure({ includeChildren: true, showOnlyCurrent: false, placeholder: ({ node }) => (node.type.name === "fieldLabel" ? "Label" : node.type.name === "signParty" ? "Party" : "") }),
  Classes, Callout, Signoff, Fields, Field, FieldLabel, FieldAnswer, SignBlocks, Sign, SignParty, Blank, Check, CellNames, StepLeads, FieldKeys, FocusedAnswer,
];
