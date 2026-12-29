#!/usr/bin/env node

// scripts/behavior.cjs - Browser checks for the home page's interactive contracts: the contact form sends
// only what it should, a case study owns the screen while open, case links land on their exact card, and the
// white rabbit can be entered, understood, and left from the keyboard without leaving work behind.
// Usage: node scripts/behavior.cjs [SITE_DIR]   (make behavior; needs Playwright and its Chromium)
//
// Everything runs against a loopback copy of SITE_DIR served with a CSP like production's; any request
// that leaves the loopback origin is aborted and fails the run. Text typed into fields is synthetic.
// Output lines are tagged [browser] for DOM and keyboard behavior and [gpu] for checks that drive the
// WebGL scene (headless Chromium renders it in software, so these are slow and prove lifecycle, not speed).

"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

let chromium;
try { ({ chromium } = require("playwright")); } catch {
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

// ---- Server: SITE_DIR on loopback, with the production policy's shape and per-test overrides ----
// Production (neon1-aws-core) allows scripts, styles, fonts, and connections from the site
// itself and images from the site or data: URLs; inline scripts, styles, and handlers are blocked
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".webp": "image/webp",
  ".png": "image/png", ".glb": "model/gltf-binary", ".m4a": "audio/mp4", ".txt": "text/plain", ".xml": "application/xml" };
const requests = [];       // every URL the server saw, to search for synthetic text
const overrides = new Map(); // path -> async (body) => body | null (null answers 404), set per test
let consentEnabled = false;

const server = http.createServer(async (req, res) => {
  requests.push(req.url);
  const pathname = decodeURIComponent(new URL(req.url, "http://local").pathname);
  // The privacy panel's switches wait for the policy, here one where nothing is asked first
  if (consentEnabled && pathname === "/amplify/v1/visit") { res.setHeader("Content-Type", "application/json"); res.end("{}"); return; }
  // A folder URL answers with its index.html, as the CDN does
  const file = path.join(SITE, pathname === "/" ? "index.html" : pathname.endsWith("/") ? pathname + "index.html" : pathname);
  if (!file.startsWith(SITE + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.statusCode = 404; res.end(); return; }
  let body = fs.readFileSync(file);
  const hook = overrides.get(pathname);
  if (hook) body = await hook(body);
  if (body === null) { res.statusCode = 404; res.end(); return; }
  // Only a dev build names the collector, whose notice would lie over these checks. So it is taken out of every page, and put into any page for the checks about it
  if (path.extname(file) === ".html") body = String(body).replace('<meta name="neon1-amplify" content="/amplify/v1" />', "").replace("<head>", consentEnabled ? '<head><meta name="neon1-amplify" content="/amplify/v1" />' : "<head>");
  res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
});

// ---- Runner: each check is a named async function; failures are collected, not thrown past the run ----
const checks = [];
const check = (tag, name, fn) => checks.push({ tag, name, fn });
function expect(ok, message, detail) {
  if (!ok) throw new Error(message + (detail === undefined ? "" : ` (${JSON.stringify(detail)})`));
}

let browser, origin;
const leaks = [], violations = [];

// A fresh context per check: loopback only, CSP violations and page errors recorded
// Picks from one of the document toolbar's menus (js/tool-menu.js)
async function pickTool(page, menu, name) {
  await page.locator(`.kc-tool[title="${menu}"]`).click();
  await page.locator(".kc-menu-item", { hasText: new RegExp(`^${name}$`) }).click();
}
async function open(options = {}, url = "/") {
  const { init, initArg, until = "domcontentloaded", ...contextOptions } = options;
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", ...contextOptions });
  await context.route("**/*", (r) => {
    if (r.request().url().startsWith(origin)) return r.continue();
    leaks.push(r.request().url());
    return r.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) violations.push(m.text()); });
  if (init) await page.addInitScript(init, initArg);
  await page.goto(origin + url, { waitUntil: until });
  return { page, context, errors };
}

check("browser", "the shipped privacy module imports, migrates, and reconciles essential choices", async () => {
  consentEnabled = true;
  try {
    const legacy = await open({ init: () => {
      localStorage.setItem("neon1.privacy", "off");
      localStorage.setItem("neon1.privacy.keep", "sp.100");
      localStorage.setItem("neon1.privacy.skip", "return");
      localStorage.setItem("neon1.visitor", "legacy-return-id");
      localStorage.setItem("neon1.visitor.at", String(Date.now()));
      document.cookie = "n1_keep=on.200; Path=/; SameSite=Lax";
    } });
    try {
      // The module loads after the page does; on a busy machine that is later than any short fixed wait
      await polled(legacy.page, () => localStorage.getItem("neon1.privacy.return-migrated.v1") === "1").catch(() => {});
      const got = await legacy.page.evaluate(() => ({
        keep: localStorage.getItem("neon1.privacy.keep"),
        migration: localStorage.getItem("neon1.privacy.return-migrated.v1"),
        visitor: localStorage.getItem("neon1.visitor"),
        skip: localStorage.getItem("neon1.privacy.skip"),
        cookie: document.cookie,
      }));
      expect(!legacy.errors.length, "the shipped consent module raised a page error", legacy.errors);
      expect(got.keep === "on.200", "the newer cross-host essential choice did not win", got);
      expect(got.migration === "1" && got.visitor === null && got.skip.includes("return"), "the old return choice was not migrated", got);
      expect(!got.cookie.includes("neon1_privacy_return_migrated"), "the origin-scoped migration marker was written as a cookie", got.cookie);
    } finally { await legacy.context.close(); }

    const independent = await open({ init: () => {
      localStorage.setItem("neon1.privacy", "on");
      localStorage.setItem("neon1.privacy.keep", "sp.300");
      localStorage.setItem("neon1.privacy.skip", "");
      localStorage.setItem("neon1.privacy.return-migrated.v1", "1");
      localStorage.setItem("neon1.visitor", "current-return-id");
      document.cookie = "n1_keep=sp.300; Path=/; SameSite=Lax";
    } });
    try {
      await independent.page.evaluate(() => document.dispatchEvent(new CustomEvent("n1:settings-cookies")));
      await independent.page.locator("dialog[open] #ap-return").waitFor();
      const returns = independent.page.locator("#ap-return");
      expect(await returns.isEnabled(), "the returns switch was locked by essential choices");
      await returns.uncheck();
      const got = await independent.page.evaluate(() => ({ skip: localStorage.getItem("neon1.privacy.skip"), visitor: localStorage.getItem("neon1.visitor") }));
      expect(got.skip.includes("return") && got.visitor === null, "turning off returns did not save the independent choice", got);
      expect(!independent.errors.length, "the shipped consent module raised a page error", independent.errors);
    } finally { await independent.context.close(); }
  } finally { consentEnabled = false; }
});

// Rabbit's animation-frame callbacks by name, so a check can see whether the scene loop still runs
// The white rabbit lives in Matrix, which a visitor picks on purpose (Sentinel is the default and has no rain), so its checks choose it first
const MATRIX_STYLE = () => { try { localStorage.setItem("neon1.style", "matrix"); } catch {} };
// Init scripts are serialized into the page, so this one repeats the style line instead of calling MATRIX_STYLE
const COUNT_FRAMES = () => {
  try { localStorage.setItem("neon1.style", "matrix"); } catch {}
  const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
  const pending = (window.__frames = new Map());
  window.requestAnimationFrame = (cb) => { const id = raf((t) => { pending.delete(id); cb(t); }); pending.set(id, cb.name); return id; };
  window.cancelAnimationFrame = (id) => { pending.delete(id); caf(id); };
};
// Polls a page predicate through evaluate: waitForFunction builds its predicate with eval, which the page's CSP refuses once the home page's motion is on
const polled = async (page, fn, arg, timeout = 5000) => {
  const end = Date.now() + timeout;
  while (!(await page.evaluate(fn, arg))) { if (Date.now() > end) throw new Error("timed out waiting for the page"); await page.waitForTimeout(50); }
};
const sceneFrames = (page) => page.evaluate(() => [...window.__frames.values()].filter((n) => n === "frame").length);


// ---- SITE-01: the contact form ----
// Synthetic text only; the API is answered by the test, so nothing leaves the loopback origin
const MARK = "SYNTHETIC-CONTACT-7f3a";
const fillForm = async (page, email = "dana@example.com") => {
  if (!(await page.locator("#cfold").evaluate((d) => d.open))) await page.locator("#cfold > summary").click();
  await page.locator('label.pick:has(input[value="workflows"])').click();
  await page.locator('label.pick:has(input[value="security"])').click();
  await page.locator("[name=other]").fill("Printer setup");
  await page.locator("[name=today]").type(MARK);
  await page.locator("[name=name]").fill("Dana Kim");
  await page.locator("[name=email]").fill(email);
};

check("browser", "contact: without script, the form stays hidden and the email link remains", async () => {
  const { page, context } = await open({ javaScriptEnabled: false });
  try {
    expect(!(await page.locator("#cform").isVisible()), "the form shows without its script");
    expect(await page.locator('#contact a[href="mailto:hello@neon1.tech"]').count() && await page.locator('#contact a[href^="tel:"]').count() && (await page.locator('#contact a[href*="calendly.com"]').count()), "a way row is missing");
  } finally { await context.close(); }
});

// The services line and the contact section's "outline a project" name the 1NEON account from the first paint (sign-up is normally open),
// so nothing changes once the sign-up route answers; only an answer that says closed takes them out, and a failed answer leaves them
check("browser", "services: the 1NEON account invitation is in the page from the start, and leaves only when sign-up is closed", async () => {
  const { page, context } = await open({ javaScriptEnabled: false });
  try {
    expect((await page.locator("#services .lead.intro").textContent()).replace(/\s+/g, " ").trim() === "Start with a 1NEON account or a first call.", "the services line is not whole without scripts", await page.locator("#services .lead.intro").textContent());
  } finally { await context.close(); }
  for (const [answer, shown] of [['{"open":false}', false], ['{"open":true}', true], [null, true]]) {
    const { page: p, context: c } = await open();
    try {
      await p.route("**/1NEON/api/auth/signup", (r) => (answer ? r.fulfill({ status: 200, contentType: "application/json", body: answer }) : r.fulfill({ status: 500 })));
      await p.reload({ waitUntil: "load" });
      await p.waitForTimeout(300);
      const seen = await p.evaluate(() => [...document.querySelectorAll("[data-signup]")].map((e) => !e.hidden));
      expect(seen.length === 2 && seen.every((v) => v === shown), `the invitations are ${shown ? "hidden" : "shown"} when sign-up answers ${answer || "an error"}`, seen);
    } finally { await c.close(); }
  }
});

// A bundled build (make bundle, as CI and dev-push build it): each page has css/first.css and one joined stylesheet, its deferred scripts run without errors, and
// every plain script in the body is asked for in the head, ahead of the stylesheet, so the page is not drawn once without it
check("browser", "bundle: first.css and one joined stylesheet a page, body scripts fetched from the head, no script errors", async () => {
  if (!fs.existsSync(path.join(SITE, "b"))) return; // an unbundled working copy
  for (const url of ["/", "/knowledge/", "/knowledge/templates/proposal/", "/blog/", "/report-bug/"]) {
    const { page, context, errors } = await open({}, url);
    try {
      await page.waitForLoadState("load");
      const m = await page.evaluate(() => ({
        sheets: [...document.querySelectorAll('head link[rel="stylesheet"]:not(#pillCss)')].map((l) => l.getAttribute("href")), // the landing's pill stylesheet joins after load (js/page.js)
        body: [...document.body.querySelectorAll("script[src]:not([type]):not([defer]):not([async])")].map((s) => s.getAttribute("src")),
        pre: [...document.querySelectorAll('head link[rel="preload"][as="script"]')].map((l) => l.getAttribute("href")),
        first: [...document.head.querySelectorAll('link[rel="preload"][as="script"], link[rel="stylesheet"]')].map((l) => l.rel),
      }));
      expect(m.sheets.length === 2 && m.sheets[0] === "/css/first.css" && m.sheets[1].startsWith("/b/"), `${url} does not have first.css and one joined stylesheet`, m.sheets);
      expect(m.body.every((u) => m.pre.includes(u)), `${url} has a body script not fetched from the head`, m);
      expect(m.first.indexOf("stylesheet") >= m.pre.length, `${url} asks for its body scripts after a stylesheet`, m.first);
      await page.waitForTimeout(500);
      expect(!errors.length, `${url} threw`, errors);
    } finally { await context.close(); }
  }
});

// Nothing on the bug report and feedback forms changes after the first paint: the "Sent with it" line is already exact when the page is parsed
check("browser", "first paint: the sent-with line is exact at once", async () => {
  // What the parser has made by the time it reaches the next element: what a first paint at that moment would show
  const watch = () => {
    new MutationObserver(() => {
      const sent = document.getElementById("rb-sent");
      if (sent && document.querySelector(".rb-actions") && !window.__sent) window.__sent = sent.textContent;
    }).observe(document, { childList: true, subtree: true });
  };
  for (const url of ["/report-bug/", "/feedback/"]) {
    const { page, context } = await open({ init: watch }, url);
    try {
      const line = await page.evaluate(() => window.__sent);
      expect(/mode, .+, and a \d+ by \d+ window\.$/.test(line || ""), `${url}'s sent-with line is general at first`, line);
    } finally { await context.close(); }
  }
});

// A form's document is in sight from the first paint to the last, whatever becomes of its editor: one that is still on its way, one that
// breaks off halfway, and one opened under an extension that marks every element drawn, as Dark Reader does in DuckDuckGo on an iPhone
// (that one froze the page with nothing on it, js/fill.js)
if (fs.existsSync(path.join(SITE, "knowledge/templates/proposal/index.html"))) {
  const DOC = "/knowledge/templates/proposal/", EDITOR = "/js/vendor/tiptap-3.35.2.min.js";
  // Every frame: whether the document has its words and can be seen
  const watch = (marks) => {
    window.__blank = 0;
    const tick = () => {
      const doc = document.querySelector(".kc-sheet > .doc");
      if (doc && document.querySelector("footer") && (doc.textContent.length < 3000 || getComputedStyle(doc).visibility !== "visible" || doc.getBoundingClientRect().height < 100)) window.__blank++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    if (!marks) return;
    const mark = (el) => el.setAttribute("data-darkreader-inline-color", "");
    new MutationObserver((list) => { for (const { addedNodes } of list) for (const n of addedNodes) if (n.nodeType === 1) for (const el of [n, ...n.querySelectorAll("*")]) if (el.closest(".kc-sheet")) mark(el); }).observe(document, { childList: true, subtree: true });
  };
  // (a frozen page answers nothing, so every look at it has a limit)
  const soon = (work, what) => Promise.race([work, new Promise((_, no) => { setTimeout(() => no(new Error(what)), 10000); })]);
  const cases = {
    "as it opens": { ends: "ready" },
    "with an extension marking what it draws": { marks: true, ends: "ready" },
    "with an editor that never arrives": { editor: () => new Promise(() => {}), ends: "waiting" },
    "with an editor that breaks off": { breaks: true, ends: "printed" },
  };
  for (const [name, { marks = false, editor, breaks, ends }] of Object.entries(cases)) check("browser", `a form's document stays in sight ${name}`, async () => {
    if (editor) overrides.set(EDITOR, editor);
    // Breaks the editor's start after it has emptied the document: its toolbar's menu fails to build
    if (breaks) overrides.set("/js/tool-menu.js", () => "export function toolMenu() { throw new Error('broken for the test'); }");
    const { page, context } = await open({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true, init: watch, initArg: marks, until: "commit" }, DOC);
    try {
      if (ends === "ready") {
        await soon(page.waitForSelector(".kc-sheet[data-ready] .sheet-page"), "the page froze before its editor was ready");
        await soon(page.locator(".kc-sheet .f-answer").first().tap(), "the page froze");
        await page.keyboard.type("Dana Kim");
        expect(/Dana Kim/.test(await soon(page.locator(".kc-sheet .f-answer").first().innerText(), "the page froze under writing")), "the document takes no writing");
      } else {
        await page.waitForSelector(".kc-viewing", { timeout: 15000 });
        const says = await page.locator(".kc-viewing").innerText();
        expect(ends === "waiting" ? /Getting this page ready/.test(says) : /didn.t finish loading/.test(says) && !await page.locator(".kc-dock").count(), "the page does not say what became of its editor", says);
      }
      const blank = await soon(page.evaluate(() => window.__blank), "the page froze");
      expect(blank === 0, "the document was out of sight", { frames: blank });
    } finally { overrides.delete(EDITOR); overrides.delete("/js/tool-menu.js"); await context.close(); }
  });
}

// The contact section: ways and facts start on one line, side by side from 1001px and one after the other below it; the label column is 96px, every
// fact is its own line, and each outbound way's arrow ends on the column's right edge, where the fold's arrow ends
for (const [label, viewport, wide] of [["wide", { width: 1440, height: 900 }, true], ["phone", { width: 390, height: 844, isMobile: true, hasTouch: true }, false]]) {
  check("browser", `contact: ways and facts line up, one fact to a line, rows at least 56px (${label})`, async () => {
    const { page, context } = await open({ viewport });
    try {
      await page.route("**/1NEON/api/auth/signup", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"open":true}' }));
      await page.reload();
      await page.locator("#contact").scrollIntoViewIfNeeded();
      await page.waitForFunction(() => !document.querySelector("[data-signup]").hidden);
      const m = await page.evaluate(() => {
        const R = (e) => e.getBoundingClientRect(), q = (s) => document.querySelector(s);
        const ways = R(q(".ways")), fit = R(q(".fit")), lead = R(q("#contact .lead")), h2 = R(q("#contact-h")), steps = R(q("#contact .steps"));
        const rows = [...q(".ways").children].filter((e) => e.offsetParent).map((e) => R(e).height);
        const link = q("a.way.ext"), edge = R(link).right + parseFloat(getComputedStyle(link, "::after").marginRight);
        return { ways, fit, left: [h2.left, lead.left, ways.left], rows, labels: [...document.querySelectorAll(".fit dt")].map((d) => R(d).width), u: +getComputedStyle(document.documentElement).getPropertyValue("--u") || 1, edge, facts: [...document.querySelectorAll(".fit .fact")].map((f) => R(f).height), sep: !!q(".fit .sep"), lead, steps };
      });
      expect(m.left.every((x) => Math.abs(x - m.left[0]) < 0.5), "the heading, lead, and ways do not share a left edge", m.left);
      expect(m.rows.every((h) => h >= 56 * m.u), "a way row is under 56px at this size", m.rows);
      expect(m.labels.every((w) => Math.abs(w - 96 * m.u) < 0.5), "the label column is not 96px at this size", m.labels);
      expect(!m.sep && m.facts.every((h) => h > 0), "the facts carry separator characters");
      expect(Math.abs(m.lead.bottom + 24 * m.u - m.steps.top) < 1, "the lead is not --sp-5 above the steps", [m.lead.bottom, m.steps.top]);
      expect(Math.abs(m.steps.bottom + 32 * m.u - m.ways.top) < 1, "the steps are not --sp-6 above the lists", [m.steps.bottom, m.ways.top]);
      if (wide) expect(Math.abs(m.ways.top - m.fit.top) < 0.5 && Math.abs(m.ways.width - m.fit.width) < 0.5, "the columns do not start on one line at equal width", [m.ways, m.fit]);
      else expect(m.fit.top >= m.ways.bottom, "the facts are not below the ways", [m.ways, m.fit]);
    } finally { await context.close(); }
  });
}

check("browser", "contact: the fold opens with its arrow turned down, and a send posts every pick and the visitor's words", async () => {
  const { page, context, errors } = await open();
  try {
    let sent = null;
    await page.route("**/1NEON/api/contact", async (r) => { sent = { body: r.request().postDataJSON(), header: r.request().headers()["x-1neon"] }; await r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }); });
    await page.locator("#contact").scrollIntoViewIfNeeded();
    expect(!(await page.locator("#cform").isVisible()), "the form shows before the fold is opened");
    await fillForm(page);
    const turned = await page.locator("#cfold > summary").evaluate((s) => getComputedStyle(s, "::after").transform);
    expect(turned !== "none", "the arrow did not turn when the fold opened", turned);
    await page.locator('#cform [type="submit"]').click();
    await page.waitForSelector("#cdone:not([hidden])");
    const b = sent && sent.body;
    expect(sent && sent.header === "1" && b.topics.join() === "workflows,security" && b.other === "Printer setup" && b.today.includes(MARK) && !b.website, "unexpected request", sent);
    expect((await page.locator("#cdoneTo").textContent()) === "dana@example.com", "the confirmation names the wrong address");
    expect(!page.url().includes(MARK), "the message reached the URL");
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    expect(!stored.includes(MARK), "the message reached browser storage");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "contact: a saved message whose email is late says so, and the next one that goes says Sent", async () => {
  const { page, context, errors } = await open();
  try {
    let queued = true;
    await page.route("**/1NEON/api/contact", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(queued ? { ok: true, queued } : { ok: true }) }));
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await fillForm(page);
    await page.locator('#cform [type="submit"]').click();
    await page.waitForSelector("#cdone:not([hidden])");
    expect((await page.locator("#cdoneHead").textContent()) === "Saved." && (await page.locator("#cdoneLate").isVisible()), "a late email reads as sent", await page.locator("#cdone").innerText());
    queued = false;
    await page.locator("#cagain").click();
    await page.waitForSelector("#cform:not([hidden])");
    await page.locator("#cform [name=today]").fill("A second synthetic message.");
    await page.locator("#cform [name=name]").fill("Dana Synthetic");
    await page.locator("#cform [name=email]").fill("dana@example.com");
    await page.locator('#cform [type="submit"]').click();
    await page.waitForSelector("#cdone:not([hidden])");
    expect((await page.locator("#cdoneHead").textContent()) === "Sent." && !(await page.locator("#cdoneLate").isVisible()), "the late line stayed", await page.locator("#cdone").innerText());
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "contact: the form has its own address, /#contact?message=1: a link opens it, Back closes it, Forward opens it again, and a reload keeps it", async () => {
  const { page, context, errors } = await open();
  try {
    const isOpen = () => page.locator("#cfold").evaluate((d) => d.open);
    const settle = (want) => page.waitForFunction((w) => document.getElementById("cfold").open === w && !document.getElementById("cfold").style.height, want);
    await page.goto(`${page.url().split("#")[0]}#contact?message=1`);
    await page.reload();
    await settle(true);
    expect(await isOpen(), "the address did not open the form on arrival");
    await page.locator("#cfold > summary").click();
    await settle(false);
    expect(!page.url().includes("message=1"), "closing left the address on the form", page.url());
    await page.locator("#cfold > summary").click();
    await settle(true);
    expect(page.url().endsWith("#contact?message=1"), "opening did not put the address in the URL", page.url());
    await page.goBack();
    await settle(false);
    await page.goForward();
    await settle(true);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// One link rule in every look: a link that stays on neon1 is underlined at about half color and takes the full color on hover; a link that
// leaves (a.ext) is bold, never underlined, even on hover
for (const [style, mode] of [["sentinel", "light"], ["sentinel", "dark"], ["matrix", "light"], ["matrix", "dark"]]) {
  check("browser", `links: internal links dim-underline and brighten on hover, outbound links never underline (${style}, ${mode})`, async () => {
    const { page, context } = await open({ init: ([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); localStorage.setItem("neon1.theme.shared", "1"); } catch {} }, initArg: [style, mode] });
    try {
      await page.waitForLoadState("load");
      const alpha = (c) => { const m = c.match(/\/\s*([\d.]+)/) || c.match(/rgba\([^)]*,\s*([\d.]+)\)/); return m ? +m[1] : 1; };
      const look = (sel) => page.locator(sel).first().evaluate((a) => { const c = getComputedStyle(a); return { line: c.textDecorationLine, color: c.textDecorationColor, weight: +c.fontWeight }; });
      const SAMPLES = [["internal", ".legal a:not(.ext)"], ["internal", ".foot a:not(.ext)"], ["internal", "#contact .fit a:not(.ext, [class])"], ["outbound", "main a.ext"]].filter(() => true);
      for (const [kind, sel] of SAMPLES) {
        if (!(await page.locator(sel).count())) continue;
        const loc = page.locator(sel).first();
        await loc.scrollIntoViewIfNeeded();
        const rest = await look(sel);
        await loc.hover({ force: true });
        await page.waitForTimeout(400);
        const over = await look(sel);
        if (kind === "internal") {
          expect(rest.line.includes("underline"), `${sel}: an internal link is not underlined`, rest);
          expect(alpha(rest.color) > 0.4 && alpha(rest.color) < 0.7, `${sel}: the underline is not dimmed at rest`, rest);
          expect(alpha(over.color) === 1, `${sel}: the underline does not reach full color on hover`, over);
        } else {
          expect(rest.line === "none" && over.line === "none" && rest.weight >= 500, `${sel}: an outbound link is underlined or light`, { rest, over });
        }
      }
    } finally { await context.close(); }
  });
}

// A link's title keeps every space: a flex or grid box turns a text run and the element beside it (the arrow's last word) into separate items and
// drops the space between them ("Secure,Go"), so no such box may hold words on both sides of a space. A phone gets its own rules (pointer: coarse), so it
// is checked as a touch device as well as at desktop width
check("browser", "links: no flex or grid box swallows the space between a link's words and its arrow word, on a phone or a desktop", async () => {
  const PAGES = ["/", "/knowledge/", "/knowledge/company/releases/", "/blog/"].filter((p) => fs.existsSync(path.join(SITE, p, "index.html")));
  for (const phone of [true, false]) {
    for (const url of PAGES) {
      const { page, context } = await open(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {}, url);
      try {
        await page.waitForLoadState("load");
        const lost = await page.evaluate(() => {
          const words = (n) => /\S/.test(n.textContent || "");
          const flat = /flex|grid/;
          const found = [];
          for (const a of document.querySelectorAll("a.ext, a.n1chat-link")) {
            for (const e of [a, ...a.querySelectorAll("*")]) {
              if (!flat.test(getComputedStyle(e).display)) continue;
              const kids = [...e.childNodes];
              kids.forEach((n, i) => {
                const [next, prev] = [kids[i + 1], kids[i - 1]];
                const apart = (/\s$/.test(n.data || "") && next && next.nodeType === 1 && words(next)) || (/^\s/.test(n.data || "") && prev && prev.nodeType === 1 && words(prev));
                if (n.nodeType === 3 && /\S/.test(n.data) && apart) found.push(`${e.tagName.toLowerCase()}.${e.className}: ${e.textContent.replace(/\s+/g, " ").trim().slice(0, 60)}`);
              });
            }
          }
          return [...new Set(found)];
        });
        expect(!lost.length, `${url} (${phone ? "phone" : "desktop"}): a link title loses a space`, lost);
      } finally { await context.close(); }
    }
  }
});

// Links in a case study are the brand green in every look and mode. Matrix's light-mode glow is a pale neon that cannot be read on the light
// page, so a case's related-work and next-step links once showed in it instead of the dark brand green
for (const [style, mode] of [["sentinel", "light"], ["sentinel", "dark"], ["matrix", "light"], ["matrix", "dark"]]) {
  check("browser", `links: case study links are the brand green (${style}, ${mode})`, async () => {
    const { page, context } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, init: ([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); localStorage.setItem("neon1.theme.shared", "1"); } catch {} }, initArg: [style, mode] }, "/#craft");
    try {
      await page.waitForLoadState("load");
      const buttons = page.locator("#cases button.open");
      for (let i = 0; i < await buttons.count(); i++) {
        await buttons.nth(i).click({ force: true });
        await page.waitForTimeout(400);
        const seen = await page.evaluate(() => {
          // The brand token as the case body sees it, resolved to a color through a probe element
          const probe = document.querySelector(".case-body").appendChild(document.createElement("i"));
          probe.style.color = "var(--brand)";
          const brand = getComputedStyle(probe).color;
          probe.remove();
          return { brand, off: [...document.querySelectorAll(".case-body a:not(.ext)")].filter((a) => getComputedStyle(a).color !== brand).map((a) => `${a.textContent.trim().slice(0, 30)}: ${getComputedStyle(a).color}`) };
        });
        expect(!seen.off.length, `case ${i} (${style}, ${mode}): links are not the brand green ${seen.brand}`, seen.off);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
      }
    } finally { await context.close(); }
  });
}

