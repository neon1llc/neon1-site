#!/usr/bin/env node
// scripts/line.mjs - Everything drawn beside words stands on the words' middle, on the site's own pages and in all they keep closed (Neo's panel and his
// answers, the menu, preferences, folds, dialogs, a form's errors), in the frame around a product's sign-in, and on the not-found page, on a desktop and a phone. The rule is docs/DESIGN.md, "The middle line"; the measuring is shared (scripts/line-check.mjs, copied from @neon1llc/tokens) and
// finds every drawing by itself. A post and a document full of links are here because until January 2, 2027 no page with an outbound link in a sentence was.
// The closed parts are found by pressing every button once (scripts/line-press.mjs, shared too): no check here had opened Neo before that day either.
// Chrome's engine and Safari's each open every page. scripts/ink-check.cjs reads painted pixels, for the rows it names.
// Usage: node scripts/line.mjs [site folder, default src/app/public]. LINE_ENGINE=chromium|webkit opens one engine. A folder with no Knowledge Center or blog is checked without them.

import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { lineRun } from "./line-check.mjs";
import { presses } from "./line-press.mjs";
import { serve } from "./static-server.cjs";

const engines = createRequire(import.meta.url)("playwright");
const root = resolve(process.argv[2] ?? new URL("../src/app/public", import.meta.url).pathname);
// One page of every kind
const PAGES = ["/", "/knowledge/", "/knowledge/guides/changing-it-providers/", "/knowledge/company/about/", "/knowledge/engagement/services/", "/knowledge/engagement/contact/", "/knowledge/case-studies/neon1-runs-itself/", "/knowledge/guides/password-manager-for-family/", "/knowledge/forms/intake/", "/knowledge/policies/cookies/", "/knowledge/landscape/where-else-to-get-help/", "/knowledge/guides/security-baseline/", "/knowledge/faq/working-with-neon1/", "/blog/", "/blog/from-the-first-coconut-to-ai/", "/knowledge/products/ready-secure-go/", "/report-bug/", "/feedback/"].filter((page) => existsSync(join(root, page, "index.html")));
// Pages another product or the edge writes around the site's files: a sign-in in the site's frame, and the not-found page
const HEAD = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>line</title><link rel="stylesheet" href="/shared/neon1.css">';
const MADE = {
  "/line-frame/": `${HEAD}<link rel="stylesheet" href="/shared/pairs.css"><script type="module" src="/shared/site-frame.js"></script></head><body><n1-frame product="bright" landing><main><section class="n1-login" data-landing-center><h1 class="n1-product"><svg class="n1-mark" viewBox="2 2 60 60" aria-hidden="true"><circle cx="32" cy="32" r="28" fill="none" stroke="currentColor" stroke-width="4"/></svg><span class="n1-name">1NEON</span></h1><p>Sign in</p></section></main></n1-frame></body></html>`,
  "/line-missing/": `${HEAD}<link rel="stylesheet" href="/shared/not-found.css"></head><body><canvas id="rain" aria-hidden="true"></canvas><canvas id="lens" aria-hidden="true"></canvas><main class="nf glass glass-pane"><h1 class="glitch" data-text="404">404</h1><p>There's nothing at this address.<a href="/">Home</a><a href="/knowledge/">Knowledge Center</a><a href="/1NEON/">1NEON</a><a href="/#contact">Contact</a></p></main><script type="module" src="/shared/not-found.js"></script></body></html>`,
};
// What Neo answers here: a link out in a sentence, one on its own, and a list
const ANSWER = "Yes. neon1 lists its [tools](https://example.com/) there.\n\n- one thing\n- a [second](https://example.com/)\n\n[the guides](https://example.com/)";

const { base, server } = await serve(root, { answer: (path) => MADE[path] && { body: MADE[path] } });

const LANES = 4;
const WINDOWS = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 800 }, hasTouch: true } };
const names = ["chromium", "webkit"].filter((name) => !process.env.LINE_ENGINE || name === process.env.LINE_ENGINE);
// Playwright's own scale moves Chromium's text to whole CSS pixels, which a dense screen doesn't, so Chromium gets a real one
const browsers = await Promise.all(names.map((name) => engines[name].launch(name === "chromium" ? { args: ["--force-device-scale-factor=2"] } : {})));
const seen = {}, missed = [];
const lanes = (await Promise.all(browsers.flatMap((browser, i) => Object.entries(WINDOWS).map(async ([size, window]) => {
  const name = `${names[i]} ${size}`;
  const visitor = async () => {
    const context = await browser.newContext({ ...window, ...(names[i] === "chromium" ? {} : { deviceScaleFactor: 2 }), reducedMotion: "reduce" });
    // A page that moved to GitHub sends its visitor there, and until this line the check measured GitHub's own icons
    await context.route((url) => url.origin !== new URL(base).origin, (route) => route.abort());
    await context.route("**/chat/api/chat", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ reply: ANSWER }) }));
    return context.newPage();
  };
  const show = (page, path) => async () => {
    await page.goto(base + path); await waitForRenderedPage(page);
    if (new URL(page.url()).pathname !== path || await page.locator("meta[http-equiv=refresh]").count()) throw new Error(`${path} sends its visitor elsewhere now; list another page of its kind in scripts/line.mjs`);
    return page;
  };
  const page = await visitor(), all = [...PAGES, ...Object.keys(MADE)];
  const plain = all.flatMap((path) => [
    [`${name} ${path}`, show(page, path)],
    [`${name} ${path}, menu`, async () => { if (await page.locator("#menuBtn").isVisible()) { await page.locator("#menuBtn").click(); await waitForRenderedPage(page); } return page; }],
    [`${name} ${path}, preferences`, async () => { await page.keyboard.press("Escape"); await waitForRenderedPage(page); await page.evaluate(() => document.querySelector("[data-n1-settings-open]")?.click()); await waitForRenderedPage(page); return page; }],
  ]);
  seen[name] = new Set();
  const closed = await Promise.all(Array.from({ length: LANES }, async (_, lane) => {
    const own = await visitor();
    return presses(own, all.filter((_, at) => at % LANES === lane).map((path) => [`${name} ${path}`, show(own, path)]), { seen: seen[name], missed });
  }));
  return [plain, ...closed];
})))).flat();
const bad = await lineRun(lanes, { least: 80 * names.length, ignore: ".stop-art" });
console.log(`pressed: ${Object.entries(seen).map(([name, kinds]) => `${name} ${kinds.size}`).join(", ")}${missed.length ? `; ${missed.length} were gone on a second visit:\n  ${missed.join("\n  ")}` : ""}`);
await Promise.all(browsers.map((browser) => browser.close()));
server.close();
process.exit(bad ? 1 : 0);
