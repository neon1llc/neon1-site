// scripts/form-pdf.test.cjs - Every fillable form and template keeps every written field in its printed PDF.

"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createRequire } = require("node:module");
const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = createRequire(path.join(__dirname, "../knowledge/package.json"))("playwright");
const { serve } = require("./static-server.cjs");

const SITE = path.resolve(__dirname, "../src/app/public");
const docs = ["forms", "templates"].flatMap((kind) => fs.readdirSync(path.join(SITE, "knowledge", kind), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => `${kind}/${entry.name}`)
  .filter((doc) => fs.existsSync(path.join(SITE, "knowledge", doc, "index.html"))
    && fs.readFileSync(path.join(SITE, "knowledge", doc, "index.html"), "utf8").includes("data-fill=")));

const extract = (file) => {
  const swift = 'import Foundation; import PDFKit; let pdf = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1]))!; print((0..<pdf.pageCount).compactMap { pdf.page(at: $0)?.string }.joined(separator: "\\n"))';
  return execFileSync("swift", ["-e", swift, file], { encoding: "utf8" });
};

test("every fillable form and template prints every field", async (t) => {
  assert.equal(docs.length, 16, "expected the nine forms and seven templates");
  const { base, server } = await serve(SITE);
  let browser;
  let context;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "neon1-form-pdf-"));
  t.after(async () => {
    await context?.close();
    await browser?.close();
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });

  for (const doc of docs) {
    await t.test(doc, async () => {
      const page = await context.newPage();
      try {
        await page.addInitScript(() => { window.print = () => {}; });
        await page.goto(`${base}/knowledge/${doc}/`);
        await page.waitForSelector(".kc-sheet[data-ready] .kc-editing", { timeout: 15000 });
        const places = await page.evaluate(() => {
          const editor = document.querySelector(".kc-editing").editor;
          const found = [];
          editor.state.doc.descendants((node) => {
            if (["blank", "check", "fieldAnswer", "taskItem"].includes(node.type.name)
              || ["write", "line"].includes(node.attrs.class)) found.push({ type: node.type.name, className: node.attrs.class });
            return !node.isLeaf;
          });
          return found;
        });
        assert.ok(places.length > 0, `${doc} has no writable places`);
        const slug = doc.replace("/", "-");
        const textPlaces = places.filter(({ type, className }) => ["blank", "fieldAnswer"].includes(type) || ["write", "line"].includes(className)).length;
        const markers = [`PDFCHECK-${slug}-TITLE`, `PDFCHECK-${slug}-DATE`, ...Array.from({ length: textPlaces }, (_, n) => `PDFCHECK-${slug}-${n + 1}`)];
        await page.locator(".kc-head-field").first().fill(markers[0]);
        await page.locator(".kc-head-field").last().fill(markers[1]);
        let marker = 2;
        let checked = 0;
        for (let n = 0; n < places.length; n++) {
          await page.keyboard.press("Tab");
          if (await page.evaluate(() => document.activeElement.matches('input[type="checkbox"]'))) {
            await page.keyboard.press("Space");
            checked++;
          } else {
            await page.keyboard.insertText(markers[marker++]);
          }
        }
        assert.equal(marker - 2, textPlaces, `${doc} did not reach every text field`);
        assert.equal(await page.locator('input[type="checkbox"]:checked').count(), checked, `${doc} did not tick every checkbox field`);
        await page.locator('.kc-actions a[download]').click();
        const pdf = path.join(tmp, `${slug}.pdf`);
        await page.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true });
        const text = extract(pdf);
        const missing = markers.filter((marker) => !text.includes(marker));
        assert.deepEqual(missing, [], `${doc} PDF omitted written fields`);
      } finally {
        await page.close();
      }
    });
  }
});
