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
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'";
const TYPED = "SYNTHETIC-TYPED-41c9";
const NOT_FOUND = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>neon1 · not found</title><link rel="stylesheet" href="/shared/neon1.css"><link rel="stylesheet" href="/shared/not-found.css"></head><body><canvas id="rain"></canvas><canvas id="lens"></canvas><main class="nf"><h1>404</h1><p>There is nothing at this address.</p><a href="/">Back to neon1.tech</a></main><script type="module" src="/shared/not-found.js"></script></body></html>';
const WRITABLE = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="neon1-amplify" content="/amplify/v1"><title>Saved draft</title><script type="module" src="/js/amplify-consent.js"></script></head><body><main class="kc-sheet fillable"><div contenteditable="true">SYNTHETIC-SAVED-DRAFT-56a1</div></main></body></html>';

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://local").pathname);
  const file = path.join(SITE, pathname.endsWith("/") ? pathname + "index.html" : pathname);
  const writable = pathname === "/__writable-check__";
  const missing = !writable && (!file.startsWith(SITE + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile());
  if (missing) res.statusCode = 404;
  const served = missing || writable ? null : file;
  let body = missing ? Buffer.from(NOT_FOUND) : writable ? Buffer.from(WRITABLE) : fs.readFileSync(served);
  // The check names the collector itself, whether or not this build does
  if (served && path.extname(served) === ".html" && req.url.includes("__untagged")) body = String(body).replace(/<meta name="neon1-amplify"[^>]*>/, "");
  else if (served && path.extname(served) === ".html") body = String(body).replace(/<meta name="neon1-amplify"[^>]*>/, "").replace("<head>", '<head><meta name="neon1-amplify" content="/amplify/v1">');
  res.setHeader("Content-Type", TYPES[served ? path.extname(served) : ".html"] || "application/octet-stream");
  res.setHeader("Content-Security-Policy", CSP);
  res.end(body);
});

// A page whose collector answers `policy`, with everything it sends kept
async function visit(browser, policy, stored = {}, at = "/", options = {}) {
  const origin = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext({ reducedMotion: "reduce", ...(options.context || {}) });
  const sent = [];
  const requests = [];
  context.on("request", (request) => requests.push(new URL(request.url()).pathname));
  await context.route("**/*", (route) => route.request().url().startsWith(origin) ? route.continue() : route.abort());
  await context.route("**/amplify/v1/**", (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: policy });
    sent.push({ path: new URL(request.url()).pathname.split("/").pop(), body: request.postDataJSON() });
    return route.fulfill({ json: { stored: true } });
  });
  if (options.block) await context.route(options.block, (route) => route.abort());
  const cookies = [];
  if (options.cookie) cookies.push({ name: "n1_keep", value: options.cookie, domain: "127.0.0.1", path: "/", sameSite: "Lax" });
  if (options.privacyCookie) cookies.push({ name: "neon1_privacy", value: options.privacyCookie, domain: "127.0.0.1", path: "/", sameSite: "Lax" });
  if (cookies.length) await context.addCookies(cookies);
  await context.addInitScript((items) => { for (const [key, value] of Object.entries(items)) if (!sessionStorage.getItem("set")) localStorage.setItem(key, value); sessionStorage.setItem("set", "1"); }, stored);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && /content security policy|refused to|module script|syntaxerror|uncaught/i.test(message.text())) errors.push(message.text()); });
  page.on("response", (response) => {
    if (response.request().resourceType() === "script" && response.status() >= 400) errors.push(`script ${response.status()}: ${response.url()}`);
  });
  const policyRequest = page.waitForResponse((response) => new URL(response.url()).pathname === "/amplify/v1/visit" && response.request().method() === "GET");
  const response = await page.goto(origin + at, { waitUntil: "load" });
  await policyRequest;
  await page.waitForTimeout(options.waitMs ?? 2500);
  return { page, context, sent, errors, requests, status: response?.status() ?? 0 };
}

