// src/app/public/js/doc-places.js - Going from one place to write to the next in a form or template, as Tab does in a
// web form or a Word form: answers, blanks, boxes to tick, and the table cells left to fill in, in reading order. js/doc-model.js binds the keys

import { TextSelection } from "./vendor/tiptap-3.35.2.min.js";

const WRITE = new Set(["write", "line"]);

// Every place in the document: { from, to, node, control }, control for a blank or a box, which is a control of its own.
// A checklist's box is one too, ahead of what its line has to fill in
const places = (doc) => {
  const out = [];
  doc.descendants((node, pos) => {
    const { name } = node.type, control = ["blank", "check", "taskItem"].includes(name);
    if (control || name === "fieldAnswer" || WRITE.has(node.attrs.class)) out.push({ from: pos, to: pos + (control ? 1 : node.nodeSize), node, control });
    return !node.isLeaf;
  });
  return out;
};

// Arriving at what is already written selects a short one, so typing replaces it, as a web form does; a long answer
// takes the cursor at its end
const arrive = (editor, { from, to, node, control }) => {
  const { view, state } = editor;
  if (control) {
    const dom = view.nodeDOM(from), el = dom.matches("li") ? dom.querySelector("input") : dom;
    if (el !== dom) view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(from + 1))));
    el.focus();
    el.select?.();
    el.scrollIntoView({ block: "nearest", behavior: "instant" });
    return true;
  }
  const { doc } = state, short = node.isTextblock || node.childCount === 1 && node.firstChild.isTextblock && !(node.type.name === "fieldAnswer" && doc.resolve(from).parent.attrs.lines > 1);
  const start = TextSelection.near(doc.resolve(from + 1), 1), end = TextSelection.near(doc.resolve(to - 1), -1);
  view.dispatch(state.tr.setSelection(short ? TextSelection.create(doc, start.from, end.to) : end).scrollIntoView());
  view.focus();
  return true;
};

// Goes to the place after pos, or before it, and says whether there was one
export function goPlace(editor, pos, back = false) {
  const list = places(editor.state.doc);
  // (a cell or answer with the cursor in it is where the writer is, not where to go; a blank inside it still is)
  const to = back ? list.findLast((p) => p.to <= pos) : list.find((p) => p.from >= pos);
  return !!to && arrive(editor, to);
}

// ---- Tab ----
// Escape gives the next Tab back to the browser, so the document is never a trap for someone on a keyboard (WCAG 2.1.2)
let leaving = false;
const tabKey = (e) => {
  if (e.key === "Escape") leaving = true;
  else if (e.key !== "Shift" && e.key !== "Tab") leaving = false;
  if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return false;
  const go = !leaving;
  if (!go) leaving = false;
  return go;
};
// Says whether it went somewhere: null at the first and last place, where Tab is the browser's and leaves the document
function tab(editor, back) {
  const { $from } = editor.state.selection;
  let at = null, listed = false;
  // What the cursor is in, from the inside out: a list, which nests while it can (a checklist is
  // there to go down and tick), a place to write, or a table with nothing to fill in, where Tab goes from cell to cell
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d), name = node.type.name;
    if (name === "taskItem" || at) listed = true;
    else if (name === "listItem" && !listed) {
      listed = true;
      if (editor.commands[back ? "liftListItem" : "sinkListItem"](name)) return true;
    }
    if (!at && (name === "fieldAnswer" || WRITE.has(node.attrs.class))) at = { from: $from.before(d), to: $from.after(d) };
    if (name === "table" && !places(node).length) return false;
  }
  return goPlace(editor, at ? (back ? at.from : at.to) : $from.pos, back) || null;
}
// The keys of the document and of each control in it: at is where the control is, { from, to }. Says whether the key was
// Tab and is settled
export function onTab(editor, e, at) {
  const ours = tabKey(e), { dom } = editor.view;
  if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return false;
  const went = !ours ? null : at ? goPlace(editor, e.shiftKey ? at.from : at.to, e.shiftKey) || null : tab(editor, e.shiftKey);
  if (went) e.preventDefault();
  // Leaving, it starts from the document's own edge, or the browser would stop at every control inside it on the way
  if (went === null) {
    const edge = document.createElement("span");
    edge.tabIndex = -1;
    edge.style.position = "absolute";
    dom[e.shiftKey ? "before" : "after"](edge);
    edge.focus({ preventScroll: true });
    setTimeout(() => edge.remove());
  }
  return went !== false;
}

// A row, column, or table someone adds is there to write in, so its empty cells are drawn and sized like the printed blanks
export const writable = (editor) => {
  const { state } = editor, { $from } = state.selection, tr = state.tr;
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type.name !== "table") continue;
    $from.node(d).descendants((n, pos) => { if (n.type.name === "tableCell" && !n.attrs.class && !n.textContent && n.childCount === 1) tr.setNodeMarkup($from.start(d) + pos, undefined, { ...n.attrs, class: "write" }); return n.type.name !== "tableCell"; });
    break;
  }
  if (tr.docChanged) editor.view.dispatch(tr);
};
