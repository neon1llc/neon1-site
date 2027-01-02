// scripts/behavior/harness.cjs - The server, the browser, and the helpers every check uses.

"use strict";
const fs = require("fs");
const path = require("path");
const { CSP, serve } = require("../static-server.cjs");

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


// Every address the server was asked for, to search for synthetic text
const requests = [];

// An address and the function that changes its body, or answers null for a 404; each check sets its own
const overrides = new Map();

// What changes during a run: the open browser, the address served, and whether pages name the collector
const run = { browser: null, origin: "", consentEnabled: false };

// Serves the site with the production policy's shape and each check's own changes, and notes its address
async function start() {
  const site = await serve(SITE, {
    headers: { "content-security-policy": CSP, "cache-control": "no-store" },
    answer: (at, req) => {
      requests.push(req.url);
      // The privacy panel's switches wait for the policy, here one where nothing is asked first
      return run.consentEnabled && at === "/amplify/v1/visit" ? { type: "application/json", body: "{}" } : null;
    },
    edit: async (body, { path: at, html }) => {
      const hook = overrides.get(at), changed = hook ? await hook(body) : body;
      if (changed === null || !html) return changed;
      // Only a dev build names the collector, whose notice would lie over these checks. So it is taken out of every page, and put into any page for the checks about it
      return String(changed).replace('<meta name="neon1-amplify" content="/amplify/v1" />', "").replace("<head>", run.consentEnabled ? '<head><meta name="neon1-amplify" content="/amplify/v1" />' : "<head>");
    },
  });
  run.origin = site.base;
  return site.server;
}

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

// In the page: each mark of punctuation, under root, that starts a line apart from what it follows
const orphans = (root) => {
  const out = [], walk = document.createTreeWalker(document.querySelector(root), NodeFilter.SHOW_TEXT), r = document.createRange();
  const box = (node, i) => { r.setStart(node, i); r.setEnd(node, i + 1); return [...r.getClientRects()].find((b) => b.width > 0); };
  let before = null;
  for (let node; (node = walk.nextNode());) {
    const t = node.textContent;
    if (node.parentElement.closest("svg, [aria-hidden=true], .kc-sr, .sr") || !node.parentElement.getClientRects().length) continue;
    for (let i = 0; i < t.length; i++) {
      if (/\s/.test(t[i])) { before = null; continue; }
      const now = box(node, i);
      // Only a mark that ends a word: one inside an address or a file name may break with it
      const next = t[i + 1] ?? walk.currentNode.nextSibling?.textContent?.[0] ?? " ";
      // A long name in code wraps where it must
      if (now && before && !before.code && /[,.;:!?)]/.test(t[i]) && /[\s,.;:!?)]/.test(next) && now.top > before.bottom - 2) out.push(node.parentElement.closest("p, li, td, div")?.textContent.trim().slice(0, 80));
      // The marks right after a name in code go with it
      if (now) before = { top: now.top, bottom: now.bottom, code: !!node.parentElement.closest("code") || (!!before?.code && /[,.;:!?)]/.test(t[i])) };
    }
  }
  return out;
};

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
  await page.waitForFunction(fn, arg, { timeout: Math.max(1, end - Date.now()), polling: "raf" });
};

// Waits for finite browser animations to finish and the visible page geometry to stop changing
const settled = async (page, timeout = 5000) => {
  const end = Date.now() + timeout;
  let previous = "", still = 0;
  while (Date.now() < end) {
    const state = await page.evaluate(() => ({
      moving: document.getAnimations().some((a) => a.playState === "running" && Number.isFinite(a.effect?.getComputedTiming().endTime)),
      boxes: [...document.querySelectorAll("body *")].filter((e) => e.getClientRects().length).map((e) => {
        const r = e.getBoundingClientRect(), c = getComputedStyle(e);
        return [r.left, r.top, r.width, r.height, c.opacity, c.transform];
      }),
      scroll: [scrollX, scrollY, document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    }));
    const now = JSON.stringify(state);
    still = !state.moving && now === previous ? still + 1 : 0;
    if (still >= 2) return;
    previous = now;
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
  }
  throw new Error("timed out waiting for the page to settle");
};

// Chromium reports a cross-document page transition that a quick Back cuts short as an uncaught error; it is the browser's, not the page's
const realErrors = (errors) => errors.filter((e) => !/ViewTransition/.test(e));

const spot = (page) => page.evaluate(() => ({ url: location.pathname + location.hash, y: Math.round(scrollY) }));

const PHONE = { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout, polling: 100 }).then(() => true, () => false);

module.exports = { MATRIX_STYLE, ONLY, PHONE, SHARD, SITE, check, checks, chromium, expect, hasPage, leaks, open, orphans, overrides, pickTool, polled, realErrors, run, seen, settled, spot, start, until, violations };