// Everything that left, with recordings unpacked
const words = (sent) => sent.map(({ path: to, body }) => to === "replay" ? zlib.gunzipSync(Buffer.from(body.data, "base64")).toString() : JSON.stringify(body)).join("\n");
const flush = async (page) => { await page.evaluate(() => { dispatchEvent(new Event("pagehide")); }); await page.waitForTimeout(600); };

function expect(ok, message) {
  if (!ok) throw new Error(message);
}

const checks = {
  "failed-boot-policy-keeps-monitoring-off": async (browser) => {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const sent = [];
    let started;
    const policyStarted = new Promise((resolve) => { started = resolve; });
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (!request.url().startsWith(origin)) return route.abort();
      if (url.pathname !== "/amplify/v1/visit") return route.continue();
      if (request.method() === "GET") {
        started();
        await new Promise((resolve) => setTimeout(resolve, 500));
        return route.fulfill({ status: 503, body: "unavailable" });
      }
      sent.push({ path: url.pathname, body: request.postDataJSON() });
      return route.fulfill({ json: { stored: true } });
    });
    await context.addInitScript(() => localStorage.setItem("neon1.privacy", "on"));
    const page = await context.newPage();
    const failedPolicy = page.waitForResponse((response) => new URL(response.url()).pathname === "/amplify/v1/visit" && response.request().method() === "GET");
    await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
    await policyStarted;
    await page.evaluate(() => dispatchEvent(new StorageEvent("storage", { key: "neon1.privacy", newValue: "on", storageArea: localStorage })));
    expect((await failedPolicy).status() === 503, "the policy GET did not fail as expected");
    await page.waitForTimeout(1500);
    const outcome = await page.evaluate(() => ({ visitor: localStorage.getItem("neon1.visitor"), visited: localStorage.getItem("neon1.visitor.at") }));
    expect(sent.length === 0, `monitoring sent ${sent.length} request(s) after the policy GET failed`);
    expect(!outcome.visitor && !outcome.visited, "a visitor ID was written after the policy GET failed");
    await context.close();
  },
  "privacy-script-loads-on-public-pages": async (browser) => {
    const pages = [
      ["home", "/", 200],
      ["knowledge center", "/knowledge/", 200],
      ["privacy policy", "/knowledge/policies/privacy/", 200],
      ["form", "/knowledge/forms/intake/", 200],
      ["not found", "/__privacy-script-404-check__", 404],
    ];
    for (const [name, at, status] of pages) {
      const result = await visit(browser, { askFirst: true, askRecord: true }, {}, at, { waitMs: 150 });
      expect(result.status === status, `${name} returned ${result.status}, expected ${status}`);
      expect(result.errors.length === 0, `${name} script error: ${result.errors.join("; ")}`);
      expect(result.requests.includes("/amplify/v1/visit"), `${name} did not run the privacy script`);
      expect(!result.requests.includes("/amplify/v1/device"), `${name} requested the device endpoint`);
      await result.context.close();
    }
  },
  "legacy-return-opt-outs-stay-off": async (browser) => {
    const values = ["on", "s", "p", "sp"];
    const sources = ["local", "cookie", "both-same", "both-disagree"];
    const skips = ["", "return"];
    const modes = ["ask-first", "default"];
    let checked = 0;
    for (const skip of skips) for (const keep of values) for (const source of sources) for (const mode of modes) {
      let cookie = null;
      let local = null;
      if (source === "local") local = keep;
      if (source === "cookie") cookie = keep;
      if (source === "both-same") cookie = local = keep;
      if (source === "both-disagree") { cookie = keep; local = keep === "s" ? "p" : "s"; }
      const stored = { ...(skip ? { "neon1.privacy.skip": skip } : {}), ...(local ? { "neon1.privacy.keep": local } : {}) };
      const policy = { askFirst: mode === "ask-first", askRecord: false };
      const result = await visit(browser, policy, stored, "/", { cookie, waitMs: 50 });
      await flush(result.page);
      const legacy = [cookie, local].filter((value) => ["on", "s", "p", "sp"].includes(value));
      const off = skip === "return" || ["s", "p"].every((code) => legacy.some((value) => value !== "on" && value.includes(code)));
      const outcome = await result.page.evaluate(() => ({
        marker: localStorage.getItem("neon1.privacy.return-migrated.v1"),
        skip: localStorage.getItem("neon1.privacy.skip") || "",
        visitor: localStorage.getItem("neon1.visitor"),
        visited: localStorage.getItem("neon1.visitor.at"),
        markerCookie: document.cookie.includes("neon1_privacy_return_migrated"),
      }));
      expect(outcome.marker === "1", `${skip}/${keep}/${source}/${mode}: origin marker missing`);
      expect(result.requests.every((path) => path !== "/amplify/v1/device"), `${skip}/${keep}/${source}/${mode}: requested the device endpoint`);
      expect(!outcome.markerCookie, `${skip}/${keep}/${source}/${mode}: migration marker leaked to cookies`);
      if (off) {
        expect(outcome.skip.split(",").includes("return"), `${skip}/${keep}/${source}/${mode}: return choice not migrated`);
        expect(!outcome.visitor && !outcome.visited, `${skip}/${keep}/${source}/${mode}: old visitor ID remained`);
        expect(result.sent.some((item) => item.path === "choice" && item.body.skip.includes("return")), `${skip}/${keep}/${source}/${mode}: migrated return choice was not sent to the server`);
        const visits = result.sent.filter((item) => item.path === "visit");
        expect(visits.every((item) => item.body.linked === false && !item.body.device?.visitor), `${skip}/${keep}/${source}/${mode}: visitor ID was sent`);
      }
      checked++;
      await result.context.close();
    }
    expect(checked === 64, `checked ${checked} of 64 saved-choice combinations`);
  },
  "return-opt-out-restores-from-shared-choice-cookie": async (browser) => {
    const result = await visit(browser, { askFirst: false, askRecord: false }, {}, "/", {
      cookie: "on",
      privacyCookie: "c=on&k=return",
      waitMs: 100,
    });
    await flush(result.page);
    const outcome = await result.page.evaluate(() => ({
      skip: localStorage.getItem("neon1.privacy.skip") || "",
      visitor: localStorage.getItem("neon1.visitor"),
      marker: localStorage.getItem("neon1.privacy.return-migrated.v1"),
    }));
    expect(outcome.skip.split(",").includes("return"), "cookie return opt-out was lost during migration");
    expect(!outcome.visitor, "cookie return opt-out created a visitor ID");
    expect(outcome.marker === "1", "cookie migration did not record its origin marker");
    await result.context.close();
  },
  "saved-opt-outs-clear-this-hosts-old-values": async (browser) => {
    const old = { "neon1.visitor": "old-return-id", "neon1.visitor.at": String(Date.now()), "1neon.email": "synthetic@example.test" };
    const migrated = { ...old, "neon1.privacy.return-migrated.v1": "1" };
    const cases = [
      ["monitoring off from the choice cookie", migrated, { privacyCookie: "c=off" }, { visitor: false, email: true }],
      ["returns off from the choice cookie", migrated, { privacyCookie: "c=on&k=return" }, { visitor: false, email: true }],
      ["dated sessions off", migrated, { cookie: "s.1700000000000" }, { visitor: true, email: false }],
      ["dated sessions and preferences off", old, { cookie: "sp.1700000000000" }, { visitor: false, email: false }],
      ["newer on beats a stale off", { ...old, "neon1.privacy.keep": "sp.100" }, { cookie: "on.200" }, { visitor: true, email: true }],
    ];
    for (const [name, stored, options, stays] of cases) {
      const result = await visit(browser, { askFirst: false, askRecord: false }, stored, "/", { ...options, waitMs: 100 });
      await flush(result.page);
      const left = await result.page.evaluate(() => ({ visitor: localStorage.getItem("neon1.visitor"), email: localStorage.getItem("1neon.email") }));
      expect((left.visitor === "old-return-id") === stays.visitor, `${name}: saved visitor ID was ${left.visitor}`);
      expect((left.email !== null) === stays.email, `${name}: saved sign-in address was ${left.email ? "kept" : "removed"}`);
      expect(!words(result.sent.filter((item) => item.path === "visit")).includes("old-return-id") || stays.visitor, `${name}: the old ID was sent`);
      await result.context.close();
    }
  },
  "without-the-collector-tag-nothing-runs": async (browser) => {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors = [];
    const requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    context.on("request", (request) => requests.push(new URL(request.url()).pathname));
    await page.goto(origin + "/?__untagged", { waitUntil: "load" });
    await page.waitForTimeout(1500);
    expect(!requests.some((at) => at.startsWith("/amplify/")), "a page without the tag called the collector");
    expect(!(await page.evaluate(() => localStorage.getItem("neon1.visitor"))), "a page without the tag saved a visitor ID");
    expect(!errors.length, `script error: ${errors.join("; ")}`);
    await context.close();
  },
  "a-rechecked-part-replaces-the-saved-choice": async (browser) => {
    const result = await visit(browser, { askFirst: false, askRecord: false }, {}, "/", { waitMs: 100 });
    await result.page.locator(".amplify-manage").click();
    const pages = result.page.locator('[data-part="pages"]');
    await pages.uncheck();
    await pages.check();
    await result.page.waitForTimeout(300);
    const choices = result.sent.filter((item) => item.path === "choice").map((item) => item.body.skip.join(","));
    expect(choices.join("|") === "pages|", `the choices sent were ${JSON.stringify(choices)}`);
    await result.context.close();
  },
  "an-earlier-off-survives-every-notice-button": async (browser) => {
    // What the site saved before this one when monitoring was turned off: the choice, with no list of parts
    const saved = [["saved in the browser", { "neon1.privacy": "off" }, {}], ["saved in the choice cookie", {}, { privacyCookie: "c=off" }]];
    const places = [["California or unknown state", { askFirst: false, askRecord: true }], ["ask first", { askFirst: true, askRecord: true }], ["elsewhere", { askFirst: false, askRecord: false }]];
    for (const [how, stored, options] of saved) for (const [where, policy] of places) {
      const name = `${how}, ${where}`;
      const result = await visit(browser, policy, stored, "/", { ...options, waitMs: 100 });
      const banner = result.page.locator(".amplify-banner");
      const buttons = banner.locator("button");
      expect(await buttons.count() === 1 && await banner.locator("[data-x]").count() === 1, `${name}: the notice offered more than closing`);
      for (const button of await buttons.all()) await button.click();
      await banner.waitFor({ state: "hidden" });
      await result.page.reload({ waitUntil: "load" });
      await result.page.waitForTimeout(1500);
      await flush(result.page);
      const left = await result.page.evaluate(() => ({ choice: localStorage.getItem("neon1.privacy"), ok: localStorage.getItem("neon1.privacy.ok"), visitor: localStorage.getItem("neon1.visitor"), visit: sessionStorage.getItem("neon1.visit") }));
      expect(left.choice === "off" && !left.ok && !left.visitor && !left.visit, `${name}: stored ${JSON.stringify(left)}`);
      expect(result.sent.every((item) => item.path === "choice" && item.body.choice === "off"), `${name}: sent ${JSON.stringify(result.sent.map((item) => [item.path, item.body.choice]))}`);
      await result.context.close();
    }
  },
  "sources-shows-off-while-held": async (browser) => {
    const { page, sent, context } = await visit(browser, { askFirst: false, askRecord: true }, {}, "/", { waitMs: 100 });
    await page.locator(".amplify-manage").click();
    const box = (part) => page.locator(`[data-part="${part}"]`);
    expect(!(await box("details").isChecked()) && !(await box("recording").isChecked()), "a held part showed as on");
    await box("details").check();
    await page.waitForTimeout(1800);
    await flush(page);
    expect(await box("details").isChecked() && !(await box("recording").isChecked()), "turning on sources did not leave just sources on");
    expect(sent.some((item) => item.path === "visit" && item.body.details !== false && item.body.device?.language), "sources were not sent once turned on");
    expect(!sent.some((item) => item.path === "replay"), "turning on sources started a recording");
    await context.close();
  },
  "an-earlier-on-waits-for-allow-before-finer-detail": async (browser) => {
    const stored = { "neon1.privacy": "on", "neon1.privacy.seen": `3:${Date.now()}` };
    const { page, sent, context } = await visit(browser, { askFirst: true, askRecord: false }, stored, "/", { waitMs: 100 });
    const copies = () => sent.filter((item) => item.path === "visit").flatMap((item) => item.body.events).filter((event) => event.type === "copy").length;
    const copy = async () => { await page.evaluate(() => document.dispatchEvent(new Event("copy"))); await flush(page); };
    await copy();
    expect(sent.some((item) => item.path === "visit"), "the earlier choice stopped visits");
    expect(copies() === 0, "finer detail was sent before a new Allow");
    await page.locator(".amplify-banner [data-allow]").click();
    await page.waitForTimeout(500);
    await copy();
    expect(copies() > 0, "Allow did not bring the finer detail");
    await context.close();
  },
  "not-found-notice-is-styled-and-manageable": async (browser) => {
    const { page, errors, context } = await visit(browser, { askFirst: true, askRecord: true }, {}, "/__notice-404-check", { waitMs: 300 });
    expect(await page.locator(".amplify-banner").evaluate((node) => getComputedStyle(node).position) === "fixed", "the notice has no styles");
    await page.locator(".amplify-manage").click();
    expect(await page.locator(".amplify-settings").evaluate((node) => node.open), "cookies: manage did not open the panel");
    expect(!errors.length, `script error: ${errors.join("; ")}`);
    await context.close();
  },
  "off-switches-show-a-track": async (browser) => {
    const { page, context } = await visit(browser, { askFirst: true, askRecord: true }, {}, "/", { waitMs: 100 });
    await page.locator(".amplify-manage").click();
    for (const scheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: scheme });
      const track = await page.locator('[data-part="pages"] + .amplify-track').evaluate((node) => { const style = getComputedStyle(node); return { width: style.borderTopWidth, style: style.borderTopStyle, color: style.borderTopColor, radius: style.borderTopLeftRadius }; });
      expect(track.style === "solid" && track.width === "1px" && track.color !== "rgba(0, 0, 0, 0)" && track.radius !== "0px", `${scheme}: an off switch has no track ${JSON.stringify(track)}`);
    }
    await context.close();
  },
  "not-found-follows-the-site-switch": async (browser) => {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const home = fs.readFileSync(path.join(SITE, "index.html"), "utf8").replace(/<meta name="neon1-amplify"[^>]*>/, "");
    await context.route(origin + "/", (route) => route.fulfill({ contentType: "text/html", body: home }));
    const page = await context.newPage();
    const errors = [];
    const requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    context.on("request", (request) => requests.push(new URL(request.url()).pathname));
    await page.goto(origin + "/__off-404-check", { waitUntil: "load" });
    await page.waitForTimeout(1500);
    expect(requests.includes("/"), "the not-found page never checked the home page");
    expect(!requests.some((at) => at.startsWith("/amplify/") || at === "/js/amplify-consent.js"), "the not-found page monitored with the switch off");
    expect(!errors.length, `script error: ${errors.join("; ")}`);
    await context.close();
  },
  "a-recorder-that-fails-to-load-records-nothing": async (browser) => {
    const result = await visit(browser, { askFirst: false, askRecord: false }, {}, "/", { block: "**/js/vendor/rrweb-record-*", waitMs: 1800 });
    await flush(result.page);
    expect(result.requests.some((at) => at.includes("rrweb-record")), "the recorder was never asked for");
    expect(result.sent.some((item) => item.path === "visit"), "visit records stopped with the recorder");
    expect(!result.sent.some((item) => item.path === "replay"), "a recording was sent without a recorder");
    expect(!result.errors.length, `script error: ${result.errors.join("; ")}`);
    await result.context.close();
  },
  "all-optional-switch-combinations-are-honored": async (browser) => {
    const parts = ["pages", "recording", "details", "return"];
    for (let mask = 0; mask < 16; mask++) {
      const enabled = new Set(parts.filter((_, index) => (mask & (1 << index)) !== 0));
      const stored = { "neon1.privacy.skip": parts.filter((part) => !enabled.has(part)).join(",") };
      const result = await visit(browser, { askFirst: false, askRecord: false }, stored, "/", { waitMs: enabled.has("recording") ? 1800 : 100 });
      await flush(result.page);
      const visits = result.sent.filter((item) => item.path === "visit");
      if (enabled.has("pages") || enabled.has("recording")) {
        expect(visits.length > 0, `switch mask ${mask}: enabled collection sent no visit record`);
        const body = visits[0].body;
        expect((body.statistics === false) === !enabled.has("pages"), `switch mask ${mask}: visits switch mismatch`);
        expect((body.recordings === false) === !enabled.has("recording"), `switch mask ${mask}: activity switch mismatch`);
        expect((body.details === false) === !enabled.has("details"), `switch mask ${mask}: sources switch mismatch`);
        expect((body.linked === false) === !enabled.has("return"), `switch mask ${mask}: returns switch mismatch`);
        if (!enabled.has("return")) expect(!body.device?.visitor, `switch mask ${mask}: return ID was sent`);
      } else {
        expect(result.sent.every((item) => item.path === "choice"), `switch mask ${mask}: data was sent while visits and activity were off`);
      }
      expect(result.requests.every((path) => path !== "/amplify/v1/device"), `switch mask ${mask}: requested the device endpoint`);
      await result.context.close();
    }
  },
  "privacy-panel-opens-and-fits-on-touch-keyboard-themes": async (browser) => {
    const combinations = [
      ["sentinel", "providence", "awake"],
      ["sentinel", "desert-of-the-real", "matrix"],
      ["matrix", "awake", "awake"],
      ["matrix", "plugged", "matrix"],
    ];
    for (const [width, height, mobile] of [[390, 844, true], [1280, 800, false]]) {
      const result = await visit(browser, { askFirst: false, askRecord: false }, {}, "/", {
        waitMs: 100,
        context: { viewport: { width, height }, ...(mobile && { isMobile: true, hasTouch: true }) },
      });
      const banner = result.page.locator(".amplify-banner");
      await banner.locator("[data-x]").click();
      await banner.waitFor({ state: "hidden" });
      for (const [style, look, theme] of combinations) {
        await result.page.evaluate(([nextStyle, nextLook, nextTheme]) => {
          const root = document.documentElement;
          root.dataset.siteStyle = nextStyle;
          root.dataset.siteLook = nextLook;
          root.dataset.siteTheme = nextTheme;
        }, [style, look, theme]);
        const manage = result.page.locator(".amplify-manage");
        await result.page.evaluate(() => {
          window.__privacyOpenEvents = 0;
          window.__manageClicks = 0;
          document.addEventListener("n1:settings-cookies", () => { window.__privacyOpenEvents++; });
          document.querySelector(".amplify-manage").addEventListener("click", () => { window.__manageClicks++; });
        });
        await manage.scrollIntoViewIfNeeded();
        const hit = await manage.evaluate((node) => {
          const rect = node.getBoundingClientRect();
          const target = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return { target: target?.className || target?.tagName || "none", width: rect.width, height: rect.height };
        });
        if (mobile) await manage.tap();
        else await manage.click();
        const panel = result.page.locator(".amplify-settings");
        const state = await result.page.evaluate(() => ({
          open: document.querySelector(".amplify-settings")?.open,
          events: window.__privacyOpenEvents,
          bannerHidden: document.querySelector(".amplify-banner")?.hidden,
        }));
        expect(state.open, `${style}/${look} panel did not open (events=${state.events}, clicks=${await result.page.evaluate(() => window.__manageClicks)}, hit=${JSON.stringify(hit)}, bannerHidden=${state.bannerHidden}, errors=${result.errors.join("; ")})`);
        const geometry = await panel.evaluate((node) => ({ width: node.getBoundingClientRect().width, right: node.getBoundingClientRect().right, viewport: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth }));
        expect(geometry.width <= width && geometry.right <= width && !geometry.overflow, `${width}px ${style}/${look} panel clipped or overflowed`);
        const parts = await panel.locator("[data-part]").evaluateAll((nodes) => nodes.map((node) => node.dataset.part));
        expect(parts.join(",") === "pages,recording,details,return", `unexpected optional switches: ${parts.join(",")}`);
        expect(await panel.locator('[data-part="pages"]').getAttribute("role") === "switch", "visits switch lost its role");
        expect(await panel.locator('[data-part="return"]').isEnabled(), "returns switch was unexpectedly locked");
        const alwaysOn = panel.locator("fieldset").first().locator('input[role="switch"]');
        expect(await alwaysOn.count() === 2 && await alwaysOn.evaluateAll((nodes) => nodes.every((node) => node.checked && node.disabled)), "security and privacy were not shown on and locked");
        expect(!/sessions|preferences|verify device/i.test(await panel.textContent()), "removed choices or device verification remain in the panel");
        expect(await panel.locator('a[href*="verify-device"]').count() === 0, "a device verification link remains in the panel");
        await result.page.keyboard.press("Escape");
        await panel.waitFor({ state: "hidden" });
        await manage.focus();
        await result.page.keyboard.press("Enter");
        expect(await panel.evaluate((node) => node.open), `${width}px keyboard could not open ${style}/${look} panel`);
        const details = panel.locator('[data-part="details"]');
        const switchMotion = await details.evaluate((node) => getComputedStyle(node.nextElementSibling, "::after").transitionDuration);
        expect(switchMotion.split(",").every((duration) => Number.parseFloat(duration) === 0), `reduced-motion switch transition remained ${switchMotion}`);
        await details.focus();
        const wasChecked = await details.isChecked();
        await result.page.keyboard.press("Space");
        expect(await details.isChecked() !== wasChecked, `${width}px keyboard could not change a switch`);
        await result.page.keyboard.press("Escape");
        await panel.waitFor({ state: "hidden" });
      }
      await result.context.close();
    }
    const deep = await visit(browser, { askFirst: true, askRecord: true }, {}, "/#privacy-settings", { waitMs: 100 });
    expect(await deep.page.locator(".amplify-settings").evaluate((node) => node.open), "#privacy-settings did not open the panel");
    expect(deep.errors.length === 0, `script error: ${deep.errors.join("; ")}`);
    await deep.context.close();
  },
  "return-choice-after-migration-stays-on": async (browser) => {
    const result = await visit(browser, { askFirst: false, askRecord: false }, {
      "neon1.privacy.keep": "sp",
    }, "/", { cookie: "sp", waitMs: 100 });
    const returns = result.page.locator('[data-part="return"]');
    await result.page.locator(".amplify-manage").click();
    await returns.check();
    await result.page.waitForTimeout(100);
    expect(!(await result.page.evaluate(() => (localStorage.getItem("neon1.privacy.skip") || "").split(",").includes("return"))), "return switch did not re-enable");
    await result.page.reload({ waitUntil: "load" });
    await result.page.waitForTimeout(100);
    await result.page.locator(".amplify-manage").click();
    expect(await result.page.locator('[data-part="return"]').isChecked(), "migration reversed the later choice");
    expect(result.errors.length === 0, `script error: ${result.errors.join("; ")}`);
    await result.context.close();
  },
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
    const before = sent.filter((item) => item.path === "visit");
    expect(before.every((item) => item.body.details === false && !item.body.device?.language), "source details left before OK");
    expect(!sent.some((s) => s.path === "replay"), "recorded before OK");
    await banner.locator("[data-allow]").click();
    await page.waitForTimeout(2500);
    expect(sent.some((s) => s.path === "replay" && s.body.recording === "granted"), "OK didn't start the recording");
    expect(sent.some((item) => item.path === "visit" && item.body.device?.language), "OK didn't enable source details");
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
  },
  "saved-drafts-in-writable-pages-never-recorded": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false }, {}, "/__writable-check__", { waitMs: 1800 });
    await flush(page);
    expect((await page.locator(".kc-sheet.fillable [contenteditable]").textContent()).includes("SYNTHETIC-SAVED-DRAFT-56a1"), "the saved draft fixture was not present");
    expect(!sent.some((item) => item.path === "replay"), "a saved draft was recorded");
    expect(!words(sent).includes("SYNTHETIC-SAVED-DRAFT-56a1"), "a saved draft left the page");
    await page.locator(".kc-sheet.fillable [contenteditable]").fill("SYNTHETIC-EDITED-DRAFT-b91c");
    await flush(page);
    expect(!words(sent).includes("SYNTHETIC-EDITED-DRAFT-b91c"), "edited draft text left the page");
  },
  "pasted-text-and-file-names-never-recorded": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false });
    await page.evaluate(() => {
      const input = document.createElement("input");
      input.id = "paste-probe";
      document.body.prepend(input);
      const text = new DataTransfer();
      text.setData("text/plain", "SYNTHETIC-PASTED-68e2");
      input.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, clipboardData: text }));
      input.value = text.getData("text/plain");
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste", data: input.value }));
      const files = new DataTransfer();
      files.items.add(new File(["synthetic"], "SYNTHETIC-FILENAME-93b1.txt", { type: "text/plain" }));
      input.dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer: files }));
    });
    await page.waitForTimeout(1800);
    await flush(page);
    expect(sent.some((item) => item.path === "replay"), "nothing was recorded to check paste and drop protection");
    const payload = words(sent);
    expect(!payload.includes("SYNTHETIC-PASTED-68e2") && !payload.includes("SYNTHETIC-FILENAME-93b1.txt"), "pasted text or a file name left the page");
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
    context.on("request", (request) => referrers.push({ path: new URL(request.url()).pathname, referrer: request.headers().referer || "" }));
    const page = await context.newPage();
    await page.goto(`${origin}/knowledge/?q=${TYPED}`, { waitUntil: "load" });
    await page.waitForTimeout(800);
    expect(referrers.length > 0, "no page requests ran to check their referrers");
    const leaks = referrers.filter(({ referrer }) => referrer.includes(TYPED)).map(({ path }) => path);
    expect(!leaks.length, `search text appeared in request referrers for ${leaks.join(", ")}`);
  },
  "visits-are-counted-right": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false }, {}, "/knowledge/policies/privacy/");
    const events = () => sent.filter((s) => s.path === "visit").flatMap((s) => s.body.events);
    const banner = page.locator(".amplify-banner");
    await banner.locator("[data-x]").click();
    await banner.waitFor({ state: "hidden" });
    await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.cssText = "display:block;position:relative;z-index:3;margin:24px;padding:12px;background:#000";
      probe.innerHTML = '<label id="probe-box" style="display:inline-block;padding:20px"><input type="checkbox"> Box</label> <button type="button" id="probe-one">One</button> <button type="button">Two</button>';
      document.querySelector("footer").append(probe);
    });
    // The fixture checks event classification, so page-layer hit testing stays outside its scope
    for (let i = 0; i < 2; i++) { await page.locator("#probe-box").click({ force: true, position: { x: 60, y: 30 } }); await page.waitForTimeout(1100); }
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
