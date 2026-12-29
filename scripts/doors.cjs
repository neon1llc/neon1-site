#!/usr/bin/env node

// scripts/doors.cjs - Checks "Which doors are open?" on the security baseline guide (js/doors.js) in a real browser.
// Usage: node scripts/doors.cjs SITE_DIR   (make doors; make behavior runs it too; ENGINES=chromium,webkit narrows or widens it)
//
// Presses doors by mouse, touch size, and keyboard, then reloads, follows a link and comes back, and starts over. Also that all
// ten steps shut a door, that no answer is stored or sent, that the largest sizes fit a small phone, and that paper gets the tables.

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const playwright = require("playwright");

const SITE = path.resolve(process.argv[2] || "src/app/public");
const PAGE = "/knowledge/guides/security-baseline/";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

if (!fs.existsSync(path.join(SITE, PAGE, "index.html")) || !fs.readFileSync(path.join(SITE, PAGE, "index.html"), "utf8").includes('id="which-doors-are-open"')) {
  console.log("doors: this build's guide has no doors, nothing to check");
  process.exit(0);
}

const server = http.createServer((req, res) => {
  let file = path.join(SITE, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (file.endsWith(path.sep)) file += "index.html";
  if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(fs.readFileSync(file));
});

async function check(engine, origin) {
  const browser = await playwright[engine].launch();
  try { await run(browser, origin); } finally { await browser.close(); }
  console.log(`doors: ${engine} passed`);
}

async function run(browser, origin) {
  const open = async (options, address = PAGE) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
    context.setDefaultTimeout(8000);
    const page = await context.newPage();
    const sent = [];
    page.on("request", (r) => sent.push(`${r.url()} ${r.postData() ?? ""}`));
    page.on("pageerror", (e) => { throw e; });
    await page.goto(origin + address, { waitUntil: "load" });
    if (options.javaScriptEnabled !== false) await page.locator(".doors").waitFor();
    return { page, sent, context };
  };
  const counts = (page) => page.locator(".doors-count").allTextContents();
  const door = (page, n) => page.locator(".door:visible").nth(n);

  // One step shuts its doors in every attack
  const { page, sent, context } = await open({});
  assert.deepEqual(await counts(page), Array(4).fill("0 of 4 shut"));
  await door(page, 1).click();
  assert.deepEqual(await counts(page), ["1 of 4 shut", "0 of 4 shut", "1 of 4 shut", "0 of 4 shut"], "step 1 shuts a door in two attacks");
  assert.match(await page.locator(".doors-step").textContent(), /^2\. /, "the next step is the first one not in place");
  await door(page, 1).focus();
  await page.keyboard.press("Space");
  assert.equal(await door(page, 1).getAttribute("aria-pressed"), "false", "the same door opens again by keyboard");
  await page.keyboard.press("Enter");

  // The attacks by arrow keys, round the end and back
  await page.locator(".doors [role=tab]").first().focus();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.locator(".doors [role=tab][aria-selected=true]").getAttribute("id"), "a-bad-goodbye");
  await page.keyboard.press("Home");

  // Reload, a link within the page then reload, and another page and Back
  const kept = await counts(page);
  await page.reload();
  assert.deepEqual(await counts(page), kept, "a reload keeps the answers");
  await page.evaluate(() => { location.hash = "check-it-monthly"; });
  await page.waitForFunction(() => history.state?.doors?.length === 1);
  await page.reload();
  assert.deepEqual(await counts(page), kept, "a link within the page keeps them");
  await page.goto(`${origin}/knowledge/guides/first-hour/`);
  await page.goBack();
  await page.locator(".doors").waitFor();
  assert.deepEqual(await counts(page), kept, "Back brings them back");

  // Every step shuts a door, so shutting every door finishes the ten
  for (const tab of await page.locator(".doors [role=tab]").all()) {
    await tab.click();
    while (await page.locator('.door:visible[aria-pressed="false"]').count()) await page.locator('.door:visible[aria-pressed="false"]').first().click();
  }
  assert.match(await page.locator(".doors-label").textContent(), /All ten/);
  assert.equal(await page.getByRole("button", { name: "Copy what's left" }).count(), 0, "nothing left, nothing to copy");
  await page.getByRole("button", { name: "Start over" }).click();
  assert.deepEqual(await counts(page), Array(4).fill("0 of 4 shut"));
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("role")), "tab", "focus lands on the attack in view");

  // Nothing stored, nothing sent, and the recorder's own mark is on the whole part
  assert.equal(await page.evaluate(() => /doors/.test(JSON.stringify({ ...localStorage, ...sessionStorage }) + document.cookie)), false);
  assert.equal(sent.some((s) => !s.startsWith(origin) || /shut|"doors"/.test(s)), false, "no request carries an answer");
  assert.equal(await page.locator(".doors[data-private]").count(), 1);
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator(".doors").isVisible(), false);
  assert.equal(await page.locator("table.doors-source, .doors-source table").first().isVisible(), true, "paper gets the tables");
  await context.close();

  // A link to one attack opens it
  const linked = await open({}, `${PAGE}#ransomware`);
  assert.equal(await linked.page.locator(".doors [role=tab][aria-selected=true]").getAttribute("id"), "ransomware");
  await linked.context.close();

  // On a phone, where tables become cards, the ones the doors replaced stay away
  const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true });
  assert.equal(await phone.page.locator("table.doors-source:visible, .doors-source table:visible").count(), 0, "a phone sees no replaced table");
  await phone.context.close();

  // The smallest phone at the largest sizes: nothing past the edge, every control a full target
  const small = await open({ viewport: { width: 320, height: 640 }, hasTouch: true,
    storageState: { cookies: [{ name: "n1_look", value: "sentinel.light.150.f.c200", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] } });
  assert.notEqual(await small.page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--content-user").trim()), "1", "the largest sizes are on");
  const over = await small.page.evaluate(() => {
    const box = document.querySelector(".doors").getBoundingClientRect();
    return [...document.querySelectorAll(".doors *")].filter((el) => el.offsetParent && !el.matches(".kc-sr") && (el.getBoundingClientRect().right > box.right + 0.5 || el.scrollWidth > el.clientWidth + 1 && el.matches("button, p"))).map((el) => el.className || el.tagName);
  });
  assert.deepEqual(over, []);
  const thin = await small.page.evaluate(() => [...document.querySelectorAll(".door-words")].filter((el) => el.offsetParent && el.clientWidth < 5 * parseFloat(getComputedStyle(el).fontSize)).length);
  assert.equal(thin, 0, "the words keep a readable width at the largest sizes");
  for (const b of await small.page.locator(".doors button:visible").all()) assert.ok((await b.boundingBox()).height >= 44);
  await small.context.close();

  // Without scripts the tables stand as written
  const plain = await open({ javaScriptEnabled: false });
  assert.equal(await plain.page.getByRole("heading", { name: "Ransomware" }).isVisible(), true);
}

server.listen(0, "127.0.0.1", async () => {
  try {
    for (const engine of (process.env.ENGINES || "chromium").split(",")) await check(engine, `http://127.0.0.1:${server.address().port}`);
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  }
  server.close();
  server.closeAllConnections();
});
