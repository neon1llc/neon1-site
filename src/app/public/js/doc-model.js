// src/app/public/js/doc-model.js - The document model every neon1 document is written in: what the printed page's
// markup means (scripts/doc-page.mjs and forms-lib.mjs draw it from the corpus Markdown), as the editor's schema. It
// reads that markup and writes the same markup back, so knowledge/print.css styles the page being written exactly as
// it styles the PDF. Nothing here knows any one document: a new form or template, or a new kind of block, is handled by
// the markup it produces and the node that reads it. Pipeline and rules: docs/design/documents.md.

import { Node, Extension, mergeAttributes, StarterKit, TableKit, TaskList, TaskItem, Placeholder, TextSelection, Plugin, PluginKey, Decoration, DecorationSet } from "./vendor/tiptap-3.35.2.min.js";
import { goPlace, onTab } from "./doc-places.js";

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
  // A blank that is all of its cell, item, or paragraph is a place to write, not a box in a sentence: ordinary text that
  // wraps, grows, and takes a list. (js/sheet.js and css/fill.css draw it as the printed line)
  for (const b of doc.querySelectorAll(".blank-line")) {
    const cell = b.closest("td"), box = b.parentElement;
    if (cell) { cell.className = "write"; cell.innerHTML = "<p></p>"; }
    else if (box.matches("p")) { box.className = "line"; b.remove(); }
    else b.replaceWith(make("p", { className: "line" }));
  }
  for (const ul of doc.querySelectorAll("ul")) {
    if (!ul.querySelector(":scope > li.task")) continue;
    ul.dataset.type = "taskList";
    for (const li of [...ul.querySelectorAll(":scope > li")]) {
      const label = li.querySelector("label") ?? li;
      const box = label.querySelector("input[type=checkbox]");
      const checked = !!box?.hasAttribute("checked");
      box?.remove();
      const item = make("li", { innerHTML: label.querySelector("p.line") ? '<p class="line"></p>' : `<p>${label.innerHTML.trim()}</p>` });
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
const isPlace = (n) => ["write", "line"].includes(n?.attrs?.class);
// A block's words as a name for what's beside it; what someone wrote in a place is never one
const nameOf = (n) => (isPlace(n) ? "" : textOf(n));
const isEmpty = (nodes) => !(nodes ?? []).some((n) => textOf(n).trim() || (n.content ?? []).length);

// An answer holds paragraphs and lists. In a draft from before it could take lists its text sat in it directly, so it
// goes into a paragraph here. A blank that was all of its cell or paragraph was a box, and its words become text
export function upgrade(doc) {
  const walk = (n) => {
    if (n.type === "fieldAnswer" && (n.content ?? []).every((k) => ["text", "hardBreak", "blank", "check"].includes(k.type))) n.content = [{ type: "paragraph", ...(n.content?.length ? { content: n.content } : {}) }];
    const lone = n.type === "tableCell" && n.content?.length === 1 ? n.content[0] : n, blank = lone.type === "paragraph" && lone.content?.length === 1 && lone.content[0].type === "blank" ? lone.content[0] : null;
    if (blank) {
      n.attrs = { ...n.attrs, class: n === lone ? "line" : "write" };
      if (blank.attrs?.value) lone.content = [{ type: "text", text: blank.attrs.value }];
      else delete lone.content;
    } else (n.content ?? []).forEach(walk);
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
      if (answer) add(`${party} ${textOf(label ?? {})}`, { kind: "blocks", none: EMPTY, filled: !isEmpty(answer.content), get: () => answer.content, set: (v) => { answer.content = v; } });
    } else if (n.type === "tableCell" && isPlace(n)) {
      add(`blank ${cell} ${around}`, { kind: "blocks", none: EMPTY, filled: !isEmpty(kids), get: () => n.content, set: (v) => { n.content = v; } });
      return;
    } else if (n.type === "paragraph" && isPlace(n)) add(`blank ${cell} ${around}`, { kind: "words", none: () => null, filled: !!textOf(n).trim(), get: () => n.content, set: (v) => { if (v) n.content = v; else delete n.content; } });
    else if (n.type === "taskItem") add(`task ${nameOf(kids[0] ?? {})}`, { kind: "tick", none: () => false, filled: !!n.attrs?.checked, get: () => n.attrs?.checked, set: (v) => { n.attrs = { ...n.attrs, checked: v }; } });
    else if (n.type === "blank") add(`blank ${cell} ${around}`, { kind: "value", none: () => "", filled: !!n.attrs?.value?.trim(), get: () => n.attrs?.value, set: (v) => { n.attrs = { ...n.attrs, value: v }; } });
    if (n.type === "table") {
      const heads = (kids[0]?.content ?? []).map(textOf);
      kids.forEach((row) => (row.content ?? []).forEach((c, i) => walk(c, "", party, `${i ? nameOf(row.content[0]) : ""} ${heads[i] ?? ""}`)));
      return;
    }
    const text = ["paragraph", "heading"].includes(n.type) && nameOf(n).trim() ? nameOf(n) : around;
    kids.forEach((k, i) => {
      if (k.type === "check") add(`choice ${cell} ${textOf(kids[i + 1] ?? {})}`, { kind: "tick", none: () => false, filled: !!k.attrs?.on, get: () => k.attrs?.on, set: (v) => { k.attrs = { ...k.attrs, on: v }; } });
      else walk(k, text, party, cell);
    });
  };
  walk(doc, "", "");
  return out;
}

// A document without what was written in its places, as one string: two with the same bones differ only in answers
export function bones(doc) {
  const bare = structuredClone(doc);
  for (const p of places(bare).values()) if (p.filled) p.set(p.none());
  // (a node with nothing set reads the same with its attributes listed or left out)
  return JSON.stringify(bare, (k, v) => (k === "attrs" && v && Object.values(v).every((x) => x === null) ? undefined : v));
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
    if (home?.kind === p.kind) home.set(p.get());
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
// Two to four numbers to remember, each over its label (shared/doc.css .figures draws the value first)
const Figures = Node.create({
  name: "figures",
  group: "block",
  content: "figure+",
  parseHTML: () => [{ tag: "div.figures", priority: 60, contentElement: "dl" }],
  renderHTML: () => ["div", { class: "figures" }, ["dl", 0]],
});
const Figure = Node.create({ name: "figure", content: "figureLabel figureValue", isolating: true, parseHTML: () => [{ tag: ".figures dl > div", priority: 60 }], renderHTML: () => ["div", 0] });
const FigureLabel = Node.create({ name: "figureLabel", content: "text*", marks: "", isolating: true, parseHTML: () => [{ tag: ".figures dt", priority: 60 }], renderHTML: () => ["dt", 0] });
const FigureValue = Node.create({ name: "figureValue", content: "text*", marks: "", isolating: true, parseHTML: () => [{ tag: ".figures dd", priority: 60 }], renderHTML: () => ["dd", 0] });
let pen = null;
const Blank = Node.create({
  name: "blank",
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,
  addAttributes: () => ({
    value: { default: "", parseHTML: (el) => el.dataset.value ?? "", renderHTML: (a) => ({ "data-value": a.value }) },
  }),
  parseHTML: () => [{ tag: "span.blank", priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes, { class: "blank" })],
  addNodeView: () => ({ node, getPos, editor }) => {
    // A text area, since a one-line input cuts off what is longer than its line: it widens with the writing up to its
    // cell or paragraph, then takes more lines
    const input = make("textarea", { className: "blank f-inline", rows: 1, value: node.attrs.value, autocomplete: "off" });
    const grow = () => {
      for (const k of ["width", "height"]) input.style.removeProperty(k);
      input.classList.remove("tall");
      if (!input.value || !input.isConnected) return;
      const css = getComputedStyle(input), least = input.offsetWidth, most = input.parentElement.clientWidth;
      pen ??= document.createElement("canvas").getContext("2d");
      pen.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
      const wide = Math.ceil(pen.measureText(input.value).width) + 6;
      if (wide > least) input.style.width = `${Math.min(wide, most)}px`;
      if (wide <= most && input.scrollHeight <= input.clientHeight + 4) return;
      input.classList.add("tall");
      input.style.height = "0";
      input.style.height = `${input.scrollHeight + 1}px`;
    };
    input.addEventListener("input", () => {
      if (/[\r\n]/.test(input.value)) input.value = input.value.replace(/\s*[\r\n]+\s*/g, " ");
      grow();
      const pos = getPos();
      if (typeof pos === "number") editor.view.dispatch(editor.view.state.tr.setNodeMarkup(pos, undefined, { value: input.value }));
    });
    // The document's cursor follows into the box, so the toolbar offers what fits there (a table's rows, say)
    input.addEventListener("focus", () => {
      const pos = getPos();
      if (typeof pos === "number") editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.near(editor.view.state.doc.resolve(pos + 1))));
    });
    // Enter and Tab go on to the next place to write. Backspace in an empty box takes the box out (a key held down to
    // clear its words stops there)
    input.addEventListener("keydown", (e) => {
      const pos = getPos();
      if (typeof pos !== "number" || onTab(editor, e, { from: pos, to: pos + 1 })) return;
      if (e.key === "Enter") {
        e.preventDefault();
        if (!goPlace(editor, pos + 1)) editor.chain().focus().setTextSelection(pos + 1).run();
      } else if (["Backspace", "Delete"].includes(e.key) && !input.value) {
        e.preventDefault();
        if (!e.repeat) editor.chain().focus().command(({ tr }) => { tr.delete(pos, pos + 1).setSelection(TextSelection.near(tr.doc.resolve(pos))); return true; }).run();
      }
    });
    requestAnimationFrame(() => { input.setAttribute("aria-label", blankName(input)); grow(); });
    document.fonts?.ready.then(grow);
    return {
      dom: input,
      update: (n) => {
        if (n.type.name !== "blank") return false;
        if (input.value !== n.attrs.value) { input.value = n.attrs.value; grow(); }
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
      // The editor may hand this pressed box to an equal neighbour and never tell it, so its tick is set to what it shows
      input.checked = input.classList.contains("on");
      editor.view.dispatch(tr);
    });
    input.addEventListener("keydown", (e) => {
      const pos = getPos();
      if (typeof pos === "number") onTab(editor, e, { from: pos, to: pos + 1 });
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
    table.forEach((row) => row.forEach((cell, _, c) => { if (cell.attrs.class === "write") writes.add(c); cell.descendants((n) => { if (n.type.name === "blank") writes.add(c); }); }));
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
  dots: { type: "bulletList", class: "dots" },
  numbers: { type: "orderedList", class: null },
  steps: { type: "orderedList", class: "steps" },
  checks: { type: "taskList", class: null },
};
const styleOf = (node) => {
  const kinds = Object.keys(LISTS).filter((k) => LISTS[k].type === node.type.name), names = (node.attrs.class ?? "").split(" ");
  return kinds.find((k) => names.includes(LISTS[k].class)) ?? kinds.find((k) => !LISTS[k].class) ?? null;
};
// The innermost list around the selection: { node, pos, style }, or null
export function listAt(state) {
  const { $from, to } = state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const style = $from.end(d) >= to && styleOf($from.node(d));
    if (style) return { node: $from.node(d), pos: $from.before(d), style };
  }
  return null;
}
// Whether a block can be a list's line: any paragraph but a callout's title. (A heading has its own number already)
const listable = (n) => n.type.name === "paragraph" && !/\bcallout-title\b/.test(n.attrs.class ?? "");
export const takesList = (state) => {
  const { $from, from, to } = state.selection;
  if (from === to) return listable($from.parent);
  let any = false;
  state.doc.nodesBetween(from, to, (n) => { any ||= listable(n); return !any; });
  return any;
};
// A list redrawn in another style, the lists inside its items along with it when deep
const restyle = (schema, list, style, deep) => {
  const { type, class: name } = LISTS[style], items = [];
  list.forEach((item) => {
    const kids = [];
    item.forEach((k) => kids.push(deep && styleOf(k) ? restyle(schema, k, style, deep) : k));
    items.push(schema.nodes[style === "checks" ? "taskItem" : "listItem"].create(null, kids));
  });
  return schema.nodes[type].create({ class: name }, items);
};
// Gives the lines selected a list style, whatever holds them: text, a table's cells, a callout, or several answers at
// once, each keeping its own. The style they already have turns them back into plain text, and one kind of list
// becomes another in place. Lines beside a list never join it, since it may be of another style
export function setList(editor, style) {
  const { state } = editor, { schema, selection: { from, to, anchor, head } } = state;
  if (!takesList(state)) return false;
  const here = listAt(state);
  // (all of a list selected comes back as text at once, the lists inside it too)
  let last = 0;
  here?.node.descendants((n, at) => { if (n.isTextblock) last = here.pos + 1 + at + n.nodeSize - 1; });
  const whole = here && from !== to && from <= here.pos + 3 && to >= last;
  if (here?.style === style && !whole) {
    // Out of every list it is in, so an indented line comes back as text too
    for (let k = 0, at = here; at && k < 8; k++, at = listAt(editor.state)) if (!editor.chain().focus().liftListItem(at.style === "checks" ? "taskItem" : "listItem").run()) break;
    return true;
  }
  // The runs of lines side by side in one place, each to become one list: { pos, nodes }
  const runs = [];
  if (here) runs.push({ pos: here.pos, nodes: [here.node] });
  else state.doc.nodesBetween(from, to, (n, pos, parent) => {
    if (!listable(n) && !styleOf(n)) return !n.isTextblock;
    const last = runs.at(-1);
    if (last && last.parent === parent && last.end === pos) { last.nodes.push(n); last.end += n.nodeSize; } else runs.push({ parent, pos, nodes: [n], end: pos + n.nodeSize });
    return false;
  });
  if (!runs.length) return false;
  const done = runs.every((r) => r.nodes.every((n) => styleOf(n) === style));
  const lines = (n) => { const out = []; n.descendants((k) => { if (k.isTextblock) out.push(k); return !k.isTextblock; }); return out; };
  const tr = state.tr;
  for (const { pos, nodes } of runs.reverse()) {
    let made;
    if (done) made = nodes.flatMap(lines);
    else if (here) made = [restyle(schema, here.node, style, from !== to)];
    else {
      const items = [];
      for (const n of nodes) {
        if (styleOf(n)) restyle(schema, n, style, true).forEach((item) => items.push(item));
        else items.push(schema.nodes[style === "checks" ? "taskItem" : "listItem"].create(null, n));
      }
      made = [schema.nodes[LISTS[style].type].create({ class: LISTS[style].class }, items)];
    }
    tr.replaceWith(pos, pos + nodes.reduce((sum, n) => sum + n.nodeSize, 0), made);
  }
  // The cursor keeps its line and place: the lines are the same ones, in the same order
  const place = (at) => { let n = -1, off = 0; state.doc.descendants((k, pos) => { if (k.isTextblock && pos < at) { n++; off = at - pos - 1; } return !k.isTextblock; }); return [n, off]; };
  const find = ([want, off]) => { let n = -1, out = 0; tr.doc.descendants((k, pos) => { if (k.isTextblock && ++n === want) out = pos + 1 + Math.min(off, k.content.size); return !k.isTextblock; }); return out; };
  tr.setSelection(TextSelection.create(tr.doc, find(place(anchor)), find(place(head))));
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
  return true;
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

// Where a checklist's line is in the document, from its element
const itemAt = (view, li) => {
  const $p = view.state.doc.resolve(view.posAtDOM(li.querySelector(":scope > div"), 0));
  for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.name === "taskItem") return $p.before(d);
  return $p.pos;
};

// Enter moves from a label to its answer and from a one-line answer to the next field; an answer drawn over several
// lines, and a list in any answer, takes a new line instead. (Backspace and Delete are js/doc-blocks.js)
const FieldKeys = Extension.create({
  name: "fieldKeys",
  priority: 1000,
  addKeyboardShortcuts() {
    const editor = this.editor;
    // Where in a field the cursor is: its label or party name, or its answer (and whether in a list there)
    const inField = () => {
      const { $from } = editor.state.selection;
      if (["fieldLabel", "signParty", "figureLabel", "figureValue"].includes($from.parent.type.name)) return { $from, end: $from.after() };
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
    // Selects what is written in the answer or cell the cursor is in; the whole document when that already is
    const selectPlace = () => {
      const { $from, $to } = editor.state.selection;
      for (let d = $from.depth; d > 0; d--) {
        if (!["fieldAnswer", "tableCell"].includes($from.node(d).type.name)) continue;
        const all = TextSelection.between(editor.state.doc.resolve($from.start(d)), editor.state.doc.resolve($from.end(d)));
        // (an empty one has nothing to select, and typing next must not replace the document)
        if (all.empty && $to.pos === $from.pos) return true;
        if ($to.pos > $from.end(d) || all.from >= $from.pos && all.to <= $to.pos) return false;
        editor.view.dispatch(editor.state.tr.setSelection(all));
        return true;
      }
      return false;
    };
    return {
      "Mod-a": selectPlace,
      // Google Docs' and Word's own keys for a list, and the next one down for connected steps
      "Mod-Shift-6": () => setList(editor, "steps"),
      "Mod-Shift-7": () => setList(editor, "numbers"),
      "Mod-Shift-8": () => setList(editor, "bullets"),
      "Mod-Shift-9": () => setList(editor, "checks"),
      Enter: () => {
        const { $from } = editor.state.selection, note = $from.parent;
        // From a note's title into the note
        if (/\bcallout-title\b/.test(note.attrs.class ?? "")) {
          const box = $from.node(-1), after = $from.after();
          editor.view.dispatch(editor.state.tr.setMeta("closeHistory$", true));
          const { tr, schema } = editor.state;
          if ($from.index(-1) === box.childCount - 1) tr.insert(after, schema.nodes.paragraph.create());
          editor.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(after))).scrollIntoView());
          return true;
        }
        const at = inField();
        if (!at || at.list || at.field?.attrs.lines > 1) return false;
        // (a figure's label and number aren't places a document asks for, so they go on to the next words)
        if (!/^figure/.test($from.parent.type.name) && goPlace(editor, at.end)) return true;
        const to = nextText(at.end, !!at.field);
        if (to !== null) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, to)).scrollIntoView());
        return true;
      },
    };
  },
  // Tab goes from place to place (js/doc-places.js)
  addProseMirrorPlugins() {
    return [new Plugin({
      key: new PluginKey("tabKey"),
      props: { handleDOMEvents: { keydown: (view, e) => {
        // On a checklist's own box a key is the box's, not the text's beside it: Space ticks it, Enter and Tab go on
        // (a blank and a choice's box see to their own)
        const line = e.target.closest?.("li.task > label")?.parentElement;
        if (!line) return onTab(this.editor, e);
        const from = itemAt(view, line), at = { from, to: from + 1 };
        if (e.key === "Enter") { e.preventDefault(); goPlace(this.editor, at.to); return true; }
        // (ticked here, since the checklist's own way takes the keyboard from the box into the text)
        if (e.key === " ") {
          e.preventDefault();
          const { checked } = view.state.doc.nodeAt(from).attrs;
          if (!e.repeat) view.dispatch(view.state.tr.setNodeAttribute(from, "checked", !checked));
          return true;
        }
        return onTab(this.editor, e, at) || !(e.ctrlKey || e.metaKey);
      } } },
    })];
  },
});

