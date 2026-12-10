// src/app/public/js/doc-model.js - The document model every neon1 document is written in: what the printed page's
// markup means (scripts/doc-page.mjs and forms-lib.mjs draw it from the corpus Markdown), as the editor's schema. It
// reads that markup and writes the same markup back, so knowledge/print.css styles the page being written exactly as
// it styles the PDF. Nothing here knows any one document: a new form or template, or a new kind of block, is handled by
// the markup it produces and the node that reads it. Pipeline and rules: docs/design/documents.md.

import { Node, Extension, mergeAttributes, StarterKit, TableKit, TaskList, TaskItem, Placeholder, TextSelection, Plugin, PluginKey, Decoration, DecorationSet } from "./vendor/tiptap-3.35.2.min.js";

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
    const out = make("div", { className: "f", innerHTML: `<span class="f-label">${f.querySelector(".f-label")?.innerHTML ?? ""}</span><span class="f-answer">${f.querySelector(".f-filled")?.innerHTML ?? ""}</span>` });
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
// A row of fields, each a label over its answer. An answer drawn over several lines takes line breaks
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
  content: "inline*",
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
    const input = make("input", { type: "text", className: "blank f-inline", value: node.attrs.value, autocomplete: "off" });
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

// Enter moves from a label to its answer and from an answer to the next field; an answer drawn over several lines
// takes a new line instead. Backspace at the start of a field's text never merges it into the one before
const FieldKeys = Extension.create({
  name: "fieldKeys",
  addKeyboardShortcuts() {
    const editor = this.editor;
    const inField = () => {
      const { $from } = editor.state.selection;
      return ["fieldLabel", "fieldAnswer", "signParty"].includes($from.parent.type.name) ? $from : null;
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
        const $from = inField();
        if (!$from) return false;
        const field = $from.node($from.depth - 1);
        if ($from.parent.type.name === "fieldAnswer" && field.attrs.lines > 1) return editor.commands.setHardBreak();
        const to = nextText($from.after(), $from.parent.type.name === "fieldAnswer");
        if (to !== null) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, to)).scrollIntoView());
        return true;
      },
      Backspace: () => {
        const $from = inField();
        return !!$from && editor.state.selection.empty && $from.parentOffset === 0;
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

export const extensions = () => [
  StarterKit.configure({ heading: { levels: [2, 3, 4] }, codeBlock: false, link: { openOnClick: false, autolink: true, HTMLAttributes: { target: null, rel: null } } }),
  TableKit.configure({ table: { resizable: false, renderWrapper: false, View: null } }),
  TaskList,
  TaskItem.configure({ nested: true, HTMLAttributes: { class: "task" } }),
  Placeholder.configure({ includeChildren: true, showOnlyCurrent: false, placeholder: ({ node }) => (node.type.name === "fieldLabel" ? "Label" : node.type.name === "signParty" ? "Party" : "") }),
  Classes, Callout, Signoff, Fields, Field, FieldLabel, FieldAnswer, SignBlocks, Sign, SignParty, Blank, FieldKeys, FocusedAnswer,
];
