// scripts/chat_check.cjs - Browser checks for the shared chat window (src/app/public/shared/chat.js).
// Usage: node scripts/chat_check.cjs   (set CHAT_REPO=/path/to/neon1-chat to check every request
//        against the API's own contract module instead of the copy below)
//
// Runs headless Chromium against a local static server. The chat API is a stub inside the test:
// replies are held, released, failed, or left to time out on cue. Nothing reaches neon1.tech or
// any live API. Covers both pages that load the window: the site's home page, and a stand-in
// for 1NEON that mounts it the way the portal does (bottom right, light look).

const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("assert/strict");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../src/app/public");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ico": "image/x-icon" };

// ---- The conversation contract (neon1-chat app/src/contract.mjs), or the API's own copy ----

const LIMITS = { turns: 11, chars: 1200, total: 6000 };
// True when a request body keeps the contract: an odd number of alternating turns, within the turn and size limits
function mirror(body) {
  const m = body?.messages;
  if (!Array.isArray(m) || !m.length || m.length % 2 === 0 || m.length > LIMITS.turns) return false;
  let total = 0;
  for (const [i, t] of m.entries()) {
    if (t?.role !== (i % 2 ? "assistant" : "user") || typeof t.content !== "string") return false;
    const c = t.content.trim();
    if (!c || c.length > LIMITS.chars) return false;
    total += c.length;
  }
  return total <= LIMITS.total;
}
let valid = mirror;

// ---- A static server for the site's files; /chat/api/* is answered by the stub in each page ----

