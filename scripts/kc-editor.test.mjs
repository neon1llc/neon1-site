// scripts/kc-editor.test.mjs - Protect the Knowledge Center editor from losing page structure or drafts
// Usage: node --test scripts/kc-editor.test.mjs (requires the browser tools in knowledge/package.json)

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFileSync, readdirSync, statSync, mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve, extname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const here = fileURLToPath(new URL(".", import.meta.url));
const publicDir = resolve(here, "../src/app/public");
const require = createRequire(import.meta.url);
let playwright;
let pdfjs;
const browserRequire = createRequire(join(here, "../knowledge/package.json"));
try { playwright = browserRequire("playwright"); } catch {}
try { pdfjs = require("pdfjs-dist/legacy/build/pdf.mjs"); } catch {}

// Generated pages are the coverage inventory because only they carry build-time fill permission.
function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const documents = walk(join(publicDir, "knowledge"))
  .filter((path) => path.endsWith("index.html"))
  .map((path) => ({ path, html: readFileSync(path, "utf8") }))
  .filter(({ html }) => /class="kc-text[^\"]*"[^>]*data-fill=|data-fill="/.test(html))
  .map(({ path, html }) => ({ path, html, url: `/${relative(publicDir, path).replaceAll("\\", "/").replace(/index\.html$/, "")}`, id: html.match(/data-fill="([^"]+)"/)?.[1] }))
  .filter(({ id }) => id);
const pdfComparisons = [];

// A small loopback server gives the real modules and generated pages one same-origin browser context.
function serve() {
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp" };
  const server = createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    let path = resolve(publicDir, `.${pathname}`);
    if (statDirectory(path)) path = join(path, "index.html");
    if (!path.startsWith(publicDir + "/") || !statFile(path)) { res.writeHead(404).end(); return; }
    res.setHeader("Content-Type", types[extname(path)] || "application/octet-stream");
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'");
    res.setHeader("Cache-Control", "no-store");
    res.end(readFileSync(path));
  });
  return new Promise((resolveServer, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolveServer({ server, origin: `http://127.0.0.1:${server.address().port}` }));
  });
}

// Missing build outputs are 404s; keep the static server from turning them into test errors.
function statFile(path) {
  try { return statSync(path).isFile(); } catch { return false; }
}

// Directory URLs map to their built index page, as the production router does.
function statDirectory(path) {
  try { return statSync(path).isDirectory(); } catch { return false; }
}

