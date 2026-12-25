// src/app/public/js/doc-blocks.js - Adding and removing the parts of a document while it is written: headings, fields,
// tables, notes, signatures, and the rest. What each one is stays in js/doc-model.js; js/fill.js draws the menus.

import { Extension, Plugin, PluginKey, TextSelection } from "./vendor/tiptap-3.35.2.min.js";

// ---- Adding ----
const text = (t) => (t ? [{ type: "text", text: t }] : []);
const para = (attrs, t) => ({ type: "paragraph", ...(attrs && { attrs }), ...(t && { content: text(t) }) });
const field = (label = "", kind = "", lines = 1) => ({ type: "field", attrs: { kind, lines }, content: [{ type: "fieldLabel", ...(label && { content: text(label) }) }, { type: "fieldAnswer", content: [para()] }] });
const fields = (...of) => ({ type: "fields", content: of });
const signer = (party) => ({ type: "sign", content: [{ type: "signParty", ...(party && { content: text(party) }) }, field("Signature", "f-sig"), field("Name"), field("Title"), field("Date", "f-short")] });
const cell = (type) => ({ type, ...(type === "tableCell" && { attrs: { class: "write" } }), content: [para()] });
const row = (type) => ({ type: "tableRow", content: [cell(type), cell(type), cell(type)] });
const note = (kind, title) => ({ type: "callout", attrs: { class: `callout ${kind}` }, content: [para({ class: "callout-title" }, title), para()] });
const BLOCKS = {
  field: () => fields(field()),
  long: () => fields(field("", "f-wide", 3)),
  signatures: () => ({ type: "signBlocks", content: [signer("Client"), signer("neon1 LLC")] }),
  table: () => ({ type: "table", content: [row("tableHeader"), row("tableCell"), row("tableCell")] }),
  figures: () => ({ type: "figures", content: [1, 2, 3].map(() => ({ type: "figure", content: [{ type: "figureLabel" }, { type: "figureValue" }] })) }),
  note: () => note("note", "Note"),
  warning: () => note("warning", "Warning"),
  danger: () => note("danger", "Important"),
  quote: () => ({ type: "blockquote", content: [para()] }),
  line: () => ({ type: "horizontalRule" }),
};
const depthOf = ($pos, name) => { for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type.name === name) return d; return 0; };
const wordless = (n) => { let any = false; n.descendants((k) => { any ||= k.isText || k.type.name === "blank" || k.type.name === "check"; }); return !any && !n.isText; };

// The cursor in the first place to write from pos on
const cursorIn = (tr, pos) => tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(pos, tr.doc.content.size)))).scrollIntoView();

// Puts a block under the one the cursor is in, or in its place when that is an empty line, and the cursor inside it.
// There is always a line to write on after it
const put = (editor, json) => {
  const { state } = editor, { $from, to } = state.selection, tr = state.tr, node = state.schema.nodeFromJSON(json);
  const line = $from.depth === 1 && $from.parent.type.name === "paragraph" && !$from.parent.content.size;
  const from = $from.depth ? (line ? $from.before(1) : $from.after(1)) : to, end = line ? $from.after(1) : from;
  const next = state.doc.resolve(end).nodeAfter;
  tr.replaceWith(from, end, next?.type.name === "paragraph" ? node : [node, state.schema.nodes.paragraph.create()]);
  // (in a note, under its title)
  editor.view.dispatch(cursorIn(tr, from + (node.isLeaf ? node.nodeSize : node.type.name === "callout" ? 1 + node.firstChild.nodeSize : 1)));
  editor.view.focus();
  return true;
};
// Another field on the row the cursor's field is on, or in its signer's list
const beside = (editor) => {
  const { state } = editor, { $from } = state.selection, d = depthOf($from, "field");
  if (!d) return false;
  const pos = $from.after(d);
  editor.view.dispatch(cursorIn(state.tr.insert(pos, state.schema.nodeFromJSON(field())), pos + 1));
  editor.view.focus();
  return true;
};
const takesInline = (state) => { const { $from } = state.selection; return $from.parent.inlineContent && $from.parent.canReplaceWith($from.index(), $from.index(), state.schema.nodes.blank); };
const inline = (editor, content) => {
  if (!takesInline(editor.state)) return false;
  const at = editor.state.selection.from;
  editor.chain().focus().insertContentAt({ from: at, to: editor.state.selection.to }, content).run();
  return true;
};

