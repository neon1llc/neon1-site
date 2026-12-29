#!/usr/bin/env node

// scripts/forms-rough.cjs - Rough use of every form and template that is written on in the page (js/fill.js), in each
// browser engine, at a phone's size and a desktop's: pressed before it is ready, scrolled while it loads, buttons pressed
// fast, reloaded in the middle of a word, left and come back to, turned on its side, offline, with storage blocked, and
// under an extension that marks what is drawn (Dark Reader, which DuckDuckGo on an iPhone runs).
// Usage: node scripts/forms-rough.cjs [SITE_DIR]   (needs Playwright and the engines asked for)
//        ENGINES=webkit,firefox,chromium  SIZES=phone,desktop  DOCS=proposal,intake  STEPS=reload,offline  LANES=4
//
// Through all of it: the document's words are never out of sight, nothing written is lost, no script fails, the page never
// widens past the screen, and it always answers.

"use strict";
const fs = require("fs"), http = require("http"), path = require("path");

const SITE = path.resolve(process.argv[2] || "src/app/public");
const pick = (name, all) => (process.env[name] ? process.env[name].split(",") : all);
const ENGINES = pick("ENGINES", ["webkit", "firefox", "chromium"]), LANES = Number(process.env.LANES || 4);
const SIZES = { phone: { width: 390, height: 760 }, desktop: { width: 1280, height: 860 } };
const pw = require("playwright");
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png", ".pdf": "application/pdf" };

// Every page with a sheet to write on
const DOCS = ["forms", "templates"].flatMap((kind) => {
  const dir = path.join(SITE, "knowledge", kind);
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((d) => /class="kc-sheet[^"]*"[^>]*data-fill=/.test(fs.existsSync(path.join(dir, d, "index.html")) ? fs.readFileSync(path.join(dir, d, "index.html"), "utf8") : "")).map((d) => ({ name: d, url: `/knowledge/${kind}/${d}/` })) : [];
}).filter((d) => !process.env.DOCS || process.env.DOCS.split(",").includes(d.name));
if (!DOCS.length) { console.error(`forms-rough: no forms or templates under ${SITE}`); process.exit(2); }

// The site as production sends it (scripts and styles asked for again on every visit). The editor is held back for a page whose
// cookie names a hold, until that hold is let go, so a page can be used while it is still loading
const holds = new Map();
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://local").pathname), file = path.join(SITE, p.endsWith("/") ? `${p}index.html` : p);
  const hold = /tiptap/.test(p) && holds.get(/hold=(\d+)/.exec(req.headers.cookie || "")?.[1]);
  Promise.resolve(hold && hold.wait).then(() => {
    if (!file.startsWith(SITE + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.statusCode = 404; res.end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Content-Security-Policy": CSP, "Cache-Control": "no-cache" });
    res.end(fs.readFileSync(file));
  });
});