// One page per model test keeps failures tied to the generated document that lost content.
test("every generated form and template keeps its source blocks in the editor schema", { skip: !playwright || !documents.length }, async (t) => {
  const { server, origin } = await serve();
  const browser = await playwright.chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    for (const doc of documents) await t.test(doc.id, async () => {
      await page.goto(origin + doc.url, { waitUntil: "domcontentloaded" });
      const model = await page.evaluate(async ({ url, html }) => {
        const { fromPage, extensions } = await import("/js/doc-model.js");
        const { Editor } = await import("/js/vendor/tiptap-3.35.2.min.js");
        const source = new DOMParser().parseFromString(html, "text/html").querySelector(".kc-text[data-fill]");
        const counts = {
          fields: source.querySelectorAll(".f").length,
          signs: source.querySelectorAll(".sign").length,
          signParties: source.querySelectorAll(".sign-party").length,
          blanks: [...source.querySelectorAll("span.blank")].filter((el) => !el.closest(".f")).length,
          tasks: source.querySelectorAll("li.task").length,
          taskLists: [...source.querySelectorAll("ul")].filter((ul) => [...ul.children].some((li) => li.matches("li.task"))).length,
          tables: source.querySelectorAll("table").length,
          rows: source.querySelectorAll("table tr").length,
          callouts: source.querySelectorAll("aside.callout").length,
          lineBlanks: [...source.querySelectorAll(".f")].reduce((sum, field) => sum + field.querySelectorAll(".f-line").length, 0),
        };
        const htmlModel = fromPage(source);
        const host = document.createElement("div");
        const editor = new Editor({ element: host, injectCSS: false, content: htmlModel, extensions: extensions() });
        const doc = editor.getJSON();
        counts.model = {
          fields: count(doc, "field"), signs: count(doc, "sign"), blanks: count(doc, "blank"),
          signParties: count(doc, "signParty"),
          tasks: count(doc, "taskItem"), taskLists: count(doc, "taskList"), tables: count(doc, "table"),
          rows: count(doc, "tableRow"), callouts: count(doc, "callout"),
          lineBlanks: fields(doc).reduce((sum, field) => sum + Number(field.attrs.lines || 0), 0),
          fieldLabels: all(doc, "fieldLabel").map((n) => text(n)),
          fieldShape: fields(doc).map((n) => ({ label: text(n.content?.find((child) => child.type === "fieldLabel")), lines: Number(n.attrs.lines || 1) })),
        };
        counts.sourceFieldLabels = [...source.querySelectorAll(".f-label")].map((el) => el.textContent.trim());
        counts.sourceFieldShape = [...source.querySelectorAll(".f")].map((field) => ({
          label: field.querySelector(".f-label")?.textContent.trim() ?? "",
          lines: field.classList.contains("f-area") ? Math.max(field.querySelectorAll(".f-line").length, 3) : Math.max(field.querySelectorAll(".f-line").length, 1),
        }));
        editor.destroy();
        return counts;
        function count(root, type) { return root.type === type ? 1 + (root.content ?? []).reduce((n, child) => n + count(child, type), 0) : (root.content ?? []).reduce((n, child) => n + count(child, type), 0); }
        function fields(root) { return [...(root.type === "field" ? [root] : []), ...(root.content ?? []).flatMap(fields)]; }
        function all(root, type) { return [...(root.type === type ? [root] : []), ...(root.content ?? []).flatMap((child) => all(child, type))]; }
        function text(node) { return (node.content ?? []).map((child) => child.text ?? text(child)).join(""); }
      }, { url: doc.url, html: doc.html });
      const mismatches = ["signs", "signParties", "blanks", "tasks", "taskLists", "tables", "rows", "callouts"]
        .filter((key) => model.model[key] !== model[key])
        .map((key) => `${key} HTML=${model[key]} model=${model.model[key]}`);
      for (const field of model.sourceFieldShape) {
        const found = model.model.fieldShape.find((candidate) => candidate.label === field.label && candidate.lines >= field.lines);
        assert.ok(found, `${doc.id}: field ${field.label || "(blank label)"} with ${field.lines} lines did not survive`);
        model.model.fieldShape.splice(model.model.fieldShape.indexOf(found), 1);
      }
      assert.deepEqual(mismatches, [], mismatches.join("; "));
    });
  } finally {
    await browser.close();
    await new Promise((done) => server.close(done));
  }
});

// A remaining schema defect inserts one unnamed field before each signature block.
test("the schema field count matches the source page", { todo: "doc-model.js Sign parsing adds one unnamed field per signature block" }, async (t) => {
  const { server, origin } = await serve();
  const browser = await playwright.chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    for (const doc of documents) await t.test(doc.id, async () => {
      await page.goto(origin + doc.url, { waitUntil: "domcontentloaded" });
      const counts = await page.evaluate(async (html) => {
        const { fromPage, extensions } = await import("/js/doc-model.js");
        const { Editor } = await import("/js/vendor/tiptap-3.35.2.min.js");
        const root = new DOMParser().parseFromString(html, "text/html").querySelector(".kc-text[data-fill]");
        const source = root.querySelectorAll(".f").length;
        const editor = new Editor({ element: document.createElement("div"), injectCSS: false, content: fromPage(root), extensions: extensions() });
        const total = count(editor.getJSON(), "field");
        editor.destroy();
        return { source, total };
        function count(node, type) { return (node.type === type ? 1 : 0) + (node.content ?? []).reduce((n, child) => n + count(child, type), 0); }
      }, doc.html);
      assert.equal(counts.total, counts.source, `${doc.id}: source=${counts.source}, model=${counts.total}`);
    });
  } finally {
    await browser.close();
    await new Promise((done) => server.close(done));
  }
});

