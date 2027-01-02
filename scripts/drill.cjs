#!/usr/bin/env node

// scripts/drill.cjs - Checks "Try the first hour" on the first-hour guide (js/drill.js) in a real browser.
// Usage: node scripts/drill.cjs SITE_DIR   (make drill; make behavior runs it too; ENGINES=chromium,webkit narrows or widens it)
//
// Plays a morning by mouse and by keyboard, with a move that costs time and one made too early, then reloads, follows a link and comes back, and
// starts over. Also that all six steps are the guide's move somewhere, that no answer is stored or sent, that the largest
// sizes fit a small phone, and that paper gets the tables.

const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const playwright = require("playwright");
const { serve } = require("./static-server.cjs");

const SITE = path.resolve(process.argv[2] || "src/app/public");
const PAGE = "/knowledge/guides/first-hour/";

if (!fs.existsSync(path.join(SITE, PAGE, "index.html")) || !fs.readFileSync(path.join(SITE, PAGE, "index.html"), "utf8").includes('id="try-the-first-hour"')) {
  console.log("drill: this build's guide has no drill, nothing to check");
  process.exit(0);
}

async function check(engine, origin) {
  const browser = await playwright[engine].launch();
  try { await run(browser, origin); } finally { await browser.close(); }
  console.log(`drill: ${engine} passed`);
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
    if (options.javaScriptEnabled !== false) await page.locator(".drill").waitFor();
    return { page, sent, context };
  };
  const move = (page, words) => page.locator(".drill-panel:visible .drill-move", { hasText: words });
  const time = (page) => page.locator(".drill-panel:visible .drill-time:not([data-leaving] *, [data-leaving])").textContent();
  const counts = (page) => page.locator(".drill .doors-count").allTextContents();
  // The card ignores a press for a moment after it changes, so a double tap can't answer the next question
  const next = async (page, how = () => page.locator(".drill-next").click()) => { await how(); await page.waitForTimeout(450); };

  // A move that isn't the guide's costs twenty minutes and can't be made twice; the guide's move gives its reason
  const { page, sent, context } = await open({});
  assert.deepEqual(await counts(page), Array(4).fill("0 of 4"));
  assert.equal(await time(page), "9:05 AM");
  await move(page, "Email the supplier").click();
  assert.equal(await time(page), "9:25 AM", "the tempting move takes twenty minutes");
  assert.match(await page.locator(".drill-ask:visible").textContent(), /It is now 9:25 AM/);
  await move(page, "Email the supplier").click({ force: true });
  assert.equal(await time(page), "9:25 AM", "a move made once isn't made again");
  await move(page, "Start a note").click();
  assert.equal(await time(page), "9:25 AM", "a step of the guide made too early costs nothing");
  assert.match(await page.locator(".drill-why:not([data-leaving])").textContent(), /step 3 of the guide, and it's coming/);
  assert.equal(await page.locator(".drill-said").evaluate((el) => el.previousElementSibling.textContent), "Start a note.", "the reason sits under the move it answers");
  await move(page, "fraud line").click();
  assert.match(await page.locator(".drill-why:not([data-leaving])").textContent(), /^Step 1 of the guide\. A bank/);
  assert.equal(await page.evaluate(() => document.activeElement.className), "btn btn-primary drill-next", "focus lands on Next");

  // The rest by keyboard, on the guide's moves
  await next(page, () => page.keyboard.press("Enter"));
  assert.equal(await time(page), "9:35 AM", "the next moment starts twenty minutes behind its own time");
  assert.equal(await page.evaluate(() => document.activeElement.className), "drill-sees", "focus lands on what you see");
  // Two quick presses of Next move on by one moment, and answer nothing in the one that arrives
  await move(page, "Start a note with").click();
  await page.locator(".drill-next").dblclick();
  await page.waitForTimeout(450);
  assert.equal((await counts(page))[0], "2 of 4");
  assert.equal(await page.locator(".drill-panel:visible .drill-move[aria-disabled=true]").count(), 0);
  for (const words of ["From another device", "Call your IT help"]) {
    await move(page, words).focus();
    await page.keyboard.press("Space");
    await next(page, () => page.keyboard.press("Enter"));
  }
  assert.deepEqual((await counts(page))[0], "Done");
  assert.deepEqual(await page.locator(".drill-panel:visible .drill-at").allTextContents(), ["9:25 AM", "9:35 AM", "9:45 AM", "10:00 AM"]);
  assert.deepEqual(await page.locator(".drill-panel:visible .drill-late").allTextContents(), ['20 minutes went on "Email the supplier to sort it out"'], "only the moment that cost time says so");
  assert.match(await page.locator(".drill-sum").textContent(), /^20 minutes later than the guide\.$/);
  assert.equal(await page.getByRole("button", { name: "Copy my hour" }).isVisible(), true);
  assert.equal(await page.getByRole("button", { name: "Next: A ransom note" }).isVisible(), true, "the end offers the next morning");

  // The mornings by arrow keys, round the end and back
  await page.locator(".drill [role=tab]").first().focus();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.locator(".drill [role=tab][aria-selected=true]").getAttribute("id"), "someone-in-a-mailbox");
  assert.equal(await page.getByRole("button", { name: "Copy my hour" }).isVisible(), false, "a morning not played has nothing to copy");
  await page.reload();
  assert.equal(await page.locator(".drill [role=tab][aria-selected=true]").getAttribute("id"), "someone-in-a-mailbox", "a reload keeps the morning in view");
  await page.locator(".drill [role=tab]").first().click();

  // Reload, a link within the page then reload, and another page and Back
  const kept = await counts(page);
  await page.reload();
  assert.deepEqual(await counts(page), kept, "a reload keeps the answers");
  await page.evaluate(() => { location.hash = "who-to-call"; });
  await page.waitForFunction(() => history.state?.drill?.[0]?.at === 4);
  await page.reload();
  assert.deepEqual(await counts(page), kept, "a link within the page keeps them");
  await page.goto(`${origin}/knowledge/guides/security-baseline/`);
  await page.goBack();
  await page.locator(".drill").waitFor();
  assert.deepEqual(await counts(page), kept, "Back brings them back");
  assert.equal(await page.locator(".drill").count(), 1, "and one drill, not two");

  // Start over clears the morning in view, and focus lands on its tab
  await page.getByRole("button", { name: "Start over" }).click();
  assert.deepEqual(await counts(page), Array(4).fill("0 of 4"));
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("role")), "tab");

  // Every one of the guide's steps is the guide's move in some moment, and every moment can be finished on time
  const steps = await page.locator("#the-first-hour + ol > li").count();
  const used = new Set();
  for (const tab of await page.locator(".drill [role=tab]").all()) {
    await tab.click();
    while (await page.locator(".drill-panel:visible .drill-move").count()) {
      for (const m of await page.locator(".drill-panel:visible .drill-move").all()) {
        if (await page.locator(".drill-next:visible").count()) break;
        await m.click();
      }
      const why = await page.locator(".drill-panel:visible .drill-why:not([data-leaving])").textContent();
      used.add(Number(/^Step (\d+)/.exec(why)?.[1] ?? assert.fail(`no move was the guide's: ${why} ${await page.evaluate(() => JSON.stringify(history.state.drill))}`)));
      await next(page);
    }
  }
  assert.equal(used.size, steps, `every step of the guide is practiced (${[...used].sort()})`);
  assert.equal(steps, 6);

  // Nothing stored, nothing sent, and the recorder's own mark is on the whole part
  assert.equal(await page.evaluate(() => /drill/.test(JSON.stringify({ ...localStorage, ...sessionStorage }) + document.cookie)), false);
  assert.equal(sent.some((s) => !s.startsWith(origin) || /picks|"drill"/.test(s)), false, "no request carries an answer");
  assert.equal(await page.locator(".drill[data-private]").count(), 1);
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator(".drill").isVisible(), false);
  assert.equal(await page.locator(".doors-source table, table.doors-source").first().isVisible(), true, "paper gets the tables");
  await context.close();

  // A link to one morning opens it
  const linked = await open({}, `${PAGE}#a-lost-laptop`);
  assert.equal(await linked.page.locator(".drill [role=tab][aria-selected=true]").getAttribute("id"), "a-lost-laptop");
  await linked.context.close();

  // With motion reduced the hands don't sweep
  const still = await open({ reducedMotion: "reduce" });
  assert.match(await still.page.locator(".drill-panel:visible .drill-hand-m").evaluate((el) => getComputedStyle(el).transitionDuration), /^0s/);
  await still.context.close();

  // The smallest phone at the largest sizes: nothing past the edge, every control a full target, at a moment and at the hour
  const small = await open({ viewport: { width: 320, height: 640 }, hasTouch: true,
    storageState: { cookies: [{ name: "n1_look", value: "sentinel.light.150.f.c200", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] } });
  assert.notEqual(await small.page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--content-user").trim()), "1", "the largest sizes are on");
  assert.equal(await small.page.locator(".doors-source table:visible, table.doors-source:visible").count(), 0, "a phone sees no replaced table");
  const fits = async () => {
    const over = await small.page.evaluate(() => {
      const box = document.querySelector(".drill").getBoundingClientRect();
      return [...document.querySelectorAll(".drill *")].filter((el) => el.offsetParent && !el.matches(".kc-sr") && (el.getBoundingClientRect().right > box.right + 0.5 || el.scrollWidth > el.clientWidth + 1 && el.matches("button, p"))).map((el) => el.className || el.tagName);
    });
    assert.deepEqual(over, []);
    for (const b of await small.page.locator(".drill button:visible").all()) assert.ok((await b.boundingBox()).height >= 44);
  };
  await move(small.page, "Email the supplier").click();
  await fits();
  for (const words of ["fraud line", "Start a note with", "From another device", "Call your IT help"]) {
    await move(small.page, words).click();
    await next(small.page);
  }
  await fits();
  await small.context.close();

  // Without scripts the tables stand as written
  const plain = await open({ javaScriptEnabled: false });
  assert.equal(await plain.page.getByRole("heading", { name: "A ransom note" }).isVisible(), true);
  assert.equal(await plain.page.getByText("Unplug its network cable").first().isVisible(), true);
}

(async () => {
  const { base, server } = await serve(SITE);
  try {
    for (const engine of (process.env.ENGINES || "chromium").split(",")) await check(engine, base);
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  }
  server.close();
  server.closeAllConnections();
})();