export const canAdd = (state, what) => (what === "beside" ? !!depthOf(state.selection.$from, "field") : what === "blank" || what === "choice" ? takesInline(state) : true);
export const add = (editor, what) => {
  if (what === "beside") return beside(editor);
  if (what === "blank") {
    if (!inline(editor, [{ type: "blank" }])) return false;
    // (straight into the box, which is what was added to be written in)
    const { $from } = editor.state.selection, at = $from.nodeBefore?.type.name === "blank" ? $from.pos - 1 : $from.pos;
    editor.view.nodeDOM(at)?.focus?.();
    return true;
  }
  if (what === "choice") return inline(editor, [{ type: "check" }, { type: "text", text: "Yes " }, { type: "check" }, { type: "text", text: "No" }]);
  return put(editor, BLOCKS[what]());
};

// ---- Headings: four kinds, one of them numbered ----
// A form numbers its sections itself (knowledge/print.css counts every section head that isn't plain). An agreement
// writes its numbers, since its clauses are named by them, so one added there is given the next
const HEADS = { numbered: { level: 2, class: null }, heading: { level: 2, class: "plain" }, sub: { level: 3, class: null }, small: { level: 4, class: null } };
const NUMBER = /^(\d+)\.\s*/;
const plain = (n) => /\bplain\b/.test(n.attrs.class ?? "");
// Typed numbers run 1, 2, 3 through the document again after one is added or turned back into text, and a "Section 2" in the text
// follows its section
const renumber = (tr) => {
  const now = new Map(), edits = [];
  let count = 0;
  tr.doc.descendants((n, pos) => {
    if (n.type.name !== "heading") return !n.isTextblock;
    const was = n.attrs.level === 2 && n.textContent.match(NUMBER);
    if (!was) return false;
    count++;
    if (n.attrs.id || !now.has(was[1])) now.set(was[1], String(count));
    if (was[1] !== String(count)) edits.push([pos + 1, pos + 1 + was[1].length, String(count)]);
    return false;
  });
  if (edits.length) tr.doc.descendants((n, pos) => {
    if (!n.isText || n.marks.some((m) => m.type.name === "link")) return;
    for (const m of n.text.matchAll(/\bSection (\d+)\b/g)) if ((now.get(m[1]) ?? m[1]) !== m[1]) { const at = pos + m.index + 8; edits.push([at, at + m[1].length, now.get(m[1])]); }
  });
  for (const [a, b, to] of edits.sort((x, y) => y[0] - x[0])) tr.insertText(to, a, b);
  return tr;
};
export const headAt = (state, counts) => {
  const n = state.selection.$from.parent;
  if (n.type.name !== "heading") return null;
  if (n.attrs.level !== 2) return n.attrs.level === 3 ? "sub" : "small";
  return (counts ? !plain(n) : NUMBER.test(n.textContent)) ? "numbered" : "heading";
};
export const setHeading = (editor, kind, counts) => {
  // A list's line comes out of its list first, where a heading can stand
  for (let k = 0; k < 8; k++) {
    const { $from } = editor.state.selection, d = Math.max(depthOf($from, "listItem"), depthOf($from, "taskItem"));
    if (!d || depthOf($from, "fieldAnswer") || depthOf($from, "table") || !editor.commands.liftListItem($from.node(d).type.name)) break;
  }
  const { state } = editor, { $from } = state.selection, { heading, paragraph } = state.schema.nodes, tr = state.tr;
  const typed = !counts && kind === "numbered";
  const next = (before) => { let last = 0; state.doc.nodesBetween(0, before, (n) => { if (n.type === heading && n.attrs.level === 2) last = Number(n.textContent.match(NUMBER)?.[1] ?? last); return !n.isTextblock; }); return `${last + 1}. `; };
  const attrs = { level: HEADS[kind].level, class: HEADS[kind].class };
  const n = $from.parent, own = n.type === heading || n.type === paragraph && !/\b(callout-title|colophon)\b/.test(n.attrs.class ?? "") && ["doc", "callout", "signoff"].includes($from.node(-1)?.type.name);
  if (!own) {
    const pos = $from.depth ? $from.after(1) : state.selection.to, words = typed ? next(pos) : "";
    tr.insert(pos, heading.create(attrs, words ? state.schema.text(words) : null));
    tr.setSelection(TextSelection.create(tr.doc, pos + 1 + words.length));
    editor.view.dispatch((counts ? tr : renumber(tr)).scrollIntoView());
  } else {
    const pos = $from.before(), off = headAt(state, counts) === kind, number = !counts && n.type === heading && n.textContent.match(NUMBER)?.[0];
    if (off) tr.setNodeMarkup(pos, paragraph, { class: null });
    else tr.setNodeMarkup(pos, heading, { ...attrs, id: n.attrs.id ?? null });
    if (number && (off || !typed)) tr.delete(pos + 1, pos + 1 + number.length);
    else if (typed && !number) tr.insertText(next(pos), pos + 1);
    editor.view.dispatch((counts ? tr : renumber(tr)).scrollIntoView());
  }
  editor.view.focus();
  return true;
};