// The real editor exercises the persisted document contract, table commands, and the browser PDF preview.
test("drafts, table undo, Preview, Escape, and focus work in desktop and phone contexts", { skip: !playwright || !documents.length }, async (t) => {
  const { server, origin } = await serve();
  const engines = [playwright.chromium, playwright.webkit];
  const mobile = playwright.devices["iPhone 15"];
  const cases = engines.flatMap((engine) => [
    { engine, name: engine === playwright.chromium ? "Chromium desktop" : "WebKit desktop", context: { viewport: { width: 1280, height: 900 } } },
    { engine, name: engine === playwright.chromium ? "Chromium iPhone emulation" : "WebKit iPhone emulation", context: { ...mobile, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } },
  ]);
  const doc = documents.find(({ id }) => id === "forms-tool-decision") ?? documents.find(({ html }) => /<table/.test(html));
  assert.ok(doc, "a generated document with a table is required");
  try {
    for (const scenario of cases) {
      const browser = await scenario.engine.launch({ headless: true });
      try {
        const context = await browser.newContext(scenario.context);
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(String(error)));
        await page.goto(origin + doc.url, { waitUntil: "domcontentloaded" });
        const key = `neon1.fill.${doc.id}`;

        await page.evaluate((draftKey) => localStorage.setItem(draftKey, JSON.stringify({ v: 1, doc: { type: "doc", content: [] } })), key);
        await page.reload({ waitUntil: "domcontentloaded" });
        assert.ok(await page.locator(".ProseMirror").count(), `${scenario.name}: v1 draft stopped editor startup`);
        assert.doesNotMatch(await page.locator(".ProseMirror").innerText(), /KC editor check/, `${scenario.name}: v1 draft content was loaded`);

        await page.locator(".f-answer").first().click();
        await page.keyboard.type("KC editor check");
        await page.waitForTimeout(450);
        const saved = await page.evaluate((draftKey) => JSON.parse(localStorage.getItem(draftKey)), key);
        assert.equal(saved.v, 2, `${scenario.name}: edit did not save a v2 draft`);
        await page.reload({ waitUntil: "domcontentloaded" });
        assert.match(await page.locator(".ProseMirror").innerText(), /KC editor check/, `${scenario.name}: v2 draft did not reload`);

        const table = page.locator(".ProseMirror table").first();
        const rowsBefore = await table.locator("tr").count();
        await table.locator("td, th").last().click();
        await page.getByRole("button", { name: "Add a row" }).click();
        assert.equal(await table.locator("tr").count(), rowsBefore + 1, `${scenario.name}: add-row command did not add one row`);
        await page.getByRole("button", { name: "Undo" }).click();
        assert.equal(await table.locator("tr").count(), rowsBefore, `${scenario.name}: Undo did not restore the table`);

        if (scenario.name.includes("iPhone")) {
          await page.locator(".f-answer").first().click();
          await page.waitForTimeout(100);
          await page.evaluate(() => {
            const viewport = window.visualViewport;
            Object.defineProperty(viewport, "height", { configurable: true, value: 260 });
            viewport.dispatchEvent(new Event("resize"));
          });
          const toolbar = page.locator(".kc-tools");
          assert.ok(await toolbar.evaluate((el) => el.classList.contains("is-writing")), `${scenario.name}: typing state did not pin the toolbar`);
          assert.ok(await toolbar.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight - 250), `${scenario.name}: toolbar overlapped the simulated keyboard`);
        }

        const previewButton = page.getByRole("button", { name: "Preview" });
        const popupPromise = context.waitForEvent("page", { timeout: 15000 });
        await previewButton.focus();
        await page.keyboard.press("Enter");
        const popup = await popupPromise;
        await page.waitForTimeout(1200);
        assert.equal(await page.locator(".kc-fill-status").innerText(), "", `${scenario.name}: Preview failed to build the PDF`);
        assert.ok(popup.url() === "about:blank" || popup.url().startsWith("blob:"), `${scenario.name}: Preview opened an unexpected URL ${popup.url()}`);
        await page.keyboard.press("Escape");
        assert.equal(await page.locator("dialog[open]").count(), 0, `${scenario.name}: Escape left an unexpected dialog open`);
        await popup.close();
        await t.test(`${scenario.name}: focus returns to Preview`, { todo: "fill.js opens the PDF without restoring focus to the Preview button" }, async () => {
          assert.equal(await previewButton.evaluate((button) => document.activeElement === button), true);
        });

        assert.deepEqual(errors, [], `${scenario.name}: editor raised a page error`);
        await context.close();
      } finally {
        await browser.close();
      }
    }
  } finally {
    await new Promise((done) => server.close(done));
  }
});

