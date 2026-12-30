// scripts/behavior/harness.cjs - The server, the browser, and the helpers every check uses.

"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

let chromium;
// ENGINE=webkit runs the checks in Safari's engine instead
try { chromium = require("playwright")[process.env.ENGINE || "chromium"]; } catch {
  console.error("behavior: Playwright is not installed (npm i -g playwright, then npx playwright install chromium)");
  process.exit(2);
}

const SITE = path.resolve(process.argv[2] || "src/app/public");

const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;

// In the page: a point where the card is the one on top (a wheel's cards overlap), searched from its middle outward
const seen = (q) => { const c = document.querySelector(q), r = c.getBoundingClientRect(), x = r.left + 40; for (let d = 0; d < r.height / 2; d += 4) for (const y of [r.top + r.height / 2 + d, r.top + r.height / 2 - d]) if (document.elementFromPoint(x, y)?.closest(".svc") === c) return { x, y }; return { x, y: r.top + r.height / 2 }; };

// SHARD="k/n" runs every nth check starting at k (0-based), so CI can split the run across jobs; each shard
// still holds the whole-run guarantees below for the checks it ran
const SHARD = /^(\d+)\/(\d+)$/.exec(process.env.SHARD || "");

// Server: SITE_DIR on loopback, with the production policy's shape and per-test overrides
// Production (neon1-aws-core) allows scripts, styles, fonts, and connections from the site
// itself and images from the site or data: URLs; inline scripts, styles, and handlers are blocked
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".webp": "image/webp",
  ".png": "image/png", ".glb": "model/gltf-binary", ".m4a": "audio/mp4", ".txt": "text/plain", ".xml": "application/xml" };

// Every address the server was asked for, to search for synthetic text
const requests = [];

// An address and the function that changes its body, or answers null for a 404; each check sets its own
const overrides = new Map();

// What changes during a run: the open browser, the address served, and whether pages name the collector
const run = { browser: null, origin: "", consentEnabled: false };

const server = http.createServer(async (req, res) => {
  requests.push(req.url);
  const pathname = decodeURIComponent(new URL(req.url, "http://local").pathname);
  // The privacy panel's switches wait for the policy, here one where nothing is asked first
  if (run.consentEnabled && pathname === "/amplify/v1/visit") { res.setHeader("Content-Type", "application/json"); res.end("{}"); return; }
  // A folder URL answers with its index.html, as the CDN does
  const file = path.join(SITE, pathname === "/" ? "index.html" : pathname.endsWith("/") ? pathname + "index.html" : pathname);
  if (!file.startsWith(SITE + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.statusCode = 404; res.end(); return; }
  let body = fs.readFileSync(file);
  const hook = overrides.get(pathname);
  if (hook) body = await hook(body);
  if (body === null) { res.statusCode = 404; res.end(); return; }
  // Only a dev build names the collector, whose notice would lie over these checks. So it is taken out of every page, and put into any page for the checks about it
  if (path.extname(file) === ".html") body = String(body).replace('<meta name="neon1-amplify" content="/amplify/v1" />', "").replace("<head>", run.consentEnabled ? '<head><meta name="neon1-amplify" content="/amplify/v1" />' : "<head>");
  res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
});

// Runner: each check is a named async function; failures are collected, not thrown past the run
const checks = [];
const check = (tag, name, fn) => checks.push({ tag, name, fn });

function expect(ok, message, detail) {
  if (!ok) throw new Error(message + (detail === undefined ? "" : ` (${JSON.stringify(detail)})`));
}

// Requests that left the loopback origin, and what the policy blocked
const leaks = [], violations = [];

// Whether this build has the page: a site without the Knowledge Center's content skips its checks
const hasPage = (folder) => fs.existsSync(path.join(SITE, folder, "index.html"));

// Picks from one of the document toolbar's menus (js/tool-menu.js)
async function pickTool(page, menu, name) {
  await page.locator(`.kc-tool[title="${menu}"]`).click();
  await page.locator(".kc-menu-item", { hasText: new RegExp(`^${name}$`) }).click();
}

// A fresh context per check: loopback only, CSP violations and page errors recorded
async function open(options = {}, url = "/") {
  const { init, initArg, until = "domcontentloaded", ...contextOptions } = options;
  const context = await run.browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", ...contextOptions });
  await context.route("**/*", (r) => {
    if (r.request().url().startsWith(run.origin)) return r.continue();
    leaks.push(r.request().url());
    return r.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) violations.push(m.text()); });
  if (init) await page.addInitScript(init, initArg);
  await page.goto(run.origin + url, { waitUntil: until });
  return { page, context, errors };
}

// The white rabbit lives in Matrix, which a visitor picks on purpose (Sentinel is the default and has no rain), so its checks choose it first
const MATRIX_STYLE = () => { try { localStorage.setItem("neon1.style", "matrix"); } catch {} };

// Polls a page predicate through evaluate: waitForFunction builds its predicate with eval, which the page's CSP refuses once the home page's motion is on
const polled = async (page, fn, arg, timeout = 5000) => {
  const end = Date.now() + timeout;
  while (!(await page.evaluate(fn, arg))) { if (Date.now() > end) throw new Error("timed out waiting for the page"); await page.waitForTimeout(50); }
};

// Chromium reports a cross-document page transition that a quick Back cuts short as an uncaught error; it is the browser's, not the page's
const realErrors = (errors) => errors.filter((e) => !/ViewTransition/.test(e));

const spot = (page) => page.evaluate(() => ({ url: location.pathname + location.hash, y: Math.round(scrollY) }));

const PHONE = { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout, polling: 100 }).then(() => true, () => false);

module.exports = { MATRIX_STYLE, ONLY, PHONE, SHARD, SITE, check, checks, chromium, expect, hasPage, leaks, open, overrides, pickTool, polled, realErrors, run, seen, server, spot, until, violations };
