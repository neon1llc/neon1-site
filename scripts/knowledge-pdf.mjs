#!/usr/bin/env node

// scripts/knowledge-pdf.mjs - Prints every knowledge center document that has pdf: true to a branded PDF, next to its page.
// Usage: node scripts/knowledge-pdf.mjs SITE_DIR CORPUS_EXPORT [--only text]   (make knowledge-pdf)
//
// The method is Ready, Secure, Go's: the corpus's HTML in a print page styled by knowledge/print.css, printed by
// Chromium through Playwright, with a running footer, then finished to PDF/UA-1 by scripts/pdf-ua.mjs. Playwright
// comes from knowledge/package.json (npm ci --prefix knowledge, then npx --prefix knowledge playwright install chromium). The deploy job runs this before syncing, so
// PDFs are never committed. Links in a PDF point at neon1.tech, since a PDF travels on its own.
//
// Fonts: the site's own Figtree and JetBrains Mono, bundled, so a PDF looks the same on every machine that prints it.
// Aptos isn't licensed for bundling, and a font that's only sometimes installed would make PDFs differ by build.

import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs"
import { join, dirname, resolve } from "node:path"
import { createRequire } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import { tmpdir } from "node:os"
import { load, esc, pdfSections } from "./knowledge-lib.mjs"
import { sheetBody, footerHtml, paginate, letterLogo, kindOf, PAGE_W, PAGE_H, FILLABLE } from "./doc-page.mjs"
import { finishPdfUA } from "./pdf-ua.mjs"


const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const args = process.argv.slice(2)
const [siteDir, exportDir] = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--only")
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : ""
if (!siteDir || !exportDir) {
  console.error("usage: node scripts/knowledge-pdf.mjs SITE_DIR CORPUS_EXPORT [--only text]")
  process.exit(2)
}

const require = createRequire(join(root, "knowledge", "package.json"))
let chromium
try {
  ;({ chromium } = require("playwright"))
} catch {
  console.error("knowledge-pdf: run npm ci --prefix knowledge first, then npx --prefix knowledge playwright install chromium")
  process.exit(1)
}

const corpus = load(exportDir)
// The site's horizontal logo: the same file the page's letterhead draws
const FONTS = join(root, "src", "app", "public", "fonts")
const logo = letterLogo(readFileSync(join(root, "src", "app", "public", "media", "neon1-logo-v6-horizontal.svg"), "utf8"))
const docs = [...corpus.docs, ...pdfSections(corpus)].filter((d) => d.pdf && (!only || d.id.includes(only)))


// The full page Chromium prints. Fonts and styles resolve from knowledge/
function pageHtml(d) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${esc(d.title)} · neon1</title>
  <base href="${pathToFileURL(join(root, "knowledge")).href}/">
  <link rel="stylesheet" href="print.css">
</head>
<body class="${FILLABLE.includes(d.type) ? "fillable" : ""}">
  ${sheetBody(d, corpus, logo)}
</body>
</html>`
}



// Pages in a printed PDF: Chromium writes each page's dictionary uncompressed
const pageCount = (buf) => (buf.toString("latin1").match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length

const browser = await chromium.launch()
// The footer's fonts travel as data under their own names: Chromium's footer template loads nothing by URL, and
// uses a data font only once the page itself has loaded the same face (document.fonts.load below)
const font = (file, face) => `@font-face{font-family:"${face.family}";font-weight:${face.weight};font-style:${face.style ?? "normal"};src:url(data:font/woff2;base64,${readFileSync(join(FONTS, file)).toString("base64")}) format("woff2")}`
const FOOT_FONTS = font("jetbrains-mono-latin-wght-normal.woff2", { family: "Foot Mono", weight: "100 800" })
  + font("figtree-latin-wght-normal.woff2", { family: "Foot Sans", weight: "300 900" })
  + font("figtree-latin-wght-italic.woff2", { family: "Foot Sans", weight: "300 900", style: "italic" })
// Laid out at the printed width with print styles, so the pagination measures what will print
const page = await browser.newPage({ viewport: { width: PAGE_W, height: PAGE_H } })
await page.emulateMedia({ media: "print" })
const scratch = join(tmpdir(), "neon1-knowledge-pdf")
const totals = {}
mkdirSync(scratch, { recursive: true })

for (const d of docs) {
  const html = join(scratch, `${d.id}.html`)
  writeFileSync(html, pageHtml(d))
  await page.goto(pathToFileURL(html).href, { waitUntil: "load" })
  await page.evaluate(() => document.fonts.ready)
  await page.addStyleTag({ content: FOOT_FONTS })
  await page.evaluate(() => Promise.all(["7pt 'Foot Mono'", "7pt 'Foot Sans'", "bold 7pt 'Foot Sans'", "italic 600 8.5pt 'Foot Sans'"].map((f) => document.fonts.load(f))))
  const plan = await page.evaluate(paginate, { H: PAGE_H })
  const out = join(resolve(siteDir), d.pdf.slice(1))
  mkdirSync(dirname(out), { recursive: true })
  // Prints the page to Letter at the stylesheet's page size
  const print = () => page.pdf({
    format: "Letter",
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate: footerHtml(d, kindOf(d, corpus), FOOT_FONTS),
    tagged: true,
    outline: true,
  })
  let pdf = await print()
  // The estimate can miss a page that spills over or comes up short, so try the snug setting on any document past
  // one page and keep it when it prints on fewer pages. The site's pages (js/sheet.js) make the same try
  const n = pageCount(pdf)
  if (!plan.snug && n > 1) {
    await page.evaluate(paginate, { H: PAGE_H, snug: true })
    const tight = await print()
    if (pageCount(tight) < n) pdf = tight
  }
  // A read still a little over one page closes its lists up too. Forms keep their spacing, so the page matches its PDF
  if (pageCount(pdf) === 2 && !FILLABLE.includes(d.type)) {
    await page.reload({ waitUntil: "load" })
    await page.addStyleTag({ content: FOOT_FONTS })
    await page.evaluate(() => Promise.all(["7pt 'Foot Mono'", "7pt 'Foot Sans'", "bold 7pt 'Foot Sans'", "italic 600 8.5pt 'Foot Sans'"].map((f) => document.fonts.load(f))))
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => document.body.classList.add("closeup"))
    await page.evaluate(paginate, { H: PAGE_H })
    const closed = await print()
    if (pageCount(closed) === 1) pdf = closed
  }
  // Chromium's tagged PDF, finished to PDF/UA-1 (scripts/pdf-ua.mjs): the links' own text becomes their descriptions
  const links = await page.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => ({
    href: a.href,
    text: (a.textContent || a.getAttribute("aria-label") || a.querySelector("img")?.alt || "").replace(/\s+/g, " ").trim(),
  })))
  const finished = finishPdfUA(pdf, { title: `${d.title} · neon1`, lang: "en", links })
  for (const [k, n] of Object.entries(finished.report)) totals[k] = (totals[k] ?? 0) + n
  writeFileSync(out, finished.pdf)
}

await browser.close()
rmSync(scratch, { recursive: true, force: true })
console.log(`knowledge-pdf: printed ${docs.length} PDF(s), finished to PDF/UA-1 (${Object.entries(totals).map(([k, n]) => `${k} ${n}`).join(", ")})`)
