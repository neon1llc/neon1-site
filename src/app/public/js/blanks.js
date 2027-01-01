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

// A picture of words the PDF's Helvetica has no letters for (Łukasz, Ελένη, 王), drawn by the browser, which has them.
// The size of its box, in the PDF's points; lines wrap at spaces, and the type shrinks until they all fit
async function picture(words, width, height, many) {
  const canvas = document.createElement("canvas"), pen = canvas.getContext("2d"), scale = 4;
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  pen.scale(scale, scale);
  let size = 9, lines = [];
  for (; ; size -= 0.5) {
    pen.font = `${size}px Helvetica, Arial, sans-serif`;
    lines = [];
    for (const part of words.split("\n")) {
      let line = "";
      for (const word of part.split(" ")) {
        const next = line ? `${line} ${word}` : word;
        if (many && line && pen.measureText(next).width > width - 4) { lines.push(line); line = word; } else line = next;
      }
      lines.push(line);
    }
    if (size <= 4 || (lines.length * size * 1.15 <= height && lines.every((l) => pen.measureText(l).width <= width - 4))) break;
  }
  pen.textBaseline = "middle";
  const tall = lines.length * size * 1.15;
  lines.forEach((line, i) => pen.fillText(line, 2, (height - tall) / 2 + size * 1.15 * (i + 0.5)));
  const png = await new Promise((done) => canvas.toBlob(done, "image/png"));
  return png.arrayBuffer();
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
      input = make("textarea", { className: "kc-blank", rows: Math.max(2, lines.length), spellcheck: false, maxLength: 120 * Math.max(2, lines.length) });
      input.setAttribute("aria-label", nameOf(el));
      lines[0].replaceWith(input);
      for (const line of lines.slice(1)) line.remove();
    } else if (!el.matches("input")) {
      // (a signature is signed, not typed)
      if (/^signature/i.test(words(el.closest("tr")?.cells[0]))) return;
      input = make("input", { type: "text", className: `kc-blank${el.closest("td") ? " kc-blank-cell" : ""}`, autocomplete: "off", spellcheck: false, maxLength: 120 });
      input.setAttribute("aria-label", nameOf(el));
      el.replaceWith(input);
    } else input.disabled = false;
    input.setAttribute("data-private", "");
    fields.set(n, input);
  });
  if (!fields.size) return;

  const value = (el) => (el.type === "checkbox" ? el.checked : el.value.trim());
  const show = () => { for (const [n, el] of fields) { if (el.type === "checkbox") el.checked = !!saved[n]; else el.value = saved[n] ?? ""; } };
  show();

  // The row under the last place: the same download and preview as the top, and Clear blanks
  const original = links.map((a) => a.getAttribute("href"));
  const last = [...fields.values()].at(-1).closest("table, ul, aside, blockquote, .fields, .sign-blocks, p, .table-wrap") ?? [...fields.values()].at(-1);
  const again = links.map((a) => a.cloneNode(true));
  const clear = make("button", { type: "button", className: "btn btn-ghost", textContent: "Clear blanks" });
  const note = make("p", { className: "kc-blanks-note" });
  note.setAttribute("role", "status");
  const holder = last.closest(".kc-table, .table-wrap, aside") ?? last;
  holder.after(make("div", { className: "kc-blanks" }, make("div", { className: "kc-actions" }, ...again, clear), note));
  const all = [links, again];
  const filename = original[0].split("/").pop();

  let url = "", turn = 0, timer = 0, parts = null;
  const point = (to) => {
    for (const set of all) set.forEach((a, i) => {
      a.href = to ?? original[i];
      if (a.hasAttribute("download")) a.setAttribute("download", to ? filename.replace(/\.pdf$/, "-filled.pdf") : "");
    });
  };
  const load = () => (parts ??= Promise.all([
    import("./vendor/pdf-lib-1.17.1.min.js"),
    fetch(original[0]).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }),
  ]).catch((e) => { parts = null; throw e; }));

  // The PDF is made ahead of the press, so the links stay plain links: a phone opens and saves them as any other
  const build = async () => {
    const mine = ++turn;
    const filled = [...fields].filter(([, el]) => value(el));
    if (!filled.length) { point(null); note.textContent = ""; return; }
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
      for (const [n, el] of filled) {
        if (el.type === "checkbox") { form.getCheckBox(`c${n}`).check(); continue; }
        const cell = !!el.closest("td"), many = cell || el.matches("textarea"), field = form.getTextField(`${many ? "m" : "f"}${n}`);
        const typed = el.value.trim(), widget = field.acroField.getWidgets()[0], box = widget.getRectangle();
        if (plain(typed)) {
          field.setText(typed);
          // Words too long for their place are set smaller, down to 6pt, rather than cut off: a cell holds two lines
          if (cell || !many) field.setFontSize(Math.max(6, Math.min(9, (9 * (box.width - 4) * (cell ? 1.7 : 1)) / font.widthOfTextAtSize(typed.replaceAll("\n", " "), 9))));
          field.updateAppearances(font);
          continue;
        }
        // Other letters go on the page as a picture, exactly as typed, and their field is hidden (2, PDF 32000's flag).
        // (removing the field instead leaves the file pointing at what is gone)
        const page = pdf.getPages().find((p) => p.node.Annots()?.asArray().some((ref) => pdf.context.lookup(ref) === widget.dict));
        const image = await pdf.embedPng(await picture(typed, box.width, box.height, many));
        widget.setFlagTo(2, true);
        page.drawImage(image, box);
      }
      // (the ticked boxes; the text fields are drawn above)
      form.updateFieldAppearances(font);
      const bytes = await pdf.save({ updateFieldAppearances: false });
      if (mine !== turn) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      point(url);
      note.textContent = "Your PDF has what you typed. It stays in this browser.";
    } catch {
      if (mine !== turn) return;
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
    timer = setTimeout(build, 500);
  };
  text.addEventListener("input", (e) => { if ([...fields.values()].includes(e.target)) changed(); });
  clear.addEventListener("click", () => { saved = {}; show(); changed(); });
  addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    try { saved = JSON.parse(e.newValue ?? "{}").values ?? {}; } catch { return; }
    show();
    build();
  });
  if (Object.keys(saved).length) build();
}

start();
