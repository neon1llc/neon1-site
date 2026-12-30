// scripts/behavior/search.cjs - The search the Knowledge Center and the blog share: what it shows, the keyboard, and that nothing typed leaves.

"use strict";
const { PHONE, check, expect, hasPage, open, polled, realErrors } = require("./harness.cjs");

const WHERE = [["/knowledge/", "#kc-browse", "backup"], ["/blog/", "#bl-browse", "tax"], ["/blog/timeline/", "#bl-browse", "tax"]];
const ready = () => document.querySelectorAll("#kc-found .kc-find").length > 0;
const active = (page) => page.evaluate(() => document.activeElement.id || document.activeElement.textContent);

for (const [url, list, word] of WHERE) {
  check("browser", `search: ${url} finds, steps by keyboard, clears, and comes back on Back`, async () => {
    if (!hasPage(url.slice(1))) return console.log(`   (no ${url} in this build)`);
    const { page, context, errors } = await open({}, url);
    const asked = [];
    page.on("request", (r) => asked.push(r.url() + JSON.stringify(r.headers()) + (r.postData() || "")));
    try {
      const loaded = () => asked.some((r) => /search-(index|core)/.test(r));
      await page.waitForTimeout(300);
      expect(!loaded(), "the index was fetched before anyone searched");
      await page.keyboard.press("Control+k");
      expect(await active(page) === "kc-q", "Ctrl+K didn't reach the box");
      await page.keyboard.type(word);
      await polled(page, ready);
      const shown = await page.evaluate((list) => ({ list: document.querySelector(list).hidden, marks: document.querySelectorAll("#kc-found mark").length, hash: location.hash }), list);
      expect(shown.list && shown.marks > 0 && shown.hash === `#q=${word}`, "results don't replace the list, or mark nothing", shown);
      await polled(page, () => /\d+ (page|post)s?/.test(document.getElementById("kc-results").textContent));
      await page.keyboard.press("ArrowDown");
      const first = await active(page);
      expect(first !== "kc-q", "the down arrow didn't reach the first result");
      await page.keyboard.press("ArrowUp");
      expect(await active(page) === "kc-q", "the up arrow didn't return to the box");
      await page.keyboard.press("Enter");
      await polled(page, (first) => document.activeElement.textContent === first, first);
      // The other index's results join on request
      await page.locator(".kc-other .kc-more").click();
      await polled(page, () => !!document.querySelector(".kc-other h2"));
      await page.keyboard.press("Control+k");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await page.waitForURL((u) => u.pathname !== url);
      await page.goBack();
      await polled(page, ready);
      expect(await page.inputValue("#kc-q") === word, "Back lost the search");
      await page.focus("#kc-q");
      await page.keyboard.press("Escape");
      await polled(page, (list) => !document.querySelector(list).hidden && document.getElementById("kc-found").hidden && !location.hash, list);
      // A reload with a search in the address asks for the page and never says what was searched
      await page.fill("#kc-q", "zanzibarsecret");
      await polled(page, () => location.hash.includes("zanzibarsecret"));
      await page.reload();
      await polled(page, () => !document.getElementById("kc-none").hidden);
      await page.locator(".kc-search").evaluate((f) => f.requestSubmit());
      await page.waitForTimeout(200);
      expect(!asked.some((r) => r.includes("zanzibarsecret")), "what was typed was sent");
      expect(!realErrors(errors).length, "page errors", errors);
    } finally { await context.close(); }
  });
}

check("browser", "search: a result opens at its line, below the bar", async () => {
  if (!hasPage("knowledge")) return console.log("   (no Knowledge Center in this build)");
  const { page, context } = await open(PHONE, "/knowledge/#q=restore+test+backup");
  try {
    await polled(page, ready);
    const line = await page.evaluate(() => document.querySelector("#kc-found .kc-find .kc-pass span:not(.kc-near)").textContent);
    await page.locator("#kc-found .kc-find a").first().click();
    await page.waitForURL((u) => u.pathname !== "/knowledge/");
    await polled(page, (line) => [...document.querySelectorAll("main li, main p, main td")].some((e) => { const r = e.getBoundingClientRect(); return e.textContent.trim() === line && r.top >= 60 && r.bottom <= innerHeight; }), line);
  } finally { await context.close(); }
});

check("browser", "search: nothing overflows a phone at the largest text and controls, in light and dark", async () => {
  for (const mode of ["light", "dark"]) for (const [folder, q] of [["blog", "tax"], ["knowledge", "invoice bank change"]]) {
    if (!hasPage(folder)) continue;
    const init = ([mode]) => { try { localStorage.setItem("neon1.prefs", JSON.stringify({ theme: "sentinel", mode, scale: 150, content: 150 })); } catch { /* no storage: the default size */ } };
    const { page, context } = await open({ ...PHONE, viewport: { width: 320, height: 640 }, init, initArg: [mode] }, `/${folder}/#q=${encodeURIComponent(q)}`);
    try {
      await polled(page, ready);
      const wide = await page.evaluate(() => [...document.querySelectorAll("#kc-found *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => e.className || e.tagName));
      expect(!wide.length, `${folder} ${mode}: results run past the screen`, wide.slice(0, 5));
    } finally { await context.close(); }
  }
});

// Admin draws a recorded visit from the page's own markup with scripts off, so what the visitor saw can't hang on scripts running
check("browser", "search: a recorded page shows the box with scripts off, and the page itself hides it there", async () => {
  if (!hasPage("knowledge")) return console.log("   (no Knowledge Center in this build)");
  const seen = await open({}, "/knowledge/");
  const recorded = await seen.page.content();
  await seen.context.close();
  const { page, context } = await open({ javaScriptEnabled: false }, "/knowledge/");
  try {
    expect(!(await page.locator("#kc-q").isVisible()), "the box shows without its script");
    await page.route("**/knowledge/", (r) => r.fulfill({ status: 200, contentType: "text/html", body: recorded }));
    await page.reload({ waitUntil: "load" });
    expect(await page.locator("#kc-q").isVisible(), "the recorded page has no search box");
  } finally { await context.close(); }
});
