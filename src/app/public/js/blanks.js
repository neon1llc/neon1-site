// src/app/public/js/blanks.js - A guide that says "fill this in" can be: each blank and checklist box on its page takes
// writing, it stays in this browser (localStorage neon1.fill.<document id>, as the forms' drafts do), and the page's
// Download PDF and Preview hand over the document's own PDF with the same words in its form fields. Nothing is sent.
// The PDF is filled here with pdf-lib (js/vendor, made by scripts/vendor-pdf.sh), loaded only once something is written,
// and its fields are made by scripts/pdf-fields.mjs, numbered in the order these places come. Without scripts the
// blank PDF is still fillable in any PDF reader. Forms and templates have their own editor (js/fill.js).

const text = document.querySelector(".kc-text.doc");
const actions = document.querySelector(".kc-actions");
const links = [...actions?.querySelectorAll('a[href$=".pdf"]:not(.kc-example):not(.btn-ghost)') ?? []];
const places = [...text?.querySelectorAll(".blank, input[type=checkbox], .f") ?? []];
// A section that downloads as a blank of its own (the services agreement) is left for that
const tag = document.querySelector("script[data-blanks]");
const skip = tag?.dataset.skip;
const id = tag?.dataset.blanks;

const make = (tag, props = {}, ...kids) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids);
  return el;
};
const words = (el) => el?.textContent.trim().replace(/\s+/g, " ") ?? "";

// Words broken into the lines a box of this width takes, a word too long for a line broken inside it, so nothing runs
// off its end
function wrap(words, width, measure) {
  const lines = [];
  for (const part of words.split("\n")) {
    let line = "";
    for (const word of part.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= width) { line = next; continue; }
      if (line) lines.push(line);
      line = "";
      for (const letter of word) {
        if (line && measure(line + letter) > width) { lines.push(line); line = ""; }
        line += letter;
      }
    }
    lines.push(line);
  }
  return lines;
}

// The largest size, from 9pt down to 6pt, at which all the words fit their box, with the lines they make; null when
// even 6pt doesn't hold them. A one-line field takes one line
function fit(words, box, many, measure) {
  for (let size = 9; size >= 6; size -= 0.5) {
    const lines = wrap(words, box.width - 4, (text) => measure(text, size));
    if (many ? lines.length * size * 1.11 <= box.height : lines.length === 1) return { size, lines };
  }
  return null;
}

// A picture of words the PDF's Helvetica has no letters for (Łukasz, Ελένη, 王), drawn by the browser, which has them.
// The size of its box, in the PDF's points; lines wrap at spaces, and the type shrinks until they all fit
async function picture(lines, size, width, height) {
  const canvas = document.createElement("canvas"), pen = canvas.getContext("2d"), scale = 4;
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  pen.scale(scale, scale);
  pen.font = `${size}px Helvetica, Arial, sans-serif`;
  pen.textBaseline = "middle";
  const tall = lines.length * size * 1.11;
  lines.forEach((line, i) => pen.fillText(line, 2, (height - tall) / 2 + size * 1.11 * (i + 0.5)));
  const png = await new Promise((done) => canvas.toBlob(done, "image/png"));
  return png.arrayBuffer();
}

// The browser's measure of words the PDF's Helvetica has no letters for
const pen = () => document.createElement("canvas").getContext("2d");

// Writing too long for its place goes in full on pages added at the end, numbered as its place says, as a paper form's
// "see attached" does
async function addNotes(pdf, font, plain, notes) {
  const first = pdf.getPages()[0].getSize(), margin = 54, width = first.width - 2 * margin, size = 10, step = 14;
  const browser = pen();
  browser.font = `${size}px Helvetica, Arial, sans-serif`;
  let page = null, y = 0;
  const line = async (text, gap = step) => {
    if (!page || y - gap < margin) { page = pdf.addPage([first.width, first.height]); y = first.height - margin; }
    y -= gap;
    if (!text) return;
    if (plain(text)) page.drawText(text, { x: margin, y, size, font });
    else page.drawImage(await pdf.embedPng(await picture([text], size, width, step)), { x: margin - 2, y: y - 4, width, height: step });
  };
  await line("Written in full");
  for (const [n, { name, text }] of notes.entries()) {
    const measure = (t) => (plain(t) ? font.widthOfTextAtSize(t, size) : browser.measureText(t).width);
    await line("", step / 2);
    for (const part of wrap(`${n + 1}. ${name}`, width, measure)) await line(part);
    for (const part of wrap(text, width, measure)) await line(part);
  }
}

// What a screen reader calls a blank: its row and column in a table, or the sentence around it
function nameOf(el) {
  if (el.matches(".f")) return words(el.querySelector(".f-label")) || "Blank";
  const cell = el.closest("td");
  if (cell) {
    const table = cell.closest("table"), row = cell.parentElement;
    const head = words(table.tHead?.rows[0].cells[cell.cellIndex]);
    const first = row.cells[0] === cell ? "" : words(row.cells[0]);
    return [first, head].filter(Boolean).join(", ") || head;
  }
  return words(el.closest("li, p")) || "Blank";
}