// ---- Removing ----
// The parts that come out whole, and what each is called. A row or list left with nothing in it goes with its last part
const PARTS = { field: "field", callout: "note", table: "table", sign: "signer", signBlocks: "signatures", signoff: "sign-off", figure: "figure", figures: "figures", fields: "fields", blockquote: "quote", horizontalRule: "line" };
const HOLDS = { fields: "field", figures: "figure", signBlocks: "sign", sign: "field", signoff: "fields" };
const climb = ($pos, d) => {
  while (d > 1) {
    const up = $pos.node(d - 1), of = HOLDS[up.type.name];
    if (!of) break;
    let same = 0;
    up.forEach((k) => { same += k.type.name === of; });
    if (same !== 1 || up.childCount > (up.type.name === "sign" ? 2 : 1)) break;
    d--;
  }
  return d;
};
// The part the cursor is in, or the one selected: { pos, node, name }. A blank being written in is a control of its own,
// with the document's cursor just after it
export const partAt = (state) => {
  const { $from, node } = state.selection;
  if (document.activeElement?.matches(".kc-editing textarea.blank") && $from.nodeBefore?.type.name === "blank") return { pos: $from.pos - 1, node: $from.nodeBefore, name: "blank" };
  if (node && PARTS[node.type.name]) return { pos: state.selection.from, node, name: PARTS[node.type.name] };
  for (let d = $from.depth; d > 0; d--) if (PARTS[$from.node(d).type.name]) { const up = climb($from, d); return { pos: $from.before(up), node: $from.node(up), name: PARTS[$from.node(d).type.name], inner: $from.node(d) }; }
  return null;
};
const drop = (editor, pos, size) => {
  const tr = editor.state.tr.delete(pos, pos + size);
  // The cursor stays in the same row, signer, or signatures while anything is left in it
  const $at = tr.doc.resolve(Math.min(pos, tr.doc.content.size));
  tr.setSelection(TextSelection.near($at, HOLDS[$at.parent.type.name] && $at.nodeAfter && $at.nodeBefore?.type !== $at.nodeAfter.type ? 1 : -1));
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
  return true;
};
export const removePart = (editor) => {
  const part = partAt(editor.state);
  return !!part && drop(editor, part.pos, part.node.nodeSize);
};
// Where the words of a node start and end
const words = (node, pos) => {
  let first = null, last = null;
  if (node.isTextblock) return [pos + 1, pos + 1 + node.content.size];
  node.descendants((n, at) => { if (n.isTextblock) { first ??= pos + 1 + at + 1; last = pos + 1 + at + 1 + n.content.size; } return !n.isTextblock; });
  return [first ?? pos, last ?? pos + node.nodeSize];
};
// A selection that starts or ends inside a part: every part and line it covers comes out whole, and only the words
// selected come out of the rest, so half a field never runs into another
const WHOLE = new Set([...Object.keys(PARTS), "paragraph", "heading", "bulletList", "orderedList", "taskList", "listItem", "taskItem", "tableRow"]);
const LOOSE = new Set(["doc", "callout", "fields", "figures", "signBlocks", "sign", "table", "blockquote", "bulletList", "orderedList", "taskList"]);
const removeRange = (editor) => {
  const { state } = editor, { from, to, $from, $to } = state.selection;
  if ($from.sameParent($to)) return false;
  const inside = ($pos) => { for (let d = $pos.depth; d > 0; d--) if (PARTS[$pos.node(d).type.name]) return true; return false; };
  if (!inside($from) && !inside($to)) return false;
  const shared = $from.sharedDepth(to), top = $from.node(shared), start = shared ? $from.start(shared) : 0;
  // All the words of a part are the part itself
  if (["callout", "field", "fields", "table", "sign", "signBlocks", "figure", "figures"].includes(top.type.name)) {
    const [a, b] = words(top, start - 1), up = climb($from, shared);
    if (from <= a && to >= b) return drop(editor, $from.before(up), $from.node(up).nodeSize);
  }
  const cuts = [];
  const walk = (parent, at) => {
    let kept = parent.childCount;
    const clear = (n, pos, a, b) => { if (!n.isTextblock) walk(n, pos + 1); else if (Math.max(from, a) < Math.min(to, b)) cuts.push([Math.max(from, a), Math.min(to, b)]); };
    const here = [];
    parent.forEach((n, off) => {
      const pos = at + off, [a, b] = words(n, pos);
      if (pos + n.nodeSize <= from || pos >= to) return;
      if (from <= a && to >= b && WHOLE.has(n.type.name) && LOOSE.has(parent.type.name)) { here.push([n, pos, a, b]); kept--; }
      else clear(n, pos, a, b);
    });
    // (the last line of a place to write stays, emptied)
    if (!kept && parent.type.name !== "doc") clear(...here.shift());
    for (const [n, pos] of here) cuts.push([pos, pos + n.nodeSize]);
  };
  walk(top, start);
  if (!cuts.length) return false;
  const tr = state.tr;
  for (const [a, b] of cuts.sort((x, y) => y[0] - x[0])) tr.delete(a, b);
  try { tr.doc.check(); } catch { return false; }
  editor.view.dispatch(cursorIn(tr, tr.mapping.map(from)));
  return true;
};

