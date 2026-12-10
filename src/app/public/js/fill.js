// src/app/public/js/fill.js - Forms and templates in the knowledge center fill in on the page. The write-in lines
// that scripts/forms-lib.mjs draws become fields, checklists tick, a checklist takes items of your own, a table with
// blanks takes rows, and Download PDF prints what was written (js/fill-pdf.js, loaded on the first press). The
// draft stays in this browser (localStorage neon1.fill.<document id>) and never leaves it. Without scripts the page
// keeps its printed lines and the blank PDF.
//
// After the way GOV.UK's design system labels a field (label above, one question each), Notion's checklists (Enter adds
// the next item, Backspace on an empty one removes it), and Gmail's undo in place of a confirmation.

const text = document.querySelector(".kc-text[data-fill]");
const actions = document.querySelector(".kc-actions");

if (text && actions) {
  const docId = text.dataset.fill;
  const KEY = `neon1.fill.${docId}`;
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
  const make = (tag, props = {}, kids = []) => {
    const el = Object.assign(document.createElement(tag), props);
    for (const k of kids) el.append(k);
    return el;
  };
  let uid = 0;
  const nextId = () => `fill-${++uid}`;

  // ---- Saved state: one object per document, written a moment after each change ----
  const read = () => {
    try { return JSON.parse(localStorage.getItem(KEY) ?? "null") ?? {}; } catch { return {}; }
  };
  let saved = read();
  const values = saved.values ?? {};
  const lists = saved.lists ?? {};
  const rows = saved.rows ?? {};
  let timer = 0;
  const write = () => {
    clearTimeout(timer);
    const empty = !Object.values(values).some((v) => v !== "" && v !== false) && !Object.values(lists).some((l) => l.length) && !Object.values(rows).some((r) => r.length);
    try {
      if (empty) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, JSON.stringify({ v: 1, values, lists, rows }));
    } catch { /* storage blocked: the page still works, it just won't remember */ }
    refresh();
  };
  const save = () => { clearTimeout(timer); timer = setTimeout(write, 250); refresh(); };
  addEventListener("pagehide", write);

  // A key that survives small edits to the document: what the field is called and which of that name it is
  const seen = new Map();
  const keyOf = (kind, name) => {
    const base = `${kind}:${slug(name) || "x"}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n > 1 ? `${base}:${n}` : base;
  };

  // A text area that grows with what's typed (field-sizing does this where it's supported)
  const grow = (el) => { el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; };
  const sizes = CSS.supports?.("field-sizing", "content");

  // Binds one control to its saved value
  const bind = (el, key) => {
    el.dataset.key = key;
    if (el.type === "checkbox") {
      if (key in values) el.checked = values[key];
      el.addEventListener("change", () => { values[key] = el.checked; save(); });
    } else {
      if (key in values) el.value = values[key];
      el.addEventListener("input", () => { values[key] = el.value; if (el.tagName === "TEXTAREA" && !sizes) grow(el); save(); });
    }
    return el;
  };

  const isDate = (label) => /^(?:[a-z]+ )?date$/i.test(label.trim());

  // ---- Fields: a label over its line becomes a label over a text box ----
  for (const f of text.querySelectorAll(".f")) {
    if (f.querySelector(".f-filled")) continue;
    const lines = f.querySelectorAll(".f-line").length;
    const labelEl = f.querySelector(".f-label");
    const id = nextId();
    let name = labelEl?.textContent ?? "";
    if (!labelEl) {
      // Lines under a lead-in sentence: the sentence names them
      const lead = f.closest(".fields")?.previousElementSibling;
      if (lead) { lead.id ||= `${id}-lead`; name = lead.textContent.trim(); }
    }
    const multi = lines > 1 || f.classList.contains("f-area");
    const box = multi
      ? make("textarea", { id, rows: Math.max(2, lines), className: "f-in" })
      : make("input", { id, type: isDate(name) ? "date" : "text", className: "f-in", autocomplete: "off" });
    if (labelEl) f.replaceChild(make("label", { className: "f-label", htmlFor: id, textContent: name }), labelEl);
    else box.setAttribute("aria-labelledby", f.closest(".fields").previousElementSibling.id);
    if (f.classList.contains("f-sig")) box.classList.add("f-in-sig");
    for (const line of f.querySelectorAll(".f-line")) line.remove();
    f.removeAttribute("role");
    f.removeAttribute("aria-label");
    f.append(bind(box, keyOf("f", name)));
    if (multi && !sizes) requestAnimationFrame(() => grow(box));
  }

  // ---- Blanks in a sentence or a table cell become small boxes in place ----
  const cellName = (cell) => {
    const row = cell.parentElement;
    const table = cell.closest("table");
    const col = [...row.children].indexOf(cell);
    const head = table.querySelectorAll("thead th")[col]?.textContent.trim() ?? "";
    const first = col > 0 ? row.children[0].textContent.trim() : "";
    return [first, head].filter(Boolean).join(", ") || `Row ${[...row.parentElement.children].indexOf(row) + 1}`;
  };
  for (const blank of text.querySelectorAll(".blank")) {
    const cell = blank.closest("td");
    const host = blank.closest("p, li");
    const label = cell ? cellName(cell) : (host?.textContent.trim().slice(0, 60) || "Blank");
    const box = make("input", { type: "text", className: cell ? "f-cell" : "f-inline", autocomplete: "off" });
    box.setAttribute("aria-label", label);
    blank.replaceWith(bind(box, keyOf(cell ? "t" : "b", label)));
  }

  // ---- Checklists tick, and take items of your own ----
  // Each list and table can redraw its own items from the state, for clearing and undoing
  const redraws = [];
  for (const ul of text.querySelectorAll("ul")) {
    const tasks = [...ul.children].filter((li) => li.classList.contains("task"));
    if (!tasks.length) continue;
    for (const li of tasks) {
      const box = li.querySelector("input[type=checkbox]");
      if (!box) continue;
      box.disabled = false;
      bind(box, keyOf("c", li.textContent));
    }
    const lead = ul.previousElementSibling?.textContent ?? "";
    const key = keyOf("l", lead || tasks[0].textContent);
    lists[key] ??= [];
    const items = lists[key];
    const addItem = (item, focus) => {
      const li = make("li", { className: "task task-own" });
      const box = make("input", { type: "checkbox", checked: item.on });
      const input = make("input", { type: "text", className: "f-item", value: item.t, placeholder: "New item", autocomplete: "off" });
      input.setAttribute("aria-label", "Your item");
      box.setAttribute("aria-label", "Done");
      const del = make("button", { type: "button", className: "f-del", title: "Remove" });
      del.setAttribute("aria-label", "Remove item");
      const remove = (back) => {
        const i = items.indexOf(item);
        items.splice(i, 1);
        const prev = li.previousElementSibling?.querySelector(".f-item") ?? add;
        li.remove();
        save();
        (back ? prev : add).focus();
      };
      box.addEventListener("change", () => { item.on = box.checked; save(); });
      input.addEventListener("input", () => { item.t = input.value; save(); });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); add.click(); }
        else if (e.key === "Backspace" && !input.value) { e.preventDefault(); remove(true); }
      });
      del.addEventListener("click", () => remove(false));
      li.append(make("label", { className: "f-tick" }, [box]), input, del);
      ul.append(li);
      if (focus) input.focus();
    };
    const add = make("button", { type: "button", className: "f-add", textContent: "Add item" });
    add.addEventListener("click", () => { const item = { t: "", on: false }; items.push(item); addItem(item, true); save(); });
    ul.after(add);
    const draw = () => { for (const li of ul.querySelectorAll(".task-own")) li.remove(); for (const item of items) addItem(item, false); };
    redraws.push(draw);
    draw();
  }

  // ---- Tables with blanks take rows ----
  for (const table of text.querySelectorAll("table")) {
    if (!table.querySelector(".f-cell")) continue;
    const body = table.tBodies[0];
    const cols = table.querySelectorAll("thead th").length || body.rows[0].cells.length;
    const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent.trim());
    const key = keyOf("r", heads.join(" ") || "table");
    rows[key] ??= [];
    const extra = rows[key];
    const addRow = (cells, focus) => {
      const tr = make("tr", { className: "row-own" });
      for (let c = 0; c < cols; c++) {
        const input = make("input", { type: "text", className: "f-cell", value: cells[c] ?? "", autocomplete: "off" });
        input.setAttribute("aria-label", heads[c] || `Column ${c + 1}`);
        input.addEventListener("input", () => { cells[c] = input.value; save(); });
        const td = make("td", {}, [input]);
        if (c === cols - 1) {
          const del = make("button", { type: "button", className: "f-del", title: "Remove row" });
          del.setAttribute("aria-label", "Remove row");
          del.addEventListener("click", () => { extra.splice(extra.indexOf(cells), 1); tr.remove(); save(); add.focus(); });
          td.append(del);
        }
        tr.append(td);
      }
      body.append(tr);
      if (focus) tr.querySelector("input").focus();
    };
    const add = make("button", { type: "button", className: "f-add", textContent: "Add row" });
    add.addEventListener("click", () => { const cells = []; extra.push(cells); addRow(cells, true); save(); });
    (table.closest(".kc-table") ?? table).after(add);
    const draw = () => { for (const tr of body.querySelectorAll(".row-own")) tr.remove(); for (const cells of extra) addRow(cells, false); };
    redraws.push(draw);
    draw();
  }

  // ---- The actions: the filled PDF first, the blank one after it, and a way to start over ----
  const blankLink = actions.querySelector("a[download]");
  const preview = actions.querySelector("a[target]");
  const blankHref = blankLink?.getAttribute("href");
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const DOWN = "M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14";
  const OPEN = "M14 4h6v6M20 4l-9 9M18 14v5H5V6h5";
  const dl = make("button", { type: "button", className: "btn btn-primary", innerHTML: `${icon(DOWN)}Download PDF` });
  const pv = make("button", { type: "button", className: "btn btn-outline", innerHTML: `${icon(OPEN)}Preview PDF` });
  const blank = make("a", { className: "btn btn-ghost kc-blank", href: blankHref ?? "#", innerHTML: `${icon(DOWN)}Blank PDF` });
  blank.setAttribute("download", "");
  const clear = make("button", { type: "button", className: "btn btn-ghost kc-clear", textContent: "Clear" });
  const status = make("p", { className: "helper kc-fill-status", role: "status" });
  status.setAttribute("aria-live", "polite");
  blankLink?.remove();
  preview?.remove();
  actions.prepend(dl, pv, ...(blankHref ? [blank] : []), clear);
  actions.after(status);
  actions.classList.add("kc-actions-fill");

  const hasAny = () => Object.values(values).some((v) => v !== "" && v !== false) || Object.values(lists).some((l) => l.some((i) => i.t || i.on)) || Object.values(rows).some((r) => r.some((c) => c.some(Boolean)));
  let undo = null;
  let undoTimer = 0;
  function refresh() {
    clear.hidden = !hasAny() && !undo;
  }
  refresh();

  // Clearing empties every field at once and offers the old answers back for a few seconds, instead of asking first
  const put = (snap) => {
    for (const k of Object.keys(values)) delete values[k];
    Object.assign(values, snap.values);
    for (const k of Object.keys(lists)) lists[k].splice(0, Infinity, ...(snap.lists[k] ?? []));
    for (const k of Object.keys(rows)) rows[k].splice(0, Infinity, ...(snap.rows[k] ?? []));
    for (const el of text.querySelectorAll("[data-key]")) {
      const v = values[el.dataset.key];
      if (el.type === "checkbox") el.checked = !!v;
      else { el.value = v ?? ""; if (el.tagName === "TEXTAREA" && !sizes) grow(el); }
    }
    for (const draw of redraws) draw();
    write();
  };
  const reset = () => { undo = null; clear.textContent = "Clear"; status.textContent = ""; refresh(); };
  clear.addEventListener("click", () => {
    clearTimeout(undoTimer);
    if (undo) { put(undo); reset(); return; }
    const snap = structuredClone({ values, lists, rows });
    put({ values: {}, lists: {}, rows: {} });
    undo = snap;
    clear.textContent = "Undo";
    status.textContent = "Cleared.";
    refresh();
    undoTimer = setTimeout(reset, 8000);
  });

  // ---- The PDF of what was written, built in the browser ----
  let lib = null;
  const pdf = async (mode) => {
    write();
    lib ??= import("./fill-pdf.js");
    const win = mode === "preview" ? window.open("", "_blank") : null;
    dl.disabled = pv.disabled = true;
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
  saved = null;
}