// The answer, cell, or blank line the caret is in carries has-focus, so css/fill.css can outline the field being written. Focus lands on the
// editor as a whole, so :focus-within can't tell one answer from another (TipTap's Focus extension, in a few lines)
const FocusedAnswer = Extension.create({
  name: "focusedAnswer",
  addProseMirrorPlugins: () => [new Plugin({
    key: new PluginKey("focusedAnswer"),
    props: {
      decorations(state) {
        const { $from } = state.selection;
        for (let d = $from.depth; d > 0; d--) {
          if ($from.node(d).type.name === "fieldAnswer" || isPlace($from.node(d))) return DecorationSet.create(state.doc, [Decoration.node($from.before(d), $from.after(d), { class: "has-focus" })]);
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
  Placeholder.configure({ includeChildren: true, showOnlyCurrent: false, placeholder: ({ node }) => (node.type.name === "fieldLabel" ? "Label" : { signParty: "Party", figureLabel: "Label", figureValue: "0" }[node.type.name] ?? "") }),
  Classes, Callout, Signoff, Fields, Field, FieldLabel, FieldAnswer, SignBlocks, Sign, SignParty, Figures, Figure, FigureLabel, FigureValue, Blank, Check, CellNames, StepLeads, FieldKeys, FocusedAnswer,
];
