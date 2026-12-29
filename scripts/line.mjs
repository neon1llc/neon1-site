#!/usr/bin/env node
// scripts/line.mjs - Everything drawn beside words stands on the words' middle, on the site's own pages, in the open menu, and in preferences, on a
// desktop and a phone. The rule is docs/DESIGN.md, "The cut line"; the measuring is shared (scripts/line-check.mjs, copied from @neon1llc/tokens) and
// finds every drawing by itself. scripts/ink-check.cjs reads painted pixels in Safari's engine too, for the rows it names.
// Usage: node scripts/line.mjs [site folder, default src/app/public]. A folder with no Knowledge Center or blog is checked without them.

import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync, readFile } from "node:fs";
import { extname, join, resolve } from "node:path";
import { lineRun } from "./line-check.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = resolve(process.argv[2] ?? new URL("../src/app/public", import.meta.url).pathname);
const PAGES = ["/", "/knowledge/", "/knowledge/guides/", "/knowledge/company/about/", "/knowledge/faq/working-with-neon1/", "/blog/", "/report-bug/", "/feedback/"].filter((page) => existsSync(join(root, page, "index.html")));
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2" };

const server = createServer((ask, answer) => {
  const path = decodeURIComponent(ask.url.split("?")[0]);
  readFile(join(root, path.endsWith("/") ? `${path}index.html` : path), (missing, bytes) => {
    answer.writeHead(missing ? 404 : 200, { "content-type": TYPES[extname(path) || ".html"] ?? "application/octet-stream" });
    answer.end(bytes);
  });
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ["--force-device-scale-factor=2"] });

const WINDOWS = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 800 }, hasTouch: true } };
const lanes = await Promise.all(Object.entries(WINDOWS).map(async ([name, window]) => {
  const page = await (await browser.newContext({ ...window, reducedMotion: "reduce" })).newPage();
  return PAGES.flatMap((path) => [
    [`${name} ${path}`, async () => { await page.goto(base + path); await page.waitForTimeout(600); return page; }],
    [`${name} ${path}, menu`, async () => { if (await page.locator("#menuBtn").isVisible()) { await page.locator("#menuBtn").click(); await page.waitForTimeout(700); } return page; }],
    [`${name} ${path}, preferences`, async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(300); await page.evaluate(() => document.querySelector("[data-n1-settings-open]")?.click()); await page.waitForTimeout(700); return page; }],
  ]);
}));
const bad = await lineRun(lanes, { least: 80, ignore: ".stop-art" });
await browser.close();
server.close();
process.exit(bad ? 1 : 0);