// Backspace or Delete. Over a selection it takes out what is selected. At the start of a part it first selects the part,
// so the reader sees what the next press removes; a key held down stops there, and never runs on through the document.
// A keyboard says when a key is held. A phone's may not, so there presses closer together than a finger makes count as held
let armed = 0, repeats = false;
const PAUSE = matchMedia("(pointer: coarse)").matches ? 300 : 0;
const press = (editor, back) => {
  const { state } = editor, { selection } = state, { $from, empty } = selection, now = performance.now();
  const held = repeats || now - armed < PAUSE;
  if (selection.node) {
    if (held) { armed = now; return true; }
    const part = partAt(state);
    return !!part && drop(editor, part.pos, part.node.nodeSize);
  }
  // Rows or columns selected whole come out; other cells are only emptied
  if (selection.isRowSelection) {
    const rows = selection.isRowSelection(), cols = selection.isColSelection();
    let filled = false;
    selection.forEachCell((c) => { filled ||= !wordless(c); });
    if (!rows && !cols || !back && filled) return false;
    if (rows && cols) return editor.commands.deleteTable();
    return rows ? editor.commands.deleteRow() : editor.commands.deleteColumn();
  }
  if (!empty) return removeRange(editor);
  const mark = (pos) => { armed = performance.now(); return editor.commands.setNodeSelection(pos); };
  const near = back ? $from.nodeBefore : $from.nodeAfter;
  if (["blank", "check"].includes(near?.type.name)) { editor.view.dispatch(state.tr.delete(back ? $from.pos - 1 : $from.pos, back ? $from.pos : $from.pos + 1)); return true; }
  const part = partAt(state);
  if (back ? $from.parentOffset : $from.parentOffset < $from.parent.content.size) return false;
  if (back && $from.parent.type.name === "heading") { editor.view.dispatch(state.tr.setNodeMarkup($from.before(), state.schema.nodes.paragraph, { class: null })); return true; }
  if (!part || part.name === "quote") return false;
  const inner = part.inner ?? part.node;
  let d = $from.depth;
  while (d > 0 && $from.node(d) !== inner) d--;
  const [first] = words(inner, $from.before(d));
  // In a field, its label's start or an answer with nothing in it; elsewhere the part's first line
  const place = depthOf($from, "fieldAnswer");
  if (place ? wordless($from.node(place)) && $from.depth === place + 1 : back && $from.pos === first || wordless(inner)) return mark(part.pos);
  // A label, a value, or an answer never runs into the one beside it
  return !!place && $from.depth === place + 1 && (back ? $from.index(place) === 0 : $from.index(place) === $from.node(place).childCount - 1)
    || ["fieldLabel", "signParty", "figureLabel", "figureValue"].includes($from.parent.type.name);
};
export const Removing = Extension.create({
  name: "removing",
  priority: 1100,
  addKeyboardShortcuts() {
    const back = () => press(this.editor, true), ahead = () => press(this.editor, false);
    return { Backspace: back, "Shift-Backspace": back, "Mod-Backspace": () => (this.editor.state.selection.empty ? false : back()), Delete: ahead };
  },
  addProseMirrorPlugins: () => [new Plugin({
    key: new PluginKey("removing"),
    props: { handleDOMEvents: { keydown: (_, e) => { repeats = e.repeat; return false; } } },
  })],
});