// Static server for the site's public folder on a free loopback port
function serve() {
  const server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!file.startsWith(ROOT)) return res.writeHead(403).end();
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    fs.readFile(file, (err, data) => {
      if (err) return res.writeHead(404).end("not found");
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// The portal's way of mounting the window, on a bare page with the shared styles
const PORTAL = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>portal stand-in</title>
<link rel="stylesheet" href="/shared/neon1.css"><link rel="stylesheet" href="/shared/chat.css">
<style>:root{--glass-r:10px}body{margin:0;min-height:100vh;background:#f2f4f2}</style></head>
<body><div id="root"><main><h1>Projects</h1><button id="outside-action" type="button" style="position:fixed;top:10px;left:10px;z-index:20" onclick="window.actionClicks = (window.actionClicks || 0) + 1">Outside action</button></main></div>
<script type="module">
import { chat } from "/shared/chat.js";
window.widget = chat({ className: "n1chat-portal n1chat-right", light: () => !document.querySelector(".signin"), watch: [document.getElementById("root")] });
window.ready = true;
</script></body></html>`;

// 1NEON scrolls inside a container, not the page: a stand-in for that, with a small scroller inside it
const SCROLLER = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>scroller stand-in</title>
<link rel="stylesheet" href="/shared/neon1.css"><link rel="stylesheet" href="/shared/chat.css">
<style>:root{--glass-r:10px}html,body{height:100%;margin:0;overflow:hidden}#sc{position:absolute;inset:0;overflow-y:auto}#side{height:200px;overflow:auto}#side div{height:900px}#long{height:4000px}</style></head>
<body><div id="sc"><div id="side"><div>a code block</div></div><div id="long"></div></div>
<script type="module">
import { chat } from "/shared/chat.js";
window.widget = chat({ className: "n1chat-right" });
window.ready = true;
</script></body></html>`;

// ---- The stub API: every request waits until the test answers it ----

// Stands in for the chat API: records each request and lets a test answer it when it chooses
function stub(page) {
  const requests = [];
  page.route("**/chat/api/chat", (route) => {
    const body = JSON.parse(route.request().postData() ?? "null");
    requests.push({ body, route, valid: valid(body) });
  });
  // Answers a held request, and waits until the nth request has arrived
  const reply = (r, data, status = 200, headers = {}) => r.route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(data) }).catch(() => {});
  const next = async (n) => {
    for (let i = 0; i < 400 && requests.length < n; i++) await page.waitForTimeout(10);
    assert.ok(requests.length >= n, `expected request ${n}`);
    return requests[n - 1];
  };
  return { requests, reply, next };
}

const results = [];
// Runs one check and records whether it passed
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`ok   ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
    console.log(`FAIL ${name}\n     ${err.message.split("\n")[0]}`);
  }
}

// ---- Helpers that drive the window like a visitor ----

const sel = { launch: ".n1chat-launch", panel: ".n1chat", input: ".n1chat-input", send: ".n1chat-send", log: ".n1chat-log", fresh: "button[aria-label='Start a new conversation']", close: ".n1chat button[aria-label='Close']" };
// Types a question and sends it
async function ask(page, text) {
  await page.fill(sel.input, text);
  await page.click(sel.send);
}
// Set the box past its maxlength, as a paste through script could
async function force(page, text) {
  await page.$eval(sel.input, (el, t) => (el.value = t), text);
  await page.$eval(".n1chat-form", (f) => f.requestSubmit());
}
const logText = (page) => page.textContent(sel.log);
const sendDisabled = (page) => page.$eval(sel.send, (b) => b.disabled);
const state = (page) =>
  page.evaluate(() => {
    const p = document.querySelector(".n1chat"), l = document.querySelector(".n1chat-launch");
    return { panelHidden: p.hidden, launcherHidden: l.classList.contains("n1chat-hidden"), expanded: l.getAttribute("aria-expanded"), fold: p.classList.contains("n1chat-fold"), focusLauncher: document.activeElement === l };
  });
const usableClosed = (s) => s.panelHidden && !s.launcherHidden && s.expanded === "false" && !s.fold;

// The 1NEON stand-in page with the chat mounted, the API stubbed, and page errors collected
async function portal(browser, opts = {}) {
  const ctx = await browser.newContext({ reducedMotion: opts.reduced ? "reduce" : "no-preference" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (opts.clock) await page.clock.install();
  await page.route("**/portal.html", (r) => r.fulfill({ contentType: "text/html", body: PORTAL }));
  const api = stub(page);
  await page.goto(`${base}/portal.html`);
  await page.waitForFunction(() => window.ready);
  return { ctx, page, api, errors };
}
// Opens the chat window and waits for its panel
const open = async (page) => {
  await page.click(sel.launch);
  await page.waitForSelector(`${sel.panel}:not([hidden])`);
};

let base;
(async () => {
  if (process.env.CHAT_REPO) {
    const { check: contract } = await import(path.resolve(process.env.CHAT_REPO, "app/src/contract.mjs"));
    valid = (body) => !!contract(body).messages;
    console.log("checking requests against the API's contract module");
  }
  const server = await serve();
  base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();

  await check("the question field grows with wrapped text and shrinks when cleared on phone and desktop", async () => {
    const { ctx, page } = await portal(browser);
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      const field = page.locator(sel.input);
      const oneLine = (await field.boundingBox()).height;
      await field.fill("A question that wraps to several lines inside the chat bar. ".repeat(8));
      const wrapped = (await field.boundingBox()).height;
      assert.ok(wrapped > oneLine, `${width}px field stayed ${oneLine}px high after wrapping`);
      await field.fill("Short");
      const short = (await field.boundingBox()).height;
      assert.ok(short < wrapped, `${width}px field stayed ${wrapped}px high after its text was cleared`);
      await page.locator(sel.close).click();
      await page.waitForTimeout(500);
    }
    await ctx.close();
  });

  await check("an outside control closes Neo on phone and still receives its click", async () => {
    const { ctx, page } = await portal(browser);
    await page.setViewportSize({ width: 390, height: 800 });
    await open(page);
    await page.evaluate(() => {
      const button = document.querySelector("#outside-action");
      button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
      button.click();
    });
    assert.equal(await page.evaluate(() => window.actionClicks), 1, "the original control action should still run");
    await page.waitForFunction(() => document.querySelector(".n1chat").hidden);
    await ctx.close();
  });

  // ---- SITE-02: one request owner; "new" cancels it, and nothing stale lands afterwards ----

  for (const late of ["answer", "error", "network failure"]) {
    await check(`a ${late} for a cancelled question never reaches the new conversation`, async () => {
      const { ctx, page, api } = await portal(browser);
      await open(page);
      await ask(page, "First synthetic question");
      const first = await api.next(1);
      await page.click(sel.fresh);
      assert.equal(await sendDisabled(page), false, "send is usable right after new");
      if (late === "answer") await api.reply(first, { reply: "Late synthetic answer" });
      if (late === "error") await api.reply(first, { error: "Late synthetic error", code: "unavailable" }, 502);
      if (late === "network failure") await first.route.abort().catch(() => {});
      await page.waitForTimeout(50);
      await ask(page, "Second synthetic question");
      const second = await api.next(2);
      assert.deepEqual(second.body.messages, [{ role: "user", content: "Second synthetic question" }]);
      assert.ok(second.valid);
      await api.reply(second, { reply: "Second synthetic answer" });
      await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("Second synthetic answer"));
      const text = await logText(page);
      assert.ok(!/Late synthetic|First synthetic|No connection/.test(text), text);
      await ctx.close();
    });
  }

  await check("a question that never gets an answer times out with Send usable and the question back in the box", async () => {
    const { ctx, page, api } = await portal(browser, { clock: true });
    await open(page);
    await ask(page, "Hanging synthetic question");
    await api.next(1);
    assert.equal(await sendDisabled(page), true);
    await page.clock.runFor(25000);
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("taking too long"));
    assert.equal(await sendDisabled(page), false);
    assert.equal(await page.inputValue(sel.input), "Hanging synthetic question");
    // The retry is a valid first turn
    await page.click(sel.send);
    const retry = await api.next(2);
    assert.deepEqual(retry.body.messages, [{ role: "user", content: "Hanging synthetic question" }]);
    await ctx.close();
  });

  await check("an old question's deadline can't cancel or drop a newer one after new", async () => {
    const { ctx, page, api } = await portal(browser, { clock: true });
    await open(page);
    await ask(page, "Old synthetic question");
    const old = await api.next(1);
    await page.clock.runFor(20000);
    await page.click(sel.fresh);
    await ask(page, "Newer synthetic question");
    const newer = await api.next(2);
    // Past the old question's 25 seconds, inside the newer one's
    await page.clock.runFor(6000);
    assert.equal(await sendDisabled(page), true, "the newer question still owns Send");
    assert.ok(!(await logText(page)).includes("taking too long"));
    await api.reply(old, { reply: "Old synthetic answer" });
    await api.reply(newer, { reply: "Newer synthetic answer" });
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("Newer synthetic answer"));
    assert.ok(!(await logText(page)).includes("Old synthetic answer"));
    assert.equal(await sendDisabled(page), false);
    await ask(page, "Follow-up");
    const follow = await api.next(3);
    assert.deepEqual(follow.body.messages.map((m) => m.role), ["user", "assistant", "user"]);
    assert.equal(follow.body.messages[0].content, "Newer synthetic question");
    await ctx.close();
  });

  // ---- SITE-03: the history always fits the contract, and refusals are told apart ----

  await check("a 1,300-character reply doesn't make the next question invalid", async () => {
    const { ctx, page, api } = await portal(browser);
    await open(page);
    await ask(page, "Question");
    await api.reply(await api.next(1), { reply: `${"This is a sentence. ".repeat(65)}`.trim() });
    await page.waitForTimeout(50);
    await ask(page, "Next");
    const second = await api.next(2);
    assert.ok(second.valid, JSON.stringify(second.body.messages.map((m) => m.content.length)));
    assert.ok(second.body.messages[1].content.length <= 1200);
    assert.equal(second.body.messages.at(-1).content, "Next");
    await ctx.close();
  });

  await check("seven turns of 1,000 characters are trimmed by whole pairs, keeping the newest question", async () => {
    const { ctx, page, api } = await portal(browser);
    await open(page);
    for (let i = 0; i < 4; i++) {
      await ask(page, `${i}`.repeat(1000));
      const r = await api.next(i + 1);
      assert.ok(r.valid, `request ${i + 1}`);
      if (i < 3) {
        await api.reply(r, { reply: `${String.fromCharCode(65 + i)}`.repeat(1000) });
        await page.waitForFunction((n) => document.querySelectorAll(".n1chat-bot").length >= n, i + 2);
      }
    }
    const last = api.requests[3].body.messages;
    assert.equal(last.length, 5);
    assert.equal(last.reduce((n, m) => n + m.content.length, 0), 5000);
    assert.equal(last[0].content, "1".repeat(1000), "the oldest pair went first");
    assert.equal(last.at(-1).content, "3".repeat(1000));
    await ctx.close();
  });

  await check("6,000 characters exactly go up whole; one more drops the oldest pair", async () => {
    const { ctx, page, api } = await portal(browser);
    await open(page);
    // Two answered pairs of 1,200 + 1,200, then a 1,200-character question: exactly 6,000
    for (let i = 0; i < 2; i++) {
      await ask(page, `q${i}`.padEnd(1200, "x"));
      await api.reply(await api.next(i + 1), { reply: `a${i}`.padEnd(1200, "y") });
      await page.waitForFunction((n) => document.querySelectorAll(".n1chat-bot").length >= n, i + 2);
    }
    await ask(page, "q2".padEnd(1200, "x"));
    const exact = await api.next(3);
    assert.equal(exact.body.messages.length, 5);
    assert.equal(exact.body.messages.reduce((n, m) => n + m.content.length, 0), 6000);
    await api.reply(exact, { reply: "Short." });
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("Short."));
    // A further question makes 7,206 in seven turns: the oldest pair goes, leaving 4,806
    await ask(page, "q3".padEnd(1200, "x"));
    const over = await api.next(4);
    assert.ok(over.valid);
    assert.equal(over.body.messages[0].content.slice(0, 2), "q1");
    assert.equal(over.body.messages.reduce((n, m) => n + m.content.length, 0), 1200 + 1200 + 1200 + 6 + 1200);
    await ctx.close();
  });

  await check("1,200 characters go up, 1,201 are refused before sending, emoji count two", async () => {
    const { ctx, page, api } = await portal(browser);
    await open(page);
    assert.equal(await page.getAttribute(sel.input, "maxlength"), "1200");
    await force(page, "z".repeat(1201));
    await page.waitForTimeout(50);
    assert.equal(api.requests.length, 0, "nothing sent");
    assert.match(await logText(page), /Keep your question under 1,200 characters/);
    assert.equal(await page.inputValue(sel.input), "z".repeat(1201), "the text stays to be shortened");
    await force(page, "\u{1F600}".repeat(600));
    const emoji = await api.next(1);
    assert.ok(emoji.valid);
    assert.equal(emoji.body.messages[0].content.length, 1200);
    await api.reply(emoji, { reply: "Synthetic." });
    await page.waitForTimeout(50);
    await force(page, `${"\u{1F600}".repeat(600)}x`);
    await page.waitForTimeout(50);
    assert.equal(api.requests.length, 1, "601 emoji are 1,201 characters, refused locally");
    await ctx.close();
  });

  await check("the API's two refusals read differently, and a refused history is dropped", async () => {
    const { ctx, page, api } = await portal(browser);
    await open(page);
    await ask(page, "First");
    await api.reply(await api.next(1), { reply: "Synthetic one." });
    await page.waitForTimeout(50);
    await ask(page, "Second");
    await api.reply(await api.next(2), { error: "This conversation has grown longer than Neo can follow.", code: "conversation_too_long" }, 400);
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("start fresh"));
    assert.equal(await page.inputValue(sel.input), "Second");
    await page.click(sel.send);
    const retry = await api.next(3);
    assert.deepEqual(retry.body.messages, [{ role: "user", content: "Second" }]);
    await api.reply(retry, { error: "Please keep your question under 1,200 characters.", code: "question_too_long" }, 400);
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("Keep your question under"));
    const text = await logText(page);
    assert.ok(text.indexOf("start fresh") < text.indexOf("Keep your question under"));
    await ctx.close();
  });

  await check("a cooldown rests the send button for as long as the API says, and nothing is sent meanwhile", async () => {
    const { ctx, page, api } = await portal(browser);
    await open(page);
    await ask(page, "First");
    await api.reply(await api.next(1), { error: "You're sending messages faster than Neo can answer well. Please wait for about 2 minutes, then try again.", code: "cooldown" }, 429, { "retry-after": "2" });
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("faster than Neo"));
    assert.equal(await sendDisabled(page), true);
    // Enter still submits the form, but while resting the question stays put and nothing goes up
    await page.fill(sel.input, "Second");
    await page.press(sel.input, "Enter");
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("still resting"));
    assert.equal(await page.inputValue(sel.input), "Second");
    assert.equal(api.requests.length, 1);
    // Once the wait is over, Send works again
    await page.waitForFunction(() => !document.querySelector(".n1chat-send").disabled, null, { timeout: 4000 });
    await page.click(sel.send);
    await api.reply(await api.next(2), { reply: "Synthetic two." });
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("Synthetic two."));
    await ctx.close();
  });

  await check("a failed question leaves the earlier answered turns intact and valid", async () => {
    const { ctx, page, api } = await portal(browser);
    await open(page);
    await ask(page, "One");
    await api.reply(await api.next(1), { reply: "Synthetic one." });
    await page.waitForTimeout(50);
    await ask(page, "Two");
    await api.reply(await api.next(2), { error: "busy", code: "busy" }, 503);
    await page.waitForTimeout(50);
    await page.fill(sel.input, "Three");
    await page.click(sel.send);
    const third = await api.next(3);
    assert.deepEqual(third.body.messages.map((m) => m.content), ["One", "Synthetic one.", "Three"]);
    await ctx.close();
  });

  // ---- SITE-04: closing always settles into a usable launcher ----

  const closes = {
    "a normal fold": async () => {},
    "no CSS animation": async (page) => page.addStyleTag({ content: ".n1chat-fold, .n1chat-grow { animation: none !important; }" }),
    "an animation that never ends": async (page) => page.addStyleTag({ content: ".n1chat-fold { animation-duration: 60s !important; }" }),
  };
  for (const [name, setup] of Object.entries(closes)) {
    await check(`closing with ${name} leaves a usable launcher`, async () => {
      const { ctx, page } = await portal(browser);
      await open(page);
      await page.waitForTimeout(700);
      await setup(page);
      await page.click(sel.close);
      await page.waitForTimeout(600);
      const s = await state(page);
      assert.ok(usableClosed(s), JSON.stringify(s));
      assert.ok(s.focusLauncher, "focus returns to the launcher");
      await open(page);
      assert.equal((await state(page)).expanded, "true");
      await ctx.close();
    });
  }

  const interruptions = {
    "the animation cancelled": (page) => page.$eval(".n1chat", (p) => (p.style.animation = "none")),
    "reduced motion switched on": (page) => page.emulateMedia({ reducedMotion: "reduce" }),
    "the menu opening over it": (page) => page.evaluate(() => document.body.classList.add("menu-open")),
    "a case study opening over it": (page) => page.evaluate(() => document.body.classList.add("case-open")),
  };
  for (const [name, interrupt] of Object.entries(interruptions)) {
    await check(`closing with ${name} midway settles closed and reopens`, async () => {
      const { ctx, page } = await portal(browser);
      await open(page);
      await page.waitForTimeout(700);
      // Slow the fold, so the interruption surely lands midway
      await page.addStyleTag({ content: ".n1chat-fold { animation-duration: 2s !important; }" });
      await page.click(sel.close);
      await page.waitForTimeout(60);
      await interrupt(page);
      // The menu covers the chat without hiding it, so the fold finishes beneath it (the slowed 2s); a case study hides it, which ends the fold at once
      await page.waitForTimeout(name === "the menu opening over it" ? 2200 : 150);
      const s = await state(page);
      assert.ok(usableClosed(s), JSON.stringify(s));
      await page.evaluate(() => document.body.classList.remove("menu-open", "case-open"));
      await open(page);
      assert.equal((await state(page)).expanded, "true");
      await ctx.close();
    });
  }

  await check("rapid close and open input settles into one consistent state", async () => {
    const { ctx, page } = await portal(browser);
    await open(page);
    await page.addStyleTag({ content: ".n1chat-fold, .n1chat-grow { animation-duration: 3s !important; }" });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.evaluate(() => { widget.open(); widget.close(); widget.close(); widget.open(); });
    let s = await state(page);
    assert.ok(!s.panelHidden && s.launcherHidden && s.expanded === "true" && !s.fold, JSON.stringify(s));
    await page.evaluate(() => widget.close());
    await page.waitForTimeout(3200);
    s = await state(page);
    assert.ok(usableClosed(s), JSON.stringify(s));
    await ctx.close();
  });

  await check("with reduced motion from the start, close and open are immediate", async () => {
    const { ctx, page } = await portal(browser, { reduced: true });
    await open(page);
    await page.click(sel.close);
    assert.ok(usableClosed(await state(page)));
    await ctx.close();
  });

  // ---- CHAT-03 and rendering ----

  await check("a host page can add a tab beside Neo: Neo's parts hide while it shows, it hears when it is in view, and its count shows on the tab and the launcher", async () => {
    const { ctx, page } = await portal(browser);
    await page.evaluate(() => {
      window.heard = [];
      window.tab = window.widget.addTab({ id: "pradeep", label: "neon1", hint: "Replies by email", launcher: { label: "ask Neo", aria: "Ask Neo" }, onselect: (on) => window.heard.push(on) });
      window.tab.el.append(Object.assign(document.createElement("p"), { id: "mine", textContent: "the other conversation" }));
    });
    assert.deepEqual(await page.$$eval(".n1chat-tab", (b) => b.map((x) => x.firstChild.textContent === "" ? x.textContent : x.textContent)), ["Neo", "neon1"]);
    assert.equal(await page.$eval(".n1chat-launch .n1chat-label", (n) => n.textContent), "");
    assert.equal(await page.getAttribute(sel.launch, "aria-label"), "Ask Neo");
    await page.evaluate(() => window.tab.badge(3));
    assert.equal(await page.$eval(".n1chat-launch .n1chat-badge", (n) => n.textContent), "3");
    assert.match(await page.getAttribute(sel.launch, "aria-label"), /message neon1, 3 new/);
    await open(page);
    // Neo shows first; then the neon1 tab hides Neo's log, box and notes and shows its own part
    assert.ok(await page.isVisible(sel.log));
    await page.click('.n1chat-tab:has-text("neon1")');
    assert.ok(!(await page.isVisible(sel.log)) && !(await page.isVisible(sel.input)) && !(await page.isVisible(".n1chat-human")));
    assert.ok(await page.isVisible("#mine"));
    assert.equal(await page.getAttribute('.n1chat-tab:has-text("neon1")', "aria-selected"), "true");
    assert.ok(!(await page.isVisible(sel.fresh)));
    await page.click('.n1chat-tab:has-text("Neo")');
    assert.ok(await page.isVisible(sel.log) && !(await page.isVisible("#mine")) && await page.isVisible(sel.fresh));
    // The tab hears true only while it is selected and the window is open, and false otherwise
    await page.evaluate(() => window.tab.show());
    await page.click(sel.close);
    await page.waitForTimeout(700);
    const heard = await page.evaluate(() => window.heard);
    assert.equal(heard.at(-1), false);
    assert.ok(heard.includes(true));
    // Removing it puts the plain Neo title and launcher back
    await page.evaluate(() => window.tab.remove());
    assert.equal(await page.$$eval(".n1chat-tab", (b) => b.length), 0);
    assert.equal(await page.$eval(".n1chat-launch .n1chat-label", (n) => n.textContent), "ask Neo");
    assert.equal(await page.$(".n1chat-launch .n1chat-badge"), null);
    await ctx.close();
  });

  await check("the box carries a privacy reminder with a link to the policy", async () => {
    const { ctx, page } = await portal(browser);
    await open(page);
    const note = await page.$eval("#n1chat-note", (n) => ({ text: n.textContent, href: n.querySelector("a")?.getAttribute("href"), target: n.querySelector("a")?.target }));
    assert.match(note.text, /Don't share passwords, health details, or anything private/);
    assert.equal(note.href, "/knowledge/policies/privacy/");
    assert.equal(note.target, "_blank");
    assert.equal(await page.getAttribute(sel.input, "aria-describedby"), "n1chat-note");
    await ctx.close();
  });

  await check("replies render as text, and only http(s), mailto, and tel links become links", async () => {
    const { ctx, page, api } = await portal(browser);
    await open(page);
    await ask(page, "Synthetic renderer test");
    await api.reply(await api.next(1), { reply: "<img src=x onerror=alert(1)> [bad](javascript:alert(1)) [safe](https://example.invalid/path)" });
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("safe"));
    // The replies' links only: the greeting (no n1chat-in) carries neon1's own link to how it works with AI
    const hrefs = await page.$$eval(".n1chat-log .n1chat-in a[href]", (as) => as.map((a) => a.getAttribute("href")));
    assert.deepEqual(hrefs, ["https://example.invalid/path"]);
    assert.equal(await page.$$eval(".n1chat-log img", (i) => i.length), 0);
    await ctx.close();
  });

  // ---- The site's own page: the window mounts there and works the same way ----

  await check("on the site's home page, the window asks, resets, and closes cleanly", async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const api = stub(page);
    await page.goto(`${base}/`);
    await page.waitForSelector(sel.launch, { timeout: 15000 });
    await open(page);
    await ask(page, "What does neon1 do?");
    const first = await api.next(1);
    await page.click(sel.fresh);
    await api.reply(first, { reply: "Late synthetic answer" });
    await ask(page, "When are you available?");
    const second = await api.next(2);
    assert.deepEqual(second.body.messages, [{ role: "user", content: "When are you available?" }]);
    await api.reply(second, { reply: "Synthetic hours answer." });
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("Synthetic hours answer."));
    assert.ok(!(await logText(page)).includes("Late synthetic answer"));
    await page.click(sel.close);
    await page.waitForTimeout(600);
    assert.ok(usableClosed(await state(page)));
    assert.deepEqual(errors.filter((e) => /chat/i.test(e)), []);
    await ctx.close();
  });

  // A document page asks about itself first; every other page, and 1NEON, keeps the four standard questions
  await check("on a document page the first starting question is about the page, from its h1 and its breadcrumb; other pages keep the four", async () => {
    const doc = (section, title) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>doc</title>
<link rel="stylesheet" href="/shared/neon1.css"><link rel="stylesheet" href="/shared/chat.css"><style>:root{--glass-r:8px}body{margin:0;min-height:100vh}</style></head>
<body>${section ? `<nav class="kc-crumbs" aria-label="Breadcrumb"><a href="/knowledge/">Knowledge center</a><span aria-hidden="true">/</span><a href="/knowledge/x/">${section}</a></nav>` : ""}<h1 style="overflow-wrap:anywhere">${title}</h1><script type="module" src="/js/neo.js"></script></body></html>`;
    const pages = {
      "/g.html": doc("Guides", "Backups you can trust"),
      "/c.html": doc("Case studies", "Permission-aware document assistant"),
      "/h.html": doc("", "Knowledge center"),
      "/long.html": doc("Guides", "L".repeat(1250)),
      "/q.html": doc("Guides", "Do you need a BAA?"),
    };
    const chips = async (browser, url, width = 390) => {
      const ctx = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      for (const [u, body] of Object.entries(pages)) await page.route(`**${u}`, (r) => r.fulfill({ contentType: "text/html", body }));
      stub(page);
      await page.goto(`${base}${url}`);
      await page.waitForSelector(sel.launch);
      await open(page);
      const out = await page.$$eval(".n1chat-chip", (c) => c.map((x) => x.textContent));
      const lines = await page.$eval(".n1chat-chip", (c) => { const r = document.createRange(); r.selectNodeContents(c); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size; });
      await ctx.close();
      return { out, lines };
    };
    const rest = ["How does a project work?", "What is 1NEON?", "When are you available?"];
    assert.deepEqual((await chips(browser, "/g.html")).out, ['What are the key points of "Backups you can trust"?', ...rest]);
    const c320 = await chips(browser, "/c.html", 320);
    assert.deepEqual(c320.out, ["What did the Permission-aware document assistant project change?", ...rest]);
    assert.ok(c320.lines <= 2, `the page question wraps to ${c320.lines} lines at 320px`);
    assert.equal((await chips(browser, "/q.html")).out[0], 'What are the key points of "Do you need a BAA?"?', "a title's own question mark is lost");
    assert.deepEqual((await chips(browser, "/h.html")).out, ["What does neon1 do?", ...rest]);
    assert.deepEqual((await chips(browser, "/long.html")).out, ["What does neon1 do?", ...rest]);
    // 1NEON mounts the window without suggestions
    const { ctx, page } = await portal(browser);
    await open(page);
    assert.deepEqual(await page.$$eval(".n1chat-chip", (c) => c.map((x) => x.textContent)), ["What does neon1 do?", ...rest]);
    await ctx.close();
  });

  // Every control in the window is 44 by 44 on a phone, by its own box or an invisible one, and no two areas overlap
  await check("on a phone every control in Neo, tabs and a host's small buttons included, has a 44 by 44 hit area that no neighbor shares", async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.route("**/portal.html", (r) => r.fulfill({ contentType: "text/html", body: PORTAL }));
    stub(page);
    await page.goto(`${base}/portal.html`);
    await page.waitForFunction(() => window.ready);
    await page.evaluate(() => {
      const tab = window.widget.addTab({ id: "pradeep", label: "neon1", hint: "Replies by email", launcher: { aria: "Ask" } });
      // What 1NEON puts in its conversation tab (apps/web components/Talk.tsx, styles/app.css .talk-*): a hint with a tool button, a message with an
      // inline edit button, a conversation row, and the private switch beside the field
      const css = document.createElement("style");
      css.textContent = ".talk-hint{margin:0;padding:var(--sp-1) var(--sp-3);font-size:var(--fs-xs)}.talk-edit-btn{margin-left:var(--sp-2);padding:0;background:none;border:0}.talk-row{display:grid;gap:var(--sp-0);width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--soft);padding:var(--sp-2) 0;color:inherit;font:inherit}";
      document.head.append(css);
      tab.el.innerHTML = '<p class="talk-hint"><button type="button" class="n1chat-tool">inbox</button> Acme</p><div class="n1chat-msg n1chat-you">hello <button type="button" class="n1chat-tool talk-edit-btn">edit</button></div><div style="padding:0 var(--sp-3)"><button type="button" class="talk-row"><span>Acme</span><span>last words</span><small>today</small></button></div>';
    });
    await open(page);
    const measure = () => page.evaluate(() => {
      const panel = document.querySelector(".n1chat");
      const boxes = [], bad = [];
      for (const e of panel.querySelectorAll("button, a[href], [role=tab], textarea")) {
        if (e.closest("[hidden]") || !e.getClientRects().length) continue;
        if (e.matches(".n1chat-log a, .n1chat-note a, .n1chat-human a")) continue; // a link inside a sentence
        const r = e.getBoundingClientRect(), W = Math.max(r.width, 44), H = Math.max(r.height, 44), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const grown = r.width < 44 || r.height < 44;
        const pts = grown ? [[cx - W / 2 + 1, cy - H / 2 + 1], [cx + W / 2 - 1, cy - H / 2 + 1], [cx - W / 2 + 1, cy + H / 2 - 1], [cx + W / 2 - 1, cy + H / 2 - 1]] : [[cx, cy]];
        for (const [x, y] of pts) { const t = document.elementFromPoint(x, y); if (!(t && (t === e || e.contains(t)))) bad.push(`${e.className || e.tagName} ${e.textContent.trim().slice(0, 12)} at ${Math.round(x)},${Math.round(y)} hits ${t && (t.className || t.tagName)} (box ${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}x${Math.round(r.height)})`); }
        boxes.push({ n: `${e.className || e.tagName} ${e.textContent.trim().slice(0, 12)}`, l: cx - W / 2, r: cx + W / 2, t: cy - H / 2, b: cy + H / 2 });
      }
      const overlaps = [];
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], c = boxes[j];
        if (Math.min(a.r, c.r) - Math.max(a.l, c.l) > 0.5 && Math.min(a.b, c.b) - Math.max(a.t, c.t) > 0.5) overlaps.push(`${a.n} and ${c.n}`);
      }
      return { count: boxes.length, bad, overlaps };
    });
    for (const view of ["neo", "pradeep"]) {
      await page.evaluate((v) => window.widget.show(v === "neo" ? "neo" : "pradeep"), view);
      await page.waitForTimeout(300);
      const m = await measure();
      assert.ok(m.count >= 6, `${view}: only ${m.count} controls found`);
      assert.deepEqual(m.bad, [], `${view}: a corner of a 44px area is another element: ${m.bad.join('; ')}`);
      assert.deepEqual(m.overlaps, [], `${view}: two 44px areas overlap: ${m.overlaps.join('; ')}`);
    }
    // Corners: the window is on the page's pane step (--glass-r, 8px on the site), the field, send and tools on the 10px control step, the chips are pills
    await page.evaluate(() => window.widget.show("neo"));
    const radii = await page.evaluate(() => Object.fromEntries([".n1chat", ".n1chat-input", ".n1chat-send", ".n1chat-tool", ".n1chat-chip"].map((q) => [q, getComputedStyle(document.querySelector(q)).borderTopLeftRadius])));
    const pane = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--glass-r").trim());
    assert.deepEqual(radii, { ".n1chat": pane, ".n1chat-input": "10px", ".n1chat-send": "10px", ".n1chat-tool": "10px", ".n1chat-chip": "99px" });
    await ctx.close();
  });

  // The button never covers a visible field, at any width: it tucks at once, returns after 200ms clear, and keyboard focus shows it
  await check("the button tucks off a field under its corner at any width, holds through fields passing, and returns for keyboard focus", async () => {
    const tucked = (page) => page.$eval(sel.launch, (l) => l.classList.contains("n1chat-tucked"));
    // A phone turned sideways: the landing's own box sits under the button, which tucks off it, and returns once the box has left
    const land = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const lp = await land.newPage();
    stub(lp);
    await lp.goto(`${base}/`);
    await lp.waitForSelector(sel.launch, { timeout: 15000 });
    // The box opens once the first screen's words have turned to "you"; open it now rather than wait for the strip
    await lp.waitForTimeout(1000);
    await lp.evaluate(() => document.getElementById("pitchAskWrap").classList.add("is-open"));
    const overlaps = () => lp.evaluate(() => {
      const f = document.getElementById("pitchAskIn").getBoundingClientRect(), l = document.querySelector(".n1chat-launch");
      const cs = getComputedStyle(l), x = parseFloat(cs.left), y = innerHeight - parseFloat(cs.bottom) - l.offsetHeight;
      return f.height >= 8 && f.left < x + l.offsetWidth + 8 && f.right > x - 8 && f.top < y + l.offsetHeight + 8 && f.bottom > y - 8;
    });
    // An iPhone in landscape (844 wide) shows the page in 390 less its toolbars, about 340 high; sizes down that range, until one puts the box under the button
    let sized = null;
    for (const [w, h] of [[844, 390], [844, 360], [844, 340], [740, 340], [568, 320]]) {
      await lp.setViewportSize({ width: w, height: h });
      await lp.waitForTimeout(1300);
      if (await overlaps()) { sized = `${w}x${h}`; break; }
    }
    assert.ok(sized, "the landing's box is under the button at no landscape phone size");
    assert.equal(await tucked(lp), true, `the button sits on the landing's box at ${sized}`);
    // Taller, the box is clear and the row of links under it is not: the button moves off those as well
    await lp.setViewportSize({ width: 844, height: 390 });
    await lp.waitForTimeout(1300);
    const covered = await lp.evaluate(() => {
      const l = document.querySelector(".n1chat-launch"), cs = getComputedStyle(l), x = parseFloat(cs.left), y = innerHeight - parseFloat(cs.bottom) - l.offsetHeight;
      return [...document.querySelectorAll(".pitch a[href]")].some((a) => { const r = a.getBoundingClientRect(); return r.height && r.left < x + l.offsetWidth && r.right > x && r.top < y + l.offsetHeight && r.bottom > y; });
    });
    if (covered) assert.equal(await tucked(lp), true, "the button sits on a link in the first screen at 844x390");
    // Scrolling away from the box leaves it behind the button's corner; the button follows the fields, not the scroll
    await lp.evaluate(() => scrollTo(0, 3000));
    await lp.waitForTimeout(500);
    for (let i = 0; i < 4; i++) { await lp.evaluate(() => scrollBy(0, -60)); await lp.waitForTimeout(60); }
    assert.equal(await overlaps(), false, "the box is still under the button after scrolling away");
    // Links count on a sideways phone, so keep stepping up until none of them, nor a button, is under the corner
    const clear = () => lp.evaluate(() => {
      const l = document.querySelector(".n1chat-launch"), cs = getComputedStyle(l), x = parseFloat(cs.left), y = innerHeight - parseFloat(cs.bottom) - l.offsetHeight;
      return ![...document.querySelectorAll("a[href], button, input, textarea, select")].some((a) => {
        const r = a.getBoundingClientRect();
        return a !== l && r.height && r.height <= 64 && r.left < x + l.offsetWidth + 10 && r.right > x - 10 && r.top < y + l.offsetHeight + 10 && r.bottom > y - 10;
      });
    });
    let free = false;
    for (let i = 0; i < 40 && !(free = await clear()); i++) { await lp.evaluate(() => scrollBy(0, -60)); await lp.waitForTimeout(60); }
    assert.ok(free, "no clear place found while scrolling up");
    await lp.waitForTimeout(700);
    assert.equal(await tucked(lp), false, "the button did not return once the corner was clear");
    await land.close();

    // A desktop window 800 wide with a mouse, Neo at the right as 1NEON has it: a field under the corner tucks it, and a keyboard user can still reach it
    const ctx = await browser.newContext({ viewport: { width: 800, height: 600 } });
    const page = await ctx.newPage();
    await page.route("**/portal.html", (r) => r.fulfill({ contentType: "text/html", body: PORTAL }));
    stub(page);
    await page.goto(`${base}/portal.html`);
    await page.waitForFunction(() => window.ready);
    await page.evaluate(() => {
      const f = document.createElement("input");
      f.id = "under"; f.style.cssText = "position:fixed;right:20px;bottom:20px;width:200px;height:30px";
      document.body.append(f);
    });
    await page.waitForTimeout(300);
    assert.equal(await tucked(page), true, "a field under the corner did not tuck the button at 800px");
    await page.evaluate(() => { document.getElementById("under").style.display = "none"; window.dispatchEvent(new Event("resize")); });
    await page.waitForTimeout(100);
    assert.equal(await tucked(page), true, "it came back before the place had been clear for 200ms");
    await page.waitForTimeout(500);
    assert.equal(await tucked(page), false, "it did not come back once the field was gone");
    await page.evaluate(() => { document.getElementById("under").style.display = ""; window.dispatchEvent(new Event("resize")); });
    await page.waitForTimeout(300);
    assert.equal(await tucked(page), true);
    // A field that moves away with nothing to announce it (a card above it growing as a page loads) frees the corner too
    await page.waitForTimeout(1000);
    await page.evaluate(() => { document.getElementById("under").style.bottom = "300px"; });
    await page.waitForTimeout(1200);
    assert.equal(await tucked(page), false, "it stayed away after the field moved off by itself");
    await page.evaluate(() => { document.getElementById("under").style.bottom = "20px"; window.dispatchEvent(new Event("resize")); });
    await page.waitForTimeout(300);
    assert.equal(await tucked(page), true);
    await page.keyboard.press("Shift");
    await page.$eval(sel.launch, (l) => l.focus());
    await page.waitForTimeout(300);
    assert.equal(await tucked(page), false, "keyboard focus did not show it over the field");
    await ctx.close();

    // Fields passing under during a scroll up do not make it flicker: one tuck, and one return at the end
    const pass = await browser.newContext({ viewport: { width: 800, height: 600 } });
    const pp = await pass.newPage();
    stub(pp);
    await pp.route("**/pass.html", (r) => r.fulfill({ contentType: "text/html", body: PORTAL.replace("<main>", `<main><div style="height:4000px;position:relative">${Array.from({ length: 30 }, (_, i) => `<input style="position:absolute;right:20px;top:${i * 130}px;width:200px;height:50px">`).join("")}</div>`) }));
    await pp.goto(`${base}/pass.html`);
    await pp.waitForFunction(() => window.ready);
    await pp.evaluate(() => { window.flips = 0; new MutationObserver(() => window.flips++).observe(document.querySelector(".n1chat-launch"), { attributes: true, attributeFilter: ["class"] }); scrollTo(0, 3000); });
    await pp.waitForTimeout(400);
    await pp.evaluate(() => { window.flips = 0; });
    for (let i = 0; i < 90; i++) { await pp.evaluate(() => scrollBy(0, -25)); await pp.waitForTimeout(16); }
    await pp.waitForTimeout(500);
    const flips = await pp.evaluate(() => window.flips);
    assert.ok(flips <= 3, `the class changed ${flips} times while fields passed under`);
    await pass.close();
  });

  // Scrolling never moves Neo off a phone's corner: it stays where the browser's toolbar hides and shows, whichever element scrolls
  await check("on a phone the button stays in the corner through scrolling down and up, in the page and in an inner scroller", async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.route("**/scroller.html", (r) => r.fulfill({ contentType: "text/html", body: SCROLLER }));
    stub(page);
    await page.goto(`${base}/scroller.html`);
    await page.waitForFunction(() => window.ready);
    const shown = () => page.$eval(sel.launch, (l) => { const r = l.getBoundingClientRect(), s = getComputedStyle(l); return { tucked: l.classList.contains("n1chat-tucked"), left: r.left, bottom: innerHeight - r.bottom, op: s.opacity, pe: s.pointerEvents }; });
    const wheel = async (x, y, dy, steps) => {
      await page.mouse.move(x, y);
      for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, dy / steps); await page.waitForTimeout(30); }
      await page.waitForTimeout(400);
    };
    const home = await shown();
    assert.equal(home.tucked, false, "tucked at rest");
    for (const [x, y, dy, what] of [[200, 500, 600, "down the page"], [200, 500, -120, "up the page"], [200, 500, 900, "far down the page"], [100, 100, 400, "in the inner scroller"]]) {
      await wheel(x, y, dy, 10);
      const now = await shown();
      assert.equal(now.tucked, false, `tucked after scrolling ${what}`);
      assert.ok(now.op === "1" && now.pe !== "none" && now.left === home.left && now.bottom === home.bottom, `the button left its corner after scrolling ${what}: ${JSON.stringify(now)}`);
    }
    // Keyboard focus still reaches it
    await page.keyboard.press("Shift");
    await page.$eval(sel.launch, (l) => l.focus());
    await page.waitForTimeout(400);
    assert.equal(await page.$eval(sel.launch, (l) => l.matches(":focus-visible")), true, "focus is not visible");
    await ctx.close();
  });

  // ---- The bot check, with the health answer and Cloudflare's script stubbed ----
  const TURNSTILE = `window.turnstile = { n: 0, render(host, o) { this.o = o; setTimeout(() => o.callback("token-" + ++this.n), 50); return "w"; }, reset() { setTimeout(() => this.o.callback("token-" + ++this.n), 50); } };`;
  async function checked(script) {
    const loads = [];
    const p = await portal(browser);
    await p.page.route("**/chat/api/health", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, check: "site-key" }) }));
    await p.page.route("https://challenges.cloudflare.com/**", (r) => (loads.push(1), script ? r.fulfill({ contentType: "text/javascript", body: script }) : r.abort()));
    return { ...p, loads };
  }

  await check("the bot check loads only once Neo is opened, sends one token, then the pass", async () => {
    const { ctx, page, api, errors, loads } = await checked(TURNSTILE);
    assert.equal(loads.length, 0, "Cloudflare was asked before Neo opened");
    await open(page);
    await ask(page, "First question");
    const first = await api.next(1);
    assert.equal(first.body.check, "token-1");
    await api.reply(first, { reply: "One.", pass: `${Math.floor(Date.now() / 1000) + 3600}.abc` });
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("One."));
    await ask(page, "Second question");
    const second = await api.next(2);
    assert.ok(second.body.pass && !second.body.check, JSON.stringify(second.body));
    // Not taken: the pass goes, and the next question brings a fresh token
    await api.reply(second, { reply: "Two.", unchecked: true });
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("Two."));
    await ask(page, "Third question");
    assert.equal((await api.next(3)).body.check, "token-2");
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("Neo still answers when the bot check can't load", async () => {
    const { ctx, page, api, errors } = await checked(null);
    await open(page);
    await ask(page, "A question");
    const sent = await api.next(1);
    assert.deepEqual(Object.keys(sent.body), ["messages"]);
    await api.reply(sent, { reply: "Still here.", unchecked: true });
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("Still here."));
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await browser.close();
  server.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
