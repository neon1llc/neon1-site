#!/usr/bin/env node

// scripts/promises.cjs - Holds the pages to what the public monitoring page promises; a broken one fails the release.
// The full list is neon1-amplify's tests/promises.test.mjs, which names the checks made here.
// Usage: node scripts/promises.cjs [SITE_DIR]   (needs Playwright and its Chromium)

"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { chromium } = require("playwright");
const { CSP, serve } = require("./static-server.cjs");

const SITE = path.resolve(process.argv[2] || "src/app/public");
const TYPED = "SYNTHETIC-TYPED-41c9";
// The edge's page: a sentence and four links, which shared/not-found.js frames
const NOT_FOUND = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>neon1 · not found</title><link rel="stylesheet" href="/shared/neon1.css"><link rel="stylesheet" href="/shared/not-found.css"></head><body><canvas id="rain"></canvas><canvas id="lens"></canvas><main class="nf glass glass-pane"><h1 class="glitch" data-text="404">404</h1><p>There is nothing at this address.<a href="/">Home</a><a href="/knowledge/">Knowledge Center</a><a href="/1NEON/">1NEON</a><a href="/#contact">Contact</a></main><script type="module" src="/shared/not-found.js"></script></body></html>';
const WRITABLE = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="neon1-amplify" content="/amplify/v1"><title>Saved draft</title><script type="module" src="/js/amplify-consent.js"></script></head><body><main class="kc-sheet fillable"><div contenteditable="true">SYNTHETIC-SAVED-DRAFT-56a1</div></main></body></html>';

const PORTAL = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>SYNTHETIC-PAGE-TITLE-7a22</title><meta name="neon1-amplify" content="/amplify/v1"><script type="module" src="/js/portal-monitoring.js"></script></head><body><main><h1>SYNTHETIC-HEADING-7a23</h1></main></body></html>';

// The address the site is served at, once it is
let origin = "";
// The check names the collector itself, whether or not this build does
const named = (body, { html, req }) => {
  if (!html) return body;
  const bare = String(body).replace(/<meta name="neon1-amplify"[^>]*>/, "");
  return req.url.includes("__untagged") ? bare : bare.replace("<head>", '<head><meta name="neon1-amplify" content="/amplify/v1">');
};

// Every part the collector can switch on
const PARTS = ["typing", "search", "neo", "portal", "rhythm"];

// A page whose collector answers `policy`, with everything it sends kept
async function visit(browser, policy, stored = {}, at = "/", options = {}) {
  const context = await browser.newContext({ reducedMotion: "reduce", ...(options.context || {}) });
  const sent = [];
  const requests = [];
  context.on("request", (request) => requests.push(new URL(request.url()).pathname));
  await context.route("**/*", (route) => route.request().url().startsWith(origin) ? route.continue() : route.abort());
  await context.route("**/amplify/v1/**", (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: { parts: PARTS, ...policy } });
    sent.push({ path: new URL(request.url()).pathname.split("/").pop(), body: request.postDataJSON() });
    return route.fulfill({ json: { stored: true } });
  });
  if (options.block) await context.route(options.block, (route) => route.abort());
  const cookies = [];
  if (options.cookie) cookies.push({ name: "n1_keep", value: options.cookie, domain: "127.0.0.1", path: "/", sameSite: "Lax" });
  if (options.privacyCookie) cookies.push({ name: "neon1_privacy", value: options.privacyCookie, domain: "127.0.0.1", path: "/", sameSite: "Lax" });
  if (cookies.length) await context.addCookies(cookies);
  await context.addInitScript((items) => { for (const [key, value] of Object.entries(items)) if (!sessionStorage.getItem("set")) localStorage.setItem(key, value); sessionStorage.setItem("set", "1"); }, stored);
  if (options.init) await context.addInitScript(options.init);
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

const built = (at) => fs.existsSync(path.join(SITE, at, "index.html"));

// Everything that left, with recordings unpacked
const words = (sent) => sent.map(({ path: to, body }) => to === "replay" ? zlib.gunzipSync(Buffer.from(body.data, "base64")).toString() : JSON.stringify(body)).join("\n");
const flush = async (page) => { await page.evaluate(() => { dispatchEvent(new Event("pagehide")); }); await page.waitForTimeout(600); };

// The footer's preferences panel holds the way in, so the privacy panel is asked for the way its "cookies" link asks
async function openPanel(page) {
  await page.evaluate(() => document.dispatchEvent(new CustomEvent("n1:settings-cookies")));
  await page.locator(".amplify-settings.n1-shown").waitFor();
}

function expect(ok, message) {
  if (!ok) throw new Error(message);
}

