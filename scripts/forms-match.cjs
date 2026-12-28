// scripts/forms-match.cjs - Checks that a form or template written on its page is the blank PDF: prints each from the
// editor, at a desk's width and a phone's, and compares it with the blank word by word (docs/design/documents.md
// "Checking a change"). Fails when a word is missing, added, or more than 0.8pt from where the PDF has it.
//   node scripts/forms-match.cjs <site folder> <folder of blank PDFs, from scripts/knowledge-pdf.mjs>
// Needs playwright (NODE_PATH=knowledge/node_modules) and poppler's pdftotext
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs"), http = require("node:http"), os = require("node:os"), path = require("node:path");

const [site, blanks] = process.argv.slice(2);
if (!site || !blanks) { console.error("usage: node scripts/forms-match.cjs <site folder> <blank PDF folder>"); process.exit(2); }
const NEAR = 0.8, PAGE = 792;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2" };

// Every word of a PDF with its page and place, in points
const words = (file) => {
  const out = [];
  let page = -1;
  for (const m of execFileSync("pdftotext", ["-bbox", file, "-"]).toString().matchAll(/<page |<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>(.*?)<\/word>/g)) {
    if (m[0] === "<page ") page++;
    else out.push({ x: +m[1], y: page * PAGE + +m[2], text: m[3] });
  }
  return out;
};

// Pairs each word with the nearest same word and returns what doesn't match
const compare = (mine, pdf) => {
  const left = new Map(), off = [];
  for (const w of pdf) left.set(w.text, [...(left.get(w.text) ?? []), w]);
  for (const w of mine) {
    const same = left.get(w.text) ?? [];
    const far = (s) => Math.abs(s.x - w.x) + Math.abs(s.y - w.y);
    const at = same.reduce((best, s, i) => (best < 0 || far(s) < far(same[best]) ? i : best), -1);
    if (at < 0) { off.push(`added "${w.text}"`); continue; }
    const [s] = same.splice(at, 1);
    if (Math.abs(s.x - w.x) > NEAR || Math.abs(s.y - w.y) > NEAR) off.push(`"${w.text}" on page ${Math.floor(s.y / PAGE) + 1} by ${(w.x - s.x).toFixed(1)}, ${(w.y - s.y).toFixed(1)}pt`);
  }
  for (const same of left.values()) for (const s of same) off.push(`missing "${s.text}"`);
  return off;
};

(async () => {
  const server = http.createServer((req, res) => {
    let file = path.join(site, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(fs.readFileSync(file));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const docs = ["forms", "templates"].flatMap((kind) => fs.readdirSync(path.join(site, "knowledge", kind), { withFileTypes: true })
    .filter((d) => d.isDirectory()).map((d) => `${kind}/${d.name}`))
    .filter((d) => { const f = path.join(site, "knowledge", d, "index.html"); return fs.existsSync(f) && fs.readFileSync(f, "utf8").includes("data-fill="); });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "neon1-forms-"));
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  let failed = 0;
  for (const [name, view] of Object.entries({ desk: { viewport: { width: 1440, height: 1000 } }, phone: { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true } })) {
    const context = await browser.newContext(view);
    await Promise.all(docs.map(async (doc) => {
      const dir = path.join(blanks, "knowledge", doc), blank = fs.existsSync(dir) && fs.readdirSync(dir).find((f) => f.endsWith(".pdf"));
      if (!blank) { failed++; console.log(`FAIL ${name} ${doc}: no blank PDF in ${dir}`); return; }
      const page = await context.newPage(), file = path.join(tmp, `${name}-${doc.replace("/", "-")}.pdf`);
      await page.goto(`http://127.0.0.1:${server.address().port}/knowledge/${doc}/`);
      await page.waitForSelector(".kc-sheet[data-ready] .kc-editing");
      await page.waitForTimeout(400);
      await page.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
      await page.close();
      const off = compare(words(file), words(path.join(dir, blank)));
      if (off.length) failed++;
      console.log(off.length ? `FAIL ${name} ${doc}: ${off.length} words differ: ${off.slice(0, 5).join("; ")}` : `ok   ${name} ${doc}`);
    }));
    await context.close();
  }
  await browser.close();
  server.close();
  fs.rmSync(tmp, { recursive: true });
  console.log(`forms-match: ${docs.length} documents, ${failed} failed`);
  process.exit(docs.length && !failed ? 0 : 1);
})();
