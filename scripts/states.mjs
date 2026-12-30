#!/usr/bin/env node

// scripts/states.mjs - Every control on each kind of page, and in what a press opens, in every state and theme, then axe-core on the same pages.
// The measuring is shared and runs from the pinned @neon1llc/tokens (`make states` installs it in tokens/); this opens the pages for it.
// axe-core reads what the walk can't: names, roles, and how parts belong together (WCAG 2.2 A and AA).
// Usage: node scripts/states.mjs [site folder, default src/app/public] [--since <commit>] [--only <regex>] [--screens desktop,phone]
//   [--looks "ink light"] [--map <file>] [--part states|sizes|axe]. A folder with no Knowledge Center or blog is checked without them.


import { existsSync, readFile, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { changeTrace } from "../tokens/node_modules/@neon1llc/tokens/src/tools/change-trace.mjs";
import { LOOKS } from "../tokens/node_modules/@neon1llc/tokens/src/tools/state-check.mjs";
import { sizeWalk } from "../tokens/node_modules/@neon1llc/tokens/src/tools/size-walk.mjs";
import { stateWalk } from "../tokens/node_modules/@neon1llc/tokens/src/tools/state-walk.mjs";


const require = createRequire(import.meta.url), { chromium } = require("playwright");
const { values: args, positionals } = parseArgs({ allowPositionals: true, options: { only: { type: "string" }, screens: { type: "string", default: "desktop,phone" }, looks: { type: "string" }, lanes: { type: "string", default: "6" }, map: { type: "string" }, since: { type: "string" }, report: { type: "string" }, part: { type: "string" } } });
const root = resolve(positionals[0] ?? new URL("../src/app/public", import.meta.url).pathname);

// One page of each kind: they share their shell, so another of the same kind draws the same controls. A form and a template are pages to write on. A #q= address shows a search's results
const PAGES = ["/", "/knowledge/", "/knowledge/guides/", "/knowledge/company/about/", "/knowledge/company/whats-new/", "/knowledge/engagement/pricing/", "/knowledge/faq/working-with-neon1/", "/knowledge/case-studies/", "/knowledge/forms/", "/knowledge/forms/intake/", "/knowledge/templates/", "/knowledge/templates/proposal/", "/blog/", "/blog/timeline/", "/blog/why-neon1/", "/blog/autonomous-engineering-for-the-people/", "/knowledge/#q=backup+zebra", "/knowledge/#q=xylophone", "/blog/#q=tax+documents", "/blog/timeline/#q=tax+documents", "/report-bug/", "/feedback/"]
  .filter((page) => existsSync(join(root, page.split("#")[0], "index.html")) && (!args.only || new RegExp(args.only).test(page)));
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg" };
const WINDOWS = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true }, narrow: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true } };

const server = createServer((ask, answer) => {
  const path = decodeURIComponent(ask.url.split("?")[0]);
  readFile(join(root, path.endsWith("/") ? `${path}index.html` : path), (missing, bytes) => { answer.writeHead(missing ? 404 : 200, { "content-type": TYPES[extname(path) || ".html"] ?? "application/octet-stream" }); answer.end(bytes); });
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
const base = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch();

const show = async (window, path, look = LOOKS[0], cookie = `${look.pair}.${look.mode}.100.f`) => {
  const context = await browser.newContext({ ...WINDOWS[window], reducedMotion: "reduce", colorScheme: look.mode, locale: "en-US" });
  // Nothing leaves this machine
  await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  await context.addCookies([{ name: "n1_look", value: cookie, url: base }]);
  const page = await context.newPage(); await page.goto(base + path); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(600);
  return page;
};
const windows = args.screens.split(",");
let bad = 0;

const part = (name) => !args.part || args.part === name;
if (part("states")) {
  const looks = args.looks ? LOOKS.filter((l) => args.looks.split(",").includes(l.name)) : LOOKS;
  const screens = windows.flatMap((window) => PAGES.map((path) => ({ name: `${window} ${path}`, touch: window === "phone", open: () => show(window, path) })));
  const trace = args.since ? changeTrace({ base: args.since, styles: ["src/app/public"], source: ["src/app/public"] }) : null;
  const exceptions = [
    { rule: "does nothing", at: "dialog.n1-settings", why: "manage cookies opens the consent window, whose script comes from another host, and this run stays on the machine" },
    { rule: "hard to read", at: "ProseMirror.kc-editing > p > a", why: "a phone shows a whole printed page at once, so its dark green on white is too small for a picture to measure; a press brings the page to print size" },
    { rule: "hard to read", at: "ProseMirror.kc-editing > p.colophon > a", why: "the same, in the line at a page's foot" },
    { rule: "zooms an iPhone", at: "textarea.blank.f-inline", why: "js/fill.js makes a blank 16px as it is pressed, held at its printed size (pin)" },
  ];
  const walked = await stateWalk(screens, { looks, trace, exceptions, report: args.report, hands: +args.lanes, skip: ".skip" });
  if (args.map) writeFileSync(args.map, JSON.stringify(walked.map));
  bad += walked.bad;
}

// Controls and Content at 50% and 150%, on the narrowest phone and a computer, top to end
if (part("sizes")) {
  const screens = ["narrow", "desktop"].flatMap((window) => PAGES.map((path) => ({ name: `${window} ${path}`, open: (cookie) => show(window, path, LOOKS[0], cookie) })));
  bad += (await sizeWalk(screens, { lanes: +args.lanes, skip: ".skip" })).bad;
}

if (part("axe")) {
  const axe = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"), found = new Map();
  // Two looks: the lightest and the darkest. Contrast in every theme is the walk's
  const jobs = windows.flatMap((window) => PAGES.flatMap((path) => LOOKS.filter((l) => ["sentinel light", "matrix dark"].includes(l.name)).map((look) => [window, path, look]))), all = jobs.length;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job; (job = jobs.shift()); ) {
      const [window, path, look] = job, page = await show(window, path, look);
      await page.evaluate(axe);
      const { violations } = await page.evaluate(() => self.axe.run(document, { resultTypes: ["violations"], runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] }));
      for (const v of violations) for (const n of v.nodes) { const key = `${v.id} ${n.target.join(" ")}`; if (!found.has(key)) found.set(key, { id: v.id, impact: v.impact, help: v.help, at: n.target.join(" "), html: n.html.slice(0, 140), where: `${window} ${path}, ${look.name}`, n: 0 }); found.get(key).n++; }
      await page.context().close();
    }
  }));
  for (const f of found.values()) console.log(`axe ${f.id} (${f.impact}): ${f.help}\n    ${f.at}\n    ${f.html}\n    ${f.where}${f.n > 1 ? `, and ${f.n - 1} more` : ""}`);
  console.log(`axe: ${found.size ? `${found.size} to fix` : "ok"} (${all} pages)`);
  bad += found.size;
}
await browser.close();
server.close();
process.exit(bad ? 1 : 0);