// Whether a place sits under the skipped section's heading
const skipped = (el) => {
  if (!skip) return false;
  const heads = [...text.querySelectorAll("h2")].filter((h) => h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
  return words(heads.at(-1)) === skip;
};

function start() {
  if (!id || !links.length || !places.length) return;
  const KEY = `neon1.fill.${id}`;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? "{}").values ?? {}; } catch { /* storage blocked or unreadable: start blank */ }

  // The places as fields, by their number among all the places
  const fields = new Map();
  places.forEach((el, n) => {
    if (skipped(el)) return;
    let input = el;
    if (el.matches(".f")) {
      if (/^signature/i.test(nameOf(el))) return;
      const lines = [...el.querySelectorAll(".f-line")];
      if (!lines.length) return;
      input = make("textarea", { className: "kc-blank", rows: Math.max(2, lines.length), spellcheck: false, maxLength: 2000 });
      input.setAttribute("aria-label", nameOf(el));
      lines[0].replaceWith(input);
      for (const line of lines.slice(1)) line.remove();
    } else if (!el.matches("input")) {
      // (a signature is signed, not typed)
      if (/^signature/i.test(words(el.closest("tr")?.cells[0]))) return;
      input = make("input", { type: "text", className: `kc-blank${el.closest("td") ? " kc-blank-cell" : ""}`, autocomplete: "off", spellcheck: false, maxLength: 500 });
      input.setAttribute("aria-label", nameOf(el));
      el.replaceWith(input);
    } else input.disabled = false;
    input.setAttribute("data-private", "");
    // The page prints this in the field's place, on as many lines as it needs, since a field prints only what fits it
    if (input.type !== "checkbox") {
      const printed = make("span", { className: "kc-printed" });
      printed.setAttribute("data-private", "");
      input.after(printed);
    }
    fields.set(n, input);
  });
  if (!fields.size) return;

  const value = (el) => (el.type === "checkbox" ? el.checked : el.value.trim());
  const mirror = (el) => {
    if (el.type === "checkbox") return;
    el.nextElementSibling.textContent = el.value;
    el.classList.toggle("is-filled", !!el.value.trim());
  };
  const show = () => { for (const [n, el] of fields) { if (el.type === "checkbox") el.checked = !!saved[n]; else el.value = saved[n] ?? ""; mirror(el); } };
  show();

  // The row under the last place: the same download and preview as the top, and Clear blanks
  const original = links.map((a) => a.getAttribute("href"));
  const last = [...fields.values()].at(-1).closest("table, ul, aside, blockquote, .fields, .sign-blocks, p, .table-wrap") ?? [...fields.values()].at(-1);
  const again = links.map((a) => a.cloneNode(true));
  const clear = make("button", { type: "button", className: "btn btn-ghost", textContent: "Clear blanks" });
  const note = make("p", { className: "kc-blanks-note" });
  note.setAttribute("role", "status");
  const undo = make("button", { type: "button", className: "btn btn-ghost", textContent: "Undo", hidden: true });
  const holder = last.closest(".kc-table, .table-wrap, aside") ?? last;
  holder.after(make("div", { className: "kc-blanks" }, make("div", { className: "kc-actions" }, ...again, clear, undo), note));
  const all = [links, again];
  const filename = original[0].split("/").pop();

  let url = "", turn = 0, timer = 0, parts = null, waiting = false, cleared = null;
  const point = (to) => {
    for (const set of all) set.forEach((a, i) => {
      a.href = to ?? original[i];
      if (a.hasAttribute("download")) a.setAttribute("download", to ? filename.replace(/\.pdf$/, "-filled.pdf") : "");
    });
  };
  const load = () => (parts ??= Promise.all([
    import("/js/vendor/pdf-lib-1.17.1.min.js"),
    fetch(original[0]).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }),
  ]).catch((e) => { parts = null; throw e; }));

  // The PDF is made ahead of the press, so the links stay plain links: a phone opens and saves them as any other
  const build = async () => {
    const mine = ++turn;
    const filled = [...fields].filter(([, el]) => value(el));
    if (!filled.length) { waiting = false; point(null); note.textContent = ""; return; }
    try {
      const [{ PDFDocument, StandardFonts }, blank] = await load();
      const pdf = await PDFDocument.load(blank);
      const font = await pdf.embedFont(StandardFonts.Helvetica);
      const form = pdf.getForm();
      // A PDF from another edition than this page has other places, so it stays blank rather than take words in the wrong ones
      if (form.getFields().length !== places.length) throw new Error("places differ");
      // Whether Helvetica has every letter of a text
      const has = new Set(font.getCharacterSet());
      const plain = (text) => [...text].every((c) => c === "\n" || has.has(c.codePointAt(0)));
      const notes = [], browser = pen();
      for (const [n, el] of filled) {
        if (el.type === "checkbox") { form.getCheckBox(`c${n}`).check(); continue; }
        const many = !!el.closest("td") || el.matches("textarea"), field = form.getTextField(`${many ? "m" : "f"}${n}`);
        const widget = field.acroField.getWidgets()[0], box = widget.getRectangle();
        const typed = el.value.trim(), own = plain(typed);
        const measure = own ? (t, size) => font.widthOfTextAtSize(t, size) : (t, size) => { browser.font = `${size}px Helvetica, Arial, sans-serif`; return browser.measureText(t).width; };
        let words = typed, fitted = fit(words, box, many, measure);
        if (!fitted) {
          notes.push({ name: el.getAttribute("aria-label"), text: typed });
          words = [`In full at the end, note ${notes.length}`, `See note ${notes.length}`, `(${notes.length})`].find((t) => fit(t, box, many, (x, size) => font.widthOfTextAtSize(x, size))) ?? `(${notes.length})`;
          fitted = fit(words, box, many, (x, size) => font.widthOfTextAtSize(x, size)) ?? { size: 6, lines: [words] };
        }
        if (plain(words)) {
          field.setText(fitted.lines.join("\n"));
          field.setFontSize(fitted.size);
          field.updateAppearances(font);
          continue;
        }
        // Other letters go on the page as a picture, exactly as typed, and their field is hidden (2, PDF 32000's flag).
        // (removing the field instead leaves the file pointing at what is gone)
        const page = pdf.getPages().find((p) => p.node.Annots()?.asArray().some((ref) => pdf.context.lookup(ref) === widget.dict));
        const image = await pdf.embedPng(await picture(fitted.lines, fitted.size, box.width, box.height));
        widget.setFlagTo(2, true);
        page.drawImage(image, box);
      }
      // (the ticked boxes; the text fields are drawn above)
      form.updateFieldAppearances(font);
      if (notes.length) await addNotes(pdf, font, plain, notes);
      const bytes = await pdf.save({ updateFieldAppearances: false });
      if (mine !== turn) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      point(url);
      waiting = false;
      note.textContent = notes.length ? "Your PDF has what you typed, with the long entries in full at the end. It stays in this browser." : "Your PDF has what you typed. It stays in this browser.";
    } catch {
      if (mine !== turn) return;
      waiting = false;
      point(null);
      note.textContent = "Couldn\u2019t add your words to the PDF. It downloads blank, and you can type into it there.";
    }
  };

  const changed = () => {
    saved = Object.fromEntries([...fields].map(([n, el]) => [n, value(el)]).filter(([, v]) => v));
    try {
      if (Object.keys(saved).length) localStorage.setItem(KEY, JSON.stringify({ v: 1, values: saved }));
      else localStorage.removeItem(KEY);
    } catch { note.textContent = "This browser isn\u2019t keeping your writing. Download the PDF before you leave."; }
    // What the links hold is behind now, so a press before the next one is ready gets the blank, never stale words
    turn++;
    point(null);
    clearTimeout(timer);
    waiting = true;
    load().catch(() => {});
    timer = setTimeout(build, 500);
  };
  // A press before the PDF is ready waits for it, rather than hand over the blank one
  for (const a of all.flat()) a.addEventListener("click", async (e) => {
    if (!waiting) return;
    e.preventDefault();
    // (a new tab has to open with the press itself, or it is blocked)
    const tab = a.target === "_blank" ? window.open("", "_blank") : null;
    note.textContent = "Adding your words\u2026";
    while (waiting) await new Promise((done) => setTimeout(done, 100));
    if (tab) { tab.opener = null; tab.location = a.href; }
    else a.click();
  });
  text.addEventListener("input", (e) => {
    if (![...fields.values()].includes(e.target)) return;
    cleared = null;
    undo.hidden = true;
    mirror(e.target);
    changed();
    if (e.target.maxLength > 0 && e.target.value.length >= e.target.maxLength) note.textContent = `This blank is full at ${e.target.maxLength} characters.`;
  });
  // One press clears it all, so it can be taken back until something else is written
  clear.addEventListener("click", () => {
    if (!Object.keys(saved).length) return;
    cleared = saved;
    saved = {};
    show();
    changed();
    undo.hidden = false;
  });
  undo.addEventListener("click", () => {
    saved = cleared ?? saved;
    cleared = null;
    undo.hidden = true;
    show();
    changed();
  });
  addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    try { saved = JSON.parse(e.newValue ?? "{}").values ?? {}; } catch { return; }
    show();
    build();
  });
  // A section that is a blank of its own keeps no fields here, so its heading says where it is filled in
  const own = skip && [...text.querySelectorAll("h2")].find((h) => words(h) === skip);
  const blankPdf = own && actions.querySelector("a.btn-ghost[href$='.pdf']");
  if (blankPdf) {
    const link = blankPdf.cloneNode(true);
    own.after(make("div", { className: "kc-actions kc-own-blank" }, link));
  }
  if (Object.keys(saved).length) build();
}

start();