// ---- Going on, and leaving ----
// Enter at the end of a part adds one more of its kind, and Enter again on that empty one takes it back out and goes on
// below, as in Google Docs, Word, and Notion. Lists, notes, and quotes do so on their own (ProseMirror); this adds the
// rest: a table's last cell adds a row. A long answer keeps Enter, blank lines too, as any text does; Tab goes on
let grown = null; // the row Enter added last, while nothing is written in it
const goOn = (editor) => {
  // Each Enter is a step of its own to undo (prosemirror-history's closeHistory)
  editor.view.dispatch(editor.state.tr.setMeta("closeHistory$", true));
  const { state } = editor, { selection } = state, { $from, empty } = selection;
  if (!empty) return false;
  const row = depthOf($from, "tableRow");
  if (!row) return false;
  if ($from.node(row) === grown) {
    const table = $from.node(row - 1), from = $from.before(row), below = $from.after(row - 1) - grown.nodeSize;
    grown = null;
    if (table.childCount < 2) return false;
    const tr = state.tr.delete(from, from + $from.node(row).nodeSize), next = tr.doc.resolve(below).nodeAfter;
    if (next?.type.name !== "paragraph" || next.content.size) tr.insert(below, state.schema.nodes.paragraph.create());
    editor.view.dispatch(cursorIn(tr, below + 1));
    return true;
  }
  const box = row + 1;
  // Only at the very end of the last line of the cell
  if ($from.depth !== box + 1 || $from.pos !== $from.end(box) - 1) return false;
  const spare = !$from.parent.content.size && $from.node(box).childCount > 1;
  const table = $from.node(row - 1);
  if ($from.index(row - 1) !== table.childCount - 1 || $from.index(row) !== $from.node(row).childCount - 1) return false;
  // (the line left empty after a list in the cell goes)
  const tr = spare ? state.tr.delete($from.before(), $from.after()) : state.tr;
  const cells = [];
  $from.node(row).forEach((c) => cells.push(state.schema.nodes.tableCell.create({ ...c.attrs, rowspan: 1, class: "write" }, state.schema.nodes.paragraph.create())));
  const at = tr.mapping.map($from.after(row));
  tr.insert(at, state.schema.nodes.tableRow.create(null, cells));
  editor.view.dispatch(cursorIn(tr, at + 3));
  const { $from: $now } = editor.state.selection;
  grown = $now.node(depthOf($now, "tableRow"));
  return true;
};
export const GoingOn = Extension.create({
  name: "goingOn",
  priority: 1050,
  addKeyboardShortcuts() { return { Enter: () => goOn(this.editor) }; },
});

// ---- Pasting ----
// Plain text goes in as it was copied. The editor's own list takes any line that opens with a letter or two and a dot for
// an item ("OK. I will call", "A. Smith called") and drops those letters, so only lines numbered one after another reach it
const MARKED = /^\s*(?:\d+|[a-zA-Z])[.)]\s/;
export const PlainPaste = Extension.create({
  name: "plainPaste",
  priority: 1100,
  addProseMirrorPlugins: () => [new Plugin({
    key: new PluginKey("plainPaste"),
    props: {
      handlePaste(view, e) {
        const copied = e.clipboardData, t = copied?.getData("text/plain") ?? "", lines = t.split(/[\r\n]+/).filter((l) => l.trim());
        if (!lines.length || copied.getData("text/html") || !/^\s*\w+[.)]\s/.test(lines[0]) || lines.length > 1 && lines.every((l) => MARKED.test(l))) return false;
        const { state } = view, marks = state.storedMarks ?? state.selection.$from.marks();
        const doc = state.schema.nodes.doc.create(null, lines.map((l) => state.schema.nodes.paragraph.create(null, state.schema.text(l, marks))));
        view.dispatch(state.tr.replaceSelection(doc.slice(1, doc.content.size - 1)).scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
        return true;
      },
    },
  })],
});

// ---- Naming headings ----
// Every section heading has an address of its own, so "On this page" (js/knowledge-toc.js) can list and reach one the
// writer added. Splitting a heading gives both halves the same one, and the first keeps it
export const HeadingIds = Extension.create({
  name: "headingIds",
  addProseMirrorPlugins: () => [new Plugin({
    key: new PluginKey("headingIds"),
    appendTransaction: (trs, _, state) => {
      if (!trs.some((t) => t.docChanged)) return null;
      const used = new Set(), bare = [];
      state.doc.descendants((n, pos) => {
        if (n.type.name === "heading") {
          if (n.attrs.id && !used.has(n.attrs.id)) used.add(n.attrs.id);
          else if (n.attrs.id || n.attrs.level === 2) bare.push(pos);
        }
        return !n.isTextblock;
      });
      if (!bare.length) return null;
      const tr = state.tr;
      let i = 1;
      for (const pos of bare) {
        while (used.has(`section-${i}`) || document.getElementById(`section-${i}`)) i++;
        used.add(`section-${i}`);
        tr.setNodeAttribute(pos, "id", `section-${i}`);
      }
      return tr.setMeta("addToHistory", false);
    },
  })],
});
