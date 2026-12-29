#!/usr/bin/env node

// scripts/scale-check.mjs - Each kind of page follows the size and margin rules (scripts/scale-audit.mjs) at the usual desktop widths, and scrolls sideways at none.
// Usage: node scripts/scale-check.mjs SITE_DIR [path,path] [width,width]   (make scale; needs Playwright)

import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join } from "node:path";
import { auditPage } from "./scale-audit.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const [dir = ".dev-build/site", only, at] = process.argv.slice(2);
const PATHS = only?.split(",") ?? ["/", "/knowledge/", "/knowledge/guides/backups-you-can-trust/", "/knowledge/company/history/", "/knowledge/templates/proposal/", "/blog/", "/blog/why-neon1/", "/report-bug/", "/feedback/"];
const WIDTHS = at?.split(",").map(Number) ?? [1100, 1280, 1440, 1728, 1920, 2560];
// Drawings, print sheets in print measures, the words for screen readers, and the rows that are full width on purpose
const IGNORE = ".kc-sheet, .fig-track, .shots, .hero-sea, .skip, .sr, .kc-sr, .white-rabbit-in, .rb-hp, .pf-strip, .diagram, .svc-art, .stop-art, .kc-strip";
// What stands in a margin on purpose, by page: the Knowledge Center front page's section rail, on wide windows
const IN_MARGIN = { "/knowledge/": ".kc-index-side" };
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp" };
const server = createServer((req, res) => {
  let file = join(dir, decodeURIComponent(req.url.split("?")[0]));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
const browser = await chromium.launch(), found = new Map(), jobs = WIDTHS.flatMap((width) => PATHS.map((path) => ({ width, path })));
const total = jobs.length;
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job; (job = jobs.shift()); ) {
    const page = await browser.newPage({ viewport: { width: job.width, height: 900 }, reducedMotion: "reduce" });
    await page.goto(`http://127.0.0.1:${server.address().port}${job.path}`, { waitUntil: "load" });
    const list = await auditPage(page, { ignore: IGNORE, inMargin: IN_MARGIN[job.path] });
    for (const [controls, content] of [[1, 1], [1.5, 1.5]]) {
      await page.evaluate(([a, b]) => { document.documentElement.style.setProperty("--ctl-user", a); document.documentElement.style.setProperty("--content-user", b); }, [controls, content]);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 0) list.push(`the page scrolls ${over}px sideways at ${controls * 100}/${content * 100}`);
    }
    for (const line of list) found.set(line, [...(found.get(line) ?? []), `${job.path} ${job.width}`]);
    await page.close();
  }
}));
await browser.close(); server.close();
for (const [line, where] of found) console.error(`scale: ${line}\n    ${where.slice(0, 4).join(", ")}${where.length > 4 ? ` and ${where.length - 4} more` : ""}`);
console.log(`scale: ${total} pages and widths, ${found.size} problems`);
process.exit(found.size ? 1 : 0);