// The services are a grid at every width: one column on a phone, two in between, three wide. A link to one service brings its card into sight and marks it for a moment
check("browser", "services: one column on a phone, two mid, three wide; a link to a service shows and marks its card", async () => {
  const phone = await open({ reducedMotion: "no-preference", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await phone.page.waitForLoadState("load");
    // With motion a phone's services are the wheel (checked below); its list underneath is one column
    const cols = await phone.page.evaluate(() => { const g = document.getElementById("svc-rail"); return g.dataset.svcLive === "wheel" ? 1 : getComputedStyle(g).gridTemplateColumns.split(" ").length; });
    expect(cols === 1, "a phone's services are not one column", cols);
    // A link to one service, as the Knowledge Center and case panels write them
    await phone.page.evaluate(() => { const a = Object.assign(document.createElement("a"), { href: "#service-support", textContent: "support" }); document.querySelector("#craft").append(a); a.click(); });
    await polled(phone.page, () => { const c = document.querySelector(".svc.is-target"); if (!c || c.id !== "service-support") return false; const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, undefined, 6000);
    await phone.page.waitForTimeout(3200);
    expect(!(await phone.page.locator(".svc.is-target").count()), "the mark stayed on the service");
    const wide = await phone.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(wide <= 0, "the phone's services widen the page", wide);
  } finally { await phone.context.close(); }
  for (const [width, want] of [[900, 2], [1366, 3]]) {
    const at = await open({ reducedMotion: "no-preference", viewport: { width, height: 900 } });
    try {
      await at.page.waitForLoadState("load");
      const cols = await at.page.evaluate(() => getComputedStyle(document.getElementById("svc-rail")).gridTemplateColumns.split(" ").length);
      expect(cols === want, `the services are not ${want} across at ${width}px`, cols);
    } finally { await at.context.close(); }
  }
});

check("browser", "contact: missing fields are named and nothing is sent; a refusal says what to do", async () => {
  const { page, context } = await open();
  try {
    let calls = 0;
    await page.route("**/1NEON/api/contact", (r) => { calls++; return r.fulfill({ status: 429, contentType: "application/json", body: '{"error":"too_many","message":"That\'s a lot of messages in an hour."}' }); });
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await page.locator("#cfold > summary").click();
    await page.locator('#cform [type="submit"]').click();
    expect(calls === 0, "an incomplete form was sent");
    expect(/Say what's going on/.test(await page.locator("#cstatus").textContent()), "the problems were not named");
    await fillForm(page);
    await page.locator('#cform [type="submit"]').click();
    await page.waitForFunction(() => /hello@neon1.tech/.test(document.getElementById("cstatus").textContent));
    expect(calls === 1 && !(await page.locator("#cform").evaluate((f) => f.hidden)), "the form did not stay for another try");
  } finally { await context.close(); }
});


// PS-02: a send that never answers ends in an uncertain-outcome message within the deadline, keeps the
// draft, sends once, and leaves retrying to the visitor. The page clock is faked, so no real wait
check("browser", "contact: a send that never answers stops waiting, keeps the draft, and sends only once", async () => {
  const { page, context, errors } = await open();
  try {
    await page.clock.install();
    let calls = 0;
    await page.route("**/1NEON/api/contact", () => { calls++; }); // never fulfilled
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await fillForm(page);
    await page.locator('#cform [type="submit"]').click();
    await page.locator("[name=email]").press("Enter"); // a second submit while the first is pending
    expect(await page.locator('#cform [type="submit"]').isDisabled(), "the send button stays enabled while pending");
    await page.clock.runFor(14000);
    expect(/Sending/.test(await page.locator("#cstatus").textContent()), "gave up before the deadline");
    await page.clock.runFor(2000);
    await page.waitForFunction(() => /couldn't be confirmed/.test(document.getElementById("cstatus").textContent));
    const after = await page.evaluate(() => ({ today: document.querySelector("[name=today]").value, email: document.querySelector("[name=email]").value,
      disabled: document.querySelector('#cform [type="submit"]').disabled, hidden: document.getElementById("cform").hidden }));
    expect(after.today.includes(MARK) && after.email === "dana@example.com" && !after.disabled && !after.hidden, "the draft or the form was not kept", after);
    expect(/hello@neon1.tech/.test(await page.locator("#cstatus").textContent()), "the message does not name the email address");
    expect(calls === 1, "the message was sent more than once", calls);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// ---- The wordmark: the "1" and neon's lowercase meet in height, and their strokes match, in every look ----
// Each ".ne"/".one" pair is drawn at 6x on a canvas in its own face, size, and weight, and its ink is measured: the "1" height against
// the mean of n, e, and o (within half a pixel), and the stem of the "n" against the stem of the "1" (within 12 percent)
const wordmarkProbe = async () => {
  await document.fonts.ready;
  const S = 6, out = [];
  // Draws a character on a canvas and returns its inked bounds
  const ink = (font, ch) => {
    const c = document.createElement("canvas"); c.width = 900; c.height = 900;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.fillStyle = "#fff"; x.fillRect(0, 0, 900, 900); x.fillStyle = "#000"; x.font = font; x.textBaseline = "alphabetic"; x.fillText(ch, 60, 600);
    const d = x.getImageData(0, 0, 900, 900).data;
    let top = 900, bot = 0;
    for (let y = 0; y < 900; y++) for (let xx = 0; xx < 900; xx++) if (d[(y * 900 + xx) * 4] < 128) { top = Math.min(top, y); bot = Math.max(bot, y); }
    const row = Math.round((top + bot) / 2) + (ch === "n" ? Math.round((bot - top) * 0.17) : 0);
    let stem = 0, run = 0;
    for (let xx = 0; xx < 900; xx++) { if (d[(row * 900 + xx) * 4] < 128) run++; else if (run) { stem = run; break; } }
    return { h: (bot - top + 1) / S, stem: stem / S };
  };
  for (const one of document.querySelectorAll(".one")) {
    const ne = one.previousElementSibling;
    if (!ne || !ne.classList.contains("ne") || one.getBoundingClientRect().width === 0 || getComputedStyle(one).visibility === "hidden") continue;
    const f = (el) => { const cs = getComputedStyle(el); return `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize) * S}px ${cs.fontFamily}`; };
    const [n, e, o, one1] = [ink(f(ne), "n"), ink(f(ne), "e"), ink(f(ne), "o"), ink(f(one), "1")];
    out.push({ at: one.parentElement.className, dh: one1.h - (n.h + e.h + o.h) / 3, stemN: n.stem, stem1: one1.stem });
  }
  return out;
};
for (const [label, init, urls] of [
  ["Sentinel light", ([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); } catch {} }, ["/", "/knowledge/", "/blog/why-neon1/"]],
  ["Matrix dark", ([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); } catch {} }, ["/", "/knowledge/", "/blog/why-neon1/"]],
]) {
  check("browser", `wordmark: the 1 and neon's lowercase match in height and stroke (${label})`, async () => {
    const [style, mode] = label === "Sentinel light" ? ["sentinel", "light"] : ["matrix", "dark"];
    const { page, context } = await open({ reducedMotion: "reduce", init, initArg: [style, mode] });
    try {
      for (const u of urls) {
        await page.goto(origin + u, { waitUntil: "load" });
        await page.waitForTimeout(500);
        const rows = await page.evaluate(wordmarkProbe);
        expect(rows.length > 0, `no wordmark found on ${u}`);
        for (const r of rows) {
          expect(Math.abs(r.dh) <= 0.5, `${u} ${r.at}: the 1 is ${r.dh.toFixed(2)}px off neon's lowercase height`, r);
          expect(Math.abs(r.stemN - r.stem1) <= Math.max(0.6, r.stem1 * 0.12), `${u} ${r.at}: neon's stroke ${r.stemN}px against the 1's ${r.stem1}px`, r);
        }
      }
    } finally { await context.close(); }
  });
}

// ---- The first screen is the wordmark and tagline; the bar's contact link settles on contact, and the section links land ----
check("browser", "home: the first screen has no offer block, and the bar's contact link settles on contact (motion, wide)", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference" });
  try {
    await page.waitForLoadState("load");
    expect(!(await page.locator(".hero .offer, .hero .start").count()), "the offer block is back on the first screen");
    await page.locator('.links a[data-view="contact"]').click();
    await polled(page, () => Math.abs(document.getElementById("contact").getBoundingClientRect().top - document.querySelector(".n1-bar").getBoundingClientRect().height) < 3);
    // The address says where the visitor is, so the view can be shared; only the logo goes home to "/"
    expect((await page.evaluate(() => location.pathname + location.hash)) === "/#contact", "the bar's contact link leaves #contact in the address");
    await page.locator('.n1-logo').click();
    await page.waitForTimeout(600);
    expect((await page.evaluate(() => location.pathname + location.hash)) === "/", "the logo returns the address to /");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// The Sentinel landing is the default and says what neon1 is, what it does, for whom, and the next step; Matrix, chosen on purpose,
// keeps the wordmark and slogan on the rain and shows none of the pitch
check("browser", "home: Sentinel's first screen states the offer and the next step, with no rain; Matrix shows the wordmark, slogan, and one quiet line", async () => {
  const sentinel = await open({ reducedMotion: "reduce" });
  try {
    await sentinel.page.waitForLoadState("load");
    const p = sentinel.page;
    expect((await p.evaluate(() => document.documentElement.dataset.effects)) !== "matrix", "a fresh visitor does not get Sentinel");
    const text = await p.locator(".pitch").innerText();
    // The line turns through who the work is for and ends on "you"; a screen reader gets the whole sentence once, and the visual line is hidden from it
    expect(/engineering for small businesses, teams, offices, teachers, students, parents, families, and you/.test(text), "the first screen doesn't carry the whole 'engineering for' sentence for a screen reader", text);
    expect((await p.locator(".pitch-for .pf-lead").getAttribute("aria-hidden")) === "true" && (await p.locator(".pitch-for .pf-w:not([aria-hidden=true])").count()) === 0 && !(await p.locator(".pitch [aria-live]").count()), "the words are read twice, or announce themselves");
    expect((await p.locator(".pf-strip").getAttribute("role")) === "group" && (await p.locator(".pf-strip").getAttribute("tabindex")) === "0" && /arrow keys/.test(await p.locator(".pf-strip").getAttribute("aria-label")), "the word strip is not a named, focusable group that says how to move it");
    expect((await p.locator(".pitch-proof").count()) === 0 && !/→|\d+ (min|hours|days)/.test(text), "the first screen shows figures; it carries none", text);
    expect((await p.locator('.pitch a[href^="mailto:hello@"]').count()) === 1, "the first screen has no email link");
    // "schedule" is the one way to book (the input is the main action, and there is no booking button); no "no account" line
    expect((await p.locator('.pitch a[href*="calendly.com"]').count()) === 1 && !(await p.locator(".pitch .btn").count()) && !/no account/i.test(text), "the first screen has not exactly the schedule link for booking, has a button, or still says no account is needed", text);
    expect((await p.locator(".pitch-links a").allInnerTexts()).join("|") === "email|schedule|portal", "the ways in are not email, schedule, portal", await p.locator(".pitch-links").innerText());
    expect((await p.locator('.pitch-links a[href="/1NEON/"]').count()) === 1 && (await p.locator('.pitch-links a[target="_blank"]').count()) === 1, "portal does not point at 1NEON, or schedule does not open a new tab");
    expect(!(await p.locator(".hero .tagline").isVisible()), "Sentinel's first screen still shows the slogan; it lives in the footer");
    expect(!(await p.locator("#rain").isVisible()), "Sentinel's first screen shows the rain");
    expect(!(await p.locator(".landing-line").count()), "Matrix's offer line is back in the page");
    expect(!sentinel.errors.length, "page errors", sentinel.errors);
  } finally { await sentinel.context.close(); }
  const matrix = await open({ reducedMotion: "reduce", init: MATRIX_STYLE });
  try {
    await matrix.page.waitForLoadState("load");
    const p = matrix.page;
    expect((await p.evaluate(() => document.documentElement.dataset.effects)) === "matrix", "a chosen Matrix did not stay");
    expect(!(await p.locator(".pitch").isVisible()), "Matrix's first screen shows the pitch");
    // Matrix keeps the wordmark and the slogan only: no offer line and no way in (those are the Sentinel pitch)
    expect(!(await p.locator(".landing-line").count()) && !/Discuss a project|Independent engineering for cloud/.test(await p.locator(".hero").innerText()), "Matrix's first screen shows more than the wordmark and the slogan");
    expect(await p.locator("#rain").isVisible(), "Matrix's first screen has no rain");
    expect(/1 is glad to be of service/.test(await p.locator(".hero").innerText()), "Matrix lost the slogan");
    expect(!matrix.errors.length, "page errors", matrix.errors);
  } finally { await matrix.context.close(); }
});

// The first screen's gaps by INK: a screenshot of the page with its fixed layers hidden except the bar, then the first and last rows with anything drawn between the bar's
// bottom line and the hero's bottom line. Boxes can be centered while the letters are not (a line box has room above and below the ink); the eye reads the letters
async function inkGaps(page, threshold = 90) {
  const lines = await page.evaluate(() => {
    for (const e of document.querySelectorAll("*")) if (!e.closest(".n1-bar") && getComputedStyle(e).position === "fixed") e.style.visibility = "hidden";
    for (const e of document.querySelectorAll(".pill-slot, .hero-sea")) e.style.visibility = "hidden"; // the landing's pill and the dots behind the hero are not the page's letters
    return { bar: document.querySelector(".n1-bar").getBoundingClientRect().bottom, hero: document.querySelector(".hero").getBoundingClientRect().bottom };
  });
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(async ([b64, bar, hero, limit]) => {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "image/png" }));
    const canvas = new OffscreenCanvas(img.width, img.height), g = canvas.getContext("2d");
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data, k = img.width / innerWidth;
    const at = (x, y) => (y * img.width + x) * 4;
    const ref = [d[at(img.width - 3, Math.round(((bar + hero) / 2) * k))], d[at(img.width - 3, Math.round(((bar + hero) / 2) * k)) + 1], d[at(img.width - 3, Math.round(((bar + hero) / 2) * k)) + 2]];
    let first = -1, last = -1;
    for (let y = Math.ceil((bar + 2) * k); y < Math.floor((hero - 2) * k); y++) {
      let hit = false;
      for (let x = Math.round(8 * k); x < img.width - Math.round(8 * k) && !hit; x++) { const i = at(x, y); hit = Math.abs(d[i] - ref[0]) + Math.abs(d[i + 1] - ref[1]) + Math.abs(d[i + 2] - ref[2]) > limit; }
      if (hit) { if (first < 0) first = y; last = y; }
    }
    return { above: first / k - bar, below: hero - (last + 1) / k };
  }, [png, lines.bar, lines.hero, threshold]);
}

// Sentinel's first screen: the letters sit equally far (to 2px, which is the glyphs' overshoot and the rounding of a screenshot) from the bar and from the foot of the hero, at phone widths with the box open, and the three ways in
// are on one line, share the input's left edge, and each has a 44px tap area
check("browser", "home: Sentinel's first screen is centered by ink between the bar and the screen's foot, and its three links are on one line, left-aligned with the input, and 44px to tap", async () => {
  for (const [width, height] of [[320, 568], [375, 667], [390, 844], [430, 932]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, reducedMotion: "reduce" });
    try {
      await page.waitForLoadState("load");
      await page.waitForTimeout(700);
      const m = await page.evaluate(() => {
        const rect = (e) => e.getBoundingClientRect();
        const btn = rect(document.querySelector(".pitch-ask input"));
        const links = [...document.querySelectorAll(".pitch-links a")];
        const boxes = links.map(rect);
        return { rows: new Set(boxes.map((b) => Math.round(b.top))).size, left: boxes[0].left, buttonLeft: btn.left,
          hit: links.map((a) => { const s = getComputedStyle(a, "::before"); return [parseFloat(s.width), parseFloat(s.height)]; }) };
      });
      const ink = await inkGaps(page);
      expect(Math.abs(ink.above - ink.below) <= 2, `${width}: the letters are not centered between the bar and the screen's foot (above ${ink.above}px, below ${ink.below}px)`, ink);
      expect(m.rows === 1, `${width}: the three links are not on one line`, m);
      expect(Math.abs(m.left - m.buttonLeft) < 0.5, `${width}: the links do not share the input's left edge`, m);
      expect(m.hit.every(([w, h]) => w >= 44 && h >= 44), `${width}: a link's tap area is under 44px`, m.hit);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// The first screen's word strip: a focusable group that the arrow keys move a word at a time, each word centered (1px) with words on both sides, round through "you" to "students" and on;
// the whole sentence is for a screen reader and the words in the strip are hidden from it
check("browser", "home: the word strip moves a word with each arrow key, centered, with words on both sides, round through you to students and on (phone and wide)", async () => {
  const WORDS = ["small businesses", "teams", "offices", "teachers", "students", "parents", "families", "you"];
  for (const [width, height, touch] of [[390, 844, true], [1440, 900, false]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: touch });
    try {
      await page.waitForLoadState("load");
      await page.waitForTimeout(500);
      const read = () => page.evaluate(() => {
        const s = document.getElementById("pfStrip"), sr = s.getBoundingClientRect(), c = sr.left + sr.width / 2;
        const rects = [...s.querySelector(".pf-track").children].map((w) => ({ t: w.textContent.trim(), r: w.getBoundingClientRect() }));
        let best = null;
        for (const w of rects) { const m = w.r.left + w.r.width / 2; if (!best || Math.abs(m - c) < Math.abs(best.m - c)) best = { t: w.t, m }; }
        const seen = rects.filter((w) => w.r.right > sr.left && w.r.left < sr.right);
        return { text: best.t, off: best.m - c, left: seen.filter((w) => w.r.left + w.r.width / 2 < c - 1).length, right: seen.filter((w) => w.r.left + w.r.width / 2 > c + 1).length };
      });
      await page.focus("#pfStrip");
      const seq = [];
      for (let i = 0; i < 10; i++) {
        await page.keyboard.press("ArrowRight");
        await page.waitForTimeout(700);
        const g = await read();
        expect(Math.abs(g.off) < 1, `${width}: the word is not centered in the strip after a key press`, g);
        expect(g.left >= 1 && g.right >= 1, `${width}: the current word does not have words on both sides`, g);
        seq.push(g.text);
      }
      const idx = seq.map((t) => WORDS.indexOf(t));
      expect(idx.every((v, i) => v >= 0 && (i === 0 || v === (idx[i - 1] + 1) % 8)), `${width}: the keys do not go round the words in order`, seq);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

check("browser", "home: the page rests wherever a scroll leaves it, nothing waits hidden, and the section index follows and links (motion, wide)", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference" });
  try {
    await page.waitForLoadState("load");
    expect(!(await page.locator(".pi-rail").isVisible()), "the section index shows on the first screen");
    await page.mouse.move(640, 450);
    for (let i = 0; i < 18; i++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(20); }
    await polled(page, () => scrollY === 1080);
    await page.waitForTimeout(700);
    expect((await page.evaluate(() => scrollY)) === 1080, "the page moved on its own after a scroll");
    const hidden = await page.evaluate(() => [...document.querySelectorAll(".view h2, .view .reveal-on")].filter((e) => getComputedStyle(e).opacity !== "1").length);
    expect(!hidden, "something waits hidden for an entrance", hidden);
    await page.locator('.pi-rail a[href="#services"]').click();
    await polled(page, () => Math.abs(document.getElementById("services").getBoundingClientRect().top - document.querySelector(".n1-bar").getBoundingClientRect().height) < 3);
    await polled(page, () => document.querySelector('.pi-rail a[href="#services"]').getAttribute("aria-current") === "location");
    await page.goBack();
    await polled(page, () => Math.abs(scrollY - 1080) < 3);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// ---- Start wherever you are: four situations under services, and client cases that say how they ran ----
check("browser", "start: four drawn situations in one column on a phone, two mid, four wide, each one link to Ways to engage covering the whole stop, the rail through the drawings' centers, pricing under them; each client case names its engagement and opens with its facts", async () => {
  for (const [w, cols] of [[390, 1], [900, 2], [1366, 4]]) {
    const { page, context, errors } = await open({ viewport: { width: w, height: 900 } });
    try {
      await page.locator(".start").scrollIntoViewIfNeeded();
      await page.waitForTimeout(1800); // the drawings play once, after the block's own fade
      const s = await page.evaluate(() => { const rows = [...document.querySelectorAll(".start-list > .stop")];
        const rail = rows.map((r) => { const q = getComputedStyle(r, "::before"), b = r.getBoundingClientRect(), art = r.querySelector(".stop-art").getBoundingClientRect();
          return innerWidth <= 640 ? Math.abs(b.left + parseFloat(q.left) + .5 - (art.left + art.right) / 2) : Math.abs(b.top + parseFloat(q.top) + .5 - (art.top + art.bottom) / 2); });
        return { n: rows.length, cols: new Set(rows.map((r) => Math.round(r.getBoundingClientRect().left))).size, art: rows.every((r) => r.querySelector(".stop-art path.add, .stop-art rect.add")),
          hrefs: rows.map((r) => [...r.querySelectorAll("a")].map((a) => a.getAttribute("href"))), cover: rows.map((r) => { const b = r.getBoundingClientRect(), c = getComputedStyle(r.querySelector("a"), "::after"); return c.position === "absolute" && b.height >= 44; }),
          shown: rows.every((r) => !r.classList.contains("wait")), rail: Math.max(...rail),
          links: [...document.querySelectorAll(".svc-foot a")].map((a) => a.getAttribute("href")), wide: document.documentElement.scrollWidth > innerWidth }; });
      expect(s.n === 4 && s.cols === cols && s.art && !s.wide, `at ${w}px the four drawn situations are not in ${cols} column(s)`, s);
      expect(s.hrefs.every((h) => h.length === 1 && h[0].startsWith("/knowledge/engagement/ways-to-engage/#")) && s.cover.every(Boolean), "a stop does not have one link covering all of it", s);
      expect(s.shown && s.rail < .6, "a drawing is still hidden after it played, or the rail is off the drawings' centers", s);
      expect(s.links.length === 1 && s.links[0] === "/knowledge/engagement/pricing/", "the line under the situations is not the pricing link alone", s);
      if (w === 1366) {
        const roles = await page.$$eval("#cases .case .role", (all) => all.map((r) => r.textContent));
        expect(roles.length >= 4 && roles.every((r) => / · /.test(r)), "a client case does not name its engagement", roles);
        await page.locator("#cases .case .open").first().click();
        await polled(page, () => !document.querySelector("#caseLayer").hidden && document.querySelectorAll("#caseBody .case-facts li").length >= 2);
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// ---- Work: each client case leads with its result, drawn; two columns where they fit, a sideways row with arrows and dots on a phone ----
check("browser", "work: the four cases show their figures to scale on one grid in two columns, and other work is four ruled one-line rows", async () => {
  const { page, context, errors } = await open({ viewport: { width: 1366, height: 900 } });
  try {
    await page.locator("#cases").scrollIntoViewIfNeeded();
    const m = await page.evaluate(() => {
      const rail = document.getElementById("cases"), cards = [...rail.querySelectorAll(".case")], r = (e) => e.getBoundingClientRect();
      const fig = cards.map((c) => ({ h: r(c.querySelector(".case-fig")).height, track: r(c.querySelector(".fig-track")).left - r(c).left, v: r(c.querySelector(".fig-v")).width,
        bars: [...c.querySelectorAll(".fig-bar")].map((b) => r(b).width), full: r(c.querySelector(".fig-track")).width, stat: getComputedStyle(c.querySelector(".stat")).display, top: r(c.querySelector("h3")).top, glance: r(c.querySelector(".glance")).top }));
      return { n: cards.length, cols: new Set(cards.map((c) => Math.round(r(c).left))).size, scrolls: rail.scrollWidth > rail.clientWidth + 1, tab: rail.hasAttribute("tabindex"), mask: getComputedStyle(rail).maskImage,
        ctl: getComputedStyle(document.querySelector(".case-ctl")).display, fig, wide: document.documentElement.scrollWidth > innerWidth,
        rows: [...document.querySelectorAll(".o-row")].map((e) => r(e).height), head: document.querySelector(".sub-h").textContent, all: document.querySelector(".o-all a").getAttribute("href") };
    });
    expect(m.n === 4 && m.cols === 2 && !m.scrolls && !m.tab && m.mask === "none" && m.ctl === "none" && !m.wide, "the cases are not four in two columns with no sideways scroll, fade, or controls", m);
    expect(m.fig.every((f) => Math.abs(f.h - m.fig[0].h) < 0.5 && Math.abs(f.track - m.fig[0].track) < 0.5 && Math.abs(f.v - m.fig[0].v) < 0.5 && f.stat === "none"), "the figures differ in height or where their tracks start, or a card still shows its stat line", m.fig);
    expect(Math.abs(m.fig[0].top - m.fig[1].top) < 0.5 && Math.abs(m.fig[0].glance - m.fig[1].glance) < 0.5 && Math.abs(m.fig[2].top - m.fig[3].top) < 0.5, "titles or needs do not line up across a row", m.fig);
    for (const [i, share] of [[0, 14 / 300], [1, 3.4 / 62.4]]) {
      const [a, b] = m.fig[i].bars;
      expect(Math.abs(a - m.fig[i].full) < 0.5 && Math.abs(b / a - share) < 0.002 && b >= 3, `card ${i}'s bars are not drawn to scale`, m.fig[i]);
    }
    expect(m.rows.length >= 4 && m.rows.every((h) => h >= 41 && h < 60) && m.head === "Other work" && m.all === "/knowledge/#case-studies", "other work is not rows of at least 41px (44 at the desktop's root size), one line each, ending in All case studies", m);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "work: on a phone the cases are one sideways row from the 24px gutter to the gutter, with previous, four dots, and next that follow it", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await page.locator("#cases").scrollIntoViewIfNeeded();
    const state = () => page.evaluate(() => {
      const rail = document.getElementById("cases"), cards = [...rail.querySelectorAll(".case")], r = (e) => e.getBoundingClientRect(), c = document.querySelector(".case-ctl");
      const dots = [...c.querySelectorAll(".shots-dot")];
      return { scrolls: rail.scrollWidth > rail.clientWidth + 1, tab: rail.getAttribute("tabindex"), n: dots.length, cur: dots.findIndex((d) => d.getAttribute("aria-current") === "true"),
        prev: c.querySelector('[data-rail="-1"]').disabled, next: c.querySelector('[data-rail="1"]').disabled, first: r(cards[0]).left, lastRight: r(cards[3]).right, peek: r(cards[1]).left < innerWidth,
        step: cards[1].offsetLeft - cards[0].offsetLeft, left: rail.scrollLeft, w: r(cards[0]).width, mask: getComputedStyle(rail).maskImage, wide: document.documentElement.scrollWidth > innerWidth, ctl: r(c).height, dotH: r(dots[0]).height };
    });
    const a = await state();
    expect(a.scrolls && a.tab === "0" && a.n === 4 && a.cur === 0 && a.prev && !a.next && Math.abs(a.first - 24) < 0.5 && a.peek && a.mask === "none" && !a.wide && a.ctl >= 44 && a.dotH >= 44, "the phone row does not start on the gutter with the next card peeking, the first dot, and a disabled Previous", a);
    await page.locator('.case-ctl [data-rail="1"]').click();
    await polled(page, () => document.querySelector('.case-ctl [aria-current="true"]') === document.querySelectorAll(".case-ctl .shots-dot")[1]);
    await page.waitForTimeout(400);
    const b = await state();
    expect(Math.abs(b.left - b.step) < 1 && !b.prev && !b.next && b.cur === 1, "Next did not move by the distance between two cards' left edges", b);
    await page.locator('.case-ctl .shots-dot').nth(3).click();
    await polled(page, () => document.querySelector('.case-ctl [data-rail="1"]').disabled);
    await page.waitForTimeout(400);
    const c = await state();
    expect(c.cur === 3 && c.next && !c.prev && Math.abs(c.lastRight - (390 - 24)) < 0.5, "the last card does not end on the right gutter with Next disabled", c);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// ---- Closing preferences leaves the visitor where they were, however soon after scrolling it was opened ----
check("browser", "preferences: closing by the X, a press outside, Escape, or Back keeps the page where it was, even opened right after a scroll", async () => {
  for (const way of ["x", "outside", "escape", "back"]) {
    const { page, context, errors } = await open({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
    try {
      await page.waitForLoadState("load");
      // A spot kept near the top, then straight to the foot and into preferences before the new spot is kept
      await page.touchscreen.tap(5, 400);
      await page.evaluate(() => scrollTo({ top: 40, behavior: "instant" }));
      await page.waitForTimeout(900);
      await page.evaluate(() => new Promise((ok) => { scrollTo({ top: document.body.scrollHeight, behavior: "instant" }); setTimeout(() => { document.querySelector("footer [data-n1-settings-open]").click(); ok(); }, 60); }));
      await page.waitForSelector("dialog.n1-settings.n1-shown[open]");
      const was = await page.evaluate(() => scrollY);
      expect(was > 1000, "the page is not at its foot", was);
      if (way === "x") await page.locator("dialog.n1-settings .n1-settings-x").click();
      else if (way === "outside") await page.mouse.click(4, 4);
      else if (way === "escape") await page.keyboard.press("Escape");
      else await page.evaluate(() => history.back());
      await page.waitForFunction(() => !document.querySelector("dialog[open]") && !history.state?.n1s);
      await page.waitForTimeout(1500);
      const now = await page.evaluate(() => scrollY);
      expect(Math.abs(now - was) <= 2, `closing by ${way} moved the page`, { was, now });
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// ---- The privacy banner takes its room without moving the page ----
for (const [label, viewport] of [["phone", { width: 393, height: 740 }], ["small phone", { width: 320, height: 568 }], ["sideways", { width: 844, height: 390 }]]) {
  check("browser", `privacy banner: a menu link stops at its section's top with the banner up, and closing it moves nothing (${label})`, async () => {
    consentEnabled = true;
    try {
      const { page, context, errors } = await open({ viewport, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
      try {
        const banner = page.locator(".amplify-banner");
        await banner.waitFor({ state: "visible" }); await page.waitForTimeout(600);
        const off = (id) => page.evaluate((id) => document.getElementById(id).getBoundingClientRect().top - document.querySelector(".n1-bar").getBoundingClientRect().bottom, id);
        for (const id of ["craft", "products"]) {
          await page.click("#menuBtn"); await page.waitForTimeout(900);
          await page.click(`#menu a[href="#${id}"]`); await page.waitForTimeout(2000);
          expect(await banner.isVisible(), "the banner did not come back after the menu");
          expect(Math.abs(await off(id)) <= 2, `${id} did not stop under the bar`, await off(id));
        }
        const was = await off("products");
        await page.click(".amplify-banner [data-x]"); await page.waitForTimeout(700);
        expect(Math.abs(await off("products") - was) <= 2, "closing the banner moved the page", { was, now: await off("products") });
        expect(!errors.length, "page errors", errors);
      } finally { await context.close(); }
    } finally { consentEnabled = false; }
  });
}
check("browser", "privacy: with browser storage blocked the page loads cleanly and no notice asks for a choice it can't keep", async () => {
  consentEnabled = true;
  try {
    const init = () => { for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { configurable: true, get() { throw new DOMException("blocked", "SecurityError"); } }); };
    const { page, context, errors } = await open({ init, until: "load" });
    try {
      await page.waitForTimeout(1500);
      expect(await page.locator(".amplify-banner").count() === 0, "a notice asked with nowhere to keep the answer");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  } finally { consentEnabled = false; }
});
check("browser", "privacy: opened from preferences it has an arrow back to them, as Back does, and the page stays put; opened by itself it has none", async () => {
  consentEnabled = true;
  try {
    const { page, context, errors } = await open({ viewport: { width: 393, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
    try {
      await page.locator(".amplify-banner [data-x]").click();
      await page.evaluate(() => scrollTo({ top: 1e6, behavior: "instant" })); await page.waitForTimeout(500);
      const was = await page.evaluate(() => scrollY);
      const state = () => page.evaluate(() => ({ preferences: document.querySelector("n1-settings").dialog.open, privacy: document.querySelector(".amplify-settings").open, y: scrollY }));
      await page.locator("[data-n1-settings-open]").last().click(); await page.waitForTimeout(700);
      for (const way of ["the arrow", "Back", "the arrow at once", "the arrow twice", "the arrow, history refused"]) {
        if (way === "the arrow, history refused") await page.evaluate(() => { history.pushState = () => { throw new Error("refused"); }; });
        await page.click("[data-n1-cookies]");
        if (way !== "the arrow at once") await page.waitForTimeout(900);
        const mid = await page.evaluate(() => { const c = (el) => { const r = el.getBoundingClientRect(); return (r.left + r.right) / 2; }; const links = [...document.querySelectorAll(".amplify-foot a")].map((a) => a.getBoundingClientRect()); return Math.abs((links[0].left + links.at(-1).right) / 2 - c(document.querySelector(".amplify-settings"))); });
        expect(mid <= 1, "the links are not in the middle", mid);
        if (way === "Back") await page.goBack();
        else if (way === "the arrow twice") await page.evaluate(() => { const back = document.querySelector(".amplify-back"); back.click(); back.click(); });
        else await page.locator(".amplify-back").click();
        if (way === "the arrow, history refused") await page.evaluate(() => { delete history.pushState; });
        await page.waitForTimeout(1600);
        const now = await state();
        expect(now.preferences && !now.privacy && now.y === was, `${way} did not return to preferences`, now);
      }
      await page.click("[data-n1-cookies]"); await page.waitForTimeout(900);
      await page.keyboard.press("Escape"); await page.waitForTimeout(900);
      const shut = await state();
      expect(!shut.preferences && !shut.privacy && shut.y === was, "Escape did not close it all where the page was", shut);
      await page.evaluate(() => document.dispatchEvent(new CustomEvent("n1:settings-cookies"))); await page.waitForTimeout(700);
      expect(await page.locator(".amplify-settings").isVisible() && !(await page.locator(".amplify-back").isVisible()), "opened by itself, privacy offers a way back to preferences");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  } finally { consentEnabled = false; }
});

// A browser set to block all site storage: even naming localStorage throws there (or it is null, with cookies still working)
check("browser", "storage blocked: no error, no banner, and nothing sent; preferences and privacy open, say settings can't be saved, and a theme still applies", async () => {
  consentEnabled = true;
  try {
    for (const kind of ["everything", "storage only"]) {
      const init = (all) => {
        const get = () => { if (all) throw new DOMException("denied", "SecurityError"); return null; };
        for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { get, configurable: true });
        if (!all) return;
        Object.defineProperty(Document.prototype, "cookie", { get: () => "", set() {} });
        Object.defineProperty(Navigator.prototype, "cookieEnabled", { get: () => false });
      };
      const { page, context, errors } = await open({ viewport: { width: 393, height: 740 }, init, initArg: kind === "everything" }, "/contact/");
      try {
        const sent = [];
        page.on("request", (r) => { if (/\/amplify\/v1\/|\/auth\/keep/.test(r.url())) sent.push(r.url()); });
        for (const url of ["/knowledge/", "/"]) { await page.goto(origin + url); await page.waitForTimeout(900); await page.mouse.click(5, 400); }
        expect(await page.locator(".amplify-banner").count() === 0, `${kind}: the banner shows where a choice can't be kept`);
        await page.locator("[data-n1-settings-open]").last().click();
        const said = page.locator("dialog[open] .n1-unsaved");
        if (kind === "everything") expect(/can't be saved/.test(await said.textContent()), "preferences don't say they can't be saved");
        await page.locator("dialog[open] label:has(input[value=dark])").click();
        expect(await page.evaluate(() => document.documentElement.dataset.pairMode) === "dark", `${kind}: a mode picked with storage blocked doesn't apply`);
        await page.click("[data-n1-cookies]"); await page.waitForTimeout(700);
        const got = await page.evaluate(() => ({ note: document.querySelector(".amplify-settings[open] .n1-unsaved")?.textContent, on: [...document.querySelectorAll(".amplify-settings [data-part]")].filter((box) => box.checked || !box.disabled).length }));
        expect(/can't be saved/.test(got.note || "") && !got.on, `${kind}: privacy doesn't say it, or a part can be switched on`, got);
        await page.waitForTimeout(1500);
        expect(!sent.length, `${kind}: something about the visit was sent`, sent);
        expect(!errors.length, `${kind}: page errors`, errors);
      } finally { await context.close(); }
    }
  } finally { consentEnabled = false; }
});

// ---- Connecting a browser: a minute between codes, and on a phone the field's step at the panel's bottom ----
check("browser", "connect this browser: a new code waits a minute, the count runs on while the panel is closed, and a tapped field brings the panel to its bottom", async () => {
  consentEnabled = true;
  try {
    const { page, context, errors } = await open({ viewport: { width: 390, height: 560 }, hasTouch: true, isMobile: true });
    try {
      let sent = 0;
      await page.route("**/amplify/v1/visit", (r) => r.fulfill({ json: { verify: true } }));
      await page.route("**/amplify/v1/device/code", (r) => { sent += 1; return r.fulfill({ status: 202, json: { request: "a".repeat(24) } }); });
      await page.clock.install();
      await page.reload({ waitUntil: "load" });
      await page.evaluate(() => document.dispatchEvent(new CustomEvent("n1:settings-cookies")));
      const panel = page.locator("dialog.n1-settings[open]");
      const atBottom = () => panel.locator(".n1-settings-body").evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
      const tapped = async (name) => {
        await panel.locator(".n1-settings-body").evaluate((el) => { document.activeElement.blur(); el.scrollTop = el.scrollHeight - el.clientHeight - 60; });
        await panel.locator(`[name=${name}]`).tap();
        await page.clock.runFor(100);
        expect(await atBottom() <= 1, `tapping the ${name} field left the panel short of its bottom`, await atBottom());
      };
      await tapped("email");
      await panel.locator("[name=email]").fill("someone@example.com");
      await panel.getByRole("button", { name: "send code" }).click();
      const again = panel.locator("[data-resend]");
      await again.waitFor();
      // The address stays inside the block the recorder never reads, and nowhere else on the page
      const shown = await page.evaluate(() => {
        const hidden = document.querySelector("[data-amplify-ui]");
        const out = document.body.cloneNode(true);
        out.querySelectorAll("[data-amplify-ui]").forEach((el) => el.remove());
        return { inside: hidden.contains(document.querySelector(".amplify-sent")) && hidden.textContent.includes("someone@example.com"), outside: out.innerHTML.includes("someone@example.com") };
      });
      expect(shown.inside && !shown.outside, "the typed address is outside what recordings block", shown);
      expect(await again.isDisabled() && /in (60|59)s$/.test(await again.textContent()), "the new code link is not waiting", await again.textContent());
      await tapped("code");
      await panel.locator(".n1-settings-x").click();
      await page.clock.runFor(30_000);
      await page.evaluate(() => document.dispatchEvent(new CustomEvent("n1:settings-cookies")));
      expect(await again.isDisabled() && /in (30|29|28)s$/.test(await again.textContent()), "closing lost the count", await again.textContent());
      await page.clock.runFor(31_000);
      expect(await again.isEnabled() && await again.textContent() === "send a new code" && sent === 1, "the link did not come back after a minute", { sent, text: await again.textContent() });
      await again.click();
      await page.waitForFunction(() => document.querySelector("[data-resend]")?.disabled);
      expect(sent === 2, "one press sends one code", sent);
      // Pressed for the Paste bubble, the field has a still page; a paste with spaces keeps all six digits
      const code = panel.locator("[name=code]"), timer = panel.locator("[data-resend]");
      await code.dispatchEvent("pointerdown");
      const still = await timer.textContent();
      await page.waitForTimeout(2200);
      expect(await timer.textContent() === still, "the countdown moved under a press on the field", still);
      await code.fill(" 123 456 ");
      expect(await code.inputValue() === "123456", "a pasted code lost digits", await code.inputValue());
      // While the answer is out the button says so and can't be pressed; a wrong code gives it back
      let answer;
      await page.route("**/amplify/v1/device", async (r) => { if (r.request().method() !== "POST") return r.fallback(); await new Promise((ok) => { answer = ok; }); return r.fulfill({ status: 400, json: {} }); });
      await panel.locator("[name=code]").fill("123456");
      const verify = panel.locator(".n1-line .n1-btn");
      await verify.click();
      await page.waitForFunction(() => document.querySelector(".amplify-spin"));
      expect(await verify.isDisabled() && await verify.textContent() === "verifying", "the button does not show it is working", await verify.textContent());
      while (!answer) await new Promise((ok) => setTimeout(ok, 50));
      answer();
      await page.waitForFunction(() => !document.querySelector(".amplify-spin"));
      expect(await verify.isEnabled() && await verify.textContent() === "verify" && (await panel.locator(".amplify-note").textContent()) === "That didn't match.", "a wrong code did not give the button back", await verify.textContent());
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  } finally { consentEnabled = false; }
});

// ---- The footer never leaves the screen: not at rest, not after the consent card is answered, not after a sideways drag ----
check("browser", "footer: every row starts on the gutter and ends inside the screen at 393, 360, and 320 wide and at 100 to 200 percent text size, before and after the consent card is answered and a sideways drag; no page scrolls sideways", async () => {
  for (const [width, zoom] of [[393, 100], [360, 100], [320, 100], [393, 115], [393, 130], [393, 150], [393, 175], [393, 200]]) {
    const { page, context, errors } = await open({ viewport: { width, height: 852 }, hasTouch: true, isMobile: true });
    try {
      const probe = () => page.evaluate(() => {
        const f = document.querySelector("footer .legal"), r = (e) => e.getBoundingClientRect(), vv = window.visualViewport;
        const rows = [...f.querySelectorAll(".whats-new, .n1-settings-btn, .owner, .policies, .report-links")].map((e) => ({ c: e.className.split(" ")[0], l: Math.round(r(e).left), r: Math.round(r(e).right) }));
        const out = [...document.querySelectorAll("footer *")].filter((e) => { const b = r(e); return b.width && (b.left < -0.5 || b.right > innerWidth + 0.5); }).map((e) => String(e.className.baseVal ?? e.className));
        return { sw: document.scrollingElement.scrollWidth, iw: innerWidth, sx: scrollX, off: vv.offsetLeft, rows, out };
      });
      const ok = (st, label) => expect(st.sx === 0 && st.off === 0 && !st.out.length && st.rows.every((x) => x.l >= 23 && x.r <= st.iw - 23), `the footer leaves the screen at ${width} wide, ${zoom}% text (${label})`, st);
      if (zoom !== 100) await page.evaluate((z) => { document.documentElement.style.fontSize = (16 * z) / 100 + "px"; }, zoom);
      await page.locator("footer .legal").scrollIntoViewIfNeeded();
      ok(await probe(), "at rest");
      const accept = page.locator(".amplify-banner [data-x]");
      if (await accept.isVisible().catch(() => false)) { await accept.click(); await page.waitForTimeout(300); }
      ok(await probe(), "after the consent card");
      await page.evaluate(() => window.scrollBy(300, 0)); await page.waitForTimeout(200);
      ok(await probe(), "after a sideways drag");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// ---- The landing's 1NEON screens: one row that snaps to a screen, dims the rest, and never ends ----
check("browser", "1NEON screens: five in a row, one at full strength, Next and Previous wrap past both ends, a dot goes straight to its screen, and each move is announced", async () => {
  const { page, context, errors } = await open();
  try {
    await page.evaluate(() => document.querySelectorAll(".built-feature")[1]?.remove());  // these checks drive 1NEON's row, the first
    await page.evaluate(() => document.querySelector(".shots").scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForTimeout(900);
    const state = () => page.evaluate(() => {
      const t = document.querySelector(".shots-track"), c = t.getBoundingClientRect(), mid = c.left + c.width / 2, all = [...t.children];
      const cur = all.findIndex((s) => s.classList.contains("is-current"));
      const off = all.map((s) => { const r = s.getBoundingClientRect(); return Math.round(r.left + r.width / 2 - mid); });
      return { n: all.length, cur, centered: Math.abs(off[cur]) < 3, left: off.filter((x) => x < -10).length, right: off.filter((x) => x > 10).length,
        dim: all.filter((s, i) => i !== cur && +getComputedStyle(s).opacity < 0.7).length, dot: [...document.querySelectorAll(".shots .shots-dot")].findIndex((d) => d.getAttribute("aria-current") === "true"),
        said: document.querySelector(".shots-status").textContent, wide: document.documentElement.scrollWidth > innerWidth };
    });
    const at = async (i, what) => { await polled(page, (k) => document.querySelectorAll(".shots-track > *")[k].classList.contains("is-current"), i); await page.waitForTimeout(900);
      const s = await state(); expect(s.cur === i && s.dot === i && s.centered && s.dim === 4 && s.left >= 1 && s.right >= 1 && !s.wide, what, s); return s; };
    const first = await at(0, "it does not start on the first screen, centered, with a neighbor on both sides");
    expect(first.n === 5 && first.said === "", "five screens, and nothing announced on load", first);
    await page.locator('[data-shots="-1"]').click();
    const last = await at(4, "Previous from the first screen did not reach the last");
    expect(/Files, 5 of 5/.test(last.said), "the move was not announced", last);
    await page.locator('[data-shots="1"]').click();
    await at(0, "Next from the last screen did not reach the first");
    await page.locator(".shots .shots-dot").nth(2).click();
    await at(2, "a dot did not go to its screen");
    await page.locator('[data-shots="1"]').click(); await page.locator('[data-shots="1"]').click();
    await at(4, "two quick presses did not move two screens");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// The screens move under a real finger and a trackpad, in both products' rows, and a swipe up or down still moves the page. The row takes
// the pointer itself, the gap between two screens included: iOS won't swipe a scroller that doesn't, which Chromium alone doesn't show
check("browser", "product screens: a sideways swipe or trackpad scroll moves the row, an upward swipe moves the page, and the row itself takes the pointer", async () => {
  for (const touch of [true, false]) {
    const { page, context, errors } = await open(touch ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {});
    try {
      await page.evaluate(() => { document.querySelector("#product-bright details").open = true; });
      for (const id of ["product-1neon", "product-bright"]) {
        const track = page.locator(`#${id} .shots-track`);
        await track.evaluate((t) => t.scrollIntoView({ block: "center", behavior: "instant" }));
        await page.waitForTimeout(900);
        expect(await track.evaluate((t) => getComputedStyle(t).pointerEvents !== "none"), `${id}: the row doesn't take the pointer`);
        const box = await page.locator(`#${id} .shot.is-current`).boundingBox(), x = box.x + box.width * 0.7, y = box.y + box.height / 2;
        const current = () => track.evaluate((t) => t.querySelector(".is-current").dataset.name);
        const first = await current(), top = await page.evaluate(() => scrollY);
        if (touch) {
          const cdp = await context.newCDPSession(page);
          const drag = async (dx, dy) => {
            await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
            for (let i = 1; i <= 12; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / 12, y: y + (dy * i) / 12 }] }); await page.waitForTimeout(16); }
            await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
            await page.waitForTimeout(1500);
          };
          await drag(-200, 0);
          expect(await current() !== first && Math.abs(await page.evaluate(() => scrollY) - top) < 3, `${id}: a sideways swipe didn't move the row alone`);
          await drag(0, -200);
          expect(await page.evaluate(() => scrollY) > top + 50, `${id}: an upward swipe on the screens didn't move the page`);
        } else {
          await page.mouse.move(x, y); await page.mouse.wheel(500, 0); await page.waitForTimeout(1500);
          expect(await current() !== first, `${id}: a sideways scroll didn't move the row`);
        }
      }
      // The row's glow room reaches over the words and rows around it: they stay on top
      const covered = await page.evaluate(() => [...document.querySelectorAll("#products .built-text a, #products .prod-name, #products .fold > summary")].filter((el) => {
        el.scrollIntoView({ block: "center", behavior: "instant" });
        const r = el.getClientRects()[0], hit = r && document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2);
        return !hit || !(el.contains(hit) || (el.tagName === "SUMMARY" && el.closest(".prod-row")?.contains(hit)));
      }).map((el) => el.textContent.trim()));
      expect(!covered.length, "the screens' row takes presses meant for what's around it", covered);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// A whole screen with its dots and arrows fits under the bar at every size, a phone on its side included
check("browser", "1NEON screens: the row and its controls fit between the bar and the bottom of the screen at 844x390, 390x844, 915x412, 1024x768, and 1366x900, dots above and arrows below, centered with 8px between them", async () => {
  for (const [width, height] of [[844, 390], [390, 844], [915, 412], [1024, 768], [1366, 900]]) {
    const { page, context } = await open({ viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000 });
    try {
      await page.evaluate(() => document.querySelectorAll(".built-feature")[1]?.remove());  // these checks drive 1NEON's row, the first
      await page.evaluate(() => document.querySelector(".shots .shots-dots").scrollIntoView({ block: "start", behavior: "instant" }));
      await page.waitForTimeout(500);
      const m = await page.evaluate(() => {
        const R = (s) => document.querySelector(s).getBoundingClientRect();
        return { u: +getComputedStyle(document.documentElement).getPropertyValue("--u") || 1, block: R(".shots-nav").bottom - R(".shots .shots-dots").top, room: innerHeight - R(".n1-bar").bottom, dots: R(".shots .shots-dots").bottom, row: R(".shot.is-current img:not([hidden])").top, // the screen itself: the row's own box starts higher, for the glow's room
          arrows: R(".shots-nav").top, shot: R(".shot.is-current").bottom,
          gaps: [...document.querySelectorAll(".shots-nav > button")].map((b) => b.getBoundingClientRect()).map((b, i, all) => (i ? b.left - all[i - 1].right : null)).slice(1),
          off: (R(".shots-nav > :first-child").left + R(".shots-nav > :last-child").right) / 2 - (R(".shots .shots-dots").left + R(".shots .shots-dots").right) / 2 };
      });
      expect(m.gaps.length === 2 && m.gaps.every((g) => Math.abs(g - 8 * m.u) <= 0.5) && Math.abs(m.off) <= 0.5, `the arrows are not centered under the dots with 8px between them at ${width}x${height}`, m);
      expect(m.block <= m.room, `the row is taller than the room under the bar at ${width}x${height}`, m);
      expect(m.dots <= m.row + 1 && m.arrows >= m.shot - 1, `the dots are not above the row with the arrows below it at ${width}x${height}`, m);
    } finally { await context.close(); }
  }
});

// The large view: opens from the current screen, switches, zooms on a double press, and every way out puts things back
check("browser", "1NEON screens: a press on the current screen opens it across the page, arrows switch, a double press zooms and returns, and Esc, Back, the close button, and a single press all close it with focus returned", async () => {
  const { page, context, errors } = await open({ viewport: { width: 1366, height: 900 } });
  try {
    await page.evaluate(() => document.querySelectorAll(".built-feature")[1]?.remove());  // these checks drive 1NEON's row, the first
    await page.evaluate(() => document.querySelector(".shots").scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForTimeout(900);
    const state = () => page.evaluate(() => {
      const v = document.querySelector(".shots-view");
      if (!v || !v.open) return { open: false, current: document.querySelector(".shot.is-current").dataset.name, focus: document.activeElement.matches("[data-shots-open], .shots-track"), y: scrollY };
      const row = v.firstElementChild, slide = row.children[Math.round(row.scrollLeft / row.clientWidth)], r = slide.firstElementChild.getBoundingClientRect();
      return { open: true, name: v.querySelector(".sv-name").textContent, width: Math.round(r.width), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, zoom: slide.dataset.z || "1" };
    });
    const y = await page.evaluate(() => scrollY);
    await page.locator(".shot.is-current img:visible").click();
    await page.waitForTimeout(500);
    let s = await state();
    expect(s.open && s.name === "Home, 1 of 5" && s.inside && s.width > 720, "the large view did not open on Home, whole and larger than the row's screen", s);
    await page.mouse.wheel(0, 600);
    expect(Math.abs(await page.evaluate(() => scrollY) - y) < 2, "the page behind scrolled under the large view");
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(700);
    s = await state();
    expect(s.name === "A project, 2 of 5", "Right did not switch to the next screen", s);
    await page.mouse.click(683, 420); await page.mouse.click(683, 420);
    await page.waitForTimeout(400);
    const zoomed = await state();
    expect(zoomed.zoom === "2" && zoomed.width > s.width * 1.9, "a double press did not zoom to twice the size", zoomed);
    await page.mouse.click(683, 420);
    await page.waitForTimeout(500);
    expect((await state()).open, "a single press closed a zoomed screen");
    await page.mouse.click(683, 420); await page.mouse.click(683, 420);
    await page.waitForTimeout(400);
    expect((await state()).zoom === "1", "a second double press did not return to fit");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    s = await state();
    expect(!s.open && s.current === "A project" && s.focus, "Esc did not close with the row on the screen last seen and focus returned", s);
    await page.locator("[data-shots-open]").click();
    await page.waitForTimeout(400);
    await page.goBack();
    await page.waitForTimeout(500);
    expect(!(await state()).open && new URL(page.url()).pathname === "/", "Back did not close the large view and stay on the page");
    await page.locator(".shots-track").focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    expect((await state()).open, "Enter on the row did not open the large view");
    await page.locator(".sv-close").click();
    await page.waitForTimeout(400);
    expect(!(await state()).open, "the close button did not close it");
    await page.locator("[data-shots-open]").click();
    await page.waitForTimeout(400);
    await page.mouse.click(683, 450);
    await page.waitForTimeout(700);
    expect(!(await state()).open, "a single press on the screen did not close it");
    expect(!errors.length, "the page logged errors", errors);
  } finally { await context.close(); }
});

// A phone's toolbar hides on the first scroll one way and comes back on the first scroll the other, changing only the window's height:
// the page must not jump under the reader when it does (js/viewport.js holds --vh on touch screens until the width changes)
check("browser", "phone: the toolbar hiding or showing (a height-only resize) does not move the page", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference", viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  try {
    await page.evaluate(() => document.querySelectorAll(".built-feature")[1]?.remove());  // these checks drive 1NEON's row, the first
    await page.waitForLoadState("load");
    await page.waitForTimeout(4200); // past the landing's own first-seconds settling
    await page.evaluate(() => scrollTo(0, document.querySelector("#services-h").getBoundingClientRect().top + scrollY - 200));
    await page.waitForTimeout(300);
    const at = () => page.evaluate(() => document.querySelector("#services-h").getBoundingClientRect().top);
    const before = await at(), y0 = await page.evaluate(() => scrollY);
    await page.setViewportSize({ width: 390, height: 744 });
    await page.waitForTimeout(300);
    const moved = Math.abs((await at()) - before);
    expect(moved < 24, "the page moved when only the height changed", { moved, y0, y1: await page.evaluate(() => scrollY) });
    expect(!errors.length, "the page logged errors", errors);
  } finally { await context.close(); }
});

// ---- Services on a phone: a wheel the finger spins, and an arrow that unrolls it into the list and rolls it back (css/svc-motion.css) ----
check("browser", "services: on a phone the cards are a wheel with the first service in front, a side card comes to the front before it opens, the arrow unrolls the list and rolls it back to the first service, and reduced motion, a short screen or a wide one keep the plain list", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    const state = () => page.evaluate(() => {
      const g = document.querySelector("#svc-rail"), t = document.querySelector(".svc-turn"), bar = document.querySelector(".n1-bar").getBoundingClientRect().bottom;
      const cards = [...g.querySelectorAll(":scope > .svc")].map((c) => { const r = c.getBoundingClientRect(); return { id: c.id, top: r.top, bottom: r.bottom, mid: (r.top + r.bottom) / 2, o: +getComputedStyle(c).opacity }; });
      const gr = g.getBoundingClientRect();
      return { live: g.dataset.svcLive, open: t?.getAttribute("aria-expanded"), bar, mid: (gr.top + gr.bottom) / 2, cards, section: document.querySelector("#services").getBoundingClientRect().top };
    });
    const front = (s) => s.cards.reduce((a, c) => (c.o > a.o ? c : a)).id;
    await page.evaluate(() => { const g = document.querySelector("#svc-rail"); scrollTo({ top: g.getBoundingClientRect().top + scrollY - 160, behavior: "instant" }); });
    await page.waitForTimeout(400);
    let s = await state();
    expect(s.live === "wheel" && s.open === "false", "the wheel is not on at 390x844", s.live);
    expect(front(s) === "service-software", "the first service is not in front", front(s));
    // The shutter is the wheel's base: a box with the front card's width, surface, border, corners and shadow, flush under the wheel, a 44px target with the arrow centered, no round button
    const box = await page.evaluate(() => {
      const g = document.querySelector("#svc-rail"), t = document.querySelector(".svc-turn"), f = document.querySelector("#service-software"), tr = t.getBoundingClientRect(), fr = f.getBoundingClientRect(), gr = g.getBoundingClientRect(), ar = t.querySelector(".arr").getBoundingClientRect();
      const fc = getComputedStyle(f), tc = getComputedStyle(t);
      return { mid: Math.abs((tr.left + tr.right) / 2 - (fr.left + fr.right) / 2), gap: Math.abs(tr.top - gr.bottom), h: tr.height, round: tc.borderRadius === "99px" || tc.borderTopLeftRadius === "99px", radius: [fc.borderTopLeftRadius, tc.borderTopLeftRadius], shadow: fc.boxShadow === tc.boxShadow, bg: fc.backgroundColor === tc.backgroundColor, border: fc.borderTopColor === tc.borderTopColor && fc.borderTopWidth === tc.borderTopWidth, cx: Math.abs((ar.left + ar.right) / 2 - (tr.left + tr.right) / 2), cy: Math.abs((ar.top + ar.bottom) / 2 - (tr.top + tr.bottom) / 2), tag: t.tagName, fade: getComputedStyle(t.parentElement).getPropertyValue("--fade").trim() };
    });
    expect(box.tag === "BUTTON" && !box.round && box.mid < 0.5 && box.gap < 0.5 && box.h >= 44 && box.cx < 0.5 && box.cy < 0.5, "the shutter box is not centered on the cards, flush under the wheel, 44px tall, with its arrow centered", box);
    // Down while the wheel is rolled up (it opens down), green like a link, and as wide as the card turned in just above it (not the front card)
    const shut = await page.evaluate(() => { const t = document.querySelector(".svc-turn"), tr = t.getBoundingClientRect(), f = document.querySelector("#service-software").getBoundingClientRect(), a = getComputedStyle(t.querySelector(".arr")); return { rot: a.rotate, color: a.backgroundColor, brand: getComputedStyle(document.documentElement).getPropertyValue("--brand").trim(), narrowVar: getComputedStyle(t.parentElement).getPropertyValue("--shutter-w").trim(), brandRgb: (() => { const i = document.createElement("i"); i.style.color = "var(--brand)"; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; })(), w: tr.width, fw: f.width }; });
    expect(shut.rot === "270deg" && shut.color === shut.brandRgb && shut.narrowVar && shut.w < shut.fw - 4, "the shutter does not point down and start narrower than the front card at the width of the card turned in above it", shut);
    expect(box.radius[0] === box.radius[1] && box.shadow && box.bg && box.border && parseFloat(String(box.fade).replace(/^calc\(/, "")) > 0, "the shutter box does not share a service card's surface, border, corners and shadow, or its top does not fade", box);
    // A side card comes to the front first; only the front one opens
    // Tapped where the card shows: its head can sit behind the front card and its foot behind the next
    const spot = await page.evaluate(seen, "#service-workflow");
    await page.touchscreen.tap(spot.x, spot.y);
    await page.waitForTimeout(600);
    s = await state();
    expect(front(s) === "service-workflow" && (await page.evaluate(() => document.querySelector("#caseLayer").hidden)), "a side card opened or did not come to the front", front(s));
    await page.locator("#service-workflow .open").tap();
    await page.waitForTimeout(900);
    expect(await page.evaluate(() => !document.querySelector("#caseLayer").hidden && document.querySelector("#casePanelTitle").textContent === "Workflow automation"), "the front card's button did not open its details");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    // Unroll: the list, in order, the first card under the bar
    await page.locator(".svc-turn").tap();
    // The state is the list from the tap, not from the end of the motion: aria-expanded and the label turn at once, and the arrow starts to turn
    await page.waitForTimeout(100);
    const early = await page.evaluate(() => { const t = document.querySelector(".svc-turn"); return { open: t.getAttribute("aria-expanded"), label: t.getAttribute("aria-label"), rot: parseFloat(getComputedStyle(t.querySelector(".arr")).rotate) }; });
    expect(early.open === "true" && early.label === "Roll the services back up" && early.rot > 270, "aria-expanded, the label or the arrow did not change within 100ms of the tap that opens the list", early);
    await page.waitForTimeout(3100);
    s = await state();
    expect(s.live === "list" && s.open === "true", "the arrow did not unroll the list", s.live);
    const openBox = await page.evaluate(() => { const t = document.querySelector(".svc-turn"), tr = t.getBoundingClientRect(), f = document.querySelector("#service-software").getBoundingClientRect(); return { dw: Math.abs(tr.width - f.width), dl: Math.abs(tr.left - f.left), rot: getComputedStyle(t.querySelector(".arr")).rotate }; });
    expect(openBox.dw < 0.5 && openBox.dl < 0.5 && openBox.rot === "90deg", "the open shutter is not a card's whole width with its arrow up", openBox);
    expect(s.cards.every((c, i) => i === 0 || c.top >= s.cards[i - 1].bottom - 1), "the unrolled cards overlap or are out of order", s.cards.map((c) => [c.top, c.bottom]));
    expect(s.cards[0].top >= s.bar - 1 && s.cards[0].top < 400, "the first service is not in sight under the bar", s.cards[0].top);
    // Roll back: the page returns to the section and the wheel stops on the first service
    await page.locator(".svc-turn").scrollIntoViewIfNeeded();
    await page.locator(".svc-turn").tap();
    await page.waitForTimeout(100);
    const early2 = await page.evaluate(() => { const t = document.querySelector(".svc-turn"); return { open: t.getAttribute("aria-expanded"), label: t.getAttribute("aria-label"), rot: parseFloat(getComputedStyle(t.querySelector(".arr")).rotate) }; });
    expect(early2.open === "false" && early2.label === "Show all services as a list" && early2.rot >= 90, "aria-expanded, the label or the arrow did not change within 100ms of the tap that closes the list", early2);
    await page.waitForTimeout(5100);
    s = await state();
    expect(s.live === "wheel" && s.open === "false", "the arrow did not roll the wheel back", s.live);
    await page.waitForTimeout(2500);
    const shut2 = await page.evaluate(() => { const t = document.querySelector(".svc-turn"); return { w: t.getBoundingClientRect().width, fw: document.querySelector("#service-software").getBoundingClientRect().width, rot: getComputedStyle(t.querySelector(".arr")).rotate, v: getComputedStyle(t.parentElement).getPropertyValue("--shutter-w").trim() }; });
    expect(shut2.rot === "270deg" && shut2.w < shut2.fw - 4 && Math.abs(shut2.w - parseFloat(shut2.v)) < 0.5, "the shutter did not narrow to the turned-in card's width, arrow down, after the roll back", shut2);
    expect(Math.abs(s.section - s.bar) < 24, "the page did not return to the services heading", [s.section, s.bar]);
    expect(front(s) === "service-software", "the wheel did not stop on the first service", front(s));
    expect(!errors.length, "the page logged errors", errors);
  } finally { await context.close(); }
  for (const options of [{ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { reducedMotion: "no-preference", viewport: { width: 844, height: 390 } }, { reducedMotion: "no-preference", viewport: { width: 1366, height: 900 } }]) {
    const { page, context } = await open(options);
    try {
      await page.waitForLoadState("load");
      const on = await page.evaluate(() => [document.querySelector("#svc-rail").hasAttribute("data-svc-live"), !!document.querySelector(".svc-turn")]);
      expect(!on[0] && !on[1], `the wheel or its arrow is on at ${options.viewport.width}x${options.viewport.height}${options.reducedMotion ? "" : " with reduced motion"}`, on);
    } finally { await context.close(); }
  }
});

// ---- CP-16: the code section lists neon1's repositories and the tools in folds; every row says whether it is
// public or private and names its license, public rows open GitHub in a new tab, and private rows link nowhere ----
check("browser", "products: 1NEON starts open, bright and the three groups start closed, all open with their arrows turned, every row names a license, public rows (education ones included) open GitHub in a new tab, private rows link nowhere, any other row opens the Knowledge Center", async () => {
  const { page, context, errors } = await open();
  try {
    await page.locator("#products").scrollIntoViewIfNeeded();
    const folds = page.locator("#products details.fold");
    expect((await folds.count()) === 5, "there aren't five folds");
    expect((await folds.evaluateAll((all) => all.map((d) => +d.open).join(""))) === "10000", "1NEON alone should start open");
    for (let i = 0; i < 5; i++) {
      if (!(await folds.nth(i).evaluate((d) => d.open))) await folds.nth(i).locator(":scope > summary").click();
      await page.waitForTimeout(400);
      expect(await folds.nth(i).evaluate((d) => d.open && getComputedStyle(d.querySelector(":scope > summary"), "::after").transform !== "none"), "a group did not open with its arrow turned");
    }
    const rows = await page.$$eval("#products .repo", (rs) => rs.map((r) => ({ state: r.querySelector(".state").textContent, links: [...r.querySelectorAll("a")].map((a) => [a.href, a.target, a.rel]) })));
    expect(rows.length >= 8, "rows are missing", rows);
    for (const r of rows) {
      // A license placeholder (TBD) or a missing one fails here, so no row ships without its real license
      expect(/ · (MIT|Apache-2\.0|CC BY-SA 4\.0|CC BY-ND 4\.0|FSL-1\.1)/.test(r.state) && !/TBD/.test(r.state), "a row doesn't name its license", r);
      // The section says all of it is public, so a row opens its repository on GitHub in a new tab (a row that links elsewhere is a teaching row and opens the Knowledge Center in place)
      if (r.links.length === 1 && /^https:\/\/github\.com\/neon1llc\//.test(r.links[0][0])) expect(r.links[0][1] === "_blank" && /noopener/.test(r.links[0][2]), "a row doesn't open GitHub in a new tab", r);
      else expect(r.links.length === 1 && new URL(r.links[0][0]).pathname.startsWith("/knowledge/") && !r.links[0][1], "a teaching row doesn't open the Knowledge Center in place", r);
    }
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// ---- SITE-05: a case study owns the screen while open ----
// Where focus is, whether it sits inside the panel, and whether the page behind is inert
const caseState = (page) => page.evaluate(() => {
  const a = document.activeElement, panel = document.querySelector(".case-panel");
  return {
    open: !document.getElementById("caseLayer").hidden,
    locked: document.body.classList.contains("case-open") || document.documentElement.classList.contains("case-lock"),
    inPanel: panel.contains(a), onPanel: a === panel,
    focused: a.dataset.case || a.className || a.tagName,
    inert: ["header", ".awake", ".top", ".rainctl"].map((s) => document.querySelector(s).inert),
    last: a === [...panel.querySelectorAll("a[href], button")].pop(),
  };
});

check("browser", "case: Shift+Tab from the panel, full Tab cycle, Escape, and focus back on the opener", async () => {
  const { page, context, errors } = await open();
  try {
    await page.locator("[data-case=accounting]").focus();
    await page.keyboard.press("Enter");
    let s = await caseState(page);
    expect(s.open && s.onPanel, "focus did not move to the open panel", s);
    expect(s.inert[1] && s.inert[3] && !s.inert[0] && !s.inert[2], "the page behind the panel is not inert, or the top bar is", s.inert);
    await page.keyboard.press("Shift+Tab");
    s = await caseState(page);
    expect(s.inPanel && s.last, "Shift+Tab from the panel left it or missed its last control", s);
    const count = await page.locator(".case-panel").evaluate((p) => p.querySelectorAll("a[href], button").length);
    for (let i = 0; i < count + 2; i++) {
      await page.keyboard.press(i % 3 === 2 ? "Shift+Tab" : "Tab");
      s = await caseState(page);
      expect(s.inPanel, `Tab ${i + 1} left the panel`, s);
    }
    await page.keyboard.press("Escape");
    s = await caseState(page);
    expect(!s.open && !s.locked && s.focused === "accounting", "Escape did not close and return focus to the opener", s);
    expect(!s.inert[0] && !s.inert[1], "the page stayed inert after closing", s.inert);
    await page.keyboard.press("Escape");
    expect(!(await caseState(page)).open, "a second Escape reopened or broke the panel");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// Chrome jumps to an address's mark by itself, after the page's script has run, so the jump alone must land an old group's address
// where its new group's own address lands: the title clear of the bars
check("browser", "knowledge: an old group's address lands where its new group's does, without scripts", async () => {
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const { page, context } = await open({ viewport: { width, height }, javaScriptEnabled: false }, "/knowledge/");
    try {
      const base = page.url().split("#")[0];
      const pairs = await page.locator(".kc-old").evaluateAll((els) => els.map((e) => [e.id, e.parentElement.id]));
      const top = async (hash, shelf) => {
        await page.goto("about:blank");
        await page.goto(`${base}#${hash}`);
        return page.locator(`#${shelf}-h`).evaluate((h) => Math.round(h.getBoundingClientRect().top));
      };
      for (const [old, now] of pairs) {
        const [a, b] = [await top(old, now), await top(now, now)];
        expect(Math.abs(a - b) <= 1, `${width}: #${old} and #${now} land apart`, { old: a, now: b });
      }
    } finally { await context.close(); }
  }
});

// A phone's "more" button opens a shelf and nothing may end up lying over the page: every link on screen still takes its own tap
check("browser", "knowledge: after every more button, links still take taps (phone)", async () => {
  const { page, context } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, "/knowledge/");
  try {
    await page.waitForTimeout(600);
    const buttons = await page.locator(".kc-all").count();
    expect(buttons > 0, "no more buttons on the phone Knowledge Center", buttons);
    // Opened one at a time and left open, as a reader would
    for (let i = 0; i < buttons; i++) {
      const button = page.locator(".kc-all").nth(i);
      await button.evaluate((b) => b.scrollIntoView({ block: "center", behavior: "instant" }));
      await button.click();
      expect((await button.getAttribute("aria-expanded")) === "true", "a more button did not open its shelf", i);
      const covered = await page.evaluate(async () => {
        const bad = [];
        for (const a of document.querySelectorAll("main a[href], main button")) {
          if (!a.checkVisibility()) continue;
          a.scrollIntoView({ block: "center", behavior: "instant" });
          const r = a.getClientRects()[0];
          if (!r || r.left >= innerWidth || r.right <= 0) continue;
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (hit && !a.contains(hit) && !hit.closest(".kc-shelves, .n1-bar, .n1chat-launch")) bad.push(`${a.textContent.trim().slice(0, 30)} under ${hit.tagName}.${hit.className}`);
        }
        return bad.slice(0, 5);
      });
      expect(!covered.length, `something covers the page after more button ${i + 1}`, covered);
    }
    const last = page.locator(".kc-shelf.unfolded a.kc-card, .kc-shelf.unfolded .kc-cards a").last();
    await last.evaluate((a) => a.scrollIntoView({ block: "center", behavior: "instant" }));
    const href = await last.getAttribute("href");
    await last.click({ timeout: 5000 });
    await page.waitForURL((u) => u.pathname === href, { timeout: 5000 });
  } finally { await context.close(); }
});

// For the checks below, in the page before it loads: the dots' canvas keeps each frame, so it can be read at any time, and dotsAlpha() reads how opaque every pixel is. `chip` false leaves
// the dots without WebGL
const dotsKept = (chip) => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, options) {
    if (kind === "webgl" && this.className === "hero-sea") return chip ? get.call(this, kind, { ...options, preserveDrawingBuffer: true }) : null;
    return get.call(this, kind, options);
  };
  window.dotsAlpha = () => {
    const c = document.querySelector(".hero-sea"), o = document.createElement("canvas"); o.width = c.width; o.height = c.height;
    const g = o.getContext("2d"); g.drawImage(c, 0, 0);
    return g.getImageData(0, 0, o.width, o.height).data.filter((v, i) => i % 4 === 3);
  };
};

// The pool behind the first screen (shared/sea.js): it covers the window from edge to edge without widening the page, is never fully opaque, moves, rests once the hero is off screen,
// is drawn still with motion off, and is not there under Matrix
check("browser", "home: the dots behind the hero cover the window, move, rest off screen and with motion off, and are not in Matrix", async () => {
  const read = (page) => page.evaluate(() => {
    const c = document.querySelector(".hero-sea"), r = c.getBoundingClientRect(), d = window.dotsAlpha();
    let sum = 0, max = 0; for (let i = 0; i < d.length; i++) { sum = (sum * 31 + d[i]) | 0; if (d[i] > max) max = d[i]; }
    return { sum, max: max / 255, left: r.left, right: r.right, page: document.documentElement.clientWidth, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, shown: getComputedStyle(c).display !== "none" };
  });
  for (const [width, height, reducedMotion] of [[390, 844, "no-preference"], [1440, 900, "no-preference"], [1440, 900, "reduce"]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, reducedMotion });
    try {
      await page.addInitScript(dotsKept, true);
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector(".hero-sea.on");
      await page.waitForTimeout(900);
      const a = await read(page); await page.waitForTimeout(500); const b = await read(page);
      expect(a.shown && a.max > 0.2 && a.max < 0.9, `${width}: the dots are missing or opaque`, a);
      const frosted = () => page.evaluate(() => getComputedStyle(document.querySelector(".n1-bar")).backdropFilter.includes("blur"));
      expect(!(await frosted()), `${width}: the bar blurs the moving dots at the top, over half of the landing's graphics work`);
      expect(Math.abs(a.left) < 1 && Math.abs(a.right - a.page) < 1 && a.over <= 0, `${width}: the dots do not cover the window exactly`, a);
      expect((a.sum !== b.sum) === (reducedMotion === "no-preference"), `${width} ${reducedMotion}: the water ${a.sum === b.sum ? "does not move" : "moves with reduced motion"}`);
      await page.keyboard.press("Shift"); // a reloaded page holds its place until a person acts (js/scroll-memory.js)
      await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; scrollTo(0, innerHeight * 3); });
      await page.waitForTimeout(600);
      const c = await read(page); await page.waitForTimeout(400); const d = await read(page);
      expect(c.sum === d.sum, `${width}: the water still runs off screen`);
      expect(await frosted(), `${width}: the bar is not frosted over the page's words`);
      await page.evaluate(() => { document.documentElement.dataset.effects = "matrix"; });
      const under = await page.evaluate(() => { const c = document.querySelector(".hero-sea"); return { shown: getComputedStyle(c).display !== "none", held: c.width * c.height }; });
      expect(!under.shown && !under.held, `${width}: the dots show, or keep their canvas, under Matrix`, under);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// The dots keep clear of the letters over them by their shape (shared/sea.js, shape()): none within 4px of a letter, logo, or icon, and no box cleared around them either
check("browser", "home: no dot touches a letter over the pool, and the room around the words follows their shape", async () => {
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, reducedMotion: "reduce" });
    try {
      await page.addInitScript(dotsKept, true);
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector(".hero-sea.on");
      await page.waitForTimeout(900);
      const got = await page.evaluate(async () => {
        const { shape } = await import("/shared/sea.js"), cv = document.querySelector(".hero-sea"), r = cv.getBoundingClientRect(), dots = window.dotsAlpha();
        const words = [...document.querySelectorAll(".hero-ink .pf-lead, .hero-ink .pitch-links > *, .hero .pf-lead, .hero .pitch-links > *")];
        const near = (room, join) => { const s = shape({ room, join }); s.look(words); const c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; const g = c.getContext("2d"); g.drawImage(s.lay(r.left + scrollX, r.top + scrollY, r.width, r.height), 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 3); };
        const close = near(4, 1), around = near(40, 1); let touching = 0, beside = 0, letters = 0;
        for (let i = 0; i < dots.length; i++) { if (close[i] > 250) { letters++; if (dots[i] > 8) touching++; } else if (around[i] > 250 && dots[i] > 8) beside++; }
        return { words: words.length, letters, touching, beside };
      });
      expect(got.words && got.letters > 1000 && !got.touching, `${width}: dots touch the words over them`, got);
      expect(got.beside > 200, `${width}: a wide patch around the words is bare`, got);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// The dots have two drawings (shared/sea.js, dots()): both must put the same picture on the page
check("gpu", "home: the graphics chip and the plain canvas draw the same dots, in light and dark", async () => {
  for (const colorScheme of ["light", "dark"]) {
    const seen = {};
    for (const kind of ["chip", "plain"]) {
      const { page, context, errors } = await open({ viewport: { width: 800, height: 500 }, deviceScaleFactor: 2, reducedMotion: "reduce", colorScheme });
      try {
        await page.addInitScript(dotsKept, kind === "chip");
        await page.reload({ waitUntil: "load" });
        await page.waitForSelector(".hero-sea.on");
        await page.waitForTimeout(1000);
        const got = await page.evaluate(() => { const c = document.querySelector(".hero-sea"); return { chip: !c.getContext("2d"), a: [...window.dotsAlpha()] }; });
        expect(got.chip === (kind === "chip"), `${kind}: the dots took the other drawing`);
        expect(!errors.length, "page errors", errors);
        seen[kind] = got.a;
      } finally { await context.close(); }
    }
    const { chip, plain } = seen, sum = (l) => l.reduce((t, v) => t + v, 0);
    const far = chip.filter((v, i) => Math.abs(v - plain[i]) > 48).length;
    expect(sum(plain) > 0 && chip.length === plain.length && Math.abs(sum(chip) / sum(plain) - 1) < .04 && far < chip.length / 1e4, `${colorScheme}: the two drawings differ`, { chip: sum(chip), plain: sum(plain), far });
  }
});

// A cursor or a finger on that pool: the file is served with the swell and the words' push at zero, so any change in the dots is the pointer's. A mouse passing over does nothing, a move with its button held leaves a wake, a pointer at rest adds
// nothing and the water settles, a tap rings, motion off ignores it all, and none of it takes a finger's scroll, a swipe of the words, or a link
check("browser", "home: a held mouse or a finger leaves a wake in the dots as it moves, a tap a ring, a hover or a still one nothing, and scrolling, swiping and the links are left alone", async () => {
  const ink = (page) => page.evaluate(() => {
    const d = window.dotsAlpha();
    let sum = 0, frame = 2166136261;
    for (let i = 0; i < d.length; i++) { sum += d[i]; frame = Math.imul(frame ^ d[i], 16777619); }
    return { sum, frame };
  });
  // Matching totals can hide movement in opposite parts of the pool, so calm needs a steady full alpha image.
  for (const [name, options] of [["cursor", { viewport: { width: 1280, height: 800 }, reducedMotion: "no-preference" }], ["finger", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference" }]]) {
    const { page, context, errors } = await open(options);
    try {
      await page.addInitScript(dotsKept, true);
      let bare = 0;
      // By their names in the list of forces, which a build keeps
      await page.route("**/shared/sea.js*", async (r) => {
        const response = await r.fetch(), body = await response.text();
        const out = body.replace(/\b(push|swell): ?0?\.\d+/g, (m, name) => { bare++; return `${name}:0`; });
        return r.fulfill({ response, body: out });
      });
      await page.reload({ waitUntil: "load" });
      expect(bare === 2, "the swell and the push were not found to zero", bare);
      await page.waitForSelector(".hero-sea.on");
      const cdp = await context.newCDPSession(page), finger = name === "finger";
      const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      const { width, height } = options.viewport, y = height - 180;
      const stroke = async () => {
        if (finger) await touch("touchStart", width * .15, y); else await page.mouse.move(width * .15, y);
        for (let i = 1; i <= 16; i++) { const x = width * (.15 + .7 * i / 16); if (finger) await touch("touchMove", x, y); else await page.mouse.move(x, y); await page.waitForTimeout(16); }
      };
      const calm = async () => {
        let previous, stable = 0;
        for (let i = 0; i < 40; i++) {
          await page.waitForTimeout(400);
          const current = await ink(page);
          stable = current.frame === previous?.frame ? stable + 1 : 0;
          if (stable === 2) return current;
          previous = current;
        }
        return { sum: NaN, frame: null };
      };
      await page.waitForTimeout(400);
      const rest = await calm();
      if (!finger) {
        await stroke(); await page.waitForTimeout(120);
        expect((await ink(page)).frame === rest.frame, "the dots answer a mouse that only passes over");
        await page.mouse.move(width * .15, y); await page.mouse.down();
      }
      await stroke(); await page.waitForTimeout(120);
      const wake = await ink(page);
      expect(Math.abs(wake.sum / rest.sum - 1) > .01, `${name}: a move leaves no wake`, { rest, wake });
      const after = await calm(); // the cursor or finger is still there, at rest
      expect(Math.abs(after.sum / rest.sum - 1) < .01, `${name}: the water does not settle under a still ${name}`, { rest, after });
      if (finger) { await touch("touchEnd"); await page.touchscreen.tap(width / 2, y); } else { await page.mouse.up(); await page.mouse.click(width / 2, y); }
      await page.waitForTimeout(300);
      const ring = await ink(page);
      expect(Math.abs(ring.sum / after.sum - 1) > .01, `${name}: a tap leaves no ring`, { after, ring });
      const free = await page.evaluate(() => [...document.querySelectorAll(".pitch-links a")].every((a) => { const r = a.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("a") === a; }));
      expect(free, `${name}: something covers a link`);
      await page.evaluate(() => { document.documentElement.dataset.motion = "off"; }); await page.waitForTimeout(1000);
      const off = await ink(page); await stroke(); await page.waitForTimeout(200);
      expect((await ink(page)).frame === off.frame, `${name}: the dots answer with motion off`);
      if (finger) {
        await touch("touchEnd");
        await page.evaluate(() => { document.documentElement.dataset.motion = "on"; });
        const strip = await page.evaluate(() => { const e = document.getElementById("pfStrip"), r = e.getBoundingClientRect();
          // How far the words travel, leaving out the row's jump back to its middle copy, which on a slow machine lands before the next line reads it
          let last = e.scrollLeft; window.travel = 0;
          e.addEventListener("scroll", () => { const d = Math.abs(e.scrollLeft - last); last = e.scrollLeft; if (d < 400) window.travel += d; });
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
        // Touch events, not DevTools' made-up scroll gesture, which moves nothing in headless Chromium on Linux
        const swipe = async (x, y, dx, dy) => { await touch("touchStart", x, y); for (let i = 1; i <= 10; i++) { await touch("touchMove", x + dx * i / 10, y + dy * i / 10); await page.waitForTimeout(16); } await touch("touchEnd"); await page.waitForTimeout(400); };
        await swipe(strip.x + 90, strip.y, -200, 0);
        expect(await page.evaluate(() => window.travel) > 60, "a swipe no longer moves the words");
        await swipe(width / 2, y, 0, -300);
        expect(await page.evaluate(() => scrollY) > 200, "a finger on the dots no longer scrolls the page");
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// The room between the parts of Sentinel's pitch is the same by ink: from the bottom of "neon1" to the top of "engineering for" (A), and from the bottom of the strip's letters (the line's own descender depth when a
// word with a "p" or "y" is in the middle) to the links, or to the box to say what you need and from that box to the links. Chromium rounds each text run's baseline to a whole pixel, so it is held to 1.25px (1.5px on Linux, whose headless Chromium also snaps each letter to a whole pixel; measured worst 1.38px in CI), not 0.5
async function pitchInk(page, sel, x0, x1) {
  // A screenshot with only the parts matching show visible
  const shot = async (show) => (await page.evaluate((show) => {
    document.querySelectorAll(".hero-sea, .hero-pane .brand, .pf-lead, .pf-strip, .pitch-links").forEach((e) => { e.style.visibility = "hidden"; });
    document.querySelectorAll(show).forEach((e) => { e.style.visibility = "visible"; });
  }, show), (await page.screenshot()).toString("base64"));
  const blank = await shot("#none"), one = await shot(sel);
  const [y0, y1] = await page.evaluate(() => [document.querySelector(".n1-bar").getBoundingClientRect().bottom, document.querySelector(".hero").getBoundingClientRect().bottom]);
  return page.evaluate(async ([a, b, y0, y1, x0, x1]) => {
    const dec = async (x) => { const img = await createImageBitmap(new Blob([Uint8Array.from(atob(x), (c) => c.charCodeAt(0))], { type: "image/png" })); const c = new OffscreenCanvas(img.width, img.height), g = c.getContext("2d"); g.drawImage(img, 0, 0); return { w: img.width, d: g.getImageData(0, 0, img.width, img.height).data }; };
    const A = await dec(a), B = await dec(b), k = A.w / innerWidth;
    let first = -1, last = -1;
    for (let y = Math.ceil(y0 * k); y < Math.floor(y1 * k); y++) {
      let hit = false;
      for (let x = Math.floor(x0 * k); x < Math.floor(x1 * k) && !hit; x++) { const i = (y * A.w + x) * 4; hit = Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]) > 150; }
      if (hit) { if (first < 0) first = y; last = y; }
    }
    return { top: first / k, bottom: (last + 1) / k };
  }, [blank, one, y0, y1, x0, x1]);
}
// What the strip's measures are made of, for a failure message: each word's box, margin and transform, the font in use and whether it is loaded, and the bearings a canvas reads for the three words around the middle one
async function strip_debug(page, i) {
  return page.evaluate((i) => {
    const ws = [...document.querySelectorAll(".pf-w")], cs = getComputedStyle(ws[i].firstChild);
    const out = { font: cs.fontFamily, weight: cs.fontWeight, size: cs.fontSize, ls: cs.letterSpacing, kern: cs.fontKerning, render: cs.textRendering, loaded: document.fonts.check(`${cs.fontWeight} 20px Figtree`), bear: document.getElementById("pfStrip").dataset.bear, faces: [...document.fonts].map((f) => f.family + ":" + f.status).slice(0, 6), words: [] };
    for (const j of [i - 1, i, i + 1]) {
      const w = ws[j], t = w.firstChild, r = w.getBoundingClientRect(), q = t.getBoundingClientRect();
      out.words.push({ text: w.textContent.trim(), box: [+r.left.toFixed(2), +r.right.toFixed(2)], span: [+q.left.toFixed(2), +q.right.toFixed(2)], margin: w.style.marginLeft, transform: t.style.transform });
    }
    return out;
  }, i);
}
// The ink of one strip word, left and right, with the strip's fade and the other words hidden: where its letters start and end across the screen
async function wordInk(page, index, width) {
  // A screenshot with only the pitch word at index show visible
  const shot = async (show) => (await page.evaluate(([show]) => {
    document.querySelectorAll(".hero-sea, .hero-pane .brand, .pf-lead, .pf-strip, .pitch-links, #pitchAskWrap").forEach((e) => { e.style.visibility = "hidden"; });
    document.querySelectorAll(".pf-w").forEach((e, i) => { e.style.visibility = i === show ? "visible" : "hidden"; e.firstChild.style.opacity = "1"; });
  }, [show]), (await page.screenshot()).toString("base64"));
  const blank = await shot(-1), one = await shot(index);
  const y = await page.evaluate(() => { const r = document.getElementById("pfStrip").getBoundingClientRect(); return [r.top, r.bottom]; });
  return page.evaluate(async ([a, b, y0, y1, w]) => {
    const dec = async (x) => { const img = await createImageBitmap(new Blob([Uint8Array.from(atob(x), (c) => c.charCodeAt(0))], { type: "image/png" })); const c = new OffscreenCanvas(img.width, img.height), g = c.getContext("2d"); g.drawImage(img, 0, 0); return { w: img.width, d: g.getImageData(0, 0, img.width, img.height).data }; };
    const A = await dec(a), B = await dec(b), k = A.w / innerWidth;
    let l = -1, r = -1;
    for (let x = 0; x < Math.floor(w * k); x++) {
      let hit = false;
      for (let y = Math.floor(y0 * k); y < Math.floor(y1 * k) && !hit; y++) { const i = (y * A.w + x) * 4; hit = Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]) > 150; }
      if (hit) { if (l < 0) l = x; r = x; }
    }
    return l < 0 ? null : { l: l / k, r: (r + 1) / k };
  }, [blank, one, y[0], y[1], width]);
}
// With scripts off nothing sets the look, so the first screen's rules for the strip do not apply; the page must still fit the screen (the words are one long row) and show "you"
check("browser", "home: with scripts off the landing fits the screen at 320, 390 and 1440 and the line reads engineering for you", async () => {
  for (const [width, height] of [[320, 568], [390, 844], [1440, 900]]) {
    const { page, context } = await open({ viewport: { width, height }, javaScriptEnabled: false });
    try {
      await page.waitForLoadState("load");
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, iw: innerWidth, words: [...document.querySelectorAll(".pitch-for .pf-w")].filter((w) => w.getBoundingClientRect().width > 0).map((w) => w.textContent.trim()) }));
      expect(m.sw <= m.iw && m.bw <= m.iw, `${width}: scripts off, the page is ${m.sw}px wide in a ${m.iw}px screen`, m);
      expect(m.words.length === 1 && m.words[0] === "you", `${width}: scripts off, the line shows only "you"`, m);
    } finally { await context.close(); }
  }
});

check("browser", "home: the strip's gaps either side of the middle word are the same by ink for every word (1px), and a key press settles it centered with motion on (phone and wide)", async () => {
  // 1px, and 1.25px on Linux: headless Chromium there has no subpixel text positioning, so each letter's advance snaps to a whole pixel and a word's drawn ink lands up to half a pixel off
  // from where the unrounded scan puts it (reproduced in the CI image, mcr.microsoft.com/playwright, as 48.25px against 47.00px). Mac, with fractional text, keeps 1px
  const tol = process.platform === "linux" ? 1.25 : 1;
  for (const [width, height, touch] of [[390, 844, true], [1440, 900, false]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, deviceScaleFactor: 4, hasTouch: touch, isMobile: touch, reducedMotion: "reduce", init: () => { try { localStorage.setItem("neon1.style", "sentinel"); } catch {} } });
    try {
      await page.waitForLoadState("load");
      await page.evaluate(() => document.fonts.load('600 200px Figtree', "engineering you"));
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(600);
      await page.evaluate(() => { for (const e of document.querySelectorAll("*")) if (!e.closest(".n1-bar") && getComputedStyle(e).position === "fixed") e.style.visibility = "hidden"; });
      await page.focus("#pfStrip");
      const mid = () => page.evaluate(() => { const s = document.getElementById("pfStrip"), r = s.getBoundingClientRect(), c = r.left + r.width / 2, ws = [...s.querySelectorAll(".pf-w")]; let b = null; ws.forEach((w, i) => { const q = w.getBoundingClientRect(), d = Math.abs(q.left + q.width / 2 - c); if (!b || d < b.d) b = { d, i, t: w.textContent.trim() }; }); return b; });
      const seen = new Set();
      for (let k = 0; k < 8; k++) {
        const cur = await mid();
        seen.add(cur.t);
        const [left, me, right] = [await wordInk(page, cur.i - 1, width), await wordInk(page, cur.i, width), await wordInk(page, cur.i + 1, width)];
        const gl = me.l - left.r, gr = right.l - me.r;
        expect(Math.abs(gl - gr) <= tol, `${width}: around "${cur.t}" the gap is ${gl.toFixed(2)}px on the left and ${gr.toFixed(2)}px on the right (tolerance ${tol}px)`, { gl, gr, left, me, right, dbg: await strip_debug(page, cur.i) });
        await page.evaluate(() => { document.querySelectorAll(".hero-pane .brand, .pf-lead, .pf-strip, .pitch-links, #pitchAskWrap, .pf-w").forEach((e) => { e.style.visibility = ""; }); });
        await page.focus("#pfStrip");
        await page.keyboard.press("ArrowRight");
        await page.waitForTimeout(250);
      }
      expect(seen.size === 8, `${width}: every word was the middle word`, [...seen]);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
    // with motion on, a press of a key (and a swipe's end) settles the next word centered, as it does without
    const m = await open({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: "no-preference", init: () => { try { localStorage.setItem("neon1.style", "sentinel"); } catch {} } });
    try {
      await m.page.waitForLoadState("load");
      await m.page.waitForTimeout(500);
      await m.page.focus("#pfStrip");
      const off = () => m.page.evaluate(() => { const s = document.getElementById("pfStrip"), r = s.getBoundingClientRect(), c = r.left + r.width / 2; let b = 1e9; for (const w of s.querySelectorAll(".pf-w")) { const q = w.getBoundingClientRect(); b = Math.min(b, Math.abs(q.left + q.width / 2 - c)); } return b; });
      for (const key of ["ArrowRight", "ArrowRight", "ArrowLeft"]) {
        await m.page.keyboard.press(key);
        await m.page.waitForTimeout(850);
        const o = await off();
        expect(o < 1, `${width}: after ${key} with motion the nearest word is ${o.toFixed(2)}px off the middle, not centered`, o);
      }
    } finally { await m.context.close(); }
  }
});

check("browser", "home: Sentinel's pitch has one room between its parts by ink: neon1 to engineering for, strip to links, strip to box, box to links (320 to 1440, box closed and open)", async () => {
  for (const [width, height, touch] of [[320, 568, true], [390, 844, true], [430, 932, true], [1024, 768, false], [1440, 900, false]]) {
    for (const isOpen of [false, true]) {
      const { page, context, errors } = await open({ viewport: { width, height }, deviceScaleFactor: 4, hasTouch: touch, isMobile: touch, reducedMotion: isOpen ? "reduce" : "no-preference", init: () => { try { localStorage.setItem("neon1.style", "sentinel"); } catch {} } });
      try {
        await page.waitForLoadState("load");
        await page.waitForTimeout(600);
        const word = isOpen ? "you" : "parents";
        if (!isOpen) {
          await page.focus("#pfStrip");
          for (let i = 0; i < 14 && (await page.evaluate(() => { const s = document.getElementById("pfStrip"), r = s.getBoundingClientRect(), c = r.left + r.width / 2; let b = null; for (const el of s.querySelector(".pf-track").children) { const q = el.getBoundingClientRect(), m = q.left + q.width / 2; if (!b || Math.abs(m - c) < Math.abs(b.m - c)) b = { m, t: el.textContent.trim() }; } return b.t; })) !== word; i++) { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(550); }
          await page.evaluate(() => { const ev = new Event("touchstart"); ev.touches = []; document.getElementById("pfStrip").dispatchEvent(ev); });
          await page.waitForTimeout(700);
        } else await page.waitForTimeout(400);
        const cur = await page.evaluate(() => { const s = document.getElementById("pfStrip"), r = s.getBoundingClientRect(), c = r.left + r.width / 2; let b = null; for (const el of s.querySelector(".pf-track").children) { const q = el.getBoundingClientRect(), m = q.left + q.width / 2; if (!b || Math.abs(m - c) < Math.abs(b.m - c)) b = { m, l: q.left, r: q.right, t: el.textContent.trim() }; } const i = document.getElementById("pitchAskIn").getBoundingClientRect(); return { ...b, inp: [i.top, i.bottom] }; });
        await page.evaluate(() => { for (const e of document.querySelectorAll("*")) if (!e.closest(".n1-bar") && getComputedStyle(e).position === "fixed") e.style.visibility = "hidden"; });
        expect(cur.t === word, `${width}: the strip is not on ${word}`, cur);
        const brand = await pitchInk(page, ".hero-pane .brand", 0, width), lead = await pitchInk(page, ".pf-lead", 0, width), strip = await pitchInk(page, ".pf-strip", cur.l, cur.r), links = await pitchInk(page, ".pitch-links", 0, width);
        const A = lead.top - brand.bottom;
        const gaps = isOpen ? { "strip to box": cur.inp[0] - strip.bottom, "box to links": links.top - cur.inp[1] } : { "strip to links": links.top - strip.bottom };
        for (const [name, g] of Object.entries(gaps)) expect(Math.abs(g - A) <= (process.platform === "linux" ? 2 : 1.25), `${width} ${isOpen ? "open" : "closed"}: ${name} is ${g.toFixed(2)}px, not the ${A.toFixed(2)}px between neon1 and engineering for`, { A, gaps });
        expect(!errors.length, "page errors", errors);
      } finally { await context.close(); }
    }
  }
});

// The look can change with the page open: Matrix saved, page reloaded, then Sentinel chosen, the strip (which had no size while the pitch was not shown) is measured again and runs from the start; and
// the browser bar's tint, the page's ground, and its color scheme follow every switch (the first paint matches what is saved)
// A phone on a slow connection (400 kbps, 400 ms): the menu answers a tap as soon as its button shows, from the first tap on; a second tap closes it
async function slowMenu(path, waitForMotion) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: 50000, uploadThroughput: 50000 });
    await page.goto(origin + path, { waitUntil: "commit" });
    const t0 = Date.now();
    await page.waitForFunction(() => { const b = document.getElementById("menuBtn"); if (!b) return false; const r = b.getBoundingClientRect(); return r.width > 0 && getComputedStyle(b).visibility !== "hidden" && getComputedStyle(b).display !== "none"; }, null, { timeout: 40000 });
    const shown = Date.now() - t0;
    let opened = -1;
    for (let k = 0; k < 120 && opened < 0; k++) {
      if (await page.evaluate(() => document.getElementById("menuBtn").getAttribute("aria-expanded") === "true")) { opened = Date.now() - t0; break; }
      await page.evaluate(() => document.getElementById("menuBtn").click());
      await page.waitForTimeout(100);
    }
    const state = await page.evaluate(() => ({ expanded: document.getElementById("menuBtn").getAttribute("aria-expanded"), hidden: document.getElementById("menu").hidden }));
    expect(state.expanded === "true" && !state.hidden, `${path}: the menu opened after a tap`, state);
    expect(opened - shown < 900, `${path}: the menu opened ${opened - shown}ms after its button showed (the button showed at ${shown}ms); it waited behind other downloads`, { shown, opened, state });
    if (waitForMotion) { await page.waitForFunction(() => !!window.Motion, null, { timeout: 40000 }); await page.waitForTimeout(500); } // Motion arrives while the menu is open: nothing handles the tap twice
    else await page.waitForTimeout(800);
    await page.evaluate(() => document.getElementById("menuBtn").click());
    await page.waitForTimeout(1200);
    const after = await page.evaluate(() => ({ expanded: document.getElementById("menuBtn").getAttribute("aria-expanded"), hidden: document.getElementById("menu").hidden }));
    expect(after.expanded === "false" && after.hidden, `${path}: a second tap closed the menu`, after);
    return { shown, opened };
  } finally { await context.close(); }
}
check("browser", "home: on a slow phone connection (400 kbps, 400 ms) the menu answers a tap as soon as its button shows, not after Motion and the views download; a second tap closes it", async () => { await slowMenu("/", true); });
check("browser", "knowledge page: on a slow phone connection (400 kbps, 400 ms) the menu answers a tap as soon as its button shows; a second tap closes it", async () => { await slowMenu("/knowledge/engagement/services/", false); });

check("browser", "home: no letter of the strip touches its top or bottom edge, for every word in the middle, at 390 and 1440 (a letter's tip cut off by the strip's clip)", async () => {
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const { page, context } = await open({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: "reduce" });
    try {
      await page.waitForLoadState("load");
      await page.evaluate(() => document.fonts.ready);
      // the drawn dots behind the pitch are not letters
      await page.evaluate(() => document.querySelectorAll("canvas").forEach((c) => { c.style.visibility = "hidden"; }));
      await page.waitForTimeout(1200);
      const seen = [];
      for (let k = 0; k < 8; k++) {
        await page.waitForTimeout(700);
        const info = await page.evaluate(() => { const s = document.getElementById("pfStrip"); s.scrollIntoView({ block: "center" }); const r = s.getBoundingClientRect(), c = r.left + r.width / 2; let best = null; for (const t of s.querySelectorAll(".pf-w")) { const q = t.getBoundingClientRect(), d = Math.abs(q.left + q.width / 2 - c); if (!best || d < best.d) best = { d, t: t.textContent.trim() }; } return { x: r.left, y: r.top, w: r.width, h: r.height, t: best.t }; });
        await page.waitForTimeout(250);
        const buf = await page.screenshot({ clip: { x: info.x, y: info.y, width: info.w, height: info.h } });
        // rows 0 and last of the picture are the strip's own clip edges; a pixel unlike the ground (the most common color) is ink
        const ink = await page.evaluate(async (b64) => { const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode(); const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height; const x = cv.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, im.width, im.height).data; const cnt = {}; for (let i = 0; i < d.length; i += 28) { const kk = d[i] + "," + d[i + 1] + "," + d[i + 2]; cnt[kk] = (cnt[kk] || 0) + 1; } const bg = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0].split(",").map(Number); const row = (y) => { let n = 0; for (let X = 0; X < im.width; X++) { const i = (y * im.width + X) * 4; if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60) n++; } return n; }; return { top: row(0), bottom: row(im.height - 1) }; }, buf.toString("base64"));
        seen.push(info.t);
        expect(ink.top === 0 && ink.bottom === 0, `${width}: "${info.t}" in the middle has ink at the strip's clip edge (top ${ink.top} px, bottom ${ink.bottom} px), so a letter's tip is cut`, { info, ink });
        // the focus ring is not ink: the strip is left before the next look
        await page.focus("#pfStrip"); await page.keyboard.press("ArrowRight");
        await page.evaluate(() => document.activeElement && document.activeElement.blur());
      }
      expect(new Set(seen).size === 8, `${width}: every word took its turn in the middle`, seen);
    } finally { await context.close(); }
  }
});

check("browser", "home: a scroll to the top the page did not start itself sticks in the first seconds, even as the browser's toolbar changes the window's height (a tap on the top bar of a phone's browser)", async () => {
  // both orders: the toolbar's resize before the move to the top has sent its scroll event, and after it
  for (const gap of [0, 200]) {
  const { page, context } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference",
    // who moved the page, for the failure message: a slow runner shows paths a fast one never takes
    init: () => { const to = window.scrollTo; window.__moves = []; window.scrollTo = function (...a) { window.__moves.push(`${Math.round(performance.now())} ${Math.round(a[1] ?? a[0]?.top ?? -1)} ${(new Error().stack.split("\n")[2] || "").trim().replace(/^.*\//, "")}`); return to.apply(this, a); }; } }, "/#craft");
  try {
    await page.waitForLoadState("load");
    // the first four seconds are when the page puts itself back on the remembered spot after a browser's own reset; the timeline is the one that showed it on a phone's WebKit
    // counted from when the page was shown as well: it puts the browser's own moves back for 1.5 s after that, and a slow runner shows it late
    await page.waitForFunction(() => performance.now() > 2900 && performance.now() - performance.getEntriesByType("navigation")[0].loadEventEnd > 1700);
    const there = await page.evaluate(() => Math.round(scrollY)); // opened at #craft: the page rests there
    await page.waitForTimeout(250);
    // in one pass the page is in the middle of putting itself in place (its height just changed) when the tap lands, so the tap's own
    // scroll event is taken for the page's
    const early = await page.evaluate(async (busy) => { if (busy) { document.body.style.minHeight = `${document.body.offsetHeight + 1}px`; await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 20))); } scrollTo(0, 0); return performance.now() - performance.getEntriesByType("navigation")[0].loadEventEnd < 3500; }, gap > 0);
    await page.waitForTimeout(gap);
    for (const h of [778, 844, 778, 844]) { await page.setViewportSize({ width: 390, height: h }); await page.waitForTimeout(60); }
    // and the page growing afterwards (a picture or font arriving late on a slow phone) must not pull it back down either
    await page.evaluate(() => { document.body.style.minHeight = `${document.body.offsetHeight + 40}px`; });
    await page.waitForTimeout(500);
    const y = await page.evaluate(() => Math.round(scrollY));
    expect(there > 100, `opened at #craft the page rests below the top`, { there });
    expect(!early || y <= 2, `scrolled to the top, the page was put back at ${y}px by the return-to-remembered-spot routine`, { y, early, gap, moves: await page.evaluate(() => window.__moves.slice(-6)) });
  } finally { await context.close(); }
  }
});

check("browser", "home: switching looks with the page open: the strip is measured and starts over, the bar's tint and ground follow, through Matrix, Sentinel, light and dark, and a restored page", async () => {
  for (const [width, height, touch] of [[390, 844, true], [1440, 900, false]]) {
    for (const mode of ["light", "dark"]) {
      const { page, context, errors } = await open({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: "no-preference", init: (m) => { if (!sessionStorage.seeded) { sessionStorage.seeded = "1"; try { localStorage.setItem("neon1.style", "matrix"); localStorage.setItem("neon1.mode", m); } catch {} } }, initArg: mode });
      try {
        await page.waitForLoadState("load");
        // The look is the effects layer and the mode. The ground is what the browser paints behind the page: the root's color, or the body's when the root has none
        const snap = () => page.evaluate(() => { const s = document.getElementById("pfStrip"), r = s.getBoundingClientRect(), c = r.left + r.width / 2, ws = [...s.querySelectorAll(".pf-w")]; let near = null; for (const w of ws) { const q = w.getBoundingClientRect(), m = Math.abs(q.left + q.width / 2 - c); if (!near || m < near.m) near = { m, t: w.textContent.trim(), i: ws.indexOf(w) }; } const left = ws.some((w) => { const q = w.getBoundingClientRect(); return q.right <= c - 20 && q.width > 0 && q.right > r.left; }), right = ws.some((w) => { const q = w.getBoundingClientRect(); return q.left >= c + 20 && q.left < r.right; }); const bg = (e) => getComputedStyle(e).backgroundColor, ground = bg(document.documentElement) === "rgba(0, 0, 0, 0)" ? bg(document.body) : bg(document.documentElement); return { look: (([matrix, dark]) => matrix ? (dark ? "plugged" : "awake") : (dark ? "desert-of-the-real" : "providence"))([document.documentElement.dataset.effects === "matrix", document.documentElement.dataset.pairMode === "dark"]), w: Math.round(r.width), open: document.getElementById("pitchAskWrap").classList.contains("is-open"), left, right, scroll: s.scrollLeft, word: near && near.t, html: ground, scheme: getComputedStyle(document.documentElement).colorScheme, meta: document.querySelector('meta[name="theme-color"]').content, metas: document.querySelectorAll('meta[name="theme-color"]').length }; });
        const want = { providence: ["rgb(242, 244, 242)", "light", "#F5F8F4"], "desert-of-the-real": ["rgb(15, 10, 13)", "dark", "#121A14"] };
        const waitForLook = (look) => polled(page, (want) => {
          const matrix = document.documentElement.dataset.effects === "matrix";
          const dark = document.documentElement.dataset.pairMode === "dark";
          const shown = matrix ? (dark ? "plugged" : "awake") : (dark ? "desert-of-the-real" : "providence");
          return shown === want;
        }, look);
        const waitForStrip = () => polled(page, () => {
          const s = document.getElementById("pfStrip"), r = s.getBoundingClientRect(), c = r.left + r.width / 2;
          const ws = [...s.querySelectorAll(".pf-w")];
          const left = ws.some((w) => { const q = w.getBoundingClientRect(); return q.right <= c - 20 && q.width > 0 && q.right > r.left; });
          const right = ws.some((w) => { const q = w.getBoundingClientRect(); return q.left >= c + 20 && q.left < r.right; });
          return r.width > 200 && left && right && !document.getElementById("pitchAskWrap").classList.contains("is-open");
        });
        const to = async (what) => {
          await chooseInSettings(page, "theme", what);
          const look = what === "matrix" ? (mode === "dark" ? "plugged" : "awake") : sentinel;
          await waitForLook(look);
          if (what === "sentinel") await waitForStrip();
        };
        let a = await snap();
        expect(a.look === (mode === "dark" ? "plugged" : "awake"), `${width} ${mode}: not on Matrix at the start`, a);
        const sentinel = mode === "dark" ? "desert-of-the-real" : "providence";
        for (const round of [1, 2]) {
          await to("sentinel");
          a = await snap();
          expect(a.look === sentinel, `${width} ${mode} round ${round}: look`, a);
          expect(a.w > 200 && a.left && a.right && !a.open, `${width} ${mode} round ${round}: after the switch the strip has its width, words on both sides, and the box shut`, a);
          expect(a.html === want[sentinel][0] && a.scheme === want[sentinel][1] && a.meta === want[sentinel][2] && a.metas === 1, `${width} ${mode} round ${round}: ground, scheme and bar tint are Sentinel's`, a);
          await page.waitForTimeout(3200);
          const b = await snap();
          expect(b.scroll !== a.scroll || b.word !== a.word, `${width} ${mode} round ${round}: the strip glides on its own`, { a, b });
          await to("matrix");
          const m = await snap();
          expect(m.look === (mode === "dark" ? "plugged" : "awake") && m.meta === "#0D0208" && m.scheme === "dark", `${width} ${mode} round ${round}: Matrix's ground and tint come back`, m);
        }
        await to("sentinel");
        // light and dark with the strip mid-turn: the width and the words stay, only the colors change
        const before = await snap();
        await page.evaluate(() => document.querySelector(".theme-sw").click());
        await waitForLook(mode === "dark" ? "providence" : "desert-of-the-real");
        await page.waitForTimeout(400);
        // the strip may be between two words for a moment as it re-measures; give it a second to show words on both sides
        let flip = await snap();
        for (let i = 0; i < 6 && !(flip.left && flip.right); i++) { await page.waitForTimeout(200); flip = await snap(); }
        const other = mode === "dark" ? "providence" : "desert-of-the-real";
        expect(flip.look === other && flip.w === before.w && flip.left && flip.right && flip.html === want[other][0] && flip.meta === want[other][2], `${width} ${mode}: the light and dark switch keeps the strip and moves the ground and tint`, { before, flip });
        // a page restored from the back-forward cache starts the run over
        await page.evaluate(() => { document.getElementById("pitchAskWrap").classList.add("is-open"); dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
        await page.waitForTimeout(300);
        const back = await snap();
        expect(!back.open && back.w > 200 && back.left && back.right, `${width} ${mode}: a restored page starts the strip over with the box shut`, back);
        expect(!errors.length, "page errors", errors);
      } finally { await context.close(); }
    }
  }
});

// Matrix's wordmark and slogan are centered by ink in the room between the bar and the screen's foot (the space above and below the letters match)
check("browser", "matrix: the first screen's wordmark and slogan are centered by ink between the bar and the foot (phone and wide)", async () => {
  for (const [width, height, touch] of [[390, 844, true], [430, 932, true], [1024, 768, false], [1200, 800, false], [1440, 900, false]]) {
    const { page, context, errors } = await open({ viewport: { width, height }, deviceScaleFactor: 4, hasTouch: touch, isMobile: touch, init: MATRIX_STYLE });
    try {
      await page.waitForLoadState("load");
      await page.waitForTimeout(900);
      const g = await inkGaps(page, 150); // the wordmark's glow is not ink: the letters are
      // 0.5px; 0.75px at the widths where the wordmark's size is fractional (1024, 1200): the engine puts each of the two text runs' baselines on a whole pixel, so two runs can sit up to a pixel apart from the unrounded center (measured 0.75px at 1024x768, 1200x800; 1100 to 1920 otherwise within 0.25px)
      expect(Math.abs(g.above - g.below) <= ([1024, 1200].includes(width) ? 0.75 : 0.5), `${width}x${height}: Matrix's first screen is not centered by ink`, g);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// Matrix's first paint is near-black before the rest of the styles (and any script but the look's) arrive: the ground comes from css/first.css,
// not css/frame.css or the rain, so a slow connection never shows the browser's light canvas through the veil
check("browser", "matrix: the first paint is near-black with the full stylesheet or all scripts but the look's missing, in light and dark", async () => {
  // A phone's bar height, from the stylesheet; the build writes it in rem
  const [, size, unit] = /--chrome-h-base:\s*([\d.]+)(px|rem)/.exec(fs.readFileSync(path.join(SITE, "shared/neon1.css"), "utf8")) ?? [], barHeight = unit === "rem" ? size * 16 : Number(size);
  for (const [what, blocked] of [["css/frame.css", (u) => /\/css\/frame\.css/.test(u)], ["every stylesheet but first.css", (u) => /\.css(\?|$)/.test(u) && !/first\.css/.test(u)], ["every script but theme.js", (u) => /\.js(\?|$)/.test(u) && !/\/js\/theme\.js/.test(u)]]) {
    for (const mode of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: mode, hasTouch: true, isMobile: true });
      await context.route("**/*", (r) => (r.request().url().startsWith(origin) && !blocked(r.request().url()) ? r.continue() : r.abort()));
      const page = await context.newPage();
      try {
        await page.addInitScript(([m]) => { try { localStorage.setItem("neon1.style", "matrix"); localStorage.setItem("neon1.mode", m); } catch {} }, [mode]);
        await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(400);
        const got = await page.evaluate(() => { const c = getComputedStyle(document.documentElement); const bar = getComputedStyle(document.querySelector(".n1-bar")), skip = document.querySelector(".skip").getBoundingClientRect();
          return { bg: c.backgroundColor, scheme: c.colorScheme, style: document.documentElement.dataset.effects === "matrix" ? "matrix" : "sentinel", barBg: bar.backgroundColor, barH: Math.round(document.querySelector(".n1-bar").getBoundingClientRect().height), skipBottom: Math.round(skip.bottom) }; });
        expect(got.style === "matrix" && got.bg === "rgb(13, 2, 8)" && /dark/.test(got.scheme), `Matrix is not near-black on the first paint with ${what} missing (${mode})`, got);
        // The bar is its glass self at its full height (a phone's, from shared/neon1.css) and the skip link is off screen, before css/frame.css arrives
        expect(got.barBg === "rgba(13, 2, 8, 0.4)" && got.barH === barHeight && got.skipBottom <= 0, `the bar is not right on the first paint with ${what} missing (${mode})`, got);
      } finally { await context.close(); }
    }
  }
});

// Matrix's landing screen is the black rain in both modes, so its words keep one set of colors; paper shades vanish on it
check("browser", "matrix: the landing words read the same in light and dark mode", async () => {
  const colors = {};
  for (const mode of ["light", "dark"]) {
    const { page, context } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, init: ([m]) => { try { localStorage.setItem("neon1.style", "matrix"); localStorage.setItem("neon1.mode", m); localStorage.setItem("neon1.theme.shared", "1"); } catch {} }, initArg: [mode] });
    try {
      await page.waitForTimeout(800);
      colors[mode] = await page.evaluate(() => [".hero-pane .brand .ne", ".tagline"].map((q) => getComputedStyle(document.querySelector(q)).color));
    } finally { await context.close(); }
  }
  expect(String(colors.light) === String(colors.dark), "light mode recolored the landing screen", colors);
});

// A link inside a service card goes where it points with the card closed, to this page's contact or to another page, and
// Back from that page doesn't find the card still open
for (const [label, options] of [["wide", {}], ["phone", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
  check("browser", `case: a link inside a service card closes the card on the way (${label})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options }, "/#services");
    try {
      await page.waitForTimeout(1500);
      // On a phone's wheel a card off to the side comes to the front on the first tap and opens on the next
      const tapOpen = async () => { if (label === "phone") { const spot = await page.evaluate(seen, "#service-workflow"); await page.mouse.click(spot.x, spot.y); } else await page.locator("[data-case=service-workflow]").click(); await page.waitForTimeout(700); if (!(await caseState(page)).open) { await page.locator("[data-case=service-workflow]").click(); await page.waitForTimeout(700); } };
      await tapOpen();
      expect((await caseState(page)).open, "the service card did not open");
      await page.locator('.case-panel a[href="/#contact"]').click();
      await page.waitForTimeout(2200);
      const s = await caseState(page), inContact = await page.evaluate(() => { const c = document.getElementById("contact").getBoundingClientRect(); return c.top < innerHeight && c.bottom > 0; });
      expect(!s.open && !s.locked && inContact, "the card stayed over the page, or the page didn't reach contact", { s, inContact });
      await page.locator("[data-case=service-workflow]").evaluate((b) => b.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(800);
      await tapOpen();
      await page.locator('.case-panel a[href^="/knowledge/"]').first().click();
      await page.waitForURL(/\/knowledge\//);
      await page.waitForTimeout(800);
      await page.goBack();
      await page.waitForTimeout(2000);
      const back = await caseState(page);
      expect(!back.open && !back.locked, "Back found the card still open", back);
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });
}

check("browser", "bar: the menu button is as tall as the mode switch and level with it, and neither moves when the menu opens and closes (390 and 900px)", async () => {
  for (const width of [390, 900]) {
    const { page, context } = await open({ viewport: { width, height: 844 }, hasTouch: width < 600, isMobile: width < 600 }, "/knowledge/");
    try {
      await page.waitForLoadState("load");
      const spots = () => page.evaluate(() => [".theme-sw", "#menuBtn"].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 100) / 100); }));
      const shut = await spots();
      expect(shut[0][3] === shut[1][3] && shut[0][1] === shut[1][1], `${width}: the menu button and the mode switch differ in height or sit at different heights`, shut);
      await page.locator("#menuBtn").click();
      await page.waitForFunction(() => document.querySelector("#menuBtn").textContent.trim() === "close");
      const opened = await spots();
      expect(JSON.stringify(opened) === JSON.stringify(shut), `${width}: the bar moved when the menu opened`, { shut, opened });
      await page.locator("#menuBtn").click();
      await page.waitForFunction(() => document.querySelector("#menuBtn").textContent.trim() === "menu");
      const again = await spots();
      expect(JSON.stringify(again) === JSON.stringify(shut), `${width}: the bar moved when the menu closed`, { shut, again });
    } finally { await context.close(); }
  }
});

// Stillness: pressing anything that opens (the menu, a fold, a popover) moves nothing in its own bar but what it opens, and
// a press again puts everything back. Left, top and width are compared to a hundredth of a pixel; a box that only grows
// taller holds what opened. The same measure as neon1-harness chaos/still.mjs, here on the built site
check("browser", "still: on the landing, the Knowledge Center, a document, the blog and contact, opening and closing any control moves nothing beside it (390 and 1280px)", async () => {
  const boxes = (sel) => {
    const t = document.querySelector(sel);
    if (!t) return null;
    const panel = t.tagName === "SUMMARY" ? t.parentElement : t.getAttribute("aria-controls") ? document.getElementById(t.getAttribute("aria-controls")) : null;
    const root = t.closest("header, nav, [role=toolbar], [role=tablist]") || t.parentElement;
    const out = { "(self-top)": [Math.round((t.getBoundingClientRect().top + scrollY) * 100) / 100] };
    for (const e of [root, ...root.querySelectorAll("*")]) {
      if ((panel && (e === panel || panel.contains(e))) || (t.contains(e) && e !== t) || !e.getClientRects().length || e.closest("#pfStrip")) continue;
      const r = e.getBoundingClientRect(), bits = [];
      for (let x = e; x && x !== root; x = x.parentElement) bits.unshift(`${x.tagName.toLowerCase()}${x.id ? `#${x.id}` : ""}:${[...x.parentElement.children].indexOf(x)}`);
      out[bits.join(">") || "(bar)"] = [r.left + scrollX, r.top + scrollY, r.width].map((n) => Math.round(n * 100) / 100);
    }
    return out;
  };
  const moved = (a, b) => Object.keys(a).filter((k) => b[k] && a[k].some((n, i) => Math.abs(n - b[k][i]) > 0.01)).map((k) => `${k} ${a[k]} to ${b[k]}`);
  for (const width of [390, 1280]) for (const url of ["/", "/knowledge/", "/knowledge/engagement/pricing/", "/blog/", "/contact/"]) {
    const { page, context } = await open({ viewport: { width, height: 844 }, hasTouch: width < 600, isMobile: width < 600 }, url);
    try {
      await page.waitForLoadState("load");
      await page.waitForTimeout(800);
      const press = await page.evaluate(() => [...document.querySelectorAll("header button[aria-expanded], main button[aria-expanded], summary")].filter((e) => e.getClientRects().length && !e.disabled).slice(0, 10).map((e, i) => { e.dataset.still = String(i); return { sel: `[data-still="${i}"]`, label: (e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 40) }; }));
      for (const t of press) {
        const first = await page.evaluate(boxes, t.sel);
        if (!first) continue;
        await page.waitForTimeout(250);
        const shut = await page.evaluate(boxes, t.sel);
        if (!shut) continue;
        for (const k of Object.keys(shut)) if (!first[k] || first[k].some((n, i) => n !== shut[k][i])) delete shut[k];
        const state = () => page.locator(t.sel).evaluate((e) => (e.tagName === "SUMMARY" ? String(e.parentElement.open) : e.getAttribute("aria-expanded"))).catch(() => null);
        const was = await state();
        await page.locator(t.sel).evaluate((e) => e.click()).catch(() => {});
        await page.waitForTimeout(600);
        const opened = await page.evaluate(boxes, t.sel);
        if (!opened) continue;
        // A "show all" button under its own list goes down with the list: what opened is above it, so nothing is compared
        if (opened["(self-top)"][0] !== shut["(self-top)"]?.[0]) { await page.locator(t.sel).evaluate((e) => e.click()).catch(() => {}); continue; }
        expect(!moved(shut, opened).length, `${url} ${width}: "${t.label}" moved its neighbors when pressed`, moved(shut, opened).slice(0, 4));
        if ((await state()) !== was) await page.locator(t.sel).evaluate((e) => e.click()).catch(() => {});
        await page.waitForTimeout(600);
        const again = await page.evaluate(boxes, t.sel);
        if (again) expect(!moved(shut, again).length, `${url} ${width}: "${t.label}" did not put its neighbors back`, moved(shut, again).slice(0, 4));
      }
    } finally { await context.close(); }
  }
});

check("browser", "case: on a phone, the menu button closes an open case study and then opens the menu", async () => {
  const { page, context } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await page.locator("[data-case=migration]").click();
    const box = await page.locator("#menuBtn").boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(400);
    const menuHidden = await page.locator("#menu").evaluate((m) => m.hidden);
    const s = await caseState(page);
    expect(!menuHidden && !s.open && !s.locked, "the menu button did not close the case study and open the menu", { menuHidden, s });
    await page.locator("#menuBtn").click();
    await page.waitForTimeout(400);
    await page.locator("[data-case=migration]").click();
    expect((await caseState(page)).open, "a case study no longer opens after the menu closed");
  } finally { await context.close(); }
});

// Making the page behind the menu inert restyles all of it; done in the frame the menu starts to move, that was a visible stutter
// on phones. So the page behind turns inert only once the menu has finished moving, and the menu itself has no backdrop blur
for (const [style, mode] of [["sentinel", "light"], ["sentinel", "dark"], ["matrix", "light"], ["matrix", "dark"]]) {
  check("browser", `menu: on a phone the page behind turns inert after the menu moves, not as it starts (${style}, ${mode})`, async () => {
    const look = ([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); } catch {} };
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...PHONE });
    try {
      await page.evaluate(look, [style, mode]); await page.reload({ waitUntil: "load" }); await page.waitForTimeout(1200);
      const state = () => page.evaluate(() => ({ shown: !document.getElementById("menu").hidden, inert: !!document.querySelector(".top")?.inert, blur: getComputedStyle(document.getElementById("menu")).backdropFilter }));
      const atOpen = await page.evaluate(() => { document.getElementById("menuBtn").click(); return { shown: !document.getElementById("menu").hidden, inert: !!document.querySelector(".top")?.inert }; });
      expect(atOpen.shown && !atOpen.inert, "the page behind turned inert in the frame the menu opened", atOpen);
      await page.waitForTimeout(1000); // the panes' arrival takes up to .8s (--menu-open)
      const opened = await state();
      expect(opened.shown && opened.inert, "the page behind is not inert once the menu is open", opened);
      expect(!opened.blur || opened.blur === "none", "the menu blurs the page behind it, which costs every frame it moves", opened);
      const atClose = await page.evaluate(() => { document.getElementById("menuBtn").click(); return { inert: !!document.querySelector(".top")?.inert }; });
      expect(atClose.inert, "the page behind left inert in the frame the menu started to close", atClose);
      await page.waitForTimeout(800); // and their departure up to .45s (--menu-close)
      const closed = await state();
      expect(!closed.shown && !closed.inert, "the menu did not settle closed", closed);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

check("browser", "case: closing settles after repeated input, cancelled animations, and a motion change", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference" });
  try {
    const settled = async (why) => {
      await page.waitForTimeout(900);
      const s = await caseState(page);
      expect(!s.open && !s.locked && s.focused === "dermatology" && !s.inert[1], `${why}: the panel did not settle closed`, s);
    };
    const btn = page.locator("[data-case=dermatology]");
    await btn.click(); await page.waitForTimeout(120);
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
    await settled("double Escape");
    await btn.click(); await page.waitForTimeout(120);
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.getAnimations().forEach((a) => a.cancel()));
    await settled("cancelled close animation");
    await btn.click(); await page.waitForTimeout(60);
    await page.keyboard.press("Escape");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await settled("reduced motion turned on mid-close");
    await btn.click();
    expect((await caseState(page)).open, "the panel did not reopen after the interrupted closes");
    await page.keyboard.press("Escape");
    expect(!(await caseState(page)).open, "with reduced motion now on, Escape should close at once");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});


// ---- SITE-09: case links land on their exact card, with its panel open ----
// A link to a single card, from anywhere on the page, must land on that card and open it. The test puts the links in
// the contact view, the farthest view from the cards

// Resolves once the card is in view vertically and inside the row sideways, marked, named in the URL, and its panel is open over it
// with focus inside (a #case-... link or address opens the case study, and the card is where closing it leaves the visitor)
const landed = (page, id) => polled(page, (id) => {
  const card = document.getElementById("case-" + id), rail = document.getElementById("cases");
  const c = card.getBoundingClientRect(), r = rail.getBoundingClientRect();
  const panel = document.querySelector(".case-panel");
  return c.top >= 0 && c.top < innerHeight && c.left >= r.left - 2 && c.right <= r.right + 2 &&
    !document.getElementById("caseLayer").hidden && panel.contains(document.activeElement) &&
    document.getElementById("casePanelTitle").textContent === card.querySelector("h3").textContent &&
    location.hash === "#case-" + id && card.classList.contains("is-target");
}, id).then(() => true, () => false);

// The cards a link is tried on, and a link to one placed in the contact view
const CARDS = ["dermatology", "accounting", "migration", "business"];
const caseLink = (page, id) => page.evaluate((id) => {
  const a = Object.assign(document.createElement("a"), { href: "#case-" + id, textContent: "case " + id, className: "test-case-link" });
  // In the middle of the view, clear of the fixed bar, so clicking it needs no scroll
  document.querySelector("#contact .fit div:last-child dd").append(" ", a);
}, id);
for (const [label, options] of [
  ["reduced motion, wide", { reducedMotion: "reduce" }],
  ["motion, phone", { reducedMotion: "no-preference", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
]) {
  check("browser", `case links: a link from the contact view lands on its card (${label})`, async () => {
    const { page, context, errors } = await open(options);
    try {
      for (const id of CARDS) {
        await page.goto(origin + "/#contact", { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(400);
        await caseLink(page, id);
        await page.locator(`a.test-case-link[href="#case-${id}"]`).click();
        expect(await landed(page, id), `the link did not land on case-${id}`, await page.evaluate(() => [location.hash, document.activeElement.outerHTML.slice(0, 80)]));
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

for (const motion of ["reduce", "no-preference"]) {
  check("browser", `case links: opening /#case-migration, then Back and Forward (${motion === "reduce" ? "reduced motion" : "motion"})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: motion }, "/#case-migration");
    try {
      expect(await landed(page, "migration"), "opening /#case-migration did not land on the card");
      await page.goto(origin + "/#contact", { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(400);
      // The visitor goes to contact from the bar, so the page rests at the top of that view
      await page.locator('.links a[data-view="contact"]').click();
      // At rest means the same place twice, a moment apart, near the top of the screen
      await page.waitForFunction(() => new Promise((ok) => { const a = document.getElementById("contact").getBoundingClientRect().top; setTimeout(() => { const b = document.getElementById("contact").getBoundingClientRect().top; ok(a === b && b >= -2 && b <= 160); }, 250); }), undefined, { timeout: 5000, polling: 300 });
      await caseLink(page, "migration");
      const link = page.locator('a.test-case-link[href="#case-migration"]');
      const at = await link.evaluate((a) => a.getBoundingClientRect().top + scrollY);
      // Forced, so the test does not scroll the page before the press: a scroll of its own can leave the page between two views, which the
      // detent never lets Back return to
      await link.click({ force: true });
      expect(await landed(page, "migration"), "the link did not land on case-migration");
      await page.goBack();
      const back = await polled(page, (at) => location.hash !== "#case-migration" && Math.abs(scrollY + innerHeight / 2 - at) < innerHeight / 2, at).then(() => true, () => false);
      expect(back, "Back did not return to the form", { at, now: await page.evaluate(() => [location.hash, scrollY, innerHeight]) });
      await page.goForward();
      expect(await landed(page, "migration"), "Forward did not return to case-migration");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}


// ---- Back, Forward, and reload return to the exact spot ----
// Every page remembers where each history entry was left (js/views.js on the home page, js/scroll-memory.js elsewhere). These
// walk the paths that lost a spot before: a section reached from the menu, a page opened at a #fragment (the browser's smooth jump
// to it beat the restored scroll), a phone whose toolbar shifts the layout as the next page starts, and reduced motion
// Chromium reports a cross-document page transition that a quick Back cuts short as an uncaught error; it is the browser's, not the page's
const realErrors = (errors) => errors.filter((e) => !/ViewTransition/.test(e));
const spot = (page) => page.evaluate(() => ({ url: location.pathname + location.hash, y: Math.round(scrollY) }));
const sameSpot = (a, b) => a.url === b.url && Math.abs(a.y - b.y) <= 3;
const jump = async (page, y) => { await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y); await page.waitForTimeout(900); };
// Leave through the bar's logo (a link to "/"), wait for the home page to show, then come Back
const leaveAndBack = async (page) => {
  await page.evaluate(() => document.querySelector('.n1-bar a[href="/"], header a[href="/"]').click());
  await page.waitForLoadState("load");
  await page.waitForTimeout(2200);
  await page.goBack();
  await page.waitForTimeout(2500);
};
const HAS_KC = fs.existsSync(path.join(SITE, "knowledge", "index.html"));
const PHONE = { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
for (const [label, options] of [
  ["motion, wide", { reducedMotion: "no-preference" }],
  ["motion, phone", { reducedMotion: "no-preference", ...PHONE }],
  ["reduced motion, wide", { reducedMotion: "reduce" }],
  ["reduced motion, phone", { reducedMotion: "reduce", ...PHONE }],
]) {
  const phone = !!options.isMobile;
  check("browser", `back: contact from the menu, scrolled, a link out, then Back returns to the same spot (${label})`, async () => {
    const { page, context, errors } = await open(options);
    try {
      await page.waitForTimeout(1200);
      if (phone) { await page.locator("#menuBtn").click(); await page.waitForTimeout(500); await page.locator('.menu a[href="#contact"], .menu a[href="/#contact"]').first().click(); }
      else await page.locator('.links a[data-view="contact"]').click();
      await page.waitForTimeout(2000);
      await page.evaluate(() => scrollBy(0, 130));
      await page.waitForTimeout(1200);
      const link = page.locator('a[href^="/knowledge/engagement/services/"]').first();
      await link.evaluate((a) => a.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(1200);
      const box = await link.boundingBox(), before = await spot(page);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForURL(/\/knowledge\//);
      await page.waitForLoadState("load");
      await page.waitForTimeout(1000);
      await page.goBack();
      await page.waitForTimeout(3000);
      const after = await spot(page);
      expect(sameSpot(before, after), "Back did not return to the spot the page was left at", { before, after });
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });
}

// A browser that resets or restores the scroll after the page is shown (iOS WebKit from its cache, a toolbar settling) must not leave the
// home page on the first section while the address names another (some fire popstate on load, which must not stop the correction): the remembered view, else the linked #section, wins
for (const [label, options] of [["wide", {}], ["phone", PHONE]]) {
  check("browser", `back: Back puts the page on the spot saved when its link was pressed, whatever the browser did meanwhile (${label})`, async () => {
    // As iOS can: the entry's own state is corrupted as the page is left, then the scroll is reset after the page shows, with a stray popstate
    const reset = () => {
      addEventListener("pagehide", () => { try { history.replaceState({ pos: { v: "services", i: 0, dy: 0 } }, ""); } catch {} });
      addEventListener("pageshow", () => { if ((performance.getEntriesByType("navigation")[0] || {}).type === "back_forward") { setTimeout(() => dispatchEvent(new PopStateEvent("popstate", { state: null })), 50); for (const t of [400, 900]) setTimeout(() => scrollTo(0, 800), t); } });
    };
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options, init: reset });
    try {
      await page.waitForTimeout(1200);
      if (options.isMobile) { await page.locator("#menuBtn").click(); await page.waitForTimeout(500); await page.locator('.menu a[href="#contact"], .menu a[href="/#contact"]').first().click(); }
      else await page.locator('.links a[data-view="contact"]').click();
      await page.waitForTimeout(2000);
      await page.evaluate(() => scrollBy(0, 130));
      await page.waitForTimeout(1200);
      const link = page.locator('a[href^="/knowledge/engagement/services/"]').first();
      await link.evaluate((a) => a.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(1200);
      const box = await link.boundingBox(), before = await spot(page);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForURL(/\/knowledge\//);
      await page.waitForTimeout(800);
      await page.goBack();
      await page.waitForTimeout(3500);
      const after = await page.evaluate(() => { const c = document.getElementById("contact").getBoundingClientRect(); return { url: location.hash, inContact: c.top < innerHeight && c.bottom > 0, y: Math.round(scrollY) }; });
      expect(after.inContact, "the page rests away from the contact view", { before, after });
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });
}

for (const [label, options] of [["wide", {}], ["phone", PHONE]]) {
  if (!HAS_KC) break;
  check("browser", `back: a Knowledge Center page opened at a #fragment, scrolled, left, then Back returns to the scroll (${label})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options }, "/knowledge/engagement/services/#which-one-sounds-like-you");
    try {
      await page.waitForTimeout(1800);
      await jump(page, 1100);
      const before = await spot(page);
      await leaveAndBack(page);
      const after = await spot(page);
      expect(sameSpot(before, after), "Back went to the #fragment instead of where the page was left", { before, after });
      await page.reload({ waitUntil: "load" });
      await page.waitForTimeout(2500);
      expect(sameSpot(before, await spot(page)), "reload did not keep the spot", { before, now: await spot(page) });
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", `jump: a section chosen from On this page lands with its title under the bar (${label})`, async () => {
    // A document, and a form, whose headings sit in the printed sheet. From the top, where the list is still in the page, and from
    // further down, where it is docked. A phone browser's own bar pushes the site's down (the safe area), which only Chromium can stand in for
    const { page, context, errors } = await open({ reducedMotion: "reduce", ...options }, "/knowledge/landscape/where-else-to-get-help/");
    try {
      if (context.browser().browserType().name() === "chromium" && options.isMobile) {
        const cdp = await context.newCDPSession(page);
        await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 116, topMax: 116 } });
      }
      for (const url of ["/knowledge/landscape/where-else-to-get-help/", "/knowledge/forms/intake/"]) {
        await page.goto(new URL(url, page.url()).href);
        await page.waitForTimeout(1200);
        for (const from of [0, 900]) {
          const got = await page.evaluate(async ({ from, phone }) => {
            const wait = (ms) => new Promise((r) => setTimeout(r, ms));
            scrollTo({ top: from, behavior: "instant" });
            await wait(300);
            const fold = document.querySelector(".kc-toc-fold");
            if (phone) fold.open = true;
            await wait(100);
            const a = document.querySelectorAll(`${phone ? ".kc-toc-fold" : ".kc-toc-side"} a[href^='#']`)[1];
            a.click();
            await wait(500);
            const head = document.getElementById(decodeURIComponent(a.hash.slice(1)));
            // (a form's toolbar is held under the bar on a wide screen)
            const tools = document.querySelector(".kc-dock"), held = tools && getComputedStyle(tools).position === "sticky";
            const over = fold.classList.contains("docked") ? fold : held ? tools : document.querySelector(".n1-bar");
            return { gap: Math.round(head.getBoundingClientRect().top - over.getBoundingClientRect().bottom), open: phone && fold.open };
          }, { from, phone: Boolean(options.isMobile) });
          expect(got.gap >= 8 && got.gap <= 24 && !got.open, "the title did not land just under the bar", { url, from, ...got });
        }
      }
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", `back: On this page's jump is its own entry; Back and Forward move between the two spots (${label})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options }, "/knowledge/engagement/services/");
    try {
      await page.waitForTimeout(1800);
      await jump(page, 700);
      const first = await spot(page);
      const sel = options.isMobile ? ".kc-toc-fold a[href^='#']" : ".kc-toc-side a[href^='#']";
      if (options.isMobile) { await page.evaluate(() => { document.querySelector(".kc-toc-fold").open = true; }); await page.waitForTimeout(300); }
      await page.evaluate((sel) => document.querySelectorAll(sel)[2].click(), sel);
      await page.waitForTimeout(1800);
      if (options.isMobile) await page.evaluate(() => { document.querySelector(".kc-toc-fold").open = false; });
      await jump(page, (await spot(page)).y + 260);
      const second = await spot(page);
      expect(second.url !== first.url, "the jump did not start a history entry", { first, second });
      await leaveAndBack(page);
      expect(sameSpot(second, await spot(page)), "Back from the next page did not return to the jump's spot", { second, now: await spot(page) });
      await page.goBack();
      await page.waitForTimeout(2000);
      expect(sameSpot(first, await spot(page)), "Back within the page did not return to the spot before the jump", { first, now: await spot(page) });
      await page.goForward();
      await page.waitForTimeout(2000);
      expect(sameSpot(second, await spot(page)), "Forward did not return to the jump's spot", { second, now: await spot(page) });
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", `back: a blog post and the Knowledge Center index return to their scroll (${label})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options }, "/blog/why-neon1/");
    try {
      for (const [url, y] of [["/blog/why-neon1/", 900], ["/knowledge/", 1500]]) {
        await page.goto(origin + url, { waitUntil: "load" });
        await page.waitForTimeout(1800);
        await jump(page, y);
        const before = await spot(page);
        await leaveAndBack(page);
        expect(sameSpot(before, await spot(page)), `Back did not return to the scroll on ${url}`, { before, now: await spot(page) });
      }
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });

  // Each entry keeps its own spot, so a walk several steps deep comes back right at every step, both ways, even when one
  // page is in the history twice at different spots. A new link opens at its top, and a new tab starts with nothing remembered
  check("browser", `back: a five-page walk with the same page twice, Back to the start and Forward to the end, each at its spot (${label})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options }, "/knowledge/");
    try {
      const walk = [["/knowledge/", 1200], ["/blog/why-neon1/", 700], ["/knowledge/", 400], ["/knowledge/engagement/services/", 1500], ["/blog/why-neon1/", 300]];
      const spots = [];
      for (const [at, [url, y]] of walk.entries()) {
        if (at) {
          // Followed as a reader would, through a link on the page, so the click saves the spot first
          await page.evaluate((url) => { const a = Object.assign(document.createElement("a"), { href: url }); document.body.append(a); a.click(); }, url);
          await page.waitForURL((u) => u.pathname === url);
          await page.waitForLoadState("load");
          await page.waitForTimeout(1500);
          const top = await spot(page);
          expect(top.y === 0, `a new link to ${url} did not open at its top`, top);
        } else await page.waitForTimeout(1800);
        await jump(page, y);
        spots.push(await spot(page));
      }
      for (let i = spots.length - 2; i >= 0; i--) {
        await page.goBack();
        await page.waitForTimeout(2200);
        expect(sameSpot(spots[i], await spot(page)), `Back to step ${i + 1} missed its spot`, { want: spots[i], now: await spot(page) });
      }
      for (let i = 1; i < spots.length; i++) {
        await page.goForward();
        await page.waitForTimeout(2200);
        expect(sameSpot(spots[i], await spot(page)), `Forward to step ${i + 1} missed its spot`, { want: spots[i], now: await spot(page) });
      }
      await page.reload({ waitUntil: "load" });
      await page.waitForTimeout(2200);
      expect(sameSpot(spots[spots.length - 1], await spot(page)), "reload at the end of the walk missed its spot", { want: spots[spots.length - 1], now: await spot(page) });
      // A new tab shares nothing with this one
      const tab = await context.newPage();
      await tab.goto(origin + "/blog/why-neon1/", { waitUntil: "load" });
      await tab.waitForTimeout(1800);
      expect((await spot(tab)).y === 0, "a new tab opened at a remembered spot", await spot(tab));
      await tab.close();
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });
}

// The home page's views keep their own spot per entry too: two visits to the home page in one walk return to their own views
for (const [label, options] of [["wide", {}], ["phone", PHONE]]) {
  if (!HAS_KC) break;
  check("browser", `back: the home page twice in one walk, Back returns each visit to its own view (${label})`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...options });
    try {
      const view = () => page.evaluate(() => { const v = [...document.querySelectorAll(".view")].find((e) => { const r = e.getBoundingClientRect(); return r.top <= innerHeight / 2 && r.bottom > innerHeight / 2; }); return { id: v && v.id, y: Math.round(scrollY) }; });
      const goView = async (id) => { await page.evaluate((id) => document.getElementById(id).scrollIntoView({ behavior: "instant" }), id); await page.mouse.wheel(0, 1); await page.waitForTimeout(1500); };
      const follow = async (url) => { await page.evaluate((url) => { const a = Object.assign(document.createElement("a"), { href: url }); document.body.append(a); a.click(); }, url); await page.waitForURL((u) => u.pathname + u.hash === url || u.pathname === url); await page.waitForLoadState("load"); await page.waitForTimeout(1800); };
      await page.waitForTimeout(1500);
      await goView("craft");
      const first = await view();
      await follow("/knowledge/");
      await jump(page, 900);
      const kc = await spot(page);
      await follow("/");
      await goView("articles");
      const second = await view();
      await follow("/blog/why-neon1/");
      await page.goBack(); await page.waitForTimeout(2800);
      expect((await view()).id === second.id, "Back to the second home visit missed its view", { second, now: await view() });
      await page.goBack(); await page.waitForTimeout(2200);
      expect(sameSpot(kc, await spot(page)), "Back to the Knowledge Center missed its spot", { kc, now: await spot(page) });
      await page.goBack(); await page.waitForTimeout(2800);
      expect((await view()).id === first.id, "Back to the first home visit missed its view", { first, now: await view() });
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });
}


// ---- SITE-06 and SITE-07: the white rabbit ----
const rabbit = (page) => page.evaluate(() => {
  const root = document.getElementById("whiteRabbit"), a = document.activeElement;
  const how = root.querySelector(".white-rabbit-how");
  // Anything on screen that could be pressed or read as a control: there should never be one over the scene or the card
  const shown = (el) => { const r = el.getBoundingClientRect(), c = getComputedStyle(el); return r.width > 1 && r.height > 1 && c.visibility === "visible" && c.display !== "none"; };
  return {
    state: root.dataset.state, mode: root.dataset.mode, progress: root.dataset.progress,
    canvases: document.querySelectorAll(".white-rabbit-gl").length,
    focus: a.id || a.tagName,
    controls: [...root.querySelectorAll("button, a, [role=group], .chip")].filter(shown).length,
    howShown: !!how && shown(how), howText: how ? how.textContent : "",
  };
});
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout, polling: 100 }).then(() => true, () => false);
const isState = (page, s) => until(page, (s) => document.getElementById("whiteRabbit").dataset.state === s, s);
// The scene renders in software here, so the GPU checks use a small window
const SMALL = { viewport: { width: 480, height: 320 }, reducedMotion: "no-preference", init: COUNT_FRAMES };

// Tab from the top of the page to the way in; it is off screen until focused, then in view
async function tabToRabbit(page) {
  // The way in joins the tab order once the rabbit is wired
  await page.waitForSelector("#whiteRabbitIn:not([hidden])", { state: "attached", timeout: 15000 });
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement.id === "whiteRabbitIn")) {
      const box = await page.locator("#whiteRabbitIn").boundingBox();
      const vp = page.viewportSize();
      expect(box && box.y >= 0 && box.y + box.height <= vp.height, "the focused way in is not on screen", box);
      const shown = await page.evaluate(() => getComputedStyle(document.getElementById("whiteRabbitIn")).opacity === "1");
      expect(shown, "the focused way in is not visible");
      return;
    }
  }
  throw new Error("Tab never reached the white rabbit's way in");
}

check("browser", "rabbit: keyboard entry, no controls on screen, Tab, Esc, and focus back (reduced motion card)", async () => {
  const { page, context, errors } = await open({ init: COUNT_FRAMES });
  try {
    await tabToRabbit(page);
    await page.keyboard.press("Enter");
    let r = await rabbit(page);
    expect(r.state === "caught" && r.mode === "card" && r.focus === "whiteRabbitHow", "Enter did not catch and focus the line that says how to move", r);
    expect(!r.howShown && /Esc leaves/.test(r.howText) && r.controls === 0, "something explains or controls the scene on screen", r);
    // Each press moves the card 0.15 x CARD_GAIN, so two presses play it without reaching the end, where a control shows
    for (let i = 0; i < 2; i++) await page.keyboard.press("PageDown");
    r = await rabbit(page);
    expect(r.state === "playing" || r.state === "done", "the down keys did not play the card", r);
    expect(r.controls === 0, "a control showed over the card", r);
    await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab");
    r = await rabbit(page);
    expect(r.focus === "whiteRabbitHow", "Tab left the rabbit while the page is covered", r);
    await page.keyboard.press("Escape");
    expect(await isState(page, "idle"), "Esc did not end the entry", await rabbit(page));
    r = await rabbit(page);
    expect(r.focus === "whiteRabbitIn", "focus did not return to the way in", r);
    // Again, leaving with Esc while only caught
    await page.keyboard.press("Enter");
    expect((await rabbit(page)).state === "caught", "a second entry did not catch");
    await page.keyboard.press("Escape");
    r = await rabbit(page);
    expect(r.state === "idle" && r.focus === "whiteRabbitIn", "Esc while caught did not leave and restore focus", r);
    expect(!(await sceneFrames(page)), "the card started the scene loop");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "rabbit: the keyboard way in shows only with keyboard focus, never after a touch entry", async () => {
  const { page, context } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, init: MATRIX_STYLE }, "/?rabbit=p0.5");
  try {
    const seen = () => page.evaluate(() => { const c = getComputedStyle(document.getElementById("whiteRabbitIn")); return c.opacity !== "0" && c.clipPath === "none"; });
    expect(!(await seen()), "the way in shows before anyone tabs to it");
    expect(await isState(page, "playing"), "the test flag did not catch a rabbit", await rabbit(page));
    await page.keyboard.press("Escape");
    expect(await isState(page, "idle"), "Esc did not leave", await rabbit(page));
    await page.evaluate(() => scrollTo(0, innerHeight * 2));
    await page.waitForTimeout(300);
    expect(!(await seen()), "the way in shows after leaving, or over the sections below");
  } finally { await context.close(); }
});

// The rabbit runs behind the page, so a press on something in front of it is that thing's: a choice in Settings must take even with the rabbit under it
check("browser", "rabbit: a press on Settings with the rabbit behind it makes the choice and catches nothing", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference", init: MATRIX_STYLE }, "/?rabbit=now");
  try {
    await polled(page, () => !!document.getElementById("whiteRabbit").dataset.spot, null, 30000);
    await page.evaluate(() => document.querySelector("[data-n1-settings-open]").click());
    await page.locator("n1-settings dialog[open]").waitFor();
    // Pressed the moment the rabbit's place is written, at that place, before it falls any further
    await page.evaluate(() => new Promise((done) => {
      const root = document.getElementById("whiteRabbit"), label = document.querySelector('n1-settings input[name$="-theme"][value="sentinel"]').parentElement;
      new MutationObserver((_, watch) => {
        watch.disconnect();
        const [clientX, clientY] = root.dataset.spot.split(" ").map(Number);
        label.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }));
        done();
      }).observe(root, { attributes: true, attributeFilter: ["data-spot"] });
    }));
    expect((await rabbit(page)).state === "idle", "a press on Settings caught the rabbit behind it", await rabbit(page));
    expect(await page.evaluate(() => !document.documentElement.dataset.effects), "the press on Sentinel did not take");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "rabbit: a touch screen leaves the card by swiping back up", async () => {
  const { page, context } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, init: MATRIX_STYLE }, "/?rabbit=p0.5");
  try {
    expect(await isState(page, "playing"), "the test flag did not catch a rabbit", await rabbit(page));
    expect((await rabbit(page)).controls === 0, "a control showed over the card", await rabbit(page));
    const cdp = await context.newCDPSession(page);
    const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 195, y }] });
    for (let i = 0; i < 40 && (await rabbit(page)).state !== "idle"; i++) {
      await touch("touchStart", 200);
      for (let y = 260; y <= 800; y += 60) await touch("touchMove", y);
      await touch("touchEnd");
    }
    expect(await isState(page, "idle"), "swiping back up did not leave", await rabbit(page));
  } finally { await context.close(); }
});

check("gpu", "rabbit: turning on reduced motion mid-scene switches to the still card and stops the loop", async () => {
  const { page, context, errors } = await open(SMALL, "/?rabbit=p0.4");
  try {
    expect(await until(page, () => !!document.getElementById("whiteRabbit").dataset.progress, null, 90000), "the scene never rendered", await rabbit(page));
    expect(await sceneFrames(page) === 1, "the scene loop is not running");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await until(page, () => document.getElementById("whiteRabbit").dataset.mode === "card");
    let r = await rabbit(page);
    expect(r.mode === "card" && r.canvases === 0 && r.controls === 0, "the scene did not hand over to the card", r);
    expect(!(await sceneFrames(page)), "the scene loop kept running in the card");
    await page.keyboard.press("Escape");
    expect(await isState(page, "idle"), "the card did not leave", await rabbit(page));
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("gpu", "rabbit: nothing to press shows at the window, and Tab stays on the rabbit", async () => {
  const { page, context, errors } = await open(SMALL, "/?rabbit=p0.7");
  try {
    expect(await until(page, () => !!document.getElementById("whiteRabbit").dataset.progress, null, 90000), "the scene never rendered", await rabbit(page));
    let r = await rabbit(page);
    expect(r.controls === 0 && !r.howShown, "something to press showed over the scene at the window", r);
    await page.keyboard.press("Tab");
    r = await rabbit(page);
    expect(r.focus === "whiteRabbitHow", "Tab left the rabbit while the scene covers the page", r);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "rabbit: at the end of the card, \"go back\" is the one control, Tab reaches it, and Enter fades back to the landing", async () => {
  const { page, context, errors } = await open({ init: COUNT_FRAMES });
  try {
    await tabToRabbit(page);
    await page.keyboard.press("Enter");
    expect(await isState(page, "caught"), "Enter did not catch the rabbit", await rabbit(page));
    await page.keyboard.press("End");
    expect(await isState(page, "done"), "End did not finish the card", await rabbit(page));
    let r = await rabbit(page);
    expect(r.controls === 1, "\"go back\" is not the one control at the end", r);
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement.classList.contains("white-rabbit-back")), "Tab did not reach \"go back\"", await rabbit(page));
    await page.keyboard.press("Tab");
    expect((await rabbit(page)).focus === "whiteRabbitHow", "Tab did not cycle back to the line that says how to move", await rabbit(page));
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    expect(await isState(page, "idle"), "\"go back\" did not return to the landing", await rabbit(page));
    r = await rabbit(page);
    expect(r.focus === "whiteRabbitIn", "focus did not return to the way in", r);
    expect(!(await sceneFrames(page)), "the card started the scene loop");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("gpu", "rabbit: \"go back\" shows only at the end and plays the walk back calmly to the landing", async () => {
  const { page, context, errors } = await open(SMALL, "/?rabbit=p1");
  try {
    // The scene loads and renders in software here, as the context-loss checks below allow for
    expect(await until(page, () => document.getElementById("whiteRabbit").dataset.state === "done", null, 90000), "the scene never reached the end", await rabbit(page));
    let r = await rabbit(page);
    expect(r.controls === 1, "\"go back\" is not the one control at the end", r);
    await page.click(".white-rabbit-back");
    r = await rabbit(page);
    expect(r.state === "reversing" && r.controls === 0, "\"go back\" did not start playing back, or stayed on screen", r);
    // Calm: after two seconds most of the walk is still ahead, and the progress only ever goes down
    const seen = [];
    for (let i = 0; i < 8; i++) { await page.waitForTimeout(250); seen.push(+(await rabbit(page)).progress); }
    expect(seen[seen.length - 1] > 0.6, "\"go back\" rushed: too much of the walk went by in two seconds", seen);
    expect(seen.every((x, i) => !i || x <= seen[i - 1] + 0.001), "the walk did not play steadily back", seen);
    // The scene moves at most a twentieth of a second per frame, and software rendering on a shared runner can take seconds a frame,
    // so the walk back takes minutes there. It is judged by whether it keeps moving, not by the clock
    let least = seen[seen.length - 1], moved = Date.now();
    for (r = await rabbit(page); r.state !== "idle" && Date.now() - moved < 60000; r = await rabbit(page)) {
      expect(+r.progress <= least + 0.001, "the walk turned around on its way back", { least, r });
      if (+r.progress < least) { least = +r.progress; moved = Date.now(); }
      await page.waitForTimeout(500);
    }
    expect(r.state === "idle", "\"go back\" never reached the landing", r);
    expect(!(await sceneFrames(page)), "the scene loop kept running after the landing returned");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

for (const [when, p] of [["at the start", "0.02"], ["midway", "0.5"], ["at the end", "1"]]) {
  check("gpu", `rabbit: context lost ${when}, then the card, then leaving, leaves no scene loop`, async () => {
    const { page, context, errors } = await open(SMALL, `/?rabbit=p${p}`);
    try {
      expect(await until(page, () => !!document.getElementById("whiteRabbit").dataset.progress, null, 90000), "the scene never rendered", await rabbit(page));
      await page.evaluate(() => document.querySelector(".white-rabbit-gl").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
      expect(await until(page, () => document.getElementById("whiteRabbit").dataset.mode === "card"), "no fallback after the context was lost", await rabbit(page));
      let r = await rabbit(page);
      expect(r.canvases === 0 && !(await sceneFrames(page)), "the scene or its loop outlived the fallback", { r, frames: await sceneFrames(page) });
      await page.keyboard.press("Escape");
      expect(await isState(page, "idle"), "Esc did not leave the card", await rabbit(page));
      await page.waitForTimeout(500);
      expect(!(await sceneFrames(page)), "a scene frame was scheduled after leaving");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

check("gpu", "rabbit: catch, leave, and catch again before the scene loads builds one scene, and leaving frees it", async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  overrides.set("/js/white-rabbit-scene.js", async (b) => { await gate; return b; });
  const { page, context, errors } = await open(SMALL);
  try {
    await tabToRabbit(page);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await page.locator("#whiteRabbitIn").focus();
    await page.keyboard.press("Enter");
    expect((await rabbit(page)).state === "caught", "the second catch did not take");
    release();
    expect(await until(page, () => !!document.querySelector(".white-rabbit-gl"), null, 30000), "no scene was built");
    await page.waitForTimeout(1000);
    expect((await rabbit(page)).canvases === 1, "more than one scene was built", await rabbit(page));
    await page.keyboard.press("PageDown");
    expect(await until(page, () => !!document.getElementById("whiteRabbit").dataset.progress, null, 90000), "the scene never played", await rabbit(page));
    await page.keyboard.press("Escape");
    expect(await isState(page, "idle"), "Esc did not play back out", await rabbit(page));
    await page.waitForTimeout(1500);
    const r = await rabbit(page);
    expect(r.canvases === 0 && !(await sceneFrames(page)), "the scene was not freed after leaving", r);
    expect(!errors.length, "page errors", errors);
  } finally { overrides.delete("/js/white-rabbit-scene.js"); await context.close(); }
});

check("gpu", "rabbit: a room model that lands after leaving is dropped, and repeat entries keep one scene at most", async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  // The first request is the fetch ahead, which the scene waits for; only the loader's own request after it is held
  let asked = 0;
  overrides.set("/media/white-rabbit/room-3.glb", async (b) => { if (asked++) await gate; return b; });
  const { page, context, errors } = await open(SMALL);
  try {
    await tabToRabbit(page);
    await page.keyboard.press("Enter");
    expect(await until(page, () => !!document.querySelector(".white-rabbit-gl"), null, 30000), "no scene was built");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1500); // past the delayed drop
    expect((await rabbit(page)).canvases === 0, "the scene outlived its entry", await rabbit(page));
    expect(asked > 1, "the scene never asked for the room model", asked);
    release();
    await page.waitForTimeout(1500);
    overrides.delete("/media/white-rabbit/room-3.glb");
    let most = 0;
    for (let i = 0; i < 3; i++) {
      await page.locator("#whiteRabbitIn").focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(400);
      most = Math.max(most, (await rabbit(page)).canvases);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(200);
    }
    await page.waitForTimeout(1500);
    const r = await rabbit(page);
    expect(most <= 1 && r.canvases === 0 && r.state === "idle", "entries left scenes behind", { most, r });
    expect(!(await sceneFrames(page)), "a scene frame is still scheduled");
    expect(!errors.length, "page errors", errors);
  } finally { overrides.delete("/media/white-rabbit/room-3.glb"); await context.close(); }
});


// ---- Run ----
// ---- Review 2026-11-11: menu, focus, case links, nested scrolling, and field errors ----
// Each check names the review finding it holds closed
check("browser", "AS-01: at 1024x600 the menu scrolls, so its last link can be reached and seen", async () => {
  const { page, context } = await open({ viewport: { width: 1024, height: 600 } });
  try {
    await page.locator("#menuBtn").click();
    const links = page.locator("#menu a");
    const last = links.nth((await links.count()) - 1);
    await last.focus();
    const box = await last.evaluate((a) => { const r = a.getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; });
    expect(box[0] >= 0 && box[1] <= box[2], "the last menu link is off screen when focused", box);
  } finally { await context.close(); }
});

for (const motion of ["reduce", "no-preference"]) {
  check("browser", `AS-02: menu -> contact puts focus in the contact section (motion ${motion})`, async () => {
    const { page, context } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: motion });
    try {
      await page.waitForTimeout(400);
      await page.locator("#menuBtn").click();
      await page.locator('#menu a[href="#contact"]').focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(1500);
      expect(await page.evaluate(() => !!document.activeElement.closest("#contact")), "focus is not in the contact section");
    } finally { await context.close(); }
  });
}

check("browser", "AS-02: widening past the menu's breakpoint leaves focus on something visible", async () => {
  const { page, context } = await open({ viewport: { width: 1024, height: 700 } });
  try {
    await page.locator("#menuBtn").click();
    await page.setViewportSize({ width: 1336, height: 700 });
    await page.waitForTimeout(200);
    const at = await page.evaluate(() => { const a = document.activeElement; return a !== document.body && a.offsetParent !== null; });
    expect(at, "focus fell to the page body or a hidden element");
  } finally { await context.close(); }
});

check("browser", "RC-C1: a service panel's contact link closes the panel and lands on contact", async () => {
  const { page, context } = await open();
  try {
    await page.locator('#service-security [data-case]').click();
    await page.waitForSelector("#caseLayer:not([hidden])");
    const link = page.locator('.case-panel a[href$="#contact"]');
    expect(await link.count(), "the case has no in-page contact link");
    expect(!(await page.locator('.case-panel a[href$=".md"]').count()), "the case still links a Markdown source");
    await link.first().focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(2000); // the panel closes, then the page springs to contact
    const st = await page.evaluate(() => ({ hidden: document.getElementById("caseLayer").hidden, open: document.body.classList.contains("case-open"), inContact: !!document.activeElement.closest("#contact") }));
    expect(st.hidden && !st.open && st.inContact, "the case stayed open or focus missed contact", st);
  } finally { await context.close(); }
});

check("browser", "AS-03: the wheel over a long contact message scrolls the box, not the page", async () => {
  const { page, context } = await open({ reducedMotion: "no-preference" }, "/#contact");
  try {
    await page.waitForTimeout(1200);
    await page.locator("#cfold > summary").click();
    // The fold eases open while its view glides to the top; the check starts once both have settled
    await polled(page, () => document.getElementById("cfold").open && !document.getElementById("cfold").style.height);
    await page.waitForTimeout(100);
    const box = page.locator("[name=today]");
    await box.fill(Array.from({ length: 40 }, (_, i) => `synthetic line ${i}`).join("\n"));
    await box.evaluate((t) => (t.scrollTop = 0));
    // The centered view re-snaps once the message grows it, so the check starts when the page has stopped
    await page.waitForTimeout(1200);
    const y0 = await page.evaluate(() => scrollY);
    const b = await box.boundingBox();
    await page.mouse.move(b.x + 20, b.y + 20);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(600);
    const moved = (await page.evaluate(() => scrollY)) - y0, inner = await box.evaluate((t) => t.scrollTop);
    expect(moved === 0 && inner > 0, "the page moved or the box didn't", { moved, inner });
  } finally { await context.close(); }
});

// A person can turn motion down while the page is open: nothing may stay hidden waiting for a drawing that won't play
check("browser", "motion turned off after the page opened shows every result bar and start drawing complete", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
  try {
    const read = () => page.evaluate(() => ({
      bars: [...document.querySelectorAll(".case-fig .fig-bar")].map((b) => getComputedStyle(b).transform),
      parts: [...document.querySelectorAll(".stop .add")].map((a) => getComputedStyle(a).opacity),
    }));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(300);
    const m = await read();
    expect(m.bars.length > 0 && m.bars.every((t) => t === "none"), "a result bar is still empty", m.bars);
    expect(m.parts.length > 0 && m.parts.every((o) => o === "1"), "a start drawing is still hidden", m.parts);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "craft: the word figures play once and end complete, motion off shows them complete, and old section links land on the new names", async () => {
  const { page, context, errors } = await open({ viewport: { width: 1366, height: 900 }, reducedMotion: "no-preference" }, "/#work");
  try {
    await page.waitForFunction(() => location.hash === "#craft");
    const read = () => page.evaluate(() => ["business", "migration"].map((id) => { const f = document.querySelector(`#case-${id} .case-fig`), o = (e) => (e ? +getComputedStyle(e).opacity : 1);
      return { state: f.dataset.fig, stage: f.querySelectorAll(".fig-stage").length, text: f.querySelector(".is-after .fig-track").textContent, shown: [...f.querySelectorAll(".is-after :is(.fig-block, rect, .fig-link)")].every((e) => o(e) === 1) }; }));
    await page.locator("#case-business").scrollIntoViewIfNeeded();
    await page.waitForSelector("#case-business .fig-stage.on", { state: "attached" });
    await page.locator("#case-migration .case-fig").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => ["business", "migration"].every((id) => document.querySelector(`#case-${id} .case-fig`).dataset.fig === "in"));
    const done = await read();
    expect(done.every((f) => f.shown && !f.stage) && done[0].text === "remote-enabled, unified operations" && done[1].text === "appdatabasefilesVPN", "a word figure did not end complete", done);
    await page.evaluate(() => { location.hash = "#writing"; });
    await page.waitForFunction(() => location.hash === "#articles");
    await page.reload();
    await page.emulateMedia({ reducedMotion: "reduce" });
    const calm = await read();
    expect(calm.every((f) => f.shown && !f.stage), "with less motion a word figure is incomplete", calm);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "home: in Matrix services is solid where its link lands and the bar matches, with the window taller than the first screen as on an iPhone whose toolbar slid away", async () => {
  for (const viewport of [{ width: 390, height: 664 }, { width: 1440, height: 900 }]) {
    const { page, context, errors } = await open({ viewport, init: () => localStorage.setItem("neon1.style", "matrix") });
    try {
      await page.waitForSelector(".rainctl.on", { state: "attached" });
      await page.evaluate((h) => document.querySelector(".hero").style.setProperty("min-height", h + "px", "important"), viewport.height - 130);
      // At rest at the top, what lies under the first screen stays unseen, also once the menu has opened and closed
      const under = () => page.evaluate(() => +getComputedStyle(document.querySelector(".awake")).opacity);
      expect(await under() === 0, "services shows under the first screen at rest");
      if (viewport.width < 1041) {
        await page.locator("#menuBtn").click();
        await page.waitForSelector("#menu:not([hidden])");
        await page.locator("#menuBtn").click();
        await page.waitForSelector("#menu", { state: "hidden" });
        expect(await under() === 0, "services shows under the first screen after the menu closes");
      }
      await page.evaluate(() => { const top = () => document.querySelector("#services").getBoundingClientRect().top; scrollTo({ top: scrollY + top() - document.querySelector("header").getBoundingClientRect().bottom, behavior: "instant" }); });
      await page.waitForFunction(() => document.body.classList.contains("woke") && document.querySelector("header").classList.contains("light"), null, { timeout: 3000 });
      const s = await page.evaluate(() => ({ rain: +document.getElementById("rain").style.opacity, image: getComputedStyle(document.querySelector(".awake")).backgroundImage, color: getComputedStyle(document.querySelector(".awake")).backgroundColor }));
      expect(s.rain === 0 && await under() === 1 && s.image === "none" && /^rgb\(/.test(s.color), "the rain still shows behind services", s);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

check("browser", "services: on a phone the shutter's width follows the cards on every frame of a drag, with no jump", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await page.evaluate(() => { const g = document.querySelector("#svc-rail"); scrollTo({ top: g.getBoundingClientRect().top + scrollY - 160, behavior: "instant" }); });
    await page.waitForSelector('#svc-rail[data-svc-live="wheel"] + .svc-turn-row');
    // One 2px pointer move at a time, its width read in the same task as the card it follows
    const widths = await page.evaluate(() => {
      const g = document.querySelector("#svc-rail"), t = document.querySelector(".svc-turn"), r = g.getBoundingClientRect(), out = [];
      g.setPointerCapture = () => {};
      const send = (type, y) => g.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: "touch", bubbles: true, clientX: r.left + 60, clientY: y }));
      let y = r.bottom - 20; send("pointerdown", y);
      for (let i = 0; i < 160; i++) { y -= 2; send("pointermove", y); out.push(t.getBoundingClientRect().width); }
      send("pointerup", y);
      return out;
    });
    const steps = widths.slice(1).map((w, i) => Math.abs(w - widths[i])), range = Math.max(...widths) - Math.min(...widths);
    expect(range > 8 && new Set(widths.map((w) => w.toFixed(1))).size > 40, "the shutter's width does not follow the drag", { range });
    expect(Math.max(...steps) < 6, "the shutter's width jumps between two frames", { max: Math.max(...steps), range });
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// The gate's answer sets how long the page works: one without a difficulty once kept /report-bug/ searching for good
check("browser", "report-bug: a form-gate answer with no difficulty in it leaves the page working", async () => {
  const { page, context } = await open();
  try {
    await page.route("**/1NEON/api/form-gate/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
    await page.evaluate(() => { location.href = "/report-bug/"; });
    await page.waitForURL("**/report-bug/");
    await page.waitForTimeout(800);
    const alive = await Promise.race([page.evaluate(() => new Promise((ok) => setTimeout(() => ok(true), 50))), new Promise((ok) => setTimeout(() => ok(false), 4000))]);
    expect(alive, "the page stopped answering");
  } finally { await context.close(); }
});

// The dropdown's own options are the list of places, so a place added to the form needs nothing in the script
check("browser", "report-bug, feedback: the dropdown opens on the page a link names, and on nothing for a name it doesn't offer", async () => {
  for (const url of ["/report-bug/", "/feedback/"]) {
    const { page, context, errors } = await open({}, `${url}?from=neo`);
    try {
      const where = page.locator('select[name="where"]');
      for (const value of await where.locator("option:not([value=''])").evaluateAll((all) => all.map((o) => o.value))) {
        await page.goto(new URL(`${url}?from=${value}`, page.url()).href);
        expect(await where.inputValue() === value, `${url}?from=${value} doesn't choose it`, await where.inputValue());
      }
      await page.goto(new URL(`${url}?from=moon`, page.url()).href);
      expect(await where.inputValue() === "", `${url}?from=moon chooses something`, await where.inputValue());
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

check("browser", "report-bug: a screenshot over the limit is left out with a message naming the file, its size, and the limit", async () => {
  const { page, context, errors } = await open({}, "/report-bug/");
  try {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(4 * 1024 * 1024)]);
    await page.locator("#rb-file").setInputFiles({ name: "big.png", mimeType: "image/png", buffer: png });
    await page.waitForTimeout(500);
    const text = await page.locator(".rb-err").first().textContent().catch(() => "");
    expect(/big\.png/.test(text) && /4(\.0)? MB/.test(text) && /3 MB/.test(text), "no message names the file, its size, and the limit", text);
    expect(!(await page.locator("#rb-list li").count()), "the large file was added");
    await page.locator("#rb-file").setInputFiles({ name: "note.png", mimeType: "image/png", buffer: Buffer.from("not an image") });
    await page.waitForTimeout(500);
    expect(/isn't a PNG or JPEG/.test(await page.locator(".rb-err").first().textContent().catch(() => "")), "a file that isn't an image gets no message");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "AS-09: an empty send marks each required field with its own described error", async () => {
  const { page, context } = await open();
  try {
    let posts = 0;
    await page.route("**/1NEON/api/contact", (r) => { posts++; return r.fulfill({ status: 200, body: "{}" }); });
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await page.locator("#cfold > summary").click();
    await page.locator('#cform [type="submit"]').click();
    const marks = await page.evaluate(() => [...document.querySelectorAll("#cform [aria-invalid=true]")].map((e) => !!document.getElementById(e.getAttribute("aria-describedby") || "")?.textContent));
    expect(marks.length >= 3 && marks.every(Boolean), "a flagged field has no described message", marks);
    expect(posts === 0, "an empty form was sent");
  } finally { await context.close(); }
});


// ---- AUDIT-03: the bar sits in the same place on every page ----
// The bar holds only the light/dark switch (the theme is chosen in Settings). Every box in the bar, measured on the home page and on pages of each kind, must match at the widths a desktop uses
const BAR_BOXES = () => {
  const bar = document.querySelector("header.n1-bar"), R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom].map((n) => Math.round(n * 10) / 10); };
  return { logo: R(bar.querySelector(".n1-logo")), links: [...bar.querySelectorAll("ul.links > li > a")].map(R), mode: R(bar.querySelector(".theme-sw")), menu: R(bar.querySelector("#menuBtn")) };
};
for (const [family, look] of [["sentinel", { "neon1.style": "sentinel" }], ["matrix", { "neon1.style": "matrix" }]]) {
  check("browser", `bar: the ${family} bar has the same boxes on the home page, the Knowledge Center, the blog, and a form page at 1280, 1366, 1440, 1536, and 1920px`, async () => {
    for (const width of [1280, 1366, 1440, 1536, 1920]) {
      const init = `try { for (const [k, v] of Object.entries(${JSON.stringify(look)})) localStorage.setItem(k, v); localStorage.setItem("neon1.mode", "light"); } catch {}`;
      const boxes = {};
      for (const url of ["/", "/knowledge/", "/blog/", "/report-bug/"]) {
        const { page, context } = await open({ viewport: { width, height: 800 }, init: new Function(init) }, url);
        try { await page.waitForLoadState("load"); boxes[url] = await page.evaluate(BAR_BOXES); } finally { await context.close(); }
      }
      for (const url of ["/", "/blog/", "/report-bug/"]) {
        const here = boxes[url], there = boxes["/knowledge/"];
        expect(JSON.stringify(here) === JSON.stringify(there), `the bar differs between ${url} and /knowledge/ at ${width}px`, [here, there]);
      }
    }
  });
}

check("browser", "bar: on a 320px phone the landing's menu button stays inside the screen, and the footer holds the settings button", async () => {
  for (const width of [320, 340, 360, 390]) {
    const { page, context } = await open({ viewport: { width, height: 700 }, hasTouch: true, isMobile: true }, "/");
    try {
      await page.waitForLoadState("load");
      const r = await page.evaluate(() => ({ menuRight: document.getElementById("menuBtn").getBoundingClientRect().right, overflow: document.documentElement.scrollWidth > innerWidth }));
      expect(r.menuRight <= width - 12 && !r.overflow, `the menu button reaches ${r.menuRight}px of ${width}`, r);
      expect(await page.locator(".legal [data-n1-settings-open]").count() === 1, "the footer lacks the settings button");
    } finally { await context.close(); }
  }
});

check("browser", "pill: the landing's pill sits on the bar's right edge, lifts on hover, and switches to Matrix and back keeping the mode", async () => {
  for (const [width, touch] of [[390, true], [1280, false]]) {
    const { page, context, errors } = await open({ viewport: { width, height: 800 }, hasTouch: touch, isMobile: touch }, "/");
    try {
      await page.evaluate(() => { document.cookie = "n1_look=ember.dark.100.f; Path=/"; }); await page.reload(); await page.waitForSelector(".pill-btn.ready", { timeout: 15000 });
      const edge = await page.evaluate(() => ({ pill: document.querySelector(".pill-btn").getBoundingClientRect().right, bar: Math.max(...[...document.querySelectorAll(".theme-sw, #menuBtn")].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => r.right)) }));
      expect(Math.abs(edge.pill - edge.bar) <= .5, `the pill is off the bar's right edge at ${width}px`, edge);
      if (touch) { await page.locator(".pill-btn").tap(); await page.waitForTimeout(700); expect(/^ember\./.test(await page.evaluate(() => document.cookie.match(/n1_look=([^;]*)/)[1])), "the first tap switched"); await page.locator(".pill-btn").tap(); }
      else {
        // First paint: the pill is at rest with a cursor parked on it (no hover look before a real move), then a move over it lifts it
        const still = await page.evaluate(() => { const b = document.querySelector(".pill-btn"); return { moved: b.classList.contains("moved"), armed: b.classList.contains("armed"), lift: getComputedStyle(document.querySelector(".pill-body")).transform }; });
        expect(!still.moved && !still.armed && still.lift === "none", "the pill shows its hover look before any pointer move", still);
        await page.waitForTimeout(1000); await page.locator(".pill-btn").hover(); await page.waitForTimeout(700); expect((await page.evaluate(() => getComputedStyle(document.querySelector(".pill-body")).transform)) !== "none", "hover does not lift the pill"); await page.locator(".pill-btn").click(); }
      await page.waitForTimeout(2600);
      expect((await page.evaluate(() => document.cookie.match(/n1_look=([^;]*)/)[1])) === "matrix.dark.100.f" || (await page.evaluate(() => document.cookie.match(/n1_look=([^;]*)/)[1])).startsWith("matrix.dark"), "the red pill did not reach Matrix in the same mode");
      expect(await page.evaluate(() => document.querySelector(".pill-btn").classList.contains("pill-blue")), "the blue pill is not showing in Matrix");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// The wordmark's way between the looks (js/pill-mark.js): every letter in one straight line, its size only ever nearing the next, from the real wordmark's place to its new one,
// with no other block given a move of its own (each block's own push and swell once made the lines under it shrink and jump)
check("browser", "pill: the wordmark crosses in a straight line and lands on the real one, both ways, and the switch leaves nothing behind", async () => {
  const { page, context, errors } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: "no-preference" }, "/");
  try {
    await page.addInitScript(() => {
      window.__way = []; let ring = null;
      const move = Path2D.prototype.moveTo, line = Path2D.prototype.lineTo;
      Path2D.prototype.moveTo = function (x, y) { const c = document.querySelector(".pill-mark"); ring = null; if (c) __way.push(ring = { x: x + parseFloat(c.style.left), y: y + parseFloat(c.style.top), low: y, high: y }); return move.apply(this, arguments); };
      Path2D.prototype.lineTo = function (x, y) { if (ring) { ring.low = Math.max(ring.low, y); ring.high = Math.min(ring.high, y); } return line.apply(this, arguments); };
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = (f) => { const vt = start(f); vt.ready.then(() => { window.__groups = document.getAnimations().map((a) => a.effect?.pseudoElement).filter((n) => /group/.test(n ?? "")); }, () => {}); return vt; };
    });
    await page.evaluate(() => { document.cookie = "n1_look=ember.dark.100.f; Path=/"; }); await page.reload(); await page.waitForSelector(".pill-btn.ready", { timeout: 15000 });
    const RINGS = 7; // the outlines in "neon1": n 1, e 2, o 2, n 1, 1 1
    for (const to of ["Matrix", "the theme before"]) {
      await page.waitForTimeout(1200);
      const box = () => page.evaluate(() => { const n = document.querySelector(".hero .brand .ne").firstChild, r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 1); return { left: r.getBoundingClientRect().left }; });
      const before = await box();
      await page.evaluate(() => { __way.length = 0; document.querySelector(".pill-btn").click(); });
      await page.waitForFunction(() => document.documentElement.classList.contains("pill-vt"), null, { timeout: 15000 });
      await page.waitForFunction(() => !document.documentElement.classList.contains("pill-vt"), null, { timeout: 30000 });
      const after = await box();
      const way = await page.evaluate((n) => Array.from({ length: n }, (_, k) => __way.filter((_, i) => i % n === k)), RINGS);
      const [a, z] = [way[0][0], way[0].at(-1)];
      expect(way[0].length > 4, `the wordmark was not drawn on its way to ${to}`, way[0].length);
      expect(Math.hypot(z.x - a.x, z.y - a.y) > 100, `the wordmark did not cross to ${to}`, { a, z });
      expect(Math.abs((z.x - a.x) - (after.left - before.left)) < 6, `the wordmark's way to ${to} does not end on the real one`, { a, z, before, after });
      for (const ring of way) {
        const [s, e] = [ring[0], ring.at(-1)], long = Math.hypot(e.x - s.x, e.y - s.y), size = (q) => q.low - q.high, grows = Math.sign(size(e) - size(s));
        const off = Math.max(...ring.map((q) => Math.abs((q.x - s.x) * (e.y - s.y) - (q.y - s.y) * (e.x - s.x)) / long));
        expect(off < .5, `a letter left its straight line by ${off.toFixed(2)}px on the way to ${to}`);
        expect(ring.every((q, i) => !i || (size(q) - size(ring[i - 1])) * grows >= -.01), `a letter shrank and grew on the way to ${to}`, ring.map(size));
      }
      const groups = await page.evaluate(() => window.__groups);
      expect(groups.every((n) => /\((root|pill-bar-\d+)\)/.test(n)), `a block moves on its own on the way to ${to}`, groups);
      const left = await page.evaluate(() => ({ parts: document.querySelectorAll('.pill-mark, .pill-glass, filter[id^="pillWave"]').length, moving: document.documentElement.className, word: document.querySelector(".hero .brand").textContent, shown: getComputedStyle(document.querySelector(".hero .brand")).visibility }));
      expect(!left.parts && !/pill-/.test(left.moving) && left.word === "neon1" && left.shown === "visible", `the switch to ${to} left something behind`, left);
    }
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// Chaos: the pill's waves with the phone turned over mid-wave, a page restored from the back-forward cache mid-wave, and the settings dialog's module arriving slowly
check("browser", "chaos: waves survive a rotation and a cache restore mid-wave, and a slow settings module still opens the dialog once", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference" }, "/");
  try {
    await page.evaluate(() => { document.cookie = "n1_look=ember.dark.100.f; Path=/"; }); await page.reload(); await page.waitForSelector(".pill-btn.ready", { timeout: 15000 });
    await page.locator(".pill-btn").tap(); await page.waitForTimeout(700);   // the first tap lifts it
    await page.locator(".pill-btn").tap(); await page.waitForTimeout(250);
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(250);
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(3500);
    const after = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, look: document.cookie.match(/n1_look=([^;]*)/)?.[1], pill: (({ left, right }) => ({ left, right }))(document.querySelector(".pill-btn")?.getBoundingClientRect() ?? { left: -1, right: -1 }), bar: Math.max(...[...document.querySelectorAll(".theme-sw, #menuBtn")].map((e) => e.getBoundingClientRect().right)) }));
    expect(after.over <= 0 && /^matrix\./.test(after.look) && after.pill.left >= 0 && after.pill.right <= 390, "a rotation in the middle of the waves left the page off its place or on the wrong look", after);
    await page.locator(".pill-btn").tap(); await page.waitForTimeout(700); await page.locator(".pill-btn").tap(); await page.waitForTimeout(300);
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }))); await page.waitForTimeout(3500);
    const again = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, look: document.cookie.match(/n1_look=([^;]*)/)?.[1] }));
    expect(again.over <= 0 && /^(ember|matrix)\./.test(again.look), "a cache restore in the middle of the waves left the page broken", again);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
  const slow = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, "/knowledge/");
  try {
    await slow.context.route("**/shared/ui/settings.js*", async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue(); });
    await slow.page.waitForLoadState("load");
    await slow.page.evaluate(() => document.querySelector("[data-n1-settings-open]").click()); await slow.page.evaluate(() => document.querySelector("[data-n1-settings-open]").click());
    await slow.page.locator("n1-settings dialog[open]").waitFor({ timeout: 15000 });
    expect((await slow.page.locator("n1-settings").count()) === 1 && (await slow.page.locator("n1-settings dialog[open]").count()) === 1, "a slow settings module opened the dialog twice or left two dialogs");
    expect(!slow.errors.length, "page errors", slow.errors);
  } finally { await slow.context.close(); }
});

check("browser", "pill: a slow rain download leaves the page live, then switches to Matrix", async () => {
  const { page, context, errors } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: "no-preference" }, "/");
  try {
    await context.route("**/js/matrix-effects.js*", async (r) => { await new Promise((ok) => setTimeout(ok, 3000)); await r.fallback(); });
    await page.evaluate(() => { document.cookie = "n1_look=ember.dark.100.f; Path=/"; }); await page.reload(); await page.waitForSelector(".pill-btn.ready", { timeout: 15000 });
    await page.evaluate(() => { window.__gap = 0; let last = performance.now(); const tick = (t) => { window.__gap = Math.max(window.__gap, t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await page.locator(".pill-btn").click(); await page.waitForTimeout(6500);
    const gap = await page.evaluate(() => window.__gap);
    expect(gap < 1500, `the page froze for ${Math.round(gap)}ms while the rain loaded`);
    expect(await page.evaluate(() => !!document.querySelector(".rainctl.on") && /n1_look=matrix/.test(document.cookie)), "the switch did not reach Matrix with its rain");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// The Matrix landing is dark in either mode (docs/DESIGN.md, "The Matrix landing"): every color on the rain screen, at rest, hovered,
// with a switch turned on, with the menu or Neo open, must read the same in light as in dark. The mode switch's own knob shows the choice
check("browser", "home: the Matrix landing is dark in light mode too, and the light mode applies below it", async () => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const seenIn = {};
    for (const mode of ["light", "dark"]) {
      const { page, context, errors } = await open({ viewport, init: (m) => { localStorage.setItem("neon1.style", "matrix"); localStorage.setItem("neon1.mode", m); }, initArg: mode });
      try {
        await page.waitForSelector(".rainctl.on", { state: "attached" });
        await page.locator(".n1chat-launch").waitFor();
        // The visit-counting card only comes with a collector (none here): a stand-in with its classes takes the same colors
        await page.evaluate(() => { const card = document.createElement("div"); card.className = "amplify-banner"; card.innerHTML = '<p>card</p><div class="amplify-buttons"><button class="btn">OK</button></div>'; card.style.position = "static"; document.body.append(card); });
        const knob = await page.locator(".theme-sw").evaluate((el) => [el.getAttribute("aria-checked"), new DOMMatrix(getComputedStyle(el.querySelector(".theme-knob")).transform).m41 > 0]);
        expect(knob[0] === String(mode === "dark") && knob[1] === (mode === "dark"), "the switch on the landing does not show the visitor's mode", { mode, knob });
        const read = () => page.evaluate(() => [...document.querySelectorAll(".n1-bar, #menuBtn, .rainctl button, .pill-slot, .hero .brand, .amplify-banner, .amplify-banner .btn")].map((el) => {
          const s = getComputedStyle(el);
          return [el.className || el.textContent.trim(), s.color, s.backgroundColor, s.borderTopColor].join(" ");
        }));
        const marks = await page.evaluate(() => [".n1-bar .n1-logo", ".n1chat-launch"].map((q) => {
          const el = document.querySelector(q), s = getComputedStyle(el);
          return { color: s.color, glow: [s.textShadow, s.boxShadow, getComputedStyle(el.querySelector("svg")).filter].some((v) => /rgba?\((?!0, 0, 0, 0)/.test(v)) };
        }));
        expect(marks.every((m) => m.color === "rgb(108, 255, 168)" && m.glow === (mode === "dark")), "the logo and Neo's button are not Matrix green, glowing only in dark", { mode, marks });
        const looks = { rest: await read() };
        await page.locator('.rainctl [data-rain="pause"]').click();
        await page.locator('.rainctl [data-rain="mode"]').hover();
        await page.waitForTimeout(500);
        looks.used = await read();
        if (viewport.width < 1041) {
          await page.locator("#menuBtn").click();
          await page.waitForTimeout(600);
          looks.menu = await page.evaluate(() => [...document.querySelectorAll("#menu a, #menuBtn")].map((el) => getComputedStyle(el).color));
          await page.locator("#menuBtn").click();
          await page.waitForSelector("#menu", { state: "hidden" });
        }
        await page.locator(".n1chat-launch").click();
        await page.locator(".n1chat").waitFor();
        await page.waitForTimeout(600);
        looks.neo = await page.locator(".n1chat").evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
        await page.keyboard.press("Escape");
        seenIn[mode] = looks;
        // Below the landing the visitor's own mode is back
        await page.evaluate(() => scrollTo(0, document.querySelector(".view").getBoundingClientRect().top + scrollY + 200));
        await page.waitForFunction(() => !document.documentElement.hasAttribute("data-rain-screen"));
        await page.waitForTimeout(500);
        const below = await page.locator(".n1-bar").evaluate((el) => getComputedStyle(el).colorScheme);
        expect(below === mode, "the bar below the landing does not follow the mode", { mode, below });
        expect(!errors.length, "page errors", errors);
      } finally { await context.close(); }
    }
    for (const state of Object.keys(seenIn.dark)) expect(JSON.stringify(seenIn.light[state]) === JSON.stringify(seenIn.dark[state]),
      `the Matrix landing differs between light and dark (${state}, ${viewport.width}px)`, { light: seenIn.light[state], dark: seenIn.dark[state] });
  }
});

// Pradeep, 2026-12-24: on a mode change the logo and Neo's button fade their glow and never blink: their opacity stays put through the whole switch
check("browser", "home: the logo and Neo's button fade their glow on a mode change with no blink", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference", init: () => { localStorage.setItem("neon1.style", "matrix"); } });
  try {
    await page.waitForSelector(".rainctl.on", { state: "attached" });
    await page.locator(".n1chat-launch").waitFor();
    await page.waitForTimeout(1500);
    // Turning light on the landing takes no view transition (Safari lost the two marks inside one)
    await page.evaluate(() => { const real = document.startViewTransition?.bind(document); window.__vt = 0; if (real) document.startViewTransition = (f) => { window.__vt++; return real(f); }; });
    for (const turn of ["on", "off"]) {
      const low = await page.evaluate(() => new Promise((done) => {
        const marks = [".n1-bar .n1-logo", ".n1chat-launch"].map((q) => document.querySelector(q));
        let low = 1; const t0 = performance.now();
        document.querySelector(".theme-sw").click();
        const step = () => { for (const el of marks) low = Math.min(low, +getComputedStyle(el).opacity); if (performance.now() - t0 < 3600) requestAnimationFrame(step); else done(low); };
        requestAnimationFrame(step);
      }));
      expect(low === 1, `the logo or Neo's button blinked turning dark ${turn}`, low);
    }
    expect(await page.evaluate(() => window.__vt) === 0, "the landing changed mode through a view transition");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// Pradeep, 2026-12-24: below the landing the logo is readable at every frame, while scrolling either way and through a mode change
check("browser", "home: in Matrix the logo stays readable as the bar changes, scrolling and switching mode", async () => {
  for (const viewport of [{ width: 390, height: 700 }, { width: 1280, height: 700 }]) {
    const { page, context, errors } = await open({ viewport, reducedMotion: "no-preference", init: () => { localStorage.setItem("neon1.style", "matrix"); if (!sessionStorage.n1) { sessionStorage.n1 = 1; localStorage.setItem("neon1.mode", "light"); } } });
    try {
      await page.waitForSelector(".rainctl.on", { state: "attached" });
      await page.waitForTimeout(1200);
      const faint = await page.evaluate(async () => {
        const bar = document.querySelector(".n1-bar"), logo = bar.querySelector(".n1-logo");
        const lum = (c) => c.slice(0, 3).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
        const bad = [], frame = () => new Promise(requestAnimationFrame);
        // Over the rain the bar is clear glass on the dark page; below it, its own ground
        const look = (at) => {
          if (document.documentElement.hasAttribute("data-rain-screen")) return;
          const [a, b] = [getComputedStyle(logo).color, getComputedStyle(bar).backgroundColor].map((s) => lum(s.match(/[\d.]+/g).map(Number)));
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          if (ratio < 3 && bad.length < 5) bad.push({ at, ratio: +ratio.toFixed(2) });
        };
        const top = document.querySelector(".view").getBoundingClientRect().top + scrollY;
        for (const step of [4, 90]) for (const [from, to] of [[top - 200, top + 200], [top + 200, top - 200]]) {
          const sign = Math.sign(to - from);
          for (let y = from; sign * (to - y) >= 0; y += sign * step) { scrollTo(0, y); await frame(); look(`scroll ${sign} by ${step}`); }
        }
        // Still over the rain but off the top, a late hand-over must not let the white page through the bar
        scrollTo(0, 40);
        await new Promise((r) => setTimeout(r, 300));
        const ground = getComputedStyle(bar).backgroundColor.match(/[\d.]+/g).map(Number);
        if (!document.documentElement.hasAttribute("data-rain-screen") || (ground[3] ?? 1) < 1) bad.push({ at: "off the top over the rain", ground });
        scrollTo(0, top + 200);
        await new Promise((r) => setTimeout(r, 500));
        for (const turn of ["dark", "light"]) {
          document.querySelector(".theme-sw").click();
          const end = performance.now() + 2600;
          while (performance.now() < end) {
            await frame(); look(`turning ${turn}`);
            // Inside a dawn the old bar's picture must not show under the new logo
            if (document.documentElement.classList.contains("dawn-vt") && document.getAnimations().length) {
              const old = getComputedStyle(document.documentElement, "::view-transition-old(n1-bar)").opacity;
              if (old !== "0" && bad.length < 5) bad.push({ at: "dawn", old });
            }
          }
        }
        return bad;
      });
      expect(!faint.length, "the logo was faint on the bar", faint);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// If the settings module can't load (offline), a press of the gear ends there: it once pressed itself again for ever
check("browser", "settings: a module that fails to load ends the gear press, with no loop", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 844 } });
  try {
    await context.route("**/shared/ui/settings.js*", (r) => r.abort());
    await page.waitForLoadState("load");
    const presses = await page.evaluate(() => new Promise((done) => {
      let n = 0;
      // Capped, so a looping build fails here instead of hanging
      addEventListener("click", (e) => { if (e.target.closest("[data-n1-settings-open]") && ++n > 20) e.stopImmediatePropagation(); }, true);
      document.querySelector("[data-n1-settings-open]").click();
      setTimeout(() => done(n), 1500);
    }));
    expect(presses === 1, "the gear pressed itself again after the module failed", presses);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// A theme is only a palette: every theme and mode leaves the layout where it is. Each page is opened under all six themes in light and dark; the boxes of its landmarks
// must match the first theme's to the pixel (the landing's rain page and the open menu excepted), nothing may scroll sideways, and nothing may throw
check("browser", "themes: every theme and mode lays the pages out in the same boxes, with no sideways scroll and no errors (item 28)", async () => {
  const themes = ["sentinel", "matrix", "harbor", "ember", "dusk", "ink"];
  const pages = ["/", "/knowledge/", "/blog/", "/report-bug/", "/feedback/"];   // /standby/ is its own static page and takes no theme (noted in the audit)
  for (const [width, height, touch] of [[390, 844, true], [1280, 900, false]]) {
    for (const url of pages) {
      let base = null;
      for (const theme of themes) for (const mode of ["light", "dark"]) {
        const { page, context, errors } = await open({ viewport: { width, height }, hasTouch: touch, isMobile: touch, init: (rec) => { try { localStorage.setItem("neon1.prefs", JSON.stringify(rec)); } catch {} }, initArg: { theme, mode, scale: 100, motion: "reduced" } }, url);
        try {
          await page.waitForLoadState("load"); await page.waitForTimeout(700);
          const m = await page.evaluate(() => {
            const box = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.width), Math.round(r.height)]; };
            return { bar: box(".n1-bar"), menu: box("#menuBtn, .menu-btn"), h1: box("h1"), main: box("main"), foot: box("footer, .legal"), over: document.documentElement.scrollWidth - document.documentElement.clientWidth, pair: document.documentElement.dataset.pair };
          });
          expect(m.over <= 0, `${url} ${width} ${theme} ${mode}: scrolls sideways by ${m.over}px`, m);
          expect(m.pair === theme, `${url} ${width} ${theme} ${mode}: the page did not take the theme (${m.pair})`, m);
          if (!base) base = m; else if (theme === "matrix") {
            // Matrix's mono type (its effects layer) sets its own text metrics, so only the bar and the menu button's right edge hold still; the landing is the rain page
            expect(url === "/" || (JSON.stringify(m.bar) === JSON.stringify(base.bar) && Math.abs(m.menu[0] + m.menu[1] - base.menu[0] - base.menu[1]) <= 1), `${url} ${width}: matrix ${mode} moves the bar or the menu button`, { m, base });
          } else {
            const same = (a, b) => !a || !b ? a === b : a[0] === b[0] && a[1] === b[1] && Math.abs(a[2] - b[2]) <= 2;   // heights may differ by a rounding pixel
            for (const k of ["bar", "menu", "main", "foot"]) expect(same(m[k], base[k]), `${url} ${width}: ${theme} ${mode} moves ${k} (${JSON.stringify(m[k])} against ${JSON.stringify(base[k])})`, { m, base });
          }
          expect(!errors.length, `${url} ${theme} ${mode}: page errors`, errors);
        } finally { await context.close(); }
      }
    }
  }
});

// Settings (the footer's gear) is the one place to pick a theme: open it, press a swatch or a segment, close it
async function chooseInSettings(page, kind, value) {
  await page.evaluate(() => document.querySelector("[data-n1-settings-open]").click());
  if (kind === "scale") await page.locator(`n1-settings dialog[open] input[type="range"][name$="-scale"]`).fill(String(value));   // the size is a slider
  else await page.locator(`n1-settings dialog[open] input[name$="-${kind}"][value="${value}"]`).locator("..").click();
  await page.keyboard.press("Escape");
  await page.locator("n1-settings dialog[open]").waitFor({ state: "detached" });   // closed before the next open, so a slow runner cannot toggle it back
  await page.waitForFunction(() => !history.state?.n1s);   // the dialog's own history step has gone back, so a reload or a navigation never races it
}

check("browser", "look: Settings switches Sentinel and Matrix on any page, keeps light or dark, and says which is on", async () => {
  const { page, context, errors } = await open({}, "/knowledge/");
  try {
    await page.waitForLoadState("load");
    const state = () => page.evaluate(() => ({ style: document.documentElement.dataset.effects === "matrix" ? "matrix" : "sentinel", dark: document.querySelector("header .theme-sw")?.getAttribute("aria-checked") === "true", on: document.querySelector("n1-settings dialog input[name$='-theme']:checked")?.value ?? null }));
    const first = await state();
    expect(first.style === "sentinel" && !first.dark, "the page does not start in Sentinel, light", first);
    await page.locator("header .theme-sw").click();   // dark
    await chooseInSettings(page, "theme", "matrix");
    const s = await state();
    expect(s.style === "matrix" && s.dark, "Matrix did not take, or dark was lost", s);
    expect((await page.evaluate(() => document.cookie)).includes("n1_look=matrix.dark"), "the choice was not shared with 1NEON (n1_look)");
    await page.reload(); await page.waitForLoadState("load");
    expect((await state()).style === "matrix", "the choice did not survive a reload");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "settings: a theme, the size and motion apply across pages, and Use here only keeps this site's own", async () => {
  const { page, context, errors } = await open({}, "/knowledge/");
  try {
    await page.waitForLoadState("load");
    await chooseInSettings(page, "theme", "harbor");
    await chooseInSettings(page, "scale", "130");
    const read = () => page.evaluate(() => ({ pair: document.documentElement.dataset.pair, scale: getComputedStyle(document.documentElement).getPropertyValue("--ctl-user").trim(), cookie: document.cookie.match(/n1_look=([^;]*)/)?.[1] }));
    let r = await read();
    expect(r.pair === "harbor" && r.scale === "1.3" && r.cookie === "harbor.light.130.f", "the pair or size did not apply", r);
    await page.goto(new URL("/blog/", page.url()).href); await page.waitForLoadState("load");
    r = await read();
    expect(r.pair === "harbor" && r.scale === "1.3", "the choice did not follow to another page", r);
    await page.evaluate(() => document.querySelector("[data-n1-settings-open]").click());
    await page.locator("n1-settings dialog[open] input[name$='-here']").locator("..").click();
    await page.locator("n1-settings dialog[open] input[name$='-theme'][value='ember']").locator("..").click();
    await page.keyboard.press("Escape");
    r = await read();
    expect(r.pair === "ember" && r.cookie === "harbor.light.130.f", "an override changed the shared record or did not apply", r);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// The bar's boxes sit in the same places on the landing, the Knowledge Center, and the blog on a phone and at 900px, in both looks
for (const style of ["sentinel", "matrix"]) {
  check("browser", `bar: the logo, light/dark switch, and menu button sit in the same places on the landing, the Knowledge Center, and the blog at 390 and 900px (${style})`, async () => {
    for (const width of [390, 900]) {
      const spots = [];
      for (const url of ["/", "/knowledge/", "/blog/"]) {
        const { page, context } = await open({ viewport: { width, height: 800 }, hasTouch: width < 500, init: style === "matrix" ? MATRIX_STYLE : undefined }, url);
        try {
          await page.waitForLoadState("load");
          await page.waitForTimeout(500);
          spots.push(await page.evaluate(() => [".n1-logo", ".theme-sw", ".menu-btn"].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; })));
        } finally { await context.close(); }
      }
      expect(JSON.stringify(spots[0]) === JSON.stringify(spots[1]) && JSON.stringify(spots[0]) === JSON.stringify(spots[2]), `the bar differs between pages at ${width}px`, spots);
    }
  });
}

// Switching the look from the footer keeps the choice where it is on screen: the first screens differ in height, and the page used to jump
check("browser", "look: switching Matrix to Sentinel from Settings does not move the footer on screen", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 844 } }, "/");
  try {
    await page.addInitScript(() => { try { localStorage.setItem("neon1.style", "matrix"); } catch { /* storage off */ } });
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(800);
    await page.evaluate(() => dispatchEvent(new WheelEvent("wheel", { deltaY: 1, bubbles: true })));
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await page.waitForTimeout(600);
    const top = () => page.evaluate(() => Math.round(document.querySelector(".n1-settings-btn").getBoundingClientRect().top));
    const before = await top();
    await chooseInSettings(page, "theme", "sentinel");
    await page.waitForTimeout(900);
    const after = await top();
    // The footer's own text sets differently in the two looks (Matrix's is larger and wraps more, 30px at this width), and at the very
    // bottom the page cannot scroll further to make that up; the 470px the first screens differ by is what must not show
    expect(Math.abs(after - before) <= 40, "the footer's theme choice moved when the look changed", { before, after });
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// ---- AUDIT-07: a fold pressed while it moves turns round from where it is ----
check("browser", "folds: pressing a home fold while it opens or closes reverses it, and an odd or even run of presses ends open or shut with the arrow to match (motion)", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference" });
  try {
    await page.waitForLoadState("load");
    for (const sel of ["#products details.fold.group:not([open])", "#products details.fold.group[open]"]) {
      await page.evaluate((s) => document.querySelector(s).closest(".view").scrollIntoView({ behavior: "instant" }), sel);
      await page.waitForTimeout(1200); // the view's entrance
      for (const gaps of [[0, 120], [0, 120, 120], [0, 300, 300, 300], [0, 80, 80, 80, 80]]) {
        const r = await page.evaluate(async ([s, gaps]) => {
          const d = document.querySelector(s), sum = d.querySelector(":scope > summary"), sleep = (ms) => new Promise((x) => setTimeout(x, ms));
          const startOpen = d.open;
          for (const g of gaps) { await sleep(g); sum.click(); }
          await sleep(1100);
          return { open: d.open, want: gaps.length % 2 ? !startOpen : startOpen, closing: d.classList.contains("closing"), height: d.style.height, arrow: getComputedStyle(sum, "::after").transform };
        }, [sel, gaps]);
        expect(r.open === r.want, `${sel}: ${gaps.length} presses ended ${r.open ? "open" : "shut"}`, r);
        expect(!r.closing && !r.height, `${sel}: a press left the fold half done`, r);
        expect((r.arrow !== "none") === r.open, `${sel}: the arrow does not match the fold`, r);
      }
    }
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// ---- AUDIT-10: an open panel is a history entry; #case-... opens it ----
check("browser", "case: opening a panel adds a history entry, Back closes it and Forward reopens it, and the close button steps back out", async () => {
  for (const reducedMotion of ["reduce", "no-preference"]) {
    const { page, context, errors } = await open({ reducedMotion });
    try {
      await page.waitForLoadState("load");
      const state = () => page.evaluate(() => ({ open: !document.getElementById("caseLayer").hidden, url: location.pathname + location.hash, length: history.length }));
      const before = await state();
      await page.locator('[data-case="dermatology"]').evaluate((b) => b.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }));
      await page.locator('[data-case="dermatology"]').click();
      await page.waitForTimeout(700);
      let s = await state();
      expect(s.open && s.url === "/#case-dermatology" && s.length === before.length + 1, "opening did not add an entry for the case", [before, s]);
      await page.goBack(); await page.waitForTimeout(700);
      s = await state();
      expect(!s.open && s.url === "/", "Back did not close the panel and stay on the page", s);
      await page.goForward(); await page.waitForTimeout(700);
      expect((await state()).open, "Forward did not reopen the panel");
      await page.locator(".case-close").click(); await page.waitForTimeout(900);
      s = await state();
      expect(!s.open && s.url === "/" && s.length === before.length + 1, "the close button did not step back out of the entry it added", s);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

check("browser", "case: an address or link naming #case-... opens that panel with focus in it, and Esc closes it in place without leaving the page", async () => {
  for (const reducedMotion of ["reduce", "no-preference"]) {
    const { page, context, errors } = await open({ reducedMotion }, "/#case-dermatology");
    try {
      await page.waitForLoadState("load"); await page.waitForTimeout(500);
      let s = await caseState(page);
      expect(s.open && s.onPanel, "the address did not open the case with focus on the panel", s);
      expect(/patient intake portal/i.test(await page.locator("#casePanelTitle").innerText()), "the wrong case opened");
      const length = await page.evaluate(() => history.length);
      await page.keyboard.press("Escape"); await page.waitForTimeout(900);
      s = await caseState(page);
      expect(!s.open && (await page.evaluate(() => location.pathname + location.hash)) === "/" && (await page.evaluate(() => history.length)) === length, "Esc did not close in place", s);
      expect(s.focused === "dermatology", "focus did not return to the case open button", s);
      // A link in the page's own words opens the same way
      await caseLink(page, "migration"); await page.evaluate(() => document.querySelector('a.test-case-link[href="#case-migration"]').click()); await page.waitForTimeout(3200); // the page reaches the client work first, then the card opens
      s = await caseState(page);
      expect(s.open && (await page.evaluate(() => location.hash)) === "#case-migration", "a case link did not open its panel");
      await page.goBack(); await page.waitForTimeout(700);
      expect(!(await caseState(page)).open, "Back from a case link left the panel open");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

check("browser", "touch: the bar's switches and menu button, the case open and close buttons, and Neo's header buttons are 44px to hit on a phone", async () => {
  const { page, context } = await open({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  try {
    await page.waitForLoadState("load");
    // The tallest run of points inside a 60px column over the control that still land on it
    const reach = (sel) => page.evaluate((s) => {
      const e = document.querySelector(s), r = e.getBoundingClientRect(), x = r.left + r.width / 2;
      let lo = r.top, hi = r.bottom;
      for (let y = r.top; y > r.top - 30; y -= 1) { const h = document.elementFromPoint(x, y); if (h && (h === e || e.contains(h))) lo = y; else break; }
      for (let y = r.bottom; y < r.bottom + 30; y += 1) { const h = document.elementFromPoint(x, y); if (h && (h === e || e.contains(h))) hi = y; else break; }
      return Math.round(hi - lo);
    }, sel);
    for (const sel of ["header .theme-sw", "#menuBtn"]) expect((await reach(sel)) >= 43, `${sel} is under 44px to hit`, await reach(sel));
    await page.evaluate(() => window.scrollTo(0, innerHeight * 1.5)); await page.waitForTimeout(700);
    expect((await reach("header .theme-sw")) >= 43, "the light/dark switch is under 44px to hit", await reach("header .theme-sw"));
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500);
    await page.locator("#products").scrollIntoViewIfNeeded();
    await page.locator('[data-case="dermatology"]').evaluate((b) => b.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }));
    expect((await reach('[data-case="dermatology"]')) >= 43, "a case's open button is under 44px to hit");
    await page.locator('[data-case="dermatology"]').click(); await page.waitForTimeout(700);
    expect((await reach(".case-close")) >= 43, "the case close button is under 44px to hit");
    await page.keyboard.press("Escape"); await page.waitForTimeout(700);
    await page.locator(".n1chat-launch").click();
    await page.locator(".n1chat-tool").first().waitFor({ state: "visible" });
    expect((await reach(".n1chat-tool")) >= 43, "Neo's header buttons are under 44px to hit");
  } finally { await context.close(); }
});

// The menu's cards, in all four looks (Sentinel and Matrix, light and dark): every link is a 44px target a finger lands on, the cards sit one spacing
// step apart (8px, 16px between groups), no card or label leaves the screen or its card, each ends fully opaque, Matrix cards are off-black in both
// modes (never the light surface), and text and icons clear AA (4.5 and 3) over both ends of the card's gradient in rest, hover and focus
for (const [style, mode] of [["sentinel", "light"], ["sentinel", "dark"], ["matrix", "light"], ["matrix", "dark"]]) {
  check("browser", `menu: the cards are 44px targets on the spacing scale, opaque, and AA in rest, hover and focus (${style}, ${mode}, phone)`, async () => {
    const { page, context, errors } = await open({ reducedMotion: "no-preference", ...PHONE });
    try {
      await page.evaluate(([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); } catch {} }, [style, mode]);
      await page.reload({ waitUntil: "load" }); await page.waitForTimeout(1000);
      await page.evaluate(() => document.getElementById("menuBtn").click()); await page.waitForTimeout(1300);
      const m = await page.evaluate(() => {
        const R = (e) => e.getBoundingClientRect(), lis = [...document.querySelectorAll("#menu li")];
        const rects = lis.map(R), gaps = rects.slice(1).map((r, i) => Math.round((r.top - rects[i].bottom) * 100) / 100);
        const hit = lis.map((li) => { const a = li.querySelector("a"), r = R(a); return { h: r.height, w: r.width }; });
        const out = rects.filter((r) => r.left < -0.5 || r.right > innerWidth + 0.5).length;
        const labels = lis.every((li) => { const rg = document.createRange(); rg.selectNodeContents(li.querySelector("a")); const l = R(li); return [...rg.getClientRects()].every((q) => q.left >= l.left - 0.5 && q.right <= l.right + 0.5 && q.top >= l.top - 0.5 && q.bottom <= l.bottom + 0.5); });
        const rgb = (v) => { const t = document.createElement("i"); t.style.color = v; document.body.append(t); const c = getComputedStyle(t).color.match(/[\d.]+/g).slice(0, 3).map(Number); t.remove(); return c; };
        const L = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        const ratio = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const li0 = lis[0], top = rgb(getComputedStyle(li0).getPropertyValue("--card-top").trim()), bottom = rgb(getComputedStyle(li0).getPropertyValue("--card-bottom").trim());
        const worst = (fg) => Math.min(ratio(fg, top), ratio(fg, bottom));
        const rows = lis.map((li) => { const a = li.querySelector("a"), cs = getComputedStyle(a); const pr = li.querySelector(".pr"), ar = li.querySelector(".arr"), mp = li.querySelector(".mp"); const icon = (e) => e && getComputedStyle(e).display !== "none" ? worst(rgb(getComputedStyle(e).color)) * (1) : null; return { text: worst(rgb(cs.color)), pr: icon(pr), arr: icon(ar), mp: icon(mp) }; });
        return { gaps, hit, out, labels, minOpacity: Math.min(...lis.map((li) => +getComputedStyle(li).opacity)), top, bottom, rows, ratioLight: Math.max(L(top), L(bottom)) };
      });
      expect(m.hit.every((h) => h.h >= 44 && h.w >= 44), "a card is under 44px", m.hit.map((h) => [h.h, h.w]));
      expect(m.gaps.every((g) => g === 8 || g === 16), "the cards are not one spacing step (8px) or two (16px) apart", m.gaps);
      expect(m.out === 0, "a card leaves the screen sideways", m);
      expect(m.labels, "a label shows outside its card", m);
      expect(m.minOpacity === 1, "a card did not end fully opaque", m.minOpacity);
      // The rule between the groups: on the first card of each later group, as wide as the cards (the 1px borders included), 2px (--sp-0) thick, centered in the 16px gap, in the theme's accent
      const rule = await page.evaluate(() => [...document.querySelectorAll("#menu li.m-first, #menu li.m-split")].map((li) => {
        const cs = getComputedStyle(li, "::before"), r = li.getBoundingClientRect(), prev = li.previousElementSibling.getBoundingClientRect(), br = parseFloat(getComputedStyle(li).borderTopWidth);
        const top = parseFloat(cs.top), h = parseFloat(cs.height), w = parseFloat(cs.width);
        // The pseudo-element's box in page space: the padding box starts one border in
        const boxTop = r.top + br + top, boxLeft = r.left + br + parseFloat(cs.left);
        return { content: cs.content, pos: cs.position, h, w: Math.round(w * 100) / 100, cardW: Math.round(r.width * 100) / 100, leftEdge: Math.round((boxLeft - r.left) * 100) / 100, centerOffset: Math.round(((boxTop + h / 2) - (prev.bottom + r.top) / 2) * 100) / 100, bg: cs.backgroundColor };
      }));
      expect(rule.length === 2, "the menu does not have two group rules", rule);
      expect(rule.every((x) => x.content !== "none" && x.pos === "absolute" && x.h === 2 && x.w === x.cardW && x.leftEdge === 0 && x.centerOffset === 0), "a group rule is not 2px, card-wide and centered in its gap", rule);
      if (style === "matrix") expect(m.ratioLight < 0.05, "a Matrix card over the rain is not off-black", { top: m.top, bottom: m.bottom });
      // Below the rain the menu follows the mode, as every theme's does
      if (style === "matrix") {
        await page.keyboard.press("Escape"); await page.waitForTimeout(700);
        await page.evaluate(() => document.getElementById("craft").scrollIntoView({ behavior: "instant" })); await page.waitForTimeout(300);
        await page.evaluate(() => document.getElementById("menuBtn").click()); await page.waitForTimeout(1300);
        const below = await page.evaluate(() => ({ rain: document.documentElement.hasAttribute("data-rain-screen"), surface: getComputedStyle(document.querySelector("#menu li")).getPropertyValue("--card-top").trim(), page: getComputedStyle(document.documentElement).getPropertyValue("--card-top").trim() }));
        expect(!below.rain && below.surface === below.page, "Matrix's menu away from the rain does not take the page's own side", below);
      }
      // Leaving the page takes the arrow at the end, in every theme; a part of this page takes nothing
      const arrows = await page.evaluate(() => [...document.querySelectorAll("#menu a")].map((a) => ({ to: a.getAttribute("href"), arrow: !!a.querySelector(".arr-next")?.getClientRects().length, drawn: a.querySelectorAll("svg, .arr").length })));
      expect(arrows.every((x) => (x.to[0] === "#" ? x.drawn === 0 : x.arrow)), "a menu link's arrow does not say where it goes", arrows);
      expect(m.rows.every((r) => r.text >= 4.5), "a label is under 4.5:1 at rest", m.rows.map((r) => r.text));
      expect(m.rows.every((r) => [r.pr, r.arr, r.mp].every((v) => v === null || v >= 3)), "an icon is under 3:1 at rest", m.rows);
      // Hover and keyboard focus each take a colour and a border; the colour holds AA over both ends of the gradient
      for (const how of ["hover", "focus"]) {
        const link = page.locator("#menu li a").nth(1);
        if (how === "hover") await link.hover(); else { await page.mouse.move(1, 1); await page.keyboard.press("Tab"); await link.focus(); }
        await page.waitForTimeout(250);
        const v = await page.evaluate(() => {
          const a = document.querySelectorAll("#menu li a")[1], li = a.parentElement, t = document.createElement("i"); const get = (c) => { t.style.color = c; document.body.append(t); const r = getComputedStyle(t).color.match(/[\d.]+/g).slice(0, 3).map(Number); t.remove(); return r; };
          const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }, L = (c) => 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]), ratio = (p, q) => { const x = L(p), y = L(q); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
          const fg = get(getComputedStyle(a).color), top = get(getComputedStyle(li).getPropertyValue("--card-top").trim()), bottom = get(getComputedStyle(li).getPropertyValue("--card-bottom").trim());
          return { r: Math.min(ratio(fg, top), ratio(fg, bottom)), border: getComputedStyle(li).borderTopColor };
        });
        expect(v.r >= 4.5, `a label is under 4.5:1 on ${how}`, v);
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

// A form's toolbar holds the foot of a phone's screen while someone writes: the line being typed stays above it, a line
// pushed onto the next page included (js/fill.js). 508px is an 844px phone with its keyboard open
if (fs.existsSync(path.join(SITE, "knowledge/forms/discovery/index.html"))) check("browser", "on a phone the line being typed in a form stays above the toolbar", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 508 }, hasTouch: true, isMobile: true }, "/knowledge/forms/discovery/");
  try {
    await page.waitForSelector(".kc-sheet .kc-editing", { timeout: 15000 });
    const at = () => page.evaluate(() => { const f = [...document.querySelectorAll(".kc-sheet .f-answer")], r = f[Math.floor(f.length / 2)].getBoundingClientRect(); return [r.left + 15, r.top + r.height / 2]; });
    await page.evaluate(() => { const f = [...document.querySelectorAll(".kc-sheet .f-answer")]; f[Math.floor(f.length / 2)].scrollIntoView({ block: "center", behavior: "instant" }); });
    await page.waitForTimeout(400);
    await page.touchscreen.tap(...(await at()));
    await page.waitForTimeout(300);
    const over = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.type(`line ${i}`);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(600);
      over.push(await page.evaluate(() => {
        const g = getSelection().getRangeAt(0), n = g.startContainer.nodeType === 1 ? g.startContainer : g.startContainer.parentElement, r = g.getBoundingClientRect();
        return Math.round((r.height ? r : n.getBoundingClientRect()).bottom - document.querySelector(".kc-dock.is-writing").getBoundingClientRect().top);
      }));
    }
    expect(over.every((d) => d <= 0), "the line being typed is under the toolbar", over);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// What is written never gets cut off, and the download is the pages on the screen: a long paragraph goes on on the next page, a cell and a
// blank in a sentence take more lines, and a list picked in an empty cell is in that cell
if (fs.existsSync(path.join(SITE, "knowledge/forms/discovery/index.html"))) check("browser", "long writing in a form is never cut off, and it prints on the same pages as the screen shows", async () => {
  const { page, context, errors } = await open({}, "/knowledge/forms/discovery/");
  const words = "Copied by hand from the shared mailbox every morning by two people who also answer the phone. ";
  try {
    await page.waitForSelector(".kc-sheet[data-ready] .kc-editing", { timeout: 15000 });
    await page.locator(".kc-sheet .f-answer").nth(3).click();
    await page.keyboard.insertText(words.repeat(40));
    const cells = page.locator(".kc-sheet td.write");
    await cells.nth(0).click();
    await page.keyboard.insertText(words);
    await cells.nth(2).click();
    await pickTool(page, "Numbers", "Connected steps");
    await page.keyboard.type("First");
    await page.waitForTimeout(900);
    const state = () => page.evaluate(() => {
      const box = (el) => el.getBoundingClientRect(), sheet = document.querySelector(".kc-sheet"), k = box(sheet).width / sheet.offsetWidth;
      const r = document.createRange(), margins = [...sheet.querySelectorAll(".sheet-margin")].map(box);
      r.selectNodeContents(sheet.querySelectorAll(".f-answer")[3]);
      const hidden = [...r.getClientRects()].filter((t) => t.width > 40 * k && t.height < 30 * k && margins.some((m) => t.top + t.height / 2 > m.top && t.top + t.height / 2 < m.bottom)).length;
      const cell = sheet.querySelector("td.write");
      return { pages: sheet.querySelectorAll(".sheet-page").length, gaps: sheet.querySelectorAll(".kc-gap").length, hidden, tall: cell.offsetHeight, steps: cell.closest("table").querySelector("td.write > ol.steps")?.textContent };
    });
    const screen = await state();
    expect(screen.gaps > 0 && screen.hidden === 0, "a long paragraph is not cut between its pages", screen);
    expect(screen.tall > 40 && screen.steps === "First", "a cell cuts its writing off, or its list is not in it", screen);
    await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
    const paper = await state();
    expect(paper.pages === screen.pages && !errors.length, "the download has other pages than the screen", { screen, paper, errors });
    // Long steps in fields side by side: the pages the browser really prints
    await page.evaluate(() => dispatchEvent(new Event("afterprint")));
    const side = await page.evaluate(() => [...document.querySelectorAll(".kc-sheet .f-answer")].findIndex((a) => a.closest(".fields")?.querySelectorAll(".f-answer").length > 1));
    for (const n of [side, side + 1]) {
      await page.locator(".kc-sheet .f-answer").nth(n).click();
      await pickTool(page, "Numbers", "Connected steps");
      for (let i = 0; i < 12; i++) { await page.keyboard.insertText(words); await page.keyboard.press("Enter"); }
    }
    await page.waitForTimeout(900);
    const long = await state();
    const printed = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1").match(/\/Type\s*\/Page\b/g).length;
    expect(long.pages > screen.pages && printed === long.pages, "long steps side by side print on other pages than the screen shows", { long, printed });
  } finally { await context.close(); }
});

// Safari and iPhones put their own margins round a page, so there every page prints as a box of its own (js/fill.js paper)
if (fs.existsSync(path.join(SITE, "knowledge/forms/discovery/index.html"))) check("browser", "in Safari a form prints each of its pages as a box of its own, lines and writing included", async () => {
  const { page, context, errors } = await open({ init: () => { const own = CSS.supports.bind(CSS); CSS.supports = (...a) => a[0] === "font: -apple-system-body" || own(...a); } }, "/knowledge/forms/discovery/");
  try {
    await page.waitForSelector(".kc-sheet[data-ready] .kc-editing", { timeout: 15000 });
    await page.locator(".kc-sheet .f-answer").nth(3).click();
    await page.keyboard.insertText("Copied by hand from the shared mailbox every morning. ".repeat(60));
    await page.waitForTimeout(900);
    const pages = await page.locator(".sheet-page").count();
    await page.emulateMedia({ media: "print" });
    await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
    const paper = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll(".kc-paper")];
      return { boxes: boxes.length, tall: boxes.map((b) => b.offsetHeight), foot: boxes.every((b, i) => { const r = b.getBoundingClientRect(), f = b.querySelectorAll(".sheet-foot")[i].getBoundingClientRect(); return f.top > r.top + r.height * .85 && f.bottom <= r.bottom; }),
        rules: boxes[0].querySelectorAll(".kc-rule").length, drawn: getComputedStyle(boxes[0].querySelector(".kc-rule")).position, words: boxes[0].querySelectorAll(".f-answer")[3].textContent.length };
    });
    expect(paper.boxes === pages && paper.tall.every((t) => t < 810) && paper.foot && paper.rules > 40 && paper.drawn === "absolute" && paper.words > 3000, "the pages Safari prints are not the ones on the screen", { pages, paper });
    await page.evaluate(() => dispatchEvent(new Event("afterprint")));
    expect((await page.locator(".kc-papers").count()) === 0 && !errors.length, "the printed copies stay on the page", errors);
  } finally { await context.close(); }
});

// A phone shows a form's PDF pages, not a layout of its own. A press zooms them to print size with the cursor in view, the toolbar
// goes back to the whole page, and one column stays a choice. A window's resize that leaves the frame as wide, as an iPhone's
// pinch sends, lays nothing out again (js/fill.js)
if (fs.existsSync(path.join(SITE, "knowledge/forms/discovery/index.html"))) check("browser", "on a phone a form is its PDF pages: a press zooms in to write, a button shows the whole page, and a pinch lays nothing out again", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true }, "/knowledge/forms/discovery/");
  try {
    await page.waitForSelector(".kc-sheet[data-ready] .sheet-page", { timeout: 15000 });
    const state = () => page.evaluate(() => {
      const sheet = document.querySelector(".kc-sheet"), wrap = sheet.parentElement, g = getSelection();
      const r = g.rangeCount && sheet.contains(g.anchorNode) ? g.getRangeAt(0).getBoundingClientRect() : null;
      return { fit: +sheet.style.getPropertyValue("--fit"), pages: sheet.querySelectorAll(".sheet-page").length, wide: document.documentElement.scrollWidth - innerWidth, frame: wrap.clientWidth, caret: r && r.left };
    });
    const first = await state();
    expect(first.pages > 1 && first.fit < 0.6 && first.wide <= 0, "the phone does not show whole pages", first);
    const spot = await page.evaluate(() => { const f = document.querySelectorAll(".kc-sheet .f-answer")[1]; f.scrollIntoView({ block: "center", behavior: "instant" }); const r = f.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await page.touchscreen.tap(...spot);
    await page.waitForFunction(() => document.querySelector(".kc-sheet").style.getPropertyValue("--fit") === "1");
    await page.keyboard.type("Zoomed");
    await page.waitForTimeout(900);
    const near = await state();
    expect(near.caret > 0 && near.caret < 390 && near.wide <= 0 && near.pages === first.pages, "zoomed in, the cursor is off the screen or the pages changed", near);
    const again = await page.evaluate(async () => {
      let n = 0;
      document.addEventListener("kc:content", () => n++);
      for (let i = 0; i < 20; i++) { dispatchEvent(new Event("resize")); window.visualViewport.dispatchEvent(new Event("resize")); await new Promise(requestAnimationFrame); }
      return n;
    });
    expect(again === 0, "a resize that leaves the page as wide lays it out again", { again });
    await page.locator(".kc-tool").first().tap();
    expect((await state()).fit === first.fit, "the toolbar did not go back to the whole page", await state());
    // Print size is the browser's smallest, so pinching in from it goes back to the whole page, and the next press zooms again
    await page.evaluate(() => document.activeElement.blur());
    const cdp = await context.newCDPSession(page);
    for (let i = 0; i < 2; i++) {
      const spot = await page.evaluate(() => { const f = document.querySelectorAll(".kc-sheet .f-answer")[1]; f.scrollIntoView({ block: "center", behavior: "instant" }); const r = f.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      await page.touchscreen.tap(...spot);
      await page.waitForFunction(() => document.querySelector(".kc-sheet").style.getPropertyValue("--fit") === "1");
      const two = (d) => [{ x: 195 - d, y: 300, id: 0 }, { x: 195 + d, y: 300, id: 1 }];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: two(120) });
      for (let d = 110; d > 40; d -= 10) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: two(d) });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(100);
      expect((await state()).fit === first.fit, "pinching in from print size does not show the whole page", { round: i, state: await state() });
    }
    // In a table the toolbar moves on to the row tools, and the way back to the whole page stays in reach
    await page.evaluate(() => document.activeElement.blur());
    await page.locator(".kc-sheet td.write").first().tap();
    await page.waitForFunction(() => document.querySelector(".kc-sheet").style.getPropertyValue("--fit") === "1");
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".kc-dock")).visibility === "visible", null, { timeout: 2000 });
    const back = await page.evaluate(() => { const r = document.querySelector(".kc-lens").getBoundingClientRect(); return { left: r.left, on: !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".kc-lens") }; });
    expect(back.left >= 0 && back.on, "in a table the button back to the whole page is out of reach", back);
    await page.locator(".kc-lens").tap();
    // An iPhone scrolls to where a field was before the page changed size, a moment after the press; the writing comes back
    await page.evaluate(() => document.activeElement.blur());
    const far = await page.evaluate(() => { const f = [...document.querySelectorAll(".kc-sheet .f-answer")].at(-1); f.scrollIntoView({ block: "center", behavior: "instant" }); const r = f.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, scrollY]; });
    await page.touchscreen.tap(far[0], far[1]);
    await page.waitForFunction(() => document.querySelector(".kc-sheet").style.getPropertyValue("--fit") === "1");
    await page.waitForTimeout(250);
    await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), far[2]);
    await page.waitForTimeout(300);
    const kept = await page.evaluate(() => ({ top: getSelection().getRangeAt(0).getBoundingClientRect().top || getSelection().anchorNode.getBoundingClientRect().top, own: parseFloat(getComputedStyle(document.querySelector(".kc-editing")).fontSize) }));
    expect(kept.top > 60 && kept.top < 640 && kept.own >= 16, "the field pressed is off the screen, or its editor is under 16px", kept);
    await page.locator(".kc-tool").first().tap();
    await page.locator(".kc-view").tap();
    await page.waitForSelector(".kc-flow");
    await page.locator(".kc-view").tap();
    await page.waitForSelector(".kc-sheet-wrap:not(.kc-flow) .sheet-page");
    expect((await state()).pages === first.pages && !errors.length, "page view does not come back", { state: await state(), errors });
  } finally { await context.close(); }
});

// A form always opens whole and ready to write, whatever this browser holds from before; writing is never lost, and a
// page that can't load its editor says so (js/fill.js, js/sheet-fit.js)
if (fs.existsSync(path.join(SITE, "knowledge/forms/intake/index.html"))) {
  const FORM = "/knowledge/forms/intake/", KEY = "neon1.fill.forms-intake";
  // Sheet helpers: wait until it can be written on, count its words, and find the first answer
  const ready = (page) => page.waitForSelector(".kc-sheet[data-ready] .kc-editing", { timeout: 15000 });
  const words = (page) => page.evaluate(() => document.querySelector(".kc-sheet > .doc").innerText.replace(/\s+/g, " ").trim().length);
  const first = (page) => page.locator(".kc-sheet .f-answer").first();

  check("browser", "a form opens whole and takes writing over any draft: none, cut off, empty, or in an older shape", async () => {
    let whole = 0;
    for (const draft of [null, '{"v":3,"doc":', '{"v":3,"doc":{}}', '{"v":3,"doc":{"type":"doc","content":[{"type":"gone"}]}}', '{"v":2,"doc":{"type":"doc","content":[{"type":"paragraph"}]}}']) {
      const { page, context, errors } = await open({ init: ([k, v]) => { if (v && !sessionStorage.getItem("seeded")) { localStorage.setItem(k, v); sessionStorage.setItem("seeded", "1"); } }, initArg: [KEY, draft] }, FORM);
      try {
        await ready(page);
        const n = await words(page);
        whole ||= n;
        expect(n >= whole, "the document lost words", { draft, n, whole });
        await first(page).click();
        await page.keyboard.type("Dana Kim");
        await page.waitForTimeout(500);
        await page.reload();
        await ready(page);
        expect((await first(page).innerText()).includes("Dana Kim"), "writing did not survive a reload", draft);
        expect(!errors.length, "page errors", errors);
      } finally { await context.close(); }
    }
  });

  check("browser", "every list style can be picked anywhere in a document, answers included, and one becomes another in place", async () => {
    const { page, context, errors } = await open({}, "/knowledge/templates/business-associate-agreement/");
    const styles = { Curves: ["Bullets", "ul:not([data-type], .dots)"], Dots: ["Bullets", "ul.dots"], Checklist: ["Bullets", "ul[data-type=taskList]"], Numbers: ["Numbers", "ol:not(.steps)"], "Connected steps": ["Numbers", "ol.steps"] };
    try {
      await ready(page);
      for (const place of [".kc-editing > p", "ol.steps > li p", ".kc-editing ul:not([data-type]) > li p", ".callout p:not(.callout-title)", ".sign .f-answer p"]) for (const [name, [menu, sel]] of Object.entries(styles)) {
        await page.evaluate((q) => {
          const el = [...document.querySelectorAll(q)].find((e) => e.textContent.trim() || e.closest(".f-answer")), r = document.createRange();
          r.selectNodeContents(el); r.collapse(true);
          document.querySelector(".kc-editing").focus();
          getSelection().removeAllRanges(); getSelection().addRange(r);
        }, place);
        await page.waitForTimeout(150);
        const at = () => page.evaluate((q) => { const n = getSelection().anchorNode, el = n.nodeType === 1 ? n : n.parentElement; return !!el.closest("ul, ol")?.matches(q); }, sel);
        if (await at()) continue;
        await pickTool(page, menu, name);
        expect(await at(), "the list is not the style that was picked", { place, name });
        await page.locator(`.kc-tool[title="${menu}"]`).click();
        expect((await page.locator(".kc-menu [aria-checked=true]").allInnerTexts()).join() === name, "the picked style is not marked in its menu", { place, name });
        await page.keyboard.press("Escape");
        await page.locator('.kc-tool[title="Undo"]').click();
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", "every part of a document can be added from the menus, and comes out with Backspace, with Remove, or highlighted and deleted", async () => {
    const { page, context, errors } = await open({}, FORM);
    const parts = { Heading: "h2.plain", Subheading: "h3", "Small heading": "h4", Quote: "blockquote", Line: "hr", Field: ".fields", "Long answer": ".f-wide", Signatures: ".sign-blocks", Table: "table", "Key figures": ".figures", Note: ".callout.note", Warning: ".callout.warning", Important: ".callout.danger" };
    const count = (sel) => page.locator(`.kc-editing ${sel}`).count();
    const all = () => page.evaluate(() => document.querySelector(".kc-editing").innerText.replace(/\s+/g, " ").trim() + document.querySelectorAll(".kc-editing .f-label").length);
    // Highlights from the first letter of one place to the last of another
    const mark = async (from, to) => {
      // (the editor puts its own cursor back a moment after it takes focus)
      await page.evaluate(() => document.querySelector(".kc-editing").focus());
      await page.waitForTimeout(100);
      await page.evaluate(([a, b]) => {
        const all = [...document.querySelectorAll(".kc-editing .f-label, .kc-editing .f-answer")], r = document.createRange();
        r.setStart(all[a].firstChild, 0); r.setEnd(all[b], all[b].childNodes.length);
        getSelection().removeAllRanges(); getSelection().addRange(r);
      }, [from, to]);
      await page.waitForTimeout(150);
    };
    try {
      await ready(page);
      await first(page).click();
      await page.keyboard.type("Dana");
      for (const [name, sel] of Object.entries(parts)) {
        const before = await count(sel);
        await pickTool(page, "Add", name);
        expect(await count(sel) === before + 1, "the part was not added", { name });
        if (name === "Heading") await page.keyboard.type("Goals");
        if (name === "Heading") expect(await page.evaluate(() => getComputedStyle(document.querySelector(".kc-editing h2.plain"), "::before").content) === "none", "a plain heading is numbered");
        const words = await all();
        if (["Field", "Table", "Key figures", "Note"].includes(name)) {
          // Backspace selects the part first, and the next press takes it out
          for (let i = 0; i < 8 && await count(sel) > before; i++) { await page.waitForTimeout(320); await page.keyboard.press("Backspace"); if (name === "Note" && !i) { await page.locator(".kc-tool[title='Remove the note']").click(); } }
          expect(await count(sel) === before, "the part does not come out", { name, words });
        }
      }
      // A field highlighted whole goes; so does what is between two of them, and one Undo brings it back
      const fields = await count(".f-label"), was = await all();
      await mark(2, 3);
      const marked = await page.evaluate(() => ({ words: getSelection().toString(), in: document.activeElement.className, first: [...document.querySelectorAll(".kc-editing .f-label")].slice(0, 4).map((l) => l.textContent) }));
      await page.keyboard.press("Delete");
      const left = await count(".f-label");
      expect(left === fields - 1, "a highlighted field is still there", { fields, left, marked, after: (await all()).slice(0, 300), node: await page.evaluate(() => document.querySelector(".ProseMirror-selectednode")?.className), later: (await page.waitForTimeout(400), await count(".f-label")) });
      await page.locator('.kc-tool[title="Undo"]').click();
      expect(await all() === was, "Undo did not bring the field back");
      // A key held down never runs through the fields
      await page.locator(".kc-sheet .f-answer").nth(1).click();
      for (let i = 0; i < 30; i++) { await page.keyboard.down("Backspace"); await page.waitForTimeout(20); }
      await page.keyboard.up("Backspace");
      expect(await count(".f-label") >= fields, "a held Backspace took fields out", { fields, now: await count(".f-label") });
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", "on a phone the toolbar's menus open upward, inside the screen, with the cursor still in the document", async () => {
    const { page, context, errors } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, FORM);
    try {
      await ready(page);
      await first(page).tap();
      for (const name of ["Bullets", "Numbers", "Add"]) {
        await page.locator(`.kc-tool[title="${name}"]`).tap();
        const at = await page.evaluate(() => { const m = document.querySelector(".kc-menu").getBoundingClientRect(), b = document.querySelector(".kc-tools").getBoundingClientRect(); return { left: m.left, right: innerWidth - m.right, top: m.top, over: b.top - m.bottom, hit: Math.min(...[...document.querySelectorAll(".kc-menu-item")].map((i) => i.offsetHeight)), writing: document.activeElement.classList.contains("kc-editing") }; });
        expect(at.left >= 0 && at.right >= 0 && at.top >= 0 && at.over >= 0 && at.hit >= 44 && at.writing, "the menu is off the screen, under the toolbar, too small to press, or took the cursor", { name, at });
        await page.locator(`.kc-tool[title="${name}"]`).tap();
        expect(await page.locator(".kc-menu").isHidden(), "a second press does not close the menu", { name });
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });

  for (const [label, phone] of [["phone", true], ["desktop", false]]) check("browser", `On this page names the section at the top of a form, before and after its headings are renamed, added, and taken out (${label})`, async () => {
    const { page, context, errors } = await open(phone ? { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } }, FORM);
    const agree = async (when) => {
      for (const part of [0, 0.15, 0.4, 0.7, 1]) {
        await page.evaluate((f) => { const r = document.querySelector(".kc-sheet-wrap").getBoundingClientRect(); scrollTo({ top: scrollY + r.top - 150 + f * (r.height - 300), behavior: "instant" }); }, part);
        const look = () => page.evaluate(() => {
          const fold = document.querySelector(".kc-toc-fold"), docked = fold.classList.contains("docked"), side = document.querySelector(".kc-toc-side");
          const list = fold.offsetHeight ? fold : side, bar = document.querySelector(".n1-bar").getBoundingClientRect().bottom;
          // A form's toolbar, where it is held under the bar, is what a heading passes under
          const tools = document.querySelector(".kc-dock"), t = tools && getComputedStyle(tools).position === "sticky" ? tools.getBoundingClientRect() : null;
          const edge = t && t.top <= bar + 1 && t.bottom > bar ? t.bottom : bar + (docked ? fold.offsetHeight : 0);
          const heads = [...document.querySelectorAll(".kc-editing h2")], names = heads.map((h) => h.textContent.trim());
          let at = heads.filter((h) => h.getBoundingClientRect().top <= edge + 56).length - 1;
          if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) at = heads.length - 1;
          const links = [...list.querySelectorAll(":scope > ol > li > a")], parts = [...fold.querySelectorAll(".kc-toc-line i")].map((i) => Number(i.style.getPropertyValue("--p")));
          return { at, names: names.join(), listed: links.map((a) => a.textContent.trim()).join(), marked: links.findIndex((a) => a.classList.contains("is-current")), says: docked ? fold.querySelector("summary span").textContent : "", should: !docked ? "" : at < 0 ? `${names.length} sections` : `${at + 1} of ${names.length} \u00b7 ${names[at]}`, parts, line: parts.length === names.length && parts.every((p, i) => (i < at ? p === 1 : i > at ? p === 0 : true)) };
        });
        const right = (s) => s.names === s.listed && s.at === s.marked && s.says === s.should && s.line;
        let s = await look();
        for (let i = 0; i < 12 && !right(s); i++) { await page.waitForTimeout(100); s = await look(); }
        expect(right(s), "On this page and the page disagree", { when, part, s });
      }
    };
    // A cursor at the end of a heading; on a phone the page then goes back to its whole width
    const write = async (nth, keys) => {
      const h = page.locator(".kc-editing h2").nth(nth);
      await h.scrollIntoViewIfNeeded();
      await (phone ? h.tap() : h.click());
      await page.waitForTimeout(150);
      await page.keyboard.press("End");
      await keys();
      if (await page.locator(".kc-stage").count()) await page.locator(".kc-lens").tap();
      await page.waitForTimeout(700);
    };
    try {
      await page.waitForSelector(".kc-editing h2");
      await agree("as it opens");
      await write(1, () => page.keyboard.type(" today"));
      await agree("a heading renamed");
      await write(0, async () => { await page.keyboard.press("Enter"); await page.keyboard.type("Added"); await page.click('.kc-tool[title="Numbers"]'); await page.click('.kc-menu-item:has-text("Numbered heading")'); });
      await agree("a heading added");
      await write(2, async () => { await page.keyboard.press("Home"); await page.keyboard.press("Backspace"); });
      await agree("a heading made text");
      expect(!errors.length, "script errors", errors);
    } finally { await context.close(); }
  });

  for (const [label, phone] of [["phone", true], ["desktop", false]]) check("browser", `a press past the end of a line writes at its end, Enter adds one more of the part it is in, and Enter again goes on below it, each a step to undo (${label})`, async () => {
    const { page, context, errors } = await open(phone ? { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } }, FORM);
    const words = (t) => ({ type: "paragraph", ...(t && { content: [{ type: "text", text: t }] }) });
    const item = (type, ...kids) => ({ type, content: kids });
    const cell = (t) => ({ type: "tableCell", attrs: { class: "write" }, content: [words(t)] });
    const lines = (...kids) => ({ type: "fields", content: [{ type: "field", attrs: { kind: "f-wide", lines: 3 }, content: [{ type: "fieldLabel" }, { type: "fieldAnswer", content: kids }] }] });
    // Each part, and how many Enters after the first lead out of it. A long answer keeps every line (true), so a blank
    // one between two paragraphs never puts the next words in another field
    const parts = {
      bullets: [item("bulletList", item("listItem", words("end"))), 1],
      steps: [{ ...item("orderedList", item("listItem", words("end"))), attrs: { class: "steps" } }, 1],
      checklist: [item("taskList", item("taskItem", words("end"))), 1],
      nested: [item("bulletList", item("listItem", words("one"), item("bulletList", item("listItem", words("end"))))), 2],
      note: [{ type: "callout", attrs: { class: "callout note" }, content: [{ ...words("Note"), attrs: { class: "callout-title" } }, words("end")] }, 1],
      quote: [item("blockquote", words("end")), 1],
      table: [item("table", item("tableRow", cell("a"), cell("b")), item("tableRow", cell("c"), cell("end"))), 1],
      answer: [lines(words("end")), 1, true],
      "list in an answer": [lines(item("bulletList", item("listItem", words("end")))), 2, true],
      "list in a cell": [item("table", item("tableRow", cell("a"), { ...cell(), content: [item("bulletList", item("listItem", words("end")))] })), 3],
    };
    try {
      await page.waitForSelector(".kc-editing");
      for (const [name, [part, out, stays]] of Object.entries(parts)) {
        await page.evaluate((json) => {
          const { editor } = document.querySelector(".kc-editing"), { state } = editor, node = (j) => state.schema.nodeFromJSON(j);
          editor.view.dispatch(state.tr.replaceWith(0, state.doc.content.size, [node({ type: "heading", attrs: { level: 2, id: "top" }, content: [{ type: "text", text: "Top" }] }), node(json), node({ type: "paragraph", content: [{ type: "text", text: "below" }] })]));
        }, part);
        await page.waitForTimeout(500);
        const spot = await page.evaluate(() => {
          const p = [...document.querySelectorAll(".kc-editing p")].find((n) => n.textContent === "end"), r = p.getBoundingClientRect();
          return [r.right - 4, r.top + r.height / 2];
        });
        await (phone ? page.touchscreen.tap(...spot) : page.mouse.click(...spot));
        await page.waitForTimeout(phone ? 300 : 80);
        const now = () => page.evaluate(() => { const { doc, selection: { $head } } = document.querySelector(".kc-editing").editor.state; return { doc: JSON.stringify(doc), lines: doc.child(1).content.size, line: $head.parent.textContent, end: $head.parentOffset === $head.parent.content.size, deep: $head.depth, top: $head.index(0) }; });
        const seen = [await now()];
        expect(seen[0].line === "end" && seen[0].end, "the press did not land at the end of its line", { name, at: seen[0] });
        for (let i = 0; i <= out; i++) { await page.keyboard.press("Enter"); await page.waitForTimeout(30); seen.push(await now()); }
        expect(seen[1].lines > seen[0].lines && seen[1].deep > 1 && !seen[1].line, "Enter did not add one more", { name, seen });
        const last = seen.at(-1);
        if (stays) expect(last.deep > 1 && last.top === 1 && last.lines > seen[1].lines - 3, "Enter again left a long answer", { name, last });
        else expect(last.deep === 1 && last.top === 2 && last.lines <= seen[0].lines, "Enter again did not go on below", { name, last });
        for (let i = seen.length - 2; i >= 0; i--) { await page.keyboard.press("ControlOrMeta+z"); const back = await now(); expect(back.doc === seen[i].doc, "undo is not one step for each Enter", { name, step: i, back: back.doc, was: seen[i].doc }); }
        if (await page.locator(".kc-stage").count()) { await page.locator(".kc-lens").tap(); await page.waitForTimeout(400); }
      }
      // A second line in a table's last cell, where Enter adds a row
      const cell = page.locator(".kc-editing").getByText("end", { exact: true });
      await page.evaluate((json) => { const { editor } = document.querySelector(".kc-editing"), { state } = editor; editor.view.dispatch(state.tr.replaceWith(0, state.doc.content.size, state.schema.nodeFromJSON(json))); }, parts.table[0]);
      await page.waitForTimeout(500);
      await (phone ? cell.tap() : cell.click());
      await page.waitForTimeout(300);
      await page.keyboard.press("End");
      await page.click('.kc-tool[title="Table"]');
      await page.click('.kc-menu-item:has-text("Add a line in the cell")');
      await page.keyboard.type("second");
      const table = await page.evaluate(() => { const t = document.querySelector(".kc-editing table"); return { rows: t.rows.length, last: [...t.rows[t.rows.length - 1].cells].at(-1).innerText.trim().split(/\n+/) }; });
      expect(table.rows === 2 && table.last.join() === "end,second", "the Table menu did not add a line in the last cell", table);
      expect(!errors.length, "script errors", errors);
    } finally { await context.close(); }
  });

  check("browser", "Tab goes through every place to write in a form in order, changes nothing, and then leaves it; Escape and Tab leave at once", async () => {
    // (one with checklists and a choice, one with tables, blanks in sentences, and lines to fill in)
    for (const doc of ["/knowledge/forms/intake/", "/knowledge/templates/proposal/"]) {
      const { page, context, errors } = await open({ viewport: { width: 1280, height: 800 } }, doc);
      try {
        await ready(page);
        const state = () => page.evaluate(() => {
          const { editor } = document.querySelector(".kc-editing");
          let places = 0;
          editor.state.doc.descendants((n) => { if (["blank", "check", "fieldAnswer", "taskItem"].includes(n.type.name) || ["write", "line"].includes(n.attrs.class)) places++; return !n.isLeaf; });
          return { places, doc: JSON.stringify(editor.getJSON()), inside: !!document.activeElement.closest(".kc-editing"), below: !!document.activeElement.closest(".kc-sheet") };
        });
        const start = await state();
        await page.locator(".kc-head-field").last().click();
        for (let i = 0; i < start.places; i++) { await page.keyboard.press("Tab"); if (!(await state()).inside) expect(false, "Tab left early", { doc, at: i + 1, of: start.places }); }
        await page.keyboard.press("Tab");
        const end = await state();
        expect(!end.below, "Tab did not leave after the last place", { doc });
        expect(end.doc === start.doc, "Tab changed the document", { doc });
        await first(page).click();
        await page.keyboard.type("Dana");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.type("Lee");
        expect((await first(page).innerText()).trim() === "Lee", "Shift and Tab did not select the answer before", await first(page).innerText());
        await page.keyboard.press("Escape");
        await page.keyboard.press("Tab");
        expect(!(await state()).below, "Escape and Tab did not leave", { doc });
        expect(!errors.length, "script errors", errors);
      } finally { await context.close(); }
    }
  });

  check("browser", "a form's section names, links, blanks, notes, and headings follow what its writer does", async () => {
    const { page, context, errors } = await open({ viewport: { width: 1280, height: 800 } }, FORM);
    const pick = async (menu, item) => { await page.click(`.kc-tool[title="${menu}"]`); await page.click(`.kc-menu-item:has-text("${item}")`); };
    const names = () => page.evaluate(() => [...document.querySelectorAll(".parts li")].map((l) => l.textContent));
    const active = (name) => page.evaluate((n) => document.querySelector(".kc-editing").editor.isActive(n), name);
    let address = "";
    page.on("dialog", (d) => d.accept(address));
    try {
      await ready(page);
      const was = await names(), h2 = page.locator(".kc-editing h2").first();
      await h2.click();
      await page.keyboard.press("End");
      await page.keyboard.type(" today");
      await page.waitForTimeout(200);
      expect((await names())[0] === `${was[0]} today`, "the parts under the title kept a section's old name", await names());
      // A list's line becomes a heading, and a heading a list's line
      await page.keyboard.press("Enter");
      await page.keyboard.type("Extra");
      await pick("Bullets", "Dots");
      await pick("Numbers", "Numbered heading");
      await page.waitForTimeout(200);
      expect(await active("heading") && !(await active("listItem")) && (await names()).length === was.length + 1, "a list's line did not become a section", await names());
      await pick("Bullets", "Dots");
      expect(await active("listItem") && !(await active("heading")), "a heading did not become a list's line");
      // A new heading redraws the index; one chosen there lands under the toolbar
      await page.waitForTimeout(700);
      await page.setViewportSize({ width: 1440, height: 800 });
      await page.waitForTimeout(400);
      await page.locator(".kc-toc-side > ol > li > a").nth(1).click();
      await page.waitForTimeout(900);
      const [top, foot] = await page.evaluate(() => [document.querySelectorAll(".kc-editing h2")[1].getBoundingClientRect().top, document.querySelector(".kc-dock").getBoundingClientRect().bottom]);
      expect(top >= foot, "a section chosen in the index landed under the toolbar", { top, foot });
      const links = { "neon1.tech": "https://neon1.tech", "hello@neon1.tech": "mailto:hello@neon1.tech", "http://neon1.tech": "http://neon1.tech" };
      for (const [i, typed] of Object.keys(links).entries()) {
        address = typed;
        const answer = page.locator(".kc-sheet .f-answer").nth(i);
        await answer.click();
        await page.keyboard.type("words");
        await page.keyboard.press("ControlOrMeta+a");
        await page.click('.kc-tool[title="Add link"]');
        const got = await answer.locator("a").getAttribute("href", { timeout: 5000 });
        expect(got === links[typed], "a link's address was not finished", { typed, got });
      }
      // Quick presses each count; Backspace, or the toolbar, takes out an empty blank
      const blanks = page.locator(".kc-editing textarea.blank"), had = await blanks.count();
      await h2.click();
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await pick("Add", "Blank");
      expect(await blanks.count() === had + 1, "no blank was added");
      // (long enough for removing it to be a step of its own to undo)
      await page.waitForTimeout(600);
      await blanks.first().click();
      await page.click('.kc-tool[title="Remove the blank"]');
      expect(await blanks.count() === had, "the toolbar did not remove the blank");
      await page.click('.kc-tool[title="Undo"]');
      await blanks.first().click();
      await page.keyboard.press("Backspace");
      expect(await blanks.count() === had, "Backspace did not remove an empty blank");
      // Enter goes from a note's title into the note
      await pick("Add", "Note");
      const note = page.locator(".kc-editing .callout");
      await note.locator(".callout-title").click();
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await page.keyboard.type("inside");
      const lines = (await note.innerText()).trim().split(/\n+/);
      expect(await note.count() === 1 && lines.join() === "Note,inside", "Enter in a note's title did not go into the note", lines);
      expect(!errors.length, "script errors", errors);
    } finally { await context.close(); }
  });

  check("browser", "on a phone the whole page keeps Undo and Redo after writing, while the document is on the screen", async () => {
    // An iPhone's view gets its height back before its place when the keyboard goes
    const { page, context } = await open({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, init: () => {
      const view = visualViewport, tall = Object.getOwnPropertyDescriptor(VisualViewport.prototype, "height");
      let keys = 0, off = 0;
      Object.defineProperty(view, "height", { get: () => tall.get.call(view) - keys });
      Object.defineProperty(view, "offsetTop", { get: () => off });
      window.__view = (k, o) => { keys = k; off = o; view.dispatchEvent(new Event("resize")); view.dispatchEvent(new Event("scroll")); };
    } }, FORM);
    const bar = () => page.evaluate(() => (getComputedStyle(document.querySelector(".kc-dock")).visibility === "hidden" ? "" : [...document.querySelectorAll(".kc-tool")].filter((b) => b.offsetWidth).map((b) => b.title).join()));
    try {
      await ready(page);
      expect(await bar() === "", "the toolbar showed before anything was written", await bar());
      await first(page).tap();
      await page.waitForTimeout(900);
      await page.keyboard.type("Dana");
      await page.evaluate(() => window.__view(300, 200));
      await page.waitForTimeout(900);
      await page.locator(".kc-lens").evaluate((b) => b.click());
      // Safari's view can stay short a while, and say nothing
      await page.evaluate(() => window.__view(300, 0));
      await page.waitForTimeout(600);
      expect(await bar() === "", "the toolbar showed while the view was still short", await bar());
      // (it is whole for a moment first, before it says it has moved)
      await page.evaluate(() => window.__view(0, 0));
      await page.waitForTimeout(60);
      expect(await bar() === "", "the toolbar showed as soon as the view was whole", await bar());
      await page.evaluate(() => window.__view(0, 200));
      await page.waitForTimeout(600);
      expect(await bar() === "", "the toolbar showed while the view was still moving back", await bar());
      await page.evaluate(() => window.__view(0, 0));
      await page.waitForTimeout(500);
      expect(await bar() === "Zoom in to write,Undo,Redo", "the whole page did not keep its short toolbar", await bar());
      await page.locator('.kc-tool[title="Undo"]').tap();
      await page.waitForTimeout(300);
      expect(!(await first(page).innerText()).trim() && !(await page.evaluate(() => !!document.activeElement.closest(".kc-editing"))), "Undo on the whole page did not undo, or opened the keyboard");
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(400);
      expect(await bar() === "", "the toolbar stayed past the document", await bar());
    } finally { await context.close(); }
  });

  // An iPhone can still give the height a keyboard left when the next writing starts
  check("browser", "on a phone the toolbar takes no notice of the last keyboard's height when writing starts again, and shows over the new one once it stands still", async () => {
    const { page, context } = await open({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, init: () => {
      const view = visualViewport, tall = Object.getOwnPropertyDescriptor(VisualViewport.prototype, "height");
      let keys = 300;
      Object.defineProperty(view, "height", { get: () => tall.get.call(view) - keys });
      window.__keys = (n) => { keys = n; view.dispatchEvent(new Event("resize")); };
    } }, FORM);
    const foot = () => page.evaluate(() => Math.round(document.querySelector(".kc-dock").getBoundingClientRect().bottom));
    const shown = () => page.evaluate(() => getComputedStyle(document.querySelector(".kc-dock")).visibility === "visible");
    try {
      await ready(page);
      await first(page).tap();
      await page.waitForTimeout(250);
      expect(await foot() === 664, "the toolbar rose to a keyboard that had gone", await foot());
      expect(!await shown(), "the toolbar showed before the keyboard had come");
      await page.evaluate(() => __keys(0));
      await page.waitForTimeout(100);
      expect(await foot() === 664, "the toolbar left the foot", await foot());
      for (const n of [120, 200, 280]) { await page.evaluate((n) => __keys(n), n); await page.waitForTimeout(60); }
      expect(!await shown(), "the toolbar showed while the keyboard was still coming");
      await page.waitForTimeout(450);
      expect(await shown(), "the toolbar did not come back over the keyboard");
      // A keyboard slower than that, with the view moved up under it a little later
      await page.evaluate(() => { document.activeElement.blur(); __keys(0); });
      await page.waitForTimeout(300);
      await first(page).tap();
      await page.waitForTimeout(900);
      expect(await shown() && await foot() === 664, "with no keyboard the toolbar does not show at the foot", await foot());
      await page.evaluate(() => __keys(280));
      expect(!await shown(), "the toolbar showed while a slow keyboard was coming");
      await page.waitForTimeout(450);
      expect(await shown() && await foot() === 384, "the toolbar did not come back over the slow keyboard", await foot());
      expect(await foot() === 384, "the toolbar did not rise with the keyboard", await foot());
    } finally { await context.close(); }
  });

  // The view's height stands in for a keyboard, and events with two touches for two fingers (Playwright has neither)
  check("browser", "on a phone only the document zooms: at any size, with a keyboard or without, the toolbar is its own size at the foot, its menus sit on it, and the line being written shows", async () => {
    const { page, context, errors } = await open({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, init: () => {
      const view = visualViewport, tall = Object.getOwnPropertyDescriptor(VisualViewport.prototype, "height");
      let keys = 0;
      Object.defineProperty(view, "height", { get: () => tall.get.call(view) - keys });
      window.__keys = (n) => { keys = n; view.dispatchEvent(new Event("resize")); };
      window.__pinch = async (x, y, from, to) => {
        const send = (type, d) => {
          const at = document.querySelector(".kc-sheet"), e = new Event(type, { bubbles: true, cancelable: true });
          Object.defineProperty(e, "touches", { value: d ? [x - d, x + d].map((clientX, identifier) => ({ identifier, clientX, clientY: y, target: at })) : [] });
          at.dispatchEvent(e);
        };
        send("touchstart", from);
        for (let i = 1; i <= 8; i++) { send("touchmove", from + (to - from) * i / 8); await new Promise(requestAnimationFrame); }
        send("touchend", 0);
        await new Promise((done) => setTimeout(done, 350));
      };
    } }, FORM);
    const look = () => page.evaluate(() => {
      const box = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, tall: r.height, wide: r.width }; };
      const at = getSelection().anchorNode, line = at && (at.nodeType === 1 ? at : at.parentElement).getBoundingClientRect();
      return { size: Number(document.querySelector(".kc-sheet").style.getPropertyValue("--fit")), close: !!document.querySelector(".kc-stage"), dock: box(".kc-dock"), page: box(".kc-sheet-wrap"), foot: visualViewport.height, writing: document.activeElement.classList.contains("kc-editing"), line: line && { top: line.top, bottom: line.bottom }, menu: document.querySelector(".kc-menu").hidden ? null : box(".kc-menu") };
    });
    const steady = async (when) => {
      const s = await look();
      expect(Math.abs(s.dock.wide - 390) < 1 && s.dock.tall < 75 && Math.abs(s.dock.bottom - s.foot) < 1.5, "the toolbar is not its own size at the foot", { when, s });
      expect(s.close && Math.abs(s.page.top) < 1 && Math.abs(s.page.bottom - s.dock.top) < 1.5, "the document does not fill the screen down to the toolbar", { when, s });
      if (s.writing) expect(s.line.top >= -1 && s.line.bottom <= s.dock.top + 1, "the line being written is out of sight", { when, s });
      return s;
    };
    try {
      await ready(page);
      for (const n of [1, 8]) {
        const field = page.locator(".kc-sheet .f-answer").nth(n);
        await field.scrollIntoViewIfNeeded();
        await field.tap();
        await page.waitForTimeout(300);
        await steady("pressed");
        await page.evaluate(() => __keys(300));
        await page.waitForTimeout(200);
        for (const size of [1, 2]) {
          if (size > 1) { const { line } = await look(); await page.evaluate((y) => __pinch(195, y, 40, 80), (line.top + line.bottom) / 2); }
          await page.keyboard.type("a");
          await page.waitForTimeout(100);
          const before = await steady(`size ${size}, keyboard up`);
          for (const name of ["Bullets", "Numbers", "Add"]) {
            await page.locator(`.kc-tool[title="${name}"]`).tap();
            const s = await look();
            expect(s.menu && s.menu.top >= 0 && s.menu.bottom <= s.dock.top && s.dock.top - s.menu.bottom < 12, "the menu is not right over the toolbar", { name, size, s });
            expect(s.writing && s.size === before.size && Math.abs(s.line.top - before.line.top) < 1, "opening a menu moved the document or put the cursor away", { name, size, before, s });
            await page.locator(`.kc-tool[title="${name}"]`).tap();
          }
        }
        await page.evaluate(() => __keys(0));
        await page.waitForTimeout(200);
        await steady("keyboard gone");
        await page.evaluate(() => __pinch(195, 300, 170, 30));
        const back = await look();
        expect(!back.close && !back.writing && back.page.left >= 0 && back.page.right <= 390, "pinching in does not show the whole page", back);
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", "a form open in two tabs keeps the newer writing when the untouched tab prints or closes", async () => {
    const { page, context } = await open({}, FORM);
    try {
      await ready(page);
      const other = await context.newPage();
      await other.goto(origin + FORM);
      await ready(other);
      await first(page).click();
      await page.keyboard.type("Dana Kim");
      await page.waitForTimeout(500);
      await other.evaluate(() => { dispatchEvent(new Event("beforeprint")); dispatchEvent(new Event("afterprint")); });
      await other.close({ runBeforeUnload: true });
      await page.waitForTimeout(300);
      expect((await page.evaluate((k) => localStorage.getItem(k) ?? "", KEY)).includes("Dana Kim"), "the other tab removed the draft");
    } finally { await context.close(); }
  });

  check("browser", "a tab that slept takes in what another wrote as it wakes, with the cursor where it was", async () => {
    const { page, context } = await open({}, FORM);
    try {
      await ready(page);
      await first(page).click();
      await page.keyboard.type("Dana");
      await page.waitForTimeout(500);
      // Written with no word to this page, as a phone leaves a tab in the back
      await page.evaluate((k) => localStorage.setItem(k, localStorage.getItem(k).replace("Dana", "Dana Kim")), KEY);
      const at = await page.evaluate(() => { const { editor } = document.querySelector(".kc-editing"), { from } = editor.state.selection; document.dispatchEvent(new Event("visibilitychange")); return [from, editor.state.selection.from]; });
      expect((await first(page).innerText()).trim() === "Dana Kim", "the woken tab kept the older writing", await first(page).innerText());
      expect(at[0] === at[1], "the cursor moved", at);
      await page.keyboard.type("!");
      await page.waitForTimeout(500);
      expect((await page.evaluate((k) => localStorage.getItem(k), KEY)).includes(" Kim"), "the woken tab wrote over the newer writing");
    } finally { await context.close(); }
  });

  check("browser", "a title and date changed on their own are kept for a new edition of the document, and by a second tab", async () => {
    const DATED = "/knowledge/forms/incident-and-restore/", DATED_KEY = "neon1.fill.forms-incident-and-restore";
    const { page, context } = await open({}, DATED);
    const heads = (p) => p.evaluate(() => [...document.querySelectorAll(".kc-head-field")].map((e) => e.textContent));
    try {
      await ready(page);
      const other = await context.newPage();
      await other.goto(origin + DATED);
      await ready(other);
      const [title, date] = [page.locator(".titles h1"), page.locator(".titles .filled .blank")];
      await title.fill("Front desk intake");
      await date.fill("December 24");
      await page.waitForTimeout(500);
      expect((await heads(other)).join() === "Front desk intake,December 24", "the second tab did not take the title and date", await heads(other));
      await first(other).click();
      await other.keyboard.type("Dana Kim");
      await other.waitForTimeout(500);
      const head = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).head, DATED_KEY);
      expect((await head()).title === "Front desk intake", "the second tab wrote over the title", await head());
      await other.close();
      // The same draft with nothing in its body, as if written on an earlier edition
      await page.evaluate((k) => { const d = JSON.parse(localStorage.getItem(k)); d.doc = JSON.parse(JSON.stringify(d.doc).replace("Dana Kim", " ")); d.rev = 1; d.own = false; localStorage.setItem(k, JSON.stringify(d)); }, DATED_KEY);
      const later = await context.newPage();
      await later.goto(origin + DATED);
      await ready(later);
      expect((await heads(later)).join() === "Front desk intake,December 24", "a new edition dropped the title or date", await heads(later));
    } finally { await context.close(); }
  });

  check("browser", "plain text pasted into a document keeps every word, and only lines numbered one after another become a list", async () => {
    const { page, context } = await open({}, FORM);
    try {
      await ready(page);
      for (const [text, list] of [["OK. I will call tomorrow", false], ["no. 5 is broken", false], ["A. Smith called", false], ["2026. A good year", false], ["OK. One\nTwo", false], ["1. one\n2. two", true], ["a) one\nb) two", true]]) {
        const got = await page.evaluate((t) => {
          const { editor } = document.querySelector(".kc-editing"), copied = new DataTransfer();
          editor.commands.setContent({ type: "doc", content: [{ type: "paragraph" }] });
          editor.commands.focus("start");
          copied.setData("text/plain", t);
          editor.view.dom.dispatchEvent(new ClipboardEvent("paste", { clipboardData: copied, bubbles: true, cancelable: true }));
          return { list: !!editor.view.dom.querySelector("ol"), words: editor.getText({ blockSeparator: "\n" }).trim() };
        }, text);
        expect(got.list === list && (list || got.words === text), "the paste changed", { text, got });
      }
    } finally { await context.close(); }
  });

  check("browser", "a form is back to its screen layout at the first touch when a browser never says printing ended", async () => {
    const { page, context } = await open({}, FORM);
    try {
      await ready(page);
      await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
      expect(await page.evaluate(() => document.documentElement.classList.contains("kc-printing")), "the pages were not laid out for paper");
      await first(page).click();
      await page.keyboard.type("Dana Kim");
      expect(!(await page.evaluate(() => /kc-p(rinting|aper)/.test(document.documentElement.className))), "the page stayed in its print layout");
      expect((await first(page).innerText()).includes("Dana Kim"), "the page took no writing after printing");
    } finally { await context.close(); }
  });

  check("browser", "a form whose editor never arrives still shows its pages and offers Reload", async () => {
    // The file that carries the editor: js/fill.js, or in a bundled build the joined file that holds it
    const html = fs.readFileSync(path.join(SITE, FORM, "index.html"), "utf8");
    const editor = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map((m) => m[1])
      .find((u) => u === "/js/fill.js" || (u.startsWith("/b/") && fs.readFileSync(path.join(SITE, u), "utf8").includes("//! /js/fill.js\n")));
    overrides.set(editor, () => null);
    const { page, context } = await open({}, FORM);
    try {
      await page.getByRole("button", { name: "Reload" }).waitFor({ timeout: 15000 });
      expect((await words(page)) > 200, "the printed pages are gone");
      overrides.delete(editor);
      await page.getByRole("button", { name: "Reload" }).click();
      await ready(page);
    } finally { overrides.delete(editor); await context.close(); }
  });
}

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
  let failed = 0;
  for (const [at, { tag, name, fn }] of checks.entries()) {
    if (ONLY && !ONLY.test(name)) continue;
    if (SHARD && at % Number(SHARD[2]) !== Number(SHARD[1])) continue;
    const t0 = Date.now();
    try { await fn(); console.log(`ok   [${tag}] ${name} (${Date.now() - t0} ms)`); }
    catch (e) { failed++; console.log(`FAIL [${tag}] ${name}: ${e.message}`); }
  }
  // Whole-run guarantees: nothing left loopback, and the policy blocked nothing the page needs
  if (leaks.length) { failed++; console.log(`FAIL [browser] requests left the loopback origin: ${[...new Set(leaks)].join(", ")}`); }
  if (violations.length) { failed++; console.log(`FAIL [browser] content security policy violations: ${[...new Set(violations)].join(" | ")}`); }
  await browser.close();
  server.close();
  console.log(failed ? `behavior: ${failed} failed` : "behavior: all checks passed");
  process.exit(failed ? 1 : 0);
})();
