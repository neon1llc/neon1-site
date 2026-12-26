#!/usr/bin/env node

// scripts/promises.cjs - Holds the pages to what the public monitoring page promises; a broken one fails the release.
// The full list is neon1-amplify's tests/promises.test.mjs, which names the checks made here.
// Usage: node scripts/promises.cjs [SITE_DIR]   (needs Playwright and its Chromium)

"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { chromium } = require("playwright");

const SITE = path.resolve(process.argv[2] || "src/app/public");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".webp": "image/webp", ".png": "image/png" };
const TYPED = "SYNTHETIC-TYPED-41c9";

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://local").pathname);
  const file = path.join(SITE, pathname.endsWith("/") ? pathname + "index.html" : pathname);
  if (!file.startsWith(SITE + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.statusCode = 404; res.end(); return; }
  let body = fs.readFileSync(file);
  // The check names the collector itself, whether or not this build does
  if (path.extname(file) === ".html") body = String(body).replace(/<meta name="neon1-amplify"[^>]*>/, "").replace("<head>", '<head><meta name="neon1-amplify" content="/amplify/v1">');
  res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
  res.end(body);
});

// A page whose collector answers `policy`, with everything it sends kept
async function visit(browser, policy, stored = {}, at = "/") {
  const origin = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const sent = [];
  await context.route("**/*", (route) => route.request().url().startsWith(origin) ? route.continue() : route.abort());
  await context.route("**/amplify/v1/**", (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: policy });
    sent.push({ path: new URL(request.url()).pathname.split("/").pop(), body: request.postDataJSON() });
    return route.fulfill({ json: { stored: true } });
  });
  await context.addInitScript((items) => { for (const [key, value] of Object.entries(items)) if (!sessionStorage.getItem("set")) localStorage.setItem(key, value); sessionStorage.setItem("set", "1"); }, stored);
  const page = await context.newPage();
  await page.goto(origin + at, { waitUntil: "load" });
  await page.waitForTimeout(2500);
  return { page, context, sent };
}

// Everything that left, with recordings unpacked
const words = (sent) => sent.map(({ path: to, body }) => to === "replay" ? zlib.gunzipSync(Buffer.from(body.data, "base64")).toString() : JSON.stringify(body)).join("\n");
const flush = async (page) => { await page.evaluate(() => { dispatchEvent(new Event("pagehide")); }); await page.waitForTimeout(600); };

function expect(ok, message) {
  if (!ok) throw new Error(message);
}