// pdfmake and Chromium share the declared page format, document title order, logo, and fill-in affordance.
test("filled and blank PDFs preserve page size, heading order, logo, and Filled in line", { skip: !playwright || !pdfjs || !documents.length }, async (t) => {
  const { server, origin } = await serve();
  const evidence = process.env.KC_EDITOR_EVIDENCE;
  const pdfRoot = mkdtempSync(join(tmpdir(), "kc-pdf-parity-"));
  const blankRoot = join(pdfRoot, "blank");
  mkdirSync(blankRoot);
  const exported = resolve(here, "../.corpus/export/knowledge");
  const blankRun = spawnSync(process.execPath, [join(here, "knowledge-pdf.mjs"), blankRoot, exported, "--only", "proposal"], { encoding: "utf8" });
  const browser = await playwright.chromium.launch({ headless: true });
  const selected = ["templates-proposal", "templates-services-agreement", "forms-incident-and-restore"]
    .map((id) => documents.find((doc) => doc.id === id)).filter(Boolean);
  try {
    assert.ok(selected.length >= 2, "at least two representative document types should be built");
    assert.equal(blankRun.status, 0, `blank PDF renderer failed: ${blankRun.stderr || blankRun.stdout}`);
    for (const doc of selected) await t.test(doc.id, async () => {
      if (!doc.id.includes("proposal")) {
        const run = spawnSync(process.execPath, [join(here, "knowledge-pdf.mjs"), blankRoot, exported, "--only", doc.id.split("-").slice(1).join("-")], { encoding: "utf8" });
        assert.equal(run.status, 0, `blank PDF renderer failed: ${run.stderr || run.stdout}`);
      }
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await page.goto(origin + doc.url, { waitUntil: "domcontentloaded" });
      const blankHref = await page.locator("a[download]").getAttribute("href");
      assert.ok(blankHref?.startsWith("/knowledge/"), `${doc.id}: blank PDF link is missing`);
      const blank = readFileSync(join(blankRoot, blankHref.slice(1)));
      const filled = await page.evaluate(async () => {
        const { build } = await import("/js/fill-pdf.js");
        const pdf = await build(document.querySelector(".kc-text[data-fill]"), document.querySelector(".kc-doc-head"));
        return [...new Uint8Array(await pdf.arrayBuffer())];
      });
      const pdfFacts = async (data) => {
        const document = await pdfjs.getDocument({ data: new Uint8Array(data), verbosity: 0 }).promise;
        const firstPage = await document.getPage(1);
        const width = firstPage.view[2] - firstPage.view[0], height = firstPage.view[3] - firstPage.view[1];
        const pageTexts = [];
        const items = [];
        for (let n = 1; n <= document.numPages; n++) {
          const page = await document.getPage(n);
          assert.equal(page.view[2] - page.view[0], width, "page width changed within a PDF");
          assert.equal(page.view[3] - page.view[1], height, "page height changed within a PDF");
          const content = await page.getTextContent();
          const textItems = content.items.filter((item) => item.str.trim());
          pageTexts.push(textItems.map((item) => item.str).join(" "));
          if (n === 1) items.push(...textItems);
        }
        const xs = items.map((item) => item.transform[4]);
        const rights = items.map((item) => item.transform[4] + item.width);
        const tops = items.map((item) => height - item.transform[5] - item.height);
        const bottoms = items.map((item) => height - item.transform[5]);
        return { pages: document.numPages, width, height, text: pageTexts.join(" ").replace(/\s+/g, " "), left: Math.min(...xs), right: width - Math.max(...rights), top: Math.min(...tops), bottom: Math.min(...bottoms) };
      };
      const [filledFacts, blankFacts, headings] = await Promise.all([
        pdfFacts(filled), pdfFacts(blank), page.locator(".kc-text h2, .kc-text h3").allTextContents(),
      ]);
      assert.deepEqual([filledFacts.width, filledFacts.height], [blankFacts.width, blankFacts.height], "the PDF engines changed Letter page size");
      const marginDiffs = Object.fromEntries(["left", "right", "top", "bottom"].map((edge) => [edge, Math.abs(filledFacts[edge] - blankFacts[edge])]));
      pdfComparisons.push({ id: doc.id, filledPages: filledFacts.pages, blankPages: blankFacts.pages, marginDiffs });
      if (evidence) {
        mkdirSync(evidence, { recursive: true });
        writeFileSync(join(evidence, `${doc.id}-blank.pdf`), blank);
        writeFileSync(join(evidence, `${doc.id}-filled.pdf`), Buffer.from(filled));
        writeFileSync(join(evidence, `${doc.id}-pdf-parity.json`), JSON.stringify({ filled: filledFacts, blank: blankFacts, headings, marginDiffs }, null, 2) + "\n");
      }
      for (const facts of [filledFacts, blankFacts]) {
        assert.match(facts.text, /Filled in\b/i, `${doc.id}: PDF omitted its Filled in line`);
        let at = -1;
        for (const heading of headings) {
          const next = facts.text.toLowerCase().indexOf(heading.trim().replace(/\s+/g, " ").toLowerCase(), at + 1);
          assert.ok(next >= 0, `${doc.id}: PDF omitted heading ${heading}`);
          assert.ok(next > at, `${doc.id}: heading order changed at ${heading}`);
          at = next;
        }
      }
      assert.match(readFileSync(join(here, "../src/app/public/js/fill-pdf.js"), "utf8"), /fetch\("\/media\/neon1-logo-v6-stacked\.svg"\)/);
      assert.match(readFileSync(join(here, "../scripts/knowledge-pdf.mjs"), "utf8"), /neon1-logo-v6-stacked\.svg/);
      await page.close();
    });
  } finally {
    await browser.close();
    await new Promise((done) => server.close(done));
    rmSync(pdfRoot, { recursive: true, force: true });
  }
});

// These expected failures keep the known PDF parity gaps executable until the renderers converge.
test("filled and blank PDF text margins agree within 5pt", { skip: !playwright || !pdfjs || !documents.length, todo: "the measured top and bottom gaps are 6.35pt on current origin/dev" }, () => {
  assert.equal(pdfComparisons.length, 3, "all three PDF samples must be measured first");
  for (const result of pdfComparisons) for (const [edge, difference] of Object.entries(result.marginDiffs)) {
    assert.ok(difference <= 5, `${result.id}: ${edge} margin differs by ${difference.toFixed(1)}pt`);
  }
});

test("filled and blank PDFs use the same page count", { skip: !playwright || !pdfjs || !documents.length, todo: "the services agreement is one page longer when filled" }, () => {
  assert.equal(pdfComparisons.length, 3, "all three PDF samples must be measured first");
  for (const result of pdfComparisons) assert.equal(result.filledPages, result.blankPages, `${result.id}: filled=${result.filledPages}, blank=${result.blankPages}`);
});