const checks = {
  "failed-boot-policy-keeps-monitoring-off": async (browser) => {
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
      // The documents are built from the corpus, so a plain source tree may not hold them
      if (status === 200 && !built(at)) { console.log(`   (no ${at} in this build)`); continue; }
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
    await openPanel(result.page);
    const pages = result.page.locator('[data-part="pages"]');
    await pages.uncheck({ force: true });
    await pages.check({ force: true });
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
    await openPanel(page);
    const box = (part) => page.locator(`[data-part="${part}"]`);
    expect(!(await box("details").isChecked()) && !(await box("recording").isChecked()), "a held part showed as on");
    await box("details").check({ force: true });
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
    const copies = () => sent.filter((item) => item.path === "visit").flatMap((item) => item.body.events ?? []).filter((event) => event.type === "copy").length;
    const copy = async () => { await page.evaluate(() => document.dispatchEvent(new Event("copy"))); await flush(page); };
    await copy();
    expect(sent.some((item) => item.path === "visit"), "the earlier choice stopped visits");
    expect(!sent.some((item) => item.path === "recording") && sent.filter((item) => item.path === "visit").every((item) => item.body.recordings === false), "the session was recorded before a new Allow");
    expect(copies() === 0, "finer detail was sent before a new Allow");
    const visits = () => sent.filter((item) => item.path === "visit").map((item) => item.body);
    expect(visits().every((body) => body.details === false && !body.device?.language && !body.device?.timeZone && !body.device?.referrer && !body.device?.platform && body.device?.width === undefined), "device details were sent before a new Allow");
    await page.locator(".amplify-banner [data-allow]").click();
    await page.waitForTimeout(500);
    await copy();
    expect(copies() > 0, "Allow did not bring the finer detail");
    expect(visits().some((body) => body.details !== false && body.device?.language), "Allow did not bring the device details");
    await context.close();
  },
  "not-found-notice-is-styled-and-manageable": async (browser) => {
    const { page, errors, context } = await visit(browser, { askFirst: true, askRecord: true }, {}, "/__notice-404-check", { waitMs: 800 });
    expect(await page.locator(".amplify-banner").evaluate((node) => getComputedStyle(node).position) === "fixed", "the notice has no styles");
    await openPanel(page);
    expect(await page.locator(".amplify-settings").evaluate((node) => node.open), "the privacy panel did not open");
    expect(!errors.length, `script error: ${errors.join("; ")}`);
    await context.close();
  },
  "not-found-follows-the-site-switch": async (browser) => {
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
  "privacy-panel-opens-and-fits": async (browser) => {
    for (const [width, height, mobile] of [[390, 844, true], [1280, 800, false]]) {
      const result = await visit(browser, { askFirst: false, askRecord: false }, {}, "/", {
        waitMs: 100,
        context: { viewport: { width, height }, ...(mobile && { isMobile: true, hasTouch: true }) },
      });
      await openPanel(result.page);
      const panel = result.page.locator(".amplify-settings");
      const geometry = await panel.evaluate((node) => ({ width: node.getBoundingClientRect().width, right: node.getBoundingClientRect().right, overflow: document.documentElement.scrollWidth > innerWidth }));
      expect(geometry.width <= width && geometry.right <= width && !geometry.overflow, `${width}px panel clipped or overflowed`);
      const parts = await panel.locator("[data-part]").evaluateAll((nodes) => nodes.map((node) => node.dataset.part));
      expect(parts.join(",") === "pages,recording,details,return", `unexpected optional switches: ${parts.join(",")}`);
      const kept = await panel.locator("[data-keep]").evaluateAll((nodes) => nodes.map((node) => node.dataset.keep));
      expect(kept.join(",") === "sessions,preferences", `unexpected essential switches: ${kept.join(",")}`);
      expect(result.errors.length === 0, `script error: ${result.errors.join("; ")}`);
      await result.context.close();
    }
    const deep = await visit(browser, { askFirst: true, askRecord: true }, {}, "/#privacy-settings", { waitMs: 800 });
    expect(await deep.page.locator(".amplify-settings").evaluate((node) => node.open), "#privacy-settings did not open the panel");
    await deep.context.close();
  },
  "return-choice-after-migration-stays-on": async (browser) => {
    const result = await visit(browser, { askFirst: false, askRecord: false }, {
      "neon1.privacy.keep": "sp",
    }, "/", { cookie: "sp", waitMs: 100 });
    const returns = result.page.locator('[data-part="return"]');
    await openPanel(result.page);
    await returns.check({ force: true });
    await result.page.waitForTimeout(100);
    expect(!(await result.page.evaluate(() => (localStorage.getItem("neon1.privacy.skip") || "").split(",").includes("return"))), "return switch did not re-enable");
    await result.page.reload({ waitUntil: "load" });
    await result.page.waitForTimeout(100);
    await openPanel(result.page);
    expect(await result.page.locator('[data-part="return"]').isChecked(), "migration reversed the later choice");
    expect(result.errors.length === 0, `script error: ${result.errors.join("; ")}`);
    await result.context.close();
  },
  "neo-is-left-out": async (browser) => {
    const { page, sent, requests, context } = await visit(browser, { askFirst: false, askRecord: false }, {}, "/", { waitMs: 800 });
    await page.locator(".n1chat-launch").click();
    await page.waitForTimeout(500);
    const clicks = () => sent.filter((item) => item.path === "visit").flatMap((item) => item.body.events ?? []).filter((event) => event.type === "click").length;
    await flush(page);
    const before = clicks();
    await page.locator(".n1chat textarea").click();
    await flush(page);
    expect(clicks() === before, "a press inside Neo's panel was recorded");
    expect(!requests.some((at) => /\/amplify\/v1\/(events|consent)$/.test(at)), "Neo reported an action");
    await context.close();
  },
  "copying-or-sending-in-neo-is-left-out": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false });
    const count = () => sent.filter((s) => s.path === "visit").flatMap((s) => s.body.events ?? []).filter((e) => e.type === "copy" || e.type === "submit").length;
    const act = (inside) => page.evaluate((inside) => {
      const box = document.createElement("div");
      if (inside) box.className = "n1chat";
      box.innerHTML = "<form name='probe'><p>words</p></form>";
      document.body.append(box);
      box.querySelector("p").dispatchEvent(new ClipboardEvent("copy", { bubbles: true }));
      box.querySelector("form").dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
      box.remove();
    }, inside);
    await act(true);
    await flush(page);
    expect(count() === 0, "copying or sending in Neo's panel was recorded");
    await act(false);
    await flush(page);
    expect(count() === 2, `the same elsewhere counted ${count()} of 2`);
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
  // Every kind of field, a page that shows the words back, the pages that follow, and a search in the address
  "typed-text-never-recorded-in-any-field": async (browser) => {
    const kinds = ["textarea", "editable", "email", "password", "search", "shadow", "autofill"];
    for (const kind of kinds) {
      const { page, context, sent } = await visit(browser, { askFirst: false, askRecord: false });
      await page.evaluate((kind) => {
        const echo = document.createElement("p");
        const host = document.createElement("div");
        const field = document.createElement(kind === "textarea" ? "textarea" : kind === "editable" ? "div" : "input");
        field.id = "probe";
        if (kind === "editable") field.contentEditable = "true";
        else if (field.tagName === "INPUT") field.type = ["email", "password", "search"].includes(kind) ? kind : "text";
        if (kind === "shadow") host.attachShadow({ mode: "open" }).append(field);
        else host.append(field);
        document.body.prepend(host, echo);
        host.addEventListener("input", () => { echo.textContent = field.value ?? field.textContent; });
      }, kind);
      await page.waitForTimeout(1800);
      // A password manager or the browser fills a field without any keys
      if (kind === "autofill") await page.locator("#probe").fill(TYPED);
      else await page.locator("#probe").pressSequentially(TYPED);
      await page.waitForTimeout(500);
      await flush(page);
      await page.reload();
      await page.waitForTimeout(1800);
      await flush(page);
      expect(sent.some((s) => s.path === "replay"), `${kind}: nothing was recorded to check`);
      expect(!words(sent).includes(TYPED.slice(0, 8)), `${kind}: typed text left the page`);
      await context.close();
    }
    const searched = await visit(browser, { askFirst: false, askRecord: false }, {}, `/?q=${TYPED}`);
    await flush(searched.page);
    expect(!words(searched.sent).includes(TYPED.slice(0, 8)), "a search in the address left the page");
    expect(searched.sent.some((s) => s.path === "replay"), "a page holding a search was not recorded");
  },
  // Recording goes on after typing: movement on that page, and later pages with their words hidden
  "recording-goes-on-without-words-after-typing": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false });
    await page.evaluate(() => { const field = document.createElement("input"); field.id = "probe"; document.body.prepend(field); });
    await page.locator("#probe").pressSequentially(TYPED);
    await page.waitForTimeout(500);
    const after = sent.length;
    await page.evaluate(() => { const echo = document.createElement("p"); echo.textContent = "SYNTHETIC-ECHO-2b8f"; echo.title = "SYNTHETIC-TITLE-5e1a"; document.body.prepend(echo); });
    await page.mouse.move(100, 100);
    await page.mouse.move(300, 300);
    await page.waitForTimeout(600);
    await flush(page);
    const events = (from) => sent.slice(from).filter((s) => s.path === "replay").flatMap((s) => JSON.parse(zlib.gunzipSync(Buffer.from(s.body.data, "base64")).toString()));
    const later = words(sent.slice(after));
    expect(events(after).some((e) => e.type === 3 && e.data.source === 1), "movement stopped being recorded after typing");
    expect(sent.slice(after).filter((s) => s.path === "replay").some((s) => s.body.typed === true) && !sent.slice(0, after - 1).some((s) => s.body?.typed), "a piece from after typing doesn't say so");
    expect(!later.includes("SYNTHETIC-ECHO") && !later.includes("SYNTHETIC-TITLE"), "what the page showed after typing was recorded");
    const next = sent.length;
    await page.goto(origin + "/#SYNTHETIC-HASH-90cd", { waitUntil: "load" });
    await page.reload();
    await page.waitForTimeout(2500);
    await flush(page);
    // Longer than any class or address, so finding one means the page's own words left
    const lines = await page.evaluate(() => [...document.querySelectorAll("p, li, h2, h3")].map((n) => n.firstChild?.nodeType === 3 ? n.firstChild.textContent.trim() : "").filter((text) => text.split(" ").length > 3));
    const shown = words(sent.slice(next).filter((s) => s.path === "replay"));
    expect(events(next).some((e) => e.type === 2), "the next page was not recorded");
    const kept = lines.filter((line) => shown.includes(line));
    expect(lines.length && !kept.length, "the next page's words were recorded: " + kept.slice(0, 3).join(" | "));
    expect(!shown.includes("SYNTHETIC-HASH") && !/"(aria-label|title|alt|placeholder)":/.test(shown), "a label or address kept words");
  },
  // A search is counted by how many pages matched, and the words stay in the browser
  "searches-are-counted-without-their-words": async (browser) => {
    if (!built("knowledge")) return console.log("   (no Knowledge Center in this build)");
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false }, {}, "/knowledge/");
    await page.locator('input[type="search"]').first().pressSequentially("backup");
    await page.waitForTimeout(2500);
    await flush(page);
    const searches = sent.filter((s) => s.path === "visit").flatMap((s) => s.body.events ?? []).filter((e) => e.type === "search");
    expect(searches.length === 1 && Number.isInteger(searches[0].found), `expected one counted search, saw ${JSON.stringify(searches)}`);
    expect(Object.keys(searches[0]).sort().join() === "at,found,path,type", "a search carried more than its count");
    expect(!words(sent).includes("backup\""), "the searched word left the page");
  },
  // Time in a field, copied text, and a text box's scrolling say less than their exact measure
  "sizes-go-as-steps-and-text-boxes-scroll-unrecorded": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false });
    const events = () => sent.filter((s) => s.path === "visit").flatMap((s) => s.body.events ?? []);
    await page.evaluate(() => {
      const words = document.createElement("p");
      words.id = "copy-probe";
      words.textContent = "x".repeat(73);
      const box = document.createElement("textarea");
      box.id = "scroll-probe";
      box.style.cssText = "display:block;height:40px";
      document.body.prepend(box, words);
    });
    await page.waitForTimeout(500);
    const copy = async (pick) => { await page.evaluate(pick); await page.keyboard.press("Control+c"); };
    await copy(() => getSelection().selectAllChildren(document.querySelector("#copy-probe")));
    await page.locator("#scroll-probe").pressSequentially("one\ntwo\nthree\nfour\nfive\nsix");
    await copy(() => document.querySelector("#scroll-probe").select());
    await page.waitForTimeout(7000);
    await page.evaluate(() => { document.querySelector("#scroll-probe").scrollTop = 7; });
    await page.waitForTimeout(500);
    await page.evaluate(() => document.activeElement.blur());
    await flush(page);
    const copied = events().filter((e) => e.type === "copy").map((e) => e.length);
    expect(copied.length === 2 && copied[0] === 50 && copied[1] === undefined, `copies said ${JSON.stringify(copied)}`);
    const field = events().find((e) => e.type === "field");
    expect(field?.seconds === 5, `a field's time said ${field?.seconds} s`);
    const recorded = sent.filter((s) => s.path === "replay").flatMap((s) => JSON.parse(zlib.gunzipSync(Buffer.from(s.body.data, "base64"))));
    expect(recorded.length, "nothing was recorded");
    expect(!recorded.some((e) => e.type === 3 && e.data.source === 14), "a selection's size was recorded");
    expect(!recorded.some((e) => e.type === 3 && e.data.source === 3 && e.data.y === 7), "a text box's scrolling was recorded");
    for (const [found, said] of [[0, 0], [4, 1], [37, 6]]) {
      await page.evaluate((found) => document.dispatchEvent(new CustomEvent("n1:searched", { detail: { found } })), found);
      await flush(page);
      expect(events().filter((e) => e.type === "search").at(-1)?.found === said, `${found} matches were not said as ${said}`);
    }
  },
  // Typing rhythm: a few steps for each field, with no visit attached, no words, and nothing that grows with their length
  "typing-rhythm-goes-as-steps-with-no-visit": async (browser) => {
    const run = async (words, options = {}, stored = {}) => {
      const { page, sent, context } = await visit(browser, { askFirst: false, askRecord: false }, stored, "/", options);
      await page.evaluate(() => {
        const form = document.createElement("form");
        form.id = "probe";
        form.onsubmit = (event) => event.preventDefault();
        form.innerHTML = '<textarea name="note"></textarea><input name="password" type="password"><input name="code"><input name="q" type="search">';
        document.body.prepend(form);
      });
      for (const name of ["password", "code", "q"]) await page.locator(`#probe [name="${name}"]`).pressSequentially("abc");
      await page.locator('#probe [name="note"]').pressSequentially(words, { delay: 5 });
      await page.waitForTimeout(300);
      const during = sent.filter((s) => s.body.rhythm).length;
      await flush(page);
      const bodies = sent.filter((s) => s.body.rhythm).map((s) => s.body);
      await context.close();
      return { during, bodies };
    };
    const short = await run("SYNTHETIC rhythm words abc");
    const long = await run("another and much longer SYNTHETIC line, twice the size of the first one");
    expect(!short.during && short.bodies.length === 1, `rhythm was sent ${short.during} time(s) while typing and ${short.bodies.length} in all`);
    const [body] = short.bodies;
    expect(Object.keys(body).every((key) => ["rhythm", "consent", "recording"].includes(key)), `rhythm travelled with ${Object.keys(body)}`);
    expect(body.rhythm.length === 1 && body.rhythm[0].field === "note" && body.rhythm[0].form === "probe", `counted ${JSON.stringify(body.rhythm)}`);
    expect(Object.keys(body.rhythm[0]).sort().join() === "field,fixes,form,helped,path,pauses,phone,speed,wait", `a summary held ${Object.keys(body.rhythm[0])}`);
    expect(JSON.stringify(long.bodies) === JSON.stringify(short.bodies), `different words sent different summaries: ${JSON.stringify([short.bodies, long.bodies])}`);
    const signal = await run("SYNTHETIC rhythm words abc", { init: () => Object.defineProperty(navigator, "globalPrivacyControl", { get: () => true }) });
    expect(!signal.bodies.length, "rhythm was counted with Global Privacy Control on");
    const off = await run("SYNTHETIC rhythm words abc", {}, { "neon1.privacy": "off" });
    expect(!off.bodies.length, "rhythm was counted with monitoring off");
  },
  // Neo: that it was used, never what was said
  "neo-is-counted-without-what-was-said": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false });
    await page.evaluate(() => document.dispatchEvent(new CustomEvent("n1:neo", { detail: { step: "asked" } })));
    await flush(page);
    const neo = sent.filter((s) => s.path === "visit").flatMap((s) => s.body.events ?? []).filter((e) => e.type === "neo");
    expect(neo.length === 1 && Object.keys(neo[0]).sort().join() === "at,label,path,type", `Neo's event carried ${JSON.stringify(neo)}`);
  },
  // Inside 1NEON only the shape of a screen leaves: no words, names, images, or record IDs
  "1neon-sends-only-shapes": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false }, {}, "/1NEON/o/SYNTHETIC-ORG-7a11/projects/SYNTHETIC-KEY-7a12");
    await page.evaluate(() => {
      const made = document.createElement("div");
      made.innerHTML = '<a href="/1NEON/o/SYNTHETIC-HREF-7a13" id="SYNTHETIC-ID-7a14" title="SYNTHETIC-TITLE-7a15" data-client="SYNTHETIC-DATA-7a16">SYNTHETIC-CLIENT-7a17</a><img src="/SYNTHETIC-FILE-7a18.png" alt="SYNTHETIC-ALT-7a19"><form name="SYNTHETIC-FORM-7a20"><button>SYNTHETIC-BUTTON-7a21</button></form>';
      document.body.prepend(made);
      // What a mask can miss: a list of attributes, a component's own tree, and what changes later
      const more = document.createElement("section");
      more.innerHTML = '<time datetime="SYNTHETIC-TIME-7a31" aria-controls="SYNTHETIC-CONTROLS-7a32">x</time><textarea>SYNTHETIC-AREA-7a33</textarea><div class="kept-class" style="width: 41%; --who: SYNTHETIC-VAR-7a34"></div><n1-made></n1-made>';
      const root = more.querySelector("n1-made").attachShadow({ mode: "open" });
      root.innerHTML = "<p>SYNTHETIC-SHADOW-7a35</p>";
      document.body.append(more);
      setTimeout(() => {
        root.append(Object.assign(document.createElement("p"), { textContent: "SYNTHETIC-LATER-7a36" }));
        root.querySelector("p").firstChild.data = "SYNTHETIC-CHANGED-7a37";
        more.append(Object.assign(document.createElement("p"), { textContent: "SYNTHETIC-ADDED-7a38", title: "SYNTHETIC-ADDED-7a39" }));
        more.querySelector(".kept-class").style.setProperty("view-transition-name", "SYNTHETIC-NAME-7a40");
      }, 600);
      made.addEventListener("submit", (e) => e.preventDefault());
      made.addEventListener("click", (e) => e.preventDefault());
    });
    await page.locator("a", { hasText: "SYNTHETIC-CLIENT" }).click();
    await page.locator("button", { hasText: "SYNTHETIC-BUTTON" }).click();
    await page.evaluate(() => history.pushState({}, "", "/1NEON/o/SYNTHETIC-ORG-7a11/people"));
    await page.waitForTimeout(2000);
    await flush(page);
    const all = words(sent);
    expect(sent.some((s) => s.path === "replay"), "nothing was recorded to check");
    expect(all.includes('"class":"kept-class"') && all.includes("width: 41%") && all.includes("****"), "the recording lost the shape too");
    expect(all.includes("/1NEON/o/:id/projects/:id") && all.includes("/1NEON/o/:id/people"), "the screens weren't named by their shape");
    expect(!all.includes("SYNTHETIC-"), "something of the client's left the page: " + (all.match(/.{0,80}SYNTHETIC-.{0,40}/) || [""])[0]);
    expect(await page.locator(".amplify-settings").count() === 0 || !(await page.locator(".amplify-settings[open]").count()), "the public settings panel opened in 1NEON");
  },
  // Leaving 1NEON for a public page, its address stays behind, and its sample project isn't watched
  "1neon-addresses-stay-behind": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false }, {}, "/1NEON/o/SYNTHETIC-ORG-7b11/people");
    await page.evaluate(() => { const link = Object.assign(document.createElement("a"), { href: "/", textContent: "x", id: "out", referrerPolicy: "unsafe-url" }); document.body.prepend(link); });
    await page.locator("#out").click();
    await page.waitForTimeout(1500);
    expect((await page.evaluate(() => document.referrer)).includes("SYNTHETIC"), "the browser sent no referrer to check");
    await page.evaluate(() => { const link = Object.assign(document.createElement("a"), { href: "/1NEON/o/SYNTHETIC-ORG-7b12", textContent: "x", id: "in" }); link.onclick = (e) => e.preventDefault(); document.body.prepend(link); });
    await page.evaluate(() => document.getElementById("in").click());
    await flush(page);
    expect(sent.some((s) => s.path === "visit" && s.body.events.some((e) => e.type === "click" && e.path === "/" && e.href === "/1NEON")), "the press wasn't counted");
    await page.evaluate(() => { const link = document.getElementById("in"); link.href = "/bright/tutor/SYNTHETIC-LEARNER-7b13"; link.click(); });
    await flush(page);
    expect(sent.some((s) => s.path === "visit" && s.body.events.some((e) => e.href === "/bright/")) && sent.some((s) => s.body.device?.referrer === origin + "/"), "the shorter address wasn't sent");
    expect(!words(sent.filter((s) => s.path === "visit")).includes("SYNTHETIC-"), "an address inside 1NEON or bright left with a public page");
    const asked = [], lost = await (await browser.newContext()).newPage();
    lost.on("request", (request) => asked.push(new URL(request.url()).pathname));
    await lost.goto(origin + "/bright/tutoring/SYNTHETIC-LEARNER-7b14/", { waitUntil: "load" });
    await lost.waitForTimeout(2500);
    await lost.mouse.click(30, 30);
    await lost.waitForTimeout(500);
    expect(asked.includes("/js/amplify-consent.js") && !asked.some((path) => path.startsWith("/amplify/")), "a missing page under bright was watched");
    await lost.context().close();
    for (const saved of [{}, { "neon1.privacy.skip": "pages" }]) {
      const made = await visit(browser, { askFirst: false, askRecord: false }, saved, "/1NEON/o/a/people");
      await made.page.evaluate(() => history.pushState({}, "", "/1NEON/example"));
      await made.page.waitForTimeout(700);
      const before = made.sent.length;
      await made.page.mouse.click(30, 30);
      await made.page.mouse.move(200, 200);
      await flush(made.page);
      await made.page.waitForTimeout(600);
      expect(made.sent.length === before, "the sample project was watched");
    }
  },
  // Without the Navigation API the sample project is noticed up to half a second late; nothing of it may leave meanwhile
  "1neon-sample-project-sends-nothing-before-it-is-noticed": async (browser) => {
    const init = () => Object.defineProperty(window, "navigation", { value: undefined, configurable: true });
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false }, {}, "/1NEON/o/a/people", { init });
    await page.evaluate(async () => {
      history.pushState({}, "", "/1NEON/example");
      const made = document.createElement("div");
      made.innerHTML = '<p class="sample-mark">x</p>'.repeat(800);
      document.body.append(made);
      made.firstChild.click();
      await new Promise((done) => setTimeout(done, 20));
      dispatchEvent(new Event("pagehide"));
    });
    await page.waitForTimeout(1200);
    const all = words(sent);
    expect(sent.some((s) => s.path === "replay"), "nothing was recorded to check");
    expect(!all.includes("sample-mark") && !all.includes("/1NEON/example"), "the sample project left the page before it was noticed");
  },
  // A page someone typed on is never drawn again, whatever starts its recording anew; another screen of 1NEON is, without a word
  "a-page-typed-on-is-not-drawn-again": async (browser) => {
    const drawn = (sent) => sent.filter((s) => s.path === "replay").flatMap((s) => JSON.parse(zlib.gunzipSync(Buffer.from(s.body.data, "base64")).toString())).filter((e) => e.type === 2).length;
    for (const [at, next] of [["/", 0], ["/1NEON/o/a/people", 1]]) {
      const { page, sent } = await visit(browser, { askFirst: false, askRecord: false }, {}, at);
      await page.evaluate(() => { const field = document.createElement("input"); field.id = "probe"; document.body.prepend(field); });
      await page.locator("#probe").pressSequentially("a");
      await page.waitForTimeout(500);
      const from = sent.length;
      await page.evaluate(() => dispatchEvent(new StorageEvent("storage", { key: "neon1.privacy.ok" })));
      await page.mouse.move(100, 100);
      await page.waitForTimeout(1000);
      await flush(page);
      expect(!drawn(sent.slice(from)), "the page was drawn again after typing");
      await page.evaluate(() => history.pushState({}, "", location.pathname.replace("people", "projects") + "x"));
      await page.waitForTimeout(1800);
      await flush(page);
      expect(drawn(sent.slice(from)) === next, "the next screen was drawn " + drawn(sent.slice(from)) + " times");
    }
  },
  // Each newer part can be switched off without a deploy, and an answer that names none leaves them all off
  "a-part-switched-off-collects-nothing": async (browser) => {
    for (const parts of [[], undefined]) {
      const typed = await visit(browser, { askFirst: false, askRecord: false, parts });
      await typed.page.evaluate(() => { const field = document.createElement("input"); field.id = "probe"; document.body.prepend(field); for (const [name, detail] of [["n1:neo", { step: "asked" }], ["n1:searched", { found: 2 }]]) document.dispatchEvent(new CustomEvent(name, { detail })); });
      await typed.page.locator("#probe").pressSequentially("a");
      await typed.page.waitForTimeout(500);
      const before = typed.sent.filter((s) => s.path === "replay").length;
      expect(before > 0, "nothing was recorded before the typing");
      await typed.page.mouse.move(300, 300);
      await flush(typed.page);
      await typed.page.reload();
      await typed.page.waitForTimeout(1500);
      await flush(typed.page);
      expect(typed.sent.filter((s) => s.path === "replay").length === before, "a recording went on after typing");
      expect(!typed.sent.some((s) => s.path === "visit" && s.body.events.some((e) => ["neo", "search"].includes(e.type))), "a search or Neo was counted");
      await typed.context.close();
      const portal = await visit(browser, { askFirst: false, askRecord: false, parts }, {}, "/1NEON/o/a/people");
      await portal.page.mouse.click(20, 20);
      await flush(portal.page);
      expect(!portal.sent.some((s) => s.path === "visit" || s.path === "replay"), "1NEON was monitored with its part off");
      expect(await portal.page.locator(".amplify-banner").isVisible(), "1NEON hid an unanswered notice with its part off");
      await portal.context.close();
    }
  },
  "1neon-is-left-alone-where-a-yes-is-asked": async (browser) => {
    for (const policy of [{ askFirst: true, askRecord: true }, { askFirst: false, askRecord: true }]) {
      const { page, sent, context } = await visit(browser, policy, { "neon1.privacy": "on", "neon1.privacy.ok": "1" }, "/1NEON/o/a/people");
      await page.mouse.click(20, 20);
      await flush(page);
      expect(!sent.some((s) => s.path === "visit" || s.path === "replay"), "1NEON was monitored where a yes is asked for");
      expect(await page.locator(".amplify-banner").isVisible(), "1NEON hid an unanswered notice where a yes is asked for");
      await page.click(".amplify-banner [data-x]");
      await page.reload();
      await page.waitForTimeout(1500);
      expect(!(await page.locator(".amplify-banner").isVisible()), "1NEON showed a closed notice again");
      await context.close();
    }
  },
  // A leaving page is gone before anything asynchronous finishes, so its last chunk must be asked for at once
  "the-end-of-a-recording-is-sent-on-leaving": async (browser) => {
    const { page } = await visit(browser, { askFirst: false, askRecord: false });
    await page.evaluate(() => { const mark = document.createElement("p"); mark.textContent = "SYNTHETIC-LAST-WORDS-7d20"; document.body.prepend(mark); });
    await page.waitForTimeout(100);
    const last = await page.evaluate(() => {
      const asked = [], real = window.fetch;
      window.fetch = (url, init) => { asked.push({ url: String(url), init }); return real(url, init); };
      dispatchEvent(new Event("pagehide"));
      window.fetch = real;
      return asked.filter((each) => each.url.endsWith("replay")).map((each) => ({ keepalive: each.init.keepalive, data: JSON.parse(each.init.body).data }));
    });
    expect(last.length === 1 && last[0].keepalive, "leaving did not send the last chunk at once");
    expect(zlib.gunzipSync(Buffer.from(last[0].data, "base64")).toString().includes("SYNTHETIC-LAST-WORDS-7d20"), "what happened just before leaving was lost");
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
  "turning-off-the-connection-ends-the-visit": async (browser) => {
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false, verify: true, name: "Synthetic browser" }, { "neon1.device": "synthetic-mark" });
    const visits = (from = 0) => sent.slice(from).filter((s) => s.path === "visit").map((s) => s.body);
    const connected = visits()[0]?.sid;
    expect(connected, "the connected visit was not counted");
    await openPanel(page);
    await page.locator(".amplify-device button", { hasText: "turn off" }).click();
    await page.locator('.amplify-device input[type="email"]').waitFor();
    const off = sent.findIndex((s) => s.path === "device");
    expect(off > 0, "turning off never reached the server");
    await page.mouse.click(5, 5);
    await page.waitForTimeout(1500);
    await flush(page);
    const after = visits(off + 1);
    expect(after.length > 0, "no new visit began");
    expect(after.every((body) => body.sid !== connected), "the connected visit went on after the browser was disconnected");
    expect(!sent.slice(off + 1).some((s) => s.path === "replay" && s.body.sid === connected), "the connected visit's recording went on");
  },
  // The delivery network logs the page a request came from, so a search must not travel in it
  "searches-stay-out-of-logs": async (browser) => {
    if (!fs.existsSync(path.join(SITE, "knowledge", "index.html"))) return console.log("   (no Knowledge Center in this build)");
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
    const { page, sent } = await visit(browser, { askFirst: false, askRecord: false }, {}, built("/knowledge/policies/privacy/") ? "/knowledge/policies/privacy/" : "/");
    const events = () => sent.filter((s) => s.path === "visit").flatMap((s) => s.body.events ?? []);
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
  const site = await serve(SITE, { headers: { "content-security-policy": CSP }, missing: NOT_FOUND, edit: named,
    answer: (at) => at === "/__writable-check__" && { body: WRITABLE } || at.startsWith("/1NEON/o/") && { body: PORTAL } });
  origin = site.base;
  const browser = await chromium.launch();
  let failed = 0;
  const asked = process.argv.slice(3);   // names of checks, for a quick run of a few
  for (const [name, run] of Object.entries(checks).filter(([name]) => !asked.length || asked.includes(name))) {
    try { await run(browser); console.log(`ok ${name}`); } catch (error) { failed++; console.error(`FAIL ${name}: ${error.message}`); }
    await Promise.all(browser.contexts().map((context) => context.close()));
  }
  await browser.close();
  site.server.close();
  process.exit(failed ? 1 : 0);
})();
