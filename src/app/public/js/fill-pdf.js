// src/app/public/js/fill-pdf.js - The PDF of a form or template as written on the page (js/fill.js's editor),
// built in the browser, so what was typed never leaves it. Loaded by js/fill.js on the first press of Download or Preview.
//
// The look is knowledge/print.css's, the one the blank PDFs print in (scripts/knowledge-pdf.mjs): letterhead with the
// site's stacked logo (media/neon1-logo-v6-stacked.svg), the title set right in brand green, the facts strip, green section heads over a hairline, answers
// on ruled lines, ticked boxes, open tables, and the running footer with the slogan and the page number. The layout
// engine is pdfmake (js/vendor, MIT), with static cuts of the site's own Figtree (fonts/pdf).

import { COLOR, FS } from "/shared/doc-tokens.js";

// The paper colors, plus the darker rule a write-in line takes
const C = { ...COLOR, line: "#4f5a53" };
const SITE = "https://neon1.tech";
const W = 612 - 2 * 54; // Letter, less 0.75in each side

// pdfmake is a plain script that sets window.pdfMake; the site's CSP allows scripts from itself
let ready = null;
let logo = null;
function load() {
  ready ??= new Promise((resolve, reject) => {
    const s = Object.assign(document.createElement("script"), { src: "/js/vendor/pdfmake-0.3.16.min.js", async: true });
    s.onload = () => resolve(window.pdfMake);
    s.onerror = () => { ready = null; reject(new Error("pdfmake did not load")); };
    document.head.append(s);
  }).then((pdfMake) => {
    const f = (n) => new URL(`/fonts/pdf/${n}.ttf`, location.href).href;
    pdfMake.fonts = {
      Figtree: { normal: f("figtree-400"), bold: f("figtree-700"), italics: f("figtree-400i"), bolditalics: f("figtree-700i") },
      FigtreeSemi: { normal: f("figtree-600"), bold: f("figtree-700"), italics: f("figtree-400i"), bolditalics: f("figtree-700i") },
    };
    return pdfMake;
  });
  // The logo, the same file the blank PDFs draw (scripts/knowledge-pdf.mjs)
  logo ??= fetch("/media/neon1-logo-v6-stacked.svg").then((r) => (r.ok ? r.text() : Promise.reject(new Error("logo did not load")))).then((t) => t.replace(/<title>[\s\S]*?<\/title>/, "")).catch((e) => { logo = null; throw e; });
  return ready;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = (d) => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
const valueOf = (el) => el.value.trim();
const clean = (s) => s.replace(/\s+/g, " ");
// Small capitals, with neon1 kept lowercase as everywhere else
const caps = (s) => s.toUpperCase().replace(/NEON1/g, "neon1");
const abs = (href) => { try { return new URL(href, SITE).href.replace(/^https?:\/\/[^/]+/, (o) => (o.includes(location.host) ? SITE : o)); } catch { return href; } };

// ---- Inline text: bold, italics, links, code, and blanks in a sentence ----
function inlines(node, style = {}) {
  const out = [];
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { const t = clean(n.textContent); if (t) out.push({ text: t, ...style }); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.tagName;
    if (tag === "IMG" || n.classList.contains("ProseMirror-trailingBreak")) continue;
    if (tag === "INPUT") {
      if (n.type === "checkbox") continue;
      const v = valueOf(n);
      out.push(v ? { text: ` ${v} `, decoration: "underline", decorationColor: C.ruleStrong, ...style } : { text: " ".repeat(28), decoration: "underline", decorationColor: C.line, ...style });
    } else if (tag === "STRONG" || tag === "B") out.push(...inlines(n, { ...style, bold: true }));
    else if (tag === "EM" || tag === "I") out.push(...inlines(n, { ...style, italics: true }));
    else if (tag === "CODE") out.push({ text: n.textContent, fontSize: FS.md, background: C.wash, ...style });
    else if (tag === "A") {
      const ext = n.classList.contains("ext");
      out.push(...inlines(n, { ...style, color: C.brand, link: abs(n.getAttribute("href")), ...(ext ? { bold: true } : { decoration: "underline", decorationColor: C.ruleStrong }) }));
    } else if (tag === "BR") out.push({ text: "\n" });
    else if (tag === "BUTTON" || n.classList.contains("kc-sr")) continue;
    else out.push(...inlines(n, style));
  }
  return out;
}
const para = (node, extra = {}) => ({ text: inlines(node), margin: [0, 0, 0, 7], ...extra });

// A ruled line under an answer, and a box to tick
const rule = (w = W, color = C.line) => ({ canvas: [{ type: "line", x1: 0, y1: 0, x2: w, y2: 0, lineWidth: 0.75, lineColor: color }] });
const box = (on) => ({
  canvas: [
    { type: "rect", x: 0, y: 2, w: 9, h: 9, r: 1.5, lineWidth: 1, lineColor: C.brand },
    ...(on ? [{ type: "polyline", lineWidth: 1.5, lineColor: C.brand, closePath: false, points: [{ x: 2, y: 6.5 }, { x: 4, y: 8.8 }, { x: 7.6, y: 3.6 }] }] : []),
  ],
  width: 14,
});

// ---- Fields: label above, the answer (or room to write) on a line ----
function field(f, width) {
  const label = f.querySelector(".f-label")?.textContent.trim() ?? "";
  const answer = f.querySelector(".f-answer");
  const v = answer && clean(answer.textContent).trim() ? inlines(answer) : null;
  const sig = f.classList.contains("f-sig");
  const rows = v ? 1 : Number(f.dataset.lines) || 1;
  const stack = [];
  if (label) stack.push({ text: caps(label), fontSize: FS.xs, font: "FigtreeSemi", characterSpacing: 0.3, color: C.muted, margin: [0, 0, 0, 2] });
  // An answer and an empty line take the same height, so fields side by side keep their lines level
  const line = (t) => ({ text: t, fontSize: sig ? 13 : 10.5, italics: sig, color: C.ink, margin: [0, sig ? 10 : 4, 0, 3] });
  if (v) stack.push(line(v), rule(width));
  else for (let i = 0; i < rows; i++) stack.push(line(" "), rule(width));
  return { stack, width, unbreakable: true };
}
function fieldsRow(row) {
  const fs = [...row.querySelectorAll(":scope > .f")];
  if (fs.length === 1) return { ...field(fs[0], fs[0].classList.contains("f-short") && fs[0].dataset.lines === "1" && (fs[0].querySelector(".f-label")?.textContent.length ?? 0) < 28 ? 180 : W), margin: [0, 4, 0, 10] };
  // Several on a row share the width, a short one (a date) taking less
  const weights = fs.map((f) => (f.classList.contains("f-short") ? 1 : 2));
  const gap = 18;
  const total = weights.reduce((a, b) => a + b, 0);
  const avail = W - gap * (fs.length - 1);
  return { columns: fs.map((f, i) => field(f, (avail * weights[i]) / total)), columnGap: gap, margin: [0, 4, 0, 10] };
}
function signBlocks(el) {
  const parties = [...el.querySelectorAll(".sign")];
  const gap = 28, w = (W - gap * (parties.length - 1)) / parties.length;
  return {
    columns: parties.map((p) => ({
      width: w,
      stack: [
        { text: p.querySelector(".sign-party")?.textContent.trim() ?? "", bold: true, color: C.brand, margin: [0, 0, 0, 3] },
        { canvas: [{ type: "line", x1: 0, y1: 0, x2: w, y2: 0, lineWidth: 1.25, lineColor: C.brand }], margin: [0, 0, 0, 6] },
        ...[...p.querySelectorAll(".f")].map((f) => ({ ...field(f, w), margin: [0, 0, 0, 10] })),
      ],
    })),
    columnGap: gap,
    margin: [0, 10, 0, 14],
    unbreakable: true,
  };
}

// ---- Lists: checklists as boxes, the rest as green-marked points or steps ----
function list(ul) {
  const items = [...ul.children].filter((li) => li.tagName === "LI");
  if (ul.dataset.type === "taskList") {
    return {
      stack: items.map((li) => {
        const body = li.querySelector(":scope > div") ?? li;
        const words = inlines(body.querySelector("p") ?? body);
        return { columns: [box(li.dataset.checked === "true"), { text: words.length ? words : " ", width: "*" }], columnGap: 4, margin: [0, 2, 0, 2] };
      }),
      margin: [0, 0, 0, 8],
      unbreakable: items.length < 14,
    };
  }
  const content = items.map((li) => {
    const nested = [...li.children].filter((c) => c.tagName === "UL" || c.tagName === "OL");
    const own = li.cloneNode(true);
    for (const c of own.querySelectorAll("ul, ol")) c.remove();
    // An item that is only an empty blank is a line to write on, drawn across the column
    const only = own.querySelector("input:not([type=checkbox])");
    if (only && !only.value && !clean(own.textContent).trim()) return { stack: [{ text: " " }, { ...rule(W - 16), margin: [0, -1, 0, 6] }] };
    return nested.length ? { stack: [{ text: inlines(own) }, ...nested.map(list)] } : { text: inlines(own), margin: [0, 0, 0, 3] };
  });
  return ul.tagName === "OL" ? { ol: content, markerColor: C.brand, margin: [0, 0, 0, 8] } : { ul: content, markerColor: C.brand, margin: [0, 0, 0, 8] };
}

// ---- Tables: open, as the page's: small green column names over a green rule, hairlines between rows, no fills ----
function table(t) {
  // The editor keeps a table's head as a first row of header cells
  const rows = [...t.querySelectorAll("tr")];
  const nHead = rows.findIndex((tr) => ![...tr.children].every((c) => c.tagName === "TH"));
  const head = rows.slice(0, nHead < 0 ? rows.length : nHead).map((tr) => [...tr.children].map((th) => ({ text: caps(th.textContent.trim()), bold: true, fontSize: FS.xs, characterSpacing: 0.45, color: C.brand, margin: [0, 0, 0, -1] })));
  const body = rows.slice(head.length).map((tr) => [...tr.children].map((td) => {
    // A cell that is only a blank prints what was typed, or room to write
    const input = td.querySelector("input.f-inline");
    const only = input && !clean(td.textContent).trim();
    const cell = only ? { text: valueOf(input) || " " } : { text: inlines(td) };
    return { ...cell, margin: [0, only && !input.value ? 6 : 0, 0, 0] };
  }));
  const cols = Math.max(...[...head, ...body].map((r) => r.length));
  const pad = (r) => [...r, ...Array(cols - r.length).fill({ text: "" })];
  return {
    table: { headerRows: head.length, dontBreakRows: true, widths: Array(cols).fill("*"), body: [...head, ...body].map(pad) },
    layout: {
      hLineWidth: (i) => (i === 0 ? 0 : i === head.length ? 1 : 0.5), vLineWidth: () => 0,
      hLineColor: (i) => (i === head.length ? C.brand : C.rule),
      paddingLeft: () => 6, paddingRight: () => 6, paddingTop: () => 4, paddingBottom: () => 4,
    },
    fontSize: 9.25,
    margin: [0, 4, 0, 10],
    // A short table moves whole to the next page rather than leave a row or two behind
    unbreakable: body.length <= 14,
  };
}

// Each section head is green over a green hairline, as on the page
const sectionHead = (text) => ({
  stack: [{ text, color: C.brand, bold: true, fontSize: FS.xl, lineHeight: 1.15 }, { canvas: [{ type: "line", x1: 0, y1: 0, x2: W, y2: 0, lineWidth: 1, lineColor: C.glow }], margin: [0, 2.5, 0, 0] }],
  margin: [0, 18, 0, 7],
  headlineLevel: 1,
});
const callout = (el) => ({
  table: { widths: ["*"], body: [[{ stack: blocks(el), fillColor: C.wash }]] },
  layout: { hLineWidth: () => 0, vLineWidth: (i) => (i === 0 ? 3 : 0), vLineColor: () => C.brand, paddingLeft: () => 11, paddingRight: () => 11, paddingTop: () => 7, paddingBottom: () => 4 },
  margin: [0, 6, 0, 10],
  unbreakable: true,
});

// ---- The body, block by block ----
function blocks(root) {
  const out = [];
  for (const el of root.children) {
    const tag = el.tagName;
    if (el.matches(".fields")) out.push(fieldsRow(el));
    else if (el.matches(".sign-blocks")) out.push(signBlocks(el));
    else if (el.matches(".f-add, .kc-sr, button")) continue;
    else if (tag === "H2") out.push(sectionHead(el.textContent.trim()));
    else if (tag === "H3") out.push({ text: el.textContent.trim(), bold: true, fontSize: 11, margin: [0, 10, 0, 4] });
    else if (tag === "H4") out.push({ text: el.textContent.trim(), bold: true, fontSize: 10, margin: [0, 8, 0, 3] });
    else if (el.matches(".callout-title")) out.push({ text: caps(el.textContent.trim()), bold: true, fontSize: FS.sm, characterSpacing: 0.8, color: C.brand, margin: [0, 0, 0, 3] });
    else if (tag === "P") { if (el.textContent.trim() || el.querySelector("input")) out.push(para(el)); }
    else if (tag === "UL" || tag === "OL") out.push(list(el));
    else if (tag === "TABLE") out.push(table(el));
    else if (tag === "HR") out.push({ ...rule(W, C.rule), margin: [0, 6, 0, 10] });
    else if (tag === "PRE") out.push({ text: el.textContent, fontSize: FS.md, background: C.wash, margin: [0, 2, 0, 8], preserveLeadingSpaces: true });
    else if (tag === "BLOCKQUOTE") out.push({ stack: blocks(el), italics: true, color: C.muted, margin: [10, 4, 0, 8] });
    else if (tag === "ASIDE" || el.classList.contains("callout")) out.push(callout(el));
    else if (tag === "DIV" || tag === "SECTION") out.push(...blocks(el));
  }
  return out;
}

export async function build(text, head) {
  const pdfMake = await load();
  const mark = await logo;
  const title = head?.querySelector("h1")?.textContent.trim() ?? document.title;
  const summary = head?.querySelector(".kc-summary")?.textContent.trim() ?? "";
  const facts = [...(head?.querySelectorAll(".kc-facts > div") ?? [])].map((d) => [d.querySelector("dt").textContent.trim(), d.querySelector("dd").textContent.trim()]);
  const kind = facts.find(([k]) => k === "Type")?.[1] ?? "";
  const edition = facts.find(([k]) => k === "Edition")?.[1];
  const today = longDate(new Date());
  // The date line the blank PDF prints under the title: when the document last changed
  const updated = facts.find(([k]) => k === "Updated")?.[1] ?? facts.find(([k]) => k === "Published")?.[1];
  // The facts strip: each fact a small green label over its value, four to a line, "For" across a line of its own
  const fact = ([k, v]) => ({ width: "auto", stack: [{ text: caps(k), bold: true, fontSize: 7, characterSpacing: 0.7, color: C.brand }, { text: v, fontSize: FS.ui }] });
  const wide = ([k]) => k === "For";
  const short = facts.filter((f) => !wide(f));
  const factLines = [];
  for (let i = 0; i < short.length; i += 4) factLines.push({ columns: short.slice(i, i + 4).map(fact), columnGap: 18 });
  for (const f of facts.filter(wide)) factLines.push({ ...fact(f), width: undefined });
  factLines.forEach((l, i) => { if (i) l.margin = [0, 5, 0, 0]; });
  const path = location.pathname;
  const def = {
    pageSize: "LETTER",
    pageMargins: [54, 47, 54, 64],
    // A section bar in the last sixth of a page starts the next one instead, so it never ends a page alone
    pageBreakBefore: (node) => node.headlineLevel === 1 && node.startPosition.verticalRatio > 0.84,
    info: { title: `${title} · neon1`, author: "neon1", subject: summary, creator: "neon1.tech" },
    defaultStyle: { font: "Figtree", fontSize: FS.base, lineHeight: 1.25, color: C.ink },
    content: [
      {
        columns: [
          { width: 70, svg: mark, fit: [70, 70] },
          {
            width: "*",
            alignment: "right",
            stack: [
              { text: `${kind}${edition ? ` · edition ${edition}` : ""}`.toUpperCase(), bold: true, fontSize: FS.sm, characterSpacing: 1, color: C.brand2, margin: [0, 8, 0, 3] },
              { text: title, bold: true, fontSize: FS["3xl"], lineHeight: 1.05, color: C.brand },
              ...(updated ? [{ text: updated, bold: true, fontSize: FS.ui, margin: [0, 5, 0, 0] }] : []),
              { text: `Filled in ${today}`, fontSize: FS.ui, color: C.muted, margin: [0, 4, 0, 0] },
            ],
          },
        ],
        columnGap: 18,
      },
      { canvas: [{ type: "line", x1: 0, y1: 0, x2: W, y2: 0, lineWidth: 2, lineColor: C.brand }], margin: [0, 10, 0, 0] },
      ...(factLines.length ? [{
        table: { widths: ["*"], body: [[{ stack: factLines, fillColor: C.wash }]] },
        layout: { hLineWidth: () => 0, vLineWidth: (i) => (i === 0 ? 2.25 : 0), vLineColor: () => C.glow, paddingLeft: () => 11, paddingRight: () => 11, paddingTop: () => 7, paddingBottom: () => 7 },
        margin: [0, 12, 0, 0],
        unbreakable: true,
      }] : []),
      ...(summary ? [{ text: summary, fontSize: FS.lg, color: C.muted, margin: [0, 12, 0, 0] }] : []),
      { text: "", margin: [0, 0, 0, 6] },
      ...blocks(text),
      { ...rule(W, C.rule), margin: [0, 14, 0, 6] },
      { text: [`© neon1 LLC (neon1.tech). Shared under CC BY-ND 4.0. You may fill in, adapt, and share completed copies for your own work. The latest version is at `, { text: `neon1.tech${path}`, link: `${SITE}${path}`, color: C.brand }, "."], fontSize: FS.sm, color: C.muted },
    ],
    footer: (page) => ({
      columns: [
        { width: "*", text: "" },
        {
          width: "auto",
          alignment: "center",
          stack: [
            { text: `neon1 · ${title}${edition ? ` · edition ${edition}` : ""} · neon1.tech/knowledge`, italics: true, fontSize: FS.xs, color: C.muted },
            { text: "1 is glad to be of service.", bold: true, italics: true, fontSize: FS.xs, color: C.brand, margin: [0, 1, 0, 0] },
          ],
        },
        { width: "*", text: String(page), alignment: "right", bold: true, fontSize: FS.ui, color: C.brand, margin: [0, 6, 0, 0] },
      ],
      margin: [54, 22, 54, 0],
    }),
  };
  return pdfMake.createPdf(def).getBlob();
}
