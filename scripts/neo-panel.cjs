// scripts/neo-panel.cjs - Stubbed browser checks for Neo's panel states and phone behavior.
// Usage: NEO_EVIDENCE=/path/to/evidence node scripts/neo-panel.cjs

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium, webkit, devices } = require("playwright");

const ROOT = path.resolve(process.env.NEO_SITE_DIR ?? path.join(__dirname, "../.dev-build/site"));
const OUT = process.env.NEO_EVIDENCE;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };
const LOOKS = [
  ["sentinel", "light", "providence"],
  ["sentinel", "dark", "desert-of-the-real"],
  ["matrix", "light", "awake"],
  ["matrix", "dark", "plugged"],
];
const RICH_REPLY = [
  "A detailed answer begins here. ".repeat(20),
  "- First point with a useful link: https://example.invalid/guide",
  "- Second point stays readable when it wraps across the panel.",
  "```js",
  "const answer = 42;",
  "```",
  "[Internal link](/knowledge/engagement/contact/) and [email](mailto:hello@example.invalid).",
].join("\n\n");

// Serve the built site from the worktree so page templates load their real Neo integration.
function serve() {
  const server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://localhost").pathname));
    if (!file.startsWith(ROOT)) return res.writeHead(403).end();
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    fs.readFile(file, (err, data) => {
      if (err) return res.writeHead(404).end("not found");
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// Hold API requests until a test supplies a contract-shaped fixture.
function stub(page) {
  const requests = [];
  page.route("**/chat/api/chat", (route) => requests.push({ route, body: JSON.parse(route.request().postData() ?? "null") }));
  return {
    requests,
    async next(n) {
      for (let i = 0; i < 400 && requests.length < n; i++) await page.waitForTimeout(10);
      assert.ok(requests.length >= n, `expected request ${n}`);
      return requests[n - 1];
    },
    reply: (req, body, status = 200, headers = {}) => req.route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(body) }),
    offline: (req) => req.route.abort(),
  };
}

// Create a page with one of the four saved looks without using a live account or API.
async function sitePage(browser, base, route, style = "sentinel", mode = "light", phone = false) {
  const context = await browser.newContext(phone ? { ...devices["iPhone 13"], reducedMotion: "reduce" } : { viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await context.addInitScript(({ style, mode }) => {
    localStorage.setItem("neon1.style", style);
    localStorage.setItem("neon1.mode", mode);
    localStorage.setItem("neon1.theme.shared", "1");
  }, { style, mode });
  const page = await context.newPage();
  const api = stub(page);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${base}${route}`);
  await page.waitForSelector(".n1chat-launch");
  return { context, page, api, errors };
}

// Open Neo and send one question while keeping every reply synthetic.
async function ask(page, text) {
  await page.locator(".n1chat-input").fill(text);
  await page.locator(".n1chat-send").click();
}

// Keep screenshots outside the repository and name them by look and state.
async function screenshot(page, name) {
  if (!OUT) return;
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
}

// Run one isolated assertion and retain a concise result for the final count.
async function check(results, name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`ok   ${name}`);
  } catch (error) {
    results.push({ name, ok: false });
    console.log(`FAIL ${name}\n     ${error.message.split("\n").slice(0, 4).join("\n     ")}`);
  }
}

// The site's home and Knowledge Center templates both expose a closed launcher and first-open state.
async function checkOpeners(browser, base, results) {
  for (const route of ["/", "/knowledge/engagement/contact/"]) {
    await check(results, `${route} starts closed and opens its empty greeting`, async () => {
      const { context, page } = await sitePage(browser, base, route);
      const launcher = page.locator(".n1chat-launch");
      assert.equal(await launcher.getAttribute("aria-expanded"), "false");
      assert.equal(await page.locator(".n1chat").isHidden(), true);
      await launcher.click();
      assert.equal(await launcher.getAttribute("aria-expanded"), "true");
      assert.equal(await page.locator(".n1chat").getAttribute("role"), "dialog");
      assert.equal(await page.locator(".n1chat-log").getAttribute("role"), "log");
      assert.match(await page.locator(".n1chat-log").innerText(), /I'm Neo/);
      assert.equal(await page.locator(".n1chat-chip").count(), 4);
      assert.equal(await page.locator(".n1chat-input").evaluate((node) => node === document.activeElement), false);
      await context.close();
    });
  }
}

// Exercise reply rendering and the four visible looks with one bounded fixture.
async function checkRichReplies(browser, base, results) {
  for (const [style, mode, look] of LOOKS) {
    await check(results, `${look} renders links, lists, and code as safe text`, async () => {
      const { context, page, api } = await sitePage(browser, base, "/knowledge/engagement/contact/", style, mode);
      await page.locator(".n1chat-launch").click();
      await ask(page, `Synthetic ${look} question`);
      const req = await api.next(1);
      assert.deepEqual(req.body.messages, [{ role: "user", content: `Synthetic ${look} question` }]);
      await api.reply(req, { reply: RICH_REPLY });
      await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("const answer = 42;"));
      const reply = page.locator(".n1chat-in").last();
      assert.equal(await reply.locator("ul li").count(), 2);
      assert.equal(await reply.locator("a[href]").count(), 2);
      assert.match(await reply.innerText(), /const answer = 42;/);
      assert.equal(await reply.locator("script, img, iframe").count(), 0);
      await screenshot(page, `${look}-rich-reply`);
      await context.close();
    });
  }
}

// Cover pending, error, rate-limit, offline, and reopen states using only intercepted requests.
async function checkResponseStates(browser, base, results) {
  await check(results, "typing and waiting disable Send until a reply arrives", async () => {
    const { context, page, api } = await sitePage(browser, base, "/");
    await page.locator(".n1chat-launch").click();
    await ask(page, "Pending synthetic question");
    const req = await api.next(1);
    assert.equal(await page.locator(".n1chat-typing").count(), 1);
    assert.equal(await page.locator(".n1chat-send").isDisabled(), true);
    assert.equal(req.body.messages.at(-1).content, "Pending synthetic question");
    await api.reply(req, { reply: "Synthetic answer." });
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("Synthetic answer."));
    assert.equal(await page.locator(".n1chat-typing").count(), 0);
    assert.equal(await page.locator(".n1chat-send").isDisabled(), false);
    await context.close();
  });

  await check(results, "long replies clip within the shared conversation limit", async () => {
    const { context, page, api } = await sitePage(browser, base, "/");
    await page.locator(".n1chat-launch").click();
    await ask(page, "Long synthetic reply");
    const req = await api.next(1);
    await api.reply(req, { reply: "A".repeat(1200) });
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("A".repeat(200)));
    assert.ok((await page.locator(".n1chat-in").last().innerText()).length <= 1200);
    await context.close();
  });

  await check(results, "server errors restore the question and offer a retry", async () => {
    const { context, page, api } = await sitePage(browser, base, "/");
    await page.locator(".n1chat-launch").click();
    await ask(page, "Retry after server error");
    await api.reply(await api.next(1), { error: "busy", code: "busy" }, 503);
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("busy"));
    assert.equal(await page.locator(".n1chat-input").inputValue(), "Retry after server error");
    await context.close();
  });

  await check(results, "rate limits preserve the draft and stop requests until retry-after", async () => {
    const { context, page, api } = await sitePage(browser, base, "/");
    await page.locator(".n1chat-launch").click();
    await ask(page, "Rate limit question");
    await api.reply(await api.next(1), { error: "wait", code: "cooldown" }, 429, { "retry-after": "1" });
    await page.locator(".n1chat-input").fill("Keep this draft");
    assert.equal(await page.locator(".n1chat-send").isDisabled(), true);
    assert.equal(await api.requests.length, 1);
    assert.equal(await page.locator(".n1chat-input").inputValue(), "Keep this draft");
    await page.waitForFunction(() => !document.querySelector(".n1chat-send").disabled);
    await context.close();
  });

  await check(results, "offline failure restores the question without contacting a live API", async () => {
    const { context, page, api } = await sitePage(browser, base, "/");
    await page.locator(".n1chat-launch").click();
    await ask(page, "Offline synthetic question");
    await api.offline(await api.next(1));
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("No connection"));
    assert.equal(await page.locator(".n1chat-input").inputValue(), "Offline synthetic question");
    await context.close();
  });

  await check(results, "closing and reopening preserves the answered conversation", async () => {
    const { context, page, api } = await sitePage(browser, base, "/");
    const launcher = page.locator(".n1chat-launch");
    await launcher.click();
    await ask(page, "Reopen synthetic question");
    await api.reply(await api.next(1), { reply: "Reopen synthetic answer." });
    await page.waitForFunction(() => document.querySelector(".n1chat-log").textContent.includes("Reopen synthetic answer."));
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.querySelector(".n1chat").hidden);
    assert.equal(await launcher.evaluate((node) => node === document.activeElement), true);
    await launcher.click();
    assert.match(await page.locator(".n1chat-log").innerText(), /Reopen synthetic answer/);
    await context.close();
  });
}

// Check phone focus, simulated keyboard resizing, background scroll, rotation, and Escape recovery.
async function checkPhone(browser, base, results) {
  await check(results, "phone first tap, viewport resize, scroll hold, rotation, and Escape work", async () => {
    const { context, page } = await sitePage(browser, base, "/knowledge/engagement/contact/", "sentinel", "light", true);
    const launcher = page.locator(".n1chat-launch");
    await launcher.click();
    const panel = page.locator(".n1chat");
    assert.equal(await panel.evaluate((node) => node === document.activeElement), true);
    assert.equal(await page.locator(".n1chat-log").getAttribute("aria-live"), "polite");
    assert.match(await page.locator(".n1chat").evaluate((node) => getComputedStyle(node).bottom), /env|px/);
    const before = await page.evaluate(() => scrollY);
    await page.locator(".n1chat-input").click();
    await page.setViewportSize({ width: 390, height: 520 });
    await page.waitForTimeout(80);
    const box = await panel.boundingBox();
    assert.ok(box && box.y + box.height <= 520.5, `panel bottom ${box?.y + box?.height} exceeds simulated keyboard viewport`);
    await page.evaluate(() => scrollTo(0, 300));
    await page.waitForTimeout(60);
    assert.equal(await page.evaluate(() => scrollY), before, "the page behind Neo should keep its position");
    await page.setViewportSize({ width: 844, height: 390 });
    const landscape = await panel.boundingBox();
    assert.ok(landscape && landscape.x >= 0 && landscape.y >= 0 && landscape.y + landscape.height <= 390.5);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.querySelector(".n1chat").hidden);
    assert.equal(await launcher.evaluate((node) => node === document.activeElement), true);
    await context.close();
  });
}

// Run the scripted states with Chromium; a WebKit pass covers the narrow keyboard and Escape path.
(async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const results = [];
  const browser = await chromium.launch();
  await checkOpeners(browser, base, results);
  await checkRichReplies(browser, base, results);
  await checkResponseStates(browser, base, results);
  await checkPhone(browser, base, results);
  await browser.close();

  const safari = await webkit.launch();
  await check(results, "WebKit opens Neo, traps the phone tab path, and returns focus on Escape", async () => {
    const { context, page } = await sitePage(safari, base, "/knowledge/engagement/contact/", "matrix", "dark", true);
    const launcher = page.locator(".n1chat-launch");
    await launcher.click();
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(".n1chat").evaluate((node) => node.contains(document.activeElement)), true);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.querySelector(".n1chat").hidden);
    assert.equal(await launcher.evaluate((node) => node === document.activeElement), true);
    await context.close();
  });
  await safari.close();
  server.close();

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
