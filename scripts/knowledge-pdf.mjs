#!/usr/bin/env node

// scripts/knowledge-pdf.mjs - Prints every knowledge center document that has pdf: true to a branded PDF, next to its page.
// Usage: node scripts/knowledge-pdf.mjs SITE_DIR CORPUS_EXPORT [--only text]   (make knowledge-pdf)
//
// The method is Ready, Secure, Go's: the corpus's HTML in a print page styled by knowledge/print.css, printed by
// Chromium through Playwright, with a running footer. Playwright comes from knowledge/package.json (npm ci --prefix
// knowledge, then npx --prefix knowledge playwright install chromium). The deploy job runs this before syncing, so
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
import { mark, addFields, PLACE } from "./pdf-fields.mjs"
import { stampInk } from "./ink-stamp.mjs"
import { lineCheck, misses } from "./line-check.mjs"
import { sheetBody, footerHtml, paginate, letterLogo, kindOf, PAGE_W, PAGE_H, FILLABLE } from "./doc-page.mjs"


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
  return stampInk(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${esc(d.title)} · neon1</title>
  <base href="${pathToFileURL(join(root, "knowledge")).href}/">
  <link rel="stylesheet" href="print.css">
</head>
<body class="${FILLABLE.includes(d.type) ? "fillable" : ""}">
  ${sheetBody(d, corpus, logo).replaceAll('src="/knowledge/images/', `src="${pathToFileURL(resolve(exportDir, "images")).href}/`)}
</body>
</html>`)
}



// Pages in a printed PDF: Chromium writes each page's dictionary uncompressed
const pageCount = (buf) => (buf.toString("latin1").match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length

// Forms and templates break where their pages do on the site: js/sheet.js cuts both, so what someone writes on is the
// page this prints. It runs here as a plain script, since a page opened from a file can't import modules
const SHEET = `${readFileSync(join(root, "src", "app", "public", "js", "sheet.js"), "utf8")}; window.sheetBreaks = window.n1Sheet.breaks;`
// Lays the body out at the printed width with the page's margins, as js/sheet.js measures it, then starts a sheet of
// paper at each block it names
const asOnSite = () => {
  const s = document.body.style
  Object.assign(s, { width: "8.5in", padding: "0.65in 0.75in 0.85in" })
  const at = window.sheetBreaks(document.body)
  Object.assign(s, { width: "", padding: "" })
  for (const el of at) Object.assign(el.style, { breakBefore: "page", marginTop: "0" })
}

// What a screen reader needs from a PDF: marked as tagged, with a structure tree, a language, and a title. Chromium writes
// the document's own dictionaries uncompressed, so they can be read as they are
const untagged = (buf) => {
  const text = buf.toString("latin1")
  return [["tagged", /\/Marked\s+true/], ["structure tree", /\/StructTreeRoot\b/], ["language", /\/Lang\s*\(/], ["title", /\/Title\s*[(<]/]]
    .filter(([, mark]) => !mark.test(text)).map(([name]) => name)
}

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
mkdirSync(scratch, { recursive: true })

const faults = []
for (const d of docs) {
  const html = join(scratch, `${d.id}.html`)
  writeFileSync(html, pageHtml(d))
  await page.goto(pathToFileURL(html).href, { waitUntil: "load" })
  await page.evaluate(() => document.fonts.ready)
  const fillable = FILLABLE.includes(d.type)
  // A guide's or policy's blanks become form fields; a form or template is written on its own page (js/fill.js)
  const places = fillable ? 0 : await page.evaluate(mark, PLACE)
  await page.addStyleTag({ content: FOOT_FONTS })
  await page.evaluate(() => Promise.all(["7pt 'Foot Mono'", "7pt 'Foot Sans'", "bold 7pt 'Foot Sans'", "italic 600 8.5pt 'Foot Sans'"].map((f) => document.fonts.load(f))))
  if (fillable) await page.addScriptTag({ content: SHEET })
  const plan = fillable ? await page.evaluate(asOnSite) : await page.evaluate(paginate, { H: PAGE_H })
  // Everything drawn beside words stands on their middle on paper too (docs/DESIGN.md, "The middle line")
  for (const m of misses(await lineCheck(page))) faults.push(`${d.id}: ${m.what} beside "${m.words}" is ${m.off}px off its words' middle (${m.path})`)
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
  // one page and keep it when it prints on fewer pages
  const n = pageCount(pdf)
  if (!fillable && !plan.snug && n > 1) {
    await page.evaluate(paginate, { H: PAGE_H, snug: true })
    const tight = await print()
    if (pageCount(tight) < n) pdf = tight
  }
  // A read still a little over one page closes its lists up too. Forms keep their spacing, so the page matches its PDF
  if (pageCount(pdf) === 2 && !fillable) {
    await page.reload({ waitUntil: "load" })
    await page.evaluate(mark, PLACE)
    await page.addStyleTag({ content: FOOT_FONTS })
    await page.evaluate(() => Promise.all(["7pt 'Foot Mono'", "7pt 'Foot Sans'", "bold 7pt 'Foot Sans'", "italic 600 8.5pt 'Foot Sans'"].map((f) => document.fonts.load(f))))
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => document.body.classList.add("closeup"))
    await page.evaluate(paginate, { H: PAGE_H })
    const closed = await print()
    if (pageCount(closed) === 1) pdf = closed
  }
  writeFileSync(out, fillable ? pdf : await addFields(pdf, places))
  // Read before the fields go on: pdf-lib keeps the catalog but packs it into compressed streams
  const missing = untagged(pdf)
  if (missing.length) faults.push(`${d.id}: no ${missing.join(", no ")}`)
}

await browser.close()
rmSync(scratch, { recursive: true, force: true })
console.log(`knowledge-pdf: printed ${docs.length} PDF(s)`)
// A PDF a screen reader can't read, or one with a mark off its words' middle, stops the deploy, which runs this before anything is synced
if (faults.length) {
  console.error(`knowledge-pdf: ${faults.length} fault(s) in the PDFs:\n  ${faults.join("\n  ")}`)
  process.exit(1)
}