const checks = {
  "opt-in-places-send-nothing": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: true, askRecord: false });
    await page.mouse.wheel(0, 600);
    await flush(page);
    expect(!sent.some((s) => s.path === "visit" || s.path === "replay"), "something was sent before Allow");
  },
  "california-records-only-after-ok": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: true });
    const banner = page.locator(".amplify-banner");
    await page.mouse.wheel(0, 600);
    await flush(page);
    expect(sent.some((s) => s.path === "visit"), "ordinary statistics stopped");
    expect(!sent.some((s) => s.path === "replay"), "recorded before OK");
    await banner.locator("[data-allow]").click();
    await page.waitForTimeout(2500);
    expect(sent.some((s) => s.path === "replay" && s.body.recording === "granted"), "OK didn't start the recording");
  },
  "closing-is-not-ok": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: true });
    await page.locator(".amplify-banner [data-x]").click();
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(2500);
    expect(!sent.some((s) => s.path === "replay"), "closing the notice started a recording");
  },
  "typed-text-never-recorded": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false });
    await page.evaluate(() => { const field = document.createElement("input"); field.id = "probe"; document.body.prepend(field); });
    await page.locator("#probe").pressSequentially(TYPED);
    await page.locator("#probe").evaluate((n) => n.blur());
    await page.waitForTimeout(2000);
    await flush(page);
    expect(sent.some((s) => s.path === "replay"), "nothing was recorded to check");
    expect(!words(sent).includes(TYPED) && !words(sent).includes(TYPED.slice(0, 8)), "typed text left the page");
    // Writable documents and forms, typed in and then reopened in a new tab with the saved draft put back
    for (const at of ["/knowledge/templates/business-associate-agreement/", "/knowledge/forms/intake/"]) {
      if (!fs.existsSync(path.join(SITE, at, "index.html"))) { console.log(`   (no ${at} in this build)`); continue; }
      const sheet = await visit(browser, { askFirst: false, askRecord: false }, {}, at);
      const fields = sheet.page.locator('.kc-sheet :is([contenteditable]:not([contenteditable="false"]), textarea, input:not([type=checkbox]))');
      let filled = 0;
      for (const field of (await fields.all()).slice(0, 12)) {
        await field.click({ timeout: 800 }).then(() => sheet.page.keyboard.type(TYPED), () => {}).then(() => filled++);
      }
      expect(filled, `no field to type in at ${at}`);
      await sheet.page.waitForTimeout(1500);
      const again = await sheet.context.newPage();
      await again.goto(sheet.page.url(), { waitUntil: "load" });
      await again.waitForTimeout(3000);
      expect((await again.content()).includes(TYPED), `the draft didn't come back at ${at}, so nothing was checked`);
      await again.mouse.wheel(0, 600);
      for (const link of (await again.locator(".kc-toc a").all()).slice(0, 4)) await link.click({ timeout: 800 }).catch(() => {});
      await flush(sheet.page);
      await flush(again);
      expect(!sheet.sent.some((s) => s.path === "replay"), `${at} was recorded`);
      expect(!words(sheet.sent).includes(TYPED.slice(0, 8)), `typed text left ${at}`);
    }
  },
  "opted-out-visits-never-linked": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false }, { "neon1.privacy.skip": "return" });
    await flush(page);
    const visits = sent.filter((s) => s.path === "visit");
    expect(visits.length && visits.every((s) => s.body.linked === false && !s.body.device?.visitor), "a visit could be linked");
  },
  // The delivery network logs the page a request came from, so a search must not travel in it
  "searches-stay-out-of-logs": async (browser) => {
    if (!fs.existsSync(path.join(SITE, "knowledge", "index.html"))) return console.log("   (no Knowledge Center in this build)");
    const origin = `http://127.0.0.1:${server.address().port}`;
    const context = await browser.newContext();
    const referrers = [];
    context.on("request", (request) => referrers.push(request.headers().referer || ""));
    const page = await context.newPage();
    await page.goto(`${origin}/knowledge/?q=${TYPED}`, { waitUntil: "load" });
    await page.waitForTimeout(800);
    expect(referrers.some(Boolean) && !referrers.join(" ").includes(TYPED), "a search went out in a referrer");
  },
  "visits-are-counted-right": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false });
    const events = () => sent.filter((s) => s.path === "visit").flatMap((s) => s.body.events);
    await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;background:#000";
      probe.innerHTML = '<label id="probe-box" style="display:inline-block;padding:20px"><input type="checkbox"> Box</label> <button type="button" id="probe-one">One</button> <button type="button">Two</button>';
      document.body.append(probe);
    });
    for (let i = 0; i < 2; i++) { await page.locator("#probe-box").click({ position: { x: 60, y: 30 } }); await page.waitForTimeout(1100); }
    await page.locator("#probe-one").press("Enter");
    await flush(page);
    const clicks = events().filter((e) => e.type === "click");
    expect(clicks.length === 3, `two presses on a labeled box and one key press counted ${clicks.length} clicks`);
    expect(!events().some((e) => e.type === "rage"), "presses on a labeled box read as rage");
    expect(clicks[2].x > 0 && clicks[2].y > 0, "a keyboard press landed nowhere");
    await page.evaluate(() => dispatchEvent(new Event("blur")));
    await page.waitForTimeout(3000);
    await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { get: () => "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
    await page.waitForTimeout(600);
    const left = events().find((e) => e.type === "leave");
    expect(left && left.seconds <= 8, `time counted while the page was behind: ${left?.seconds} s`);
  },
  "off-means-nothing-sent": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false }, { "neon1.privacy": "off" });
    await page.mouse.wheel(0, 600);
    await flush(page);
    expect(!sent.some((s) => s.path === "visit" || s.path === "replay"), "something was sent with monitoring off");
  },
};

(async () => {
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const browser = await chromium.launch();
  let failed = 0;
  for (const [name, run] of Object.entries(checks)) {
    try { await run(browser); console.log(`ok ${name}`); } catch (error) { failed++; console.error(`FAIL ${name}: ${error.message}`); }
    await Promise.all(browser.contexts().map((context) => context.close()));
  }
  await browser.close();
  server.close();
  process.exit(failed ? 1 : 0);
})();