// In the page: counts the frames whose document can't be read, and marks what is drawn when asked to
const watch = (marks) => {
  window.__blank = [];
  const look = () => {
    const doc = document.querySelector(".kc-sheet[data-fill] > .doc");
    if (doc && document.querySelector("footer") && !doc.closest("[hidden]")) {
      const why = doc.textContent.length < 400 ? "no words" : getComputedStyle(doc).visibility !== "visible" ? "hidden" : doc.getBoundingClientRect().height < 100 ? "no height" : "";
      if (why) window.__blank.push(why);
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
  if (marks) new MutationObserver((list) => { for (const { addedNodes } of list) for (const n of addedNodes) if (n.nodeType === 1) for (const el of [n, ...n.querySelectorAll("*")]) el.setAttribute("data-darkreader-inline-color", ""); }).observe(document, { childList: true, subtree: true });
};
const blocked = () => { for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(window, k, { get() { throw new DOMException("blocked", "SecurityError"); } }); };

// ---- One page and what is done to it ----
async function rough(browser, engine, size, doc, step) {
  const phone = size === "phone", problems = [];
  const context = await browser.newContext({ viewport: SIZES[size], hasTouch: phone, ...(phone && engine !== "firefox" && { isMobile: true }) });
  const page = await context.newPage(), origin = `http://localhost:${server.address().port}`;
  // (WebKit reports a request cut off by leaving the page as a script error)
  page.on("pageerror", (e) => { if (!/Load failed|due to access control checks/.test(String(e))) problems.push(`script error: ${String(e).slice(0, 160)}`); });
  page.setDefaultTimeout(12000);
  await page.addInitScript(watch, step === "marked");
  if (step === "blocked") await page.addInitScript(blocked);
  const holdEditor = async () => {
    const id = String(holds.size + 1), hold = {};
    hold.wait = new Promise((go) => { hold.go = go; });
    holds.set(id, hold);
    await context.addCookies([{ name: "hold", value: id, url: origin }]);
    return hold.go;
  };
  const soon = (work, what) => { let t; return Promise.race([work, new Promise((_, no) => { t = setTimeout(() => no(new Error(`stuck: ${what}`)), 12000); })]).finally(() => clearTimeout(t)); };
  const ask = (fn, arg) => soon(page.evaluate(fn, arg), "the page does not answer");
  const ready = () => soon(page.waitForSelector(".kc-sheet[data-ready] .sheet-page", { state: "attached" }), "the editor never came");
  const good = (ok, what, seen) => { if (!ok) problems.push(`${what}${seen === undefined ? "" : ` (${JSON.stringify(seen)})`}`); };
  const answers = page.locator(".kc-sheet .kc-editing .f-answer");
  const press = async (at) => { await at.scrollIntoViewIfNeeded(); await (phone ? at.tap() : at.click()); };
  const write = async (n, words) => { await press(answers.nth(n)); await page.waitForTimeout(phone ? 350 : 60); await page.keyboard.type(words); };
  const go = async (by) => { await ask((n) => { setTimeout(() => history.go(n)); }, by); await page.waitForTimeout(250); };
  // (looked for in a page whose editor is ready: a reload cut short by another can still be on its way out)
  const has = async (words, when) => {
    const there = await page.waitForFunction((t) => "ready" in document.querySelector(".kc-sheet").dataset && document.querySelector(".kc-sheet > .doc").innerText.includes(t), words, { timeout: 4000 }).then(() => true, () => false);
    good(there, `writing lost ${when}`, words);
  };
  try {
    if (step === "early") {
      // Pressed all over and scrolled while the editor is on its way
      const letGo = await holdEditor();
      await page.goto(origin + doc.url, { waitUntil: "commit" });
      await soon(page.waitForSelector(".kc-sheet .f-line, .kc-sheet .f-answer", { state: "attached" }), "the document never came");
      await page.waitForTimeout(250);
      for (let i = 0; i < 6; i++) await (phone ? page.touchscreen.tap(120 + 20 * i, 500) : page.mouse.click(400 + 20 * i, 600));
      const place = () => ask(() => { const h = [...document.querySelectorAll(".kc-sheet .doc h2")]; return Math.round(h[Math.floor(h.length / 2)].getBoundingClientRect().top); });
      await ask(() => { const h = [...document.querySelectorAll(".kc-sheet .doc h2")]; scrollBy({ top: h[Math.floor(h.length / 2)].getBoundingClientRect().top - 120, behavior: "instant" }); });
      // (the index docks under the top bar a moment after the scroll)
      await page.waitForTimeout(300);
      const was = await place();
      letGo();
      await ready();
      await page.waitForTimeout(500);
      const now = await place();
      good(Math.abs(now - was) < 12, "the page jumped under the reader as its editor came", { was, now });
      await write(0, "Early words");
      await has("Early words", "after an early press");
      return problems;
    }
    await page.goto(origin + doc.url);
    await ready();
    if (step === "fast") {
      await write(0, "Fast");
      for (const name of ["Bullets", "Numbers", "Add", "Bullets", "Add", "Numbers"]) await ask((t) => document.querySelector(`.kc-tool[title="${t}"]`).click(), name);
      for (let i = 0; i < 12; i++) await ask((t) => document.querySelector(`.kc-tool[title="${t}"]`).click(), i % 3 ? "Undo" : "Redo");
      for (let i = 0; i < 6; i++) await ask(() => document.querySelector('.kc-tool[title="Bold"]').click());
      if (phone) for (let i = 0; i < 7; i++) { await ask(() => document.querySelector(".kc-lens").click()); await page.waitForTimeout(40); }
      for (let i = 0; i < 5; i++) { await page.setViewportSize(i % 2 ? SIZES[size] : { width: SIZES[size].height, height: SIZES[size].width }); await page.waitForTimeout(60); }
      await page.setViewportSize(SIZES[size]);
      await page.waitForTimeout(700);
      if (await page.locator(".kc-stage").count()) await ask(() => document.querySelector(".kc-lens").click());
      await page.waitForTimeout(300);
      await write(1, "Then this");
      await has("Then this", "after fast presses and turns");
    }
    if (step === "reload") {
      await write(0, "Half a wor");
      await page.reload({ waitUntil: "commit" });
      await ready();
      await has("Half a wor", "in a reload while writing");
      await write(1, "more");
      // Several at once, each cutting the last short. Not in WebKit: its test build then puts a site's whole storage back to an
      // earlier state or drops it, keys of nobody's included, so there each reload ends first
      for (let i = 0; i < 3; i++) await (engine === "webkit" ? page.reload().then(ready) : page.reload({ waitUntil: "commit" }).catch(() => {}));
      await page.waitForTimeout(500);
      await page.goto(origin + doc.url);
      await ready();
      await has("Half a wor", "in several reloads");
      await has("more", "in several reloads");
    }
    if (step === "moves") {
      await write(0, "Left here");
      await page.goto(`${origin}/knowledge/`, { waitUntil: "commit" });
      await page.waitForTimeout(200);
      await go(-1);
      await ready();
      await has("Left here", "going back");
      await write(1, "and again");
      await go(1);
      await go(-1);
      await page.waitForTimeout(200);
      await ready();
      await has("Left here", "going forward and back");
      await has("and again", "going forward and back");
    }
    if (step === "offline") {
      await write(0, "On the train");
      await context.setOffline(true);
      await write(1, "no signal");
      await page.waitForTimeout(500);
      // Its example can't be fetched now, and the document must still be here
      if (await page.locator(".kc-example").count()) { await ask(() => document.querySelector(".kc-example").click()); await page.waitForTimeout(600); }
      good(page.url() === origin + doc.url, "pressing Example offline leaves the page", page.url());
      if (await page.locator(".kc-example").count()) good(await ask(() => [...document.querySelectorAll(".kc-viewing")].some((n) => /can.t be reached/.test(n.textContent))), "nothing says the example can't be reached");
      await has("no signal", "offline");
      await context.setOffline(false);
      await page.reload();
      await ready();
      await has("On the train", "after coming back online");
      await has("no signal", "after coming back online");
    }
    if (step === "blocked") {
      await write(0, "Not kept");
      await page.waitForTimeout(600);
      good(/isn.t keeping your writing/.test(await ask(() => document.querySelector(".kc-viewing")?.textContent ?? "")), "nothing says the writing isn't kept");
      await has("Not kept", "with storage blocked");
    }
    if (step === "marked") {
      await write(0, "In the dark");
      await ask(() => document.querySelector('.kc-tool[title="Add"]').click());
      await ask(() => [...document.querySelectorAll(".kc-menu-item")].find((b) => b.textContent === "Table").click());
      await page.keyboard.type("Cell");
      await has("In the dark", "under an extension");
      await has("Cell", "under an extension");
    }
    await page.waitForTimeout(150);
    const end = await ask(() => ({ wide: document.documentElement.scrollWidth - innerWidth, pages: document.querySelectorAll(".kc-sheet .sheet-page").length }));
    good(end.wide <= 0, "the page is wider than the screen", end);
    good(end.pages > 0, "the document has no pages", end);
  } catch (e) {
    problems.push(String(e.message || e).split("\n")[0].slice(0, 200));
  } finally {
    const blank = await Promise.race([page.evaluate(() => window.__blank), new Promise((r) => { setTimeout(r, 1500); })]).catch(() => null);
    if (blank?.length) problems.push(`the document was out of sight for ${blank.length} frames: ${blank[0]}`);
    await Promise.race([context.close(), new Promise((r) => { setTimeout(r, 3000); })]);
  }
  return problems;
}

(async () => {
  await new Promise((r) => { server.listen(0, r); });
  const STEPS = pick("STEPS", ["early", "fast", "reload", "moves", "offline", "blocked", "marked"]), browsers = {}, jobs = [];
  for (const engine of ENGINES) browsers[engine] = await pw[engine].launch();
  for (const doc of DOCS) for (const engine of ENGINES) for (const size of pick("SIZES", Object.keys(SIZES))) for (const step of STEPS) jobs.push([engine, size, doc, step]);
  const total = jobs.length;
  let bad = 0;
  await Promise.all(Array.from({ length: LANES }, async () => {
    while (jobs.length) {
      const [engine, size, doc, step] = jobs.shift();
      const problems = await rough(browsers[engine], engine, size, doc, step).catch((e) => [String(e).slice(0, 200)]);
      if (problems.length) { bad++; console.log(`FAIL ${engine} ${size} ${doc.name} ${step}: ${[...new Set(problems)].join("; ")}`); }
    }
  }));
  console.log(bad ? `forms-rough: ${bad} of ${total} failed` : `forms-rough: all ${total} passed (${DOCS.length} documents, ${ENGINES.join(", ")})`);
  process.exit(bad ? 1 : 0);
})();
