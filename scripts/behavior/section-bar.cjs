// scripts/behavior/section-bar.cjs - The section bar (js/section-bar.js): its reading line fills on a phone, a chosen year or
// group is the one it names and lands with its band's top line under the bar, and the list shuts when focus leaves it
const { check, expect, open, polled, settled } = require("./harness.cjs");

check("browser", "sections bar: on a phone the reading line fills as a post is read", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 750 }, hasTouch: true, isMobile: true });
  try {
    await page.goto(new URL("/blog/autonomous-engineering-for-the-people/", page.url()).href);
    await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight * 0.5, behavior: "instant" }));
    await page.locator(".sec-bar.is-stuck").waitFor();
    await settled(page);
    const line = await page.evaluate(() => [...document.querySelectorAll(".sec-line i")].map((i) => ({ wide: i.getBoundingClientRect().width, tall: i.getBoundingClientRect().height, p: Number(i.style.getPropertyValue("--p")) })));
    expect(line.length > 2 && line[0].p === 1 && line[0].wide > 4 && line[0].tall > 0, "the first part is drawn full", line);
    expect(line.at(-1).p === 0 && line.at(-1).wide === 0, "the last part is still empty", line);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

for (const [label, options] of [["wide", { viewport: { width: 1440, height: 900 } }], ["phone", { viewport: { width: 390, height: 750 }, hasTouch: true, isMobile: true }]]) {
  check("browser", `sections bar: a year chosen on the blog is the one the bar names, and its band's top line lands under the bar (${label})`, async () => {
    const { page, context, errors } = await open(options);
    try {
      await page.goto(new URL("/blog/", page.url()).href);
      // From the end of the page, so the jump moves it whichever year is last
      await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
      await page.locator(".sec-bar.is-stuck").waitFor();
      await page.locator(".sec-bar summary").click();
      const year = await page.evaluate(() => { const a = [...document.querySelectorAll(".sec-bar a[data-group]")].at(-1); a.click(); return a.firstChild.textContent.trim(); });
      await polled(page, (y) => !document.querySelector(".sec-bar-fold")?.open && document.querySelector(".sec-bar summary span")?.textContent.includes(y), year);
      const at = await page.evaluate((y) => {
        const bar = document.querySelector(".sec-bar summary").getBoundingClientRect(), head = document.querySelector(`#y${y} .kc-group-head`).getBoundingClientRect();
        const end = scrollY >= document.documentElement.scrollHeight - innerHeight - 1;
        return { says: document.querySelector(".sec-bar summary span").textContent, gap: Math.round(head.top - bar.bottom), end, open: document.querySelector(".sec-bar-fold").open };
      }, year);
      expect(new RegExp(`${year}$`).test(at.says), `the bar names a month of ${year}`, at);
      // A short last year can't come all the way up: the page's end is as far as it goes
      expect(at.gap >= 0 && (at.gap <= 12 || at.end), "the band's top line is just under the bar, or the page is at its end", at);
      expect(!at.open, "the list has closed", at);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

check("browser", "sections bar: Tab past the last row shuts the list", async () => {
  const { page, context, errors } = await open({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(new URL("/knowledge/guides/backups-you-can-trust/", page.url()).href);
    await page.locator(".sec-bar summary").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("End");
    await page.keyboard.press("Tab");
    await polled(page, () => !document.querySelector(".sec-bar-fold")?.open);
    expect(!(await page.evaluate(() => document.querySelector(".sec-bar-fold").open)), "the list is shut once focus is past it");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// While a phone scrolls, with its processor four times slower, the held bar stays against the site's bar in every frame, keeps
// its height, and nothing on the page shifts. The bar's ancestors clip nothing: iPhone Safari redraws a held bar inside a
// clipped box late, which no Chromium frame shows, so the cause is checked by name too
for (const path of ["/knowledge/", "/blog/", "/knowledge/guides/backups-you-can-trust/"]) {
  check("browser", `sections bar: held, it stays on the site's bar through a slow phone's scroll down and up (${path})`, async () => {
    const { page, context, errors } = await open({ viewport: { width: 390, height: 750 }, hasTouch: true, isMobile: true });
    try {
      await page.goto(new URL(path, page.url()).href);
      await settled(page);
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      const from = await page.evaluate(() => {
        const S = (window.__bar = { gaps: [], tall: new Set(), shifts: 0, slow: 0, frames: 0, room: 0 }), nav = document.querySelector(".sec-bar"), bar = document.querySelector(".n1-bar");
        const start = nav.getBoundingClientRect().top + scrollY + 200;
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) S.shifts += e.value; }).observe({ type: "layout-shift" });
        // How far the page scrolls with the bar held: a build with few posts has a blog too short to hold it for long
        S.room = document.documentElement.scrollHeight - innerHeight - start;
        let last = performance.now();
        const tick = (t) => {
          if (scrollY > start && nav.parentElement.getBoundingClientRect().bottom > nav.getBoundingClientRect().bottom + 100) { S.frames += 1; if (t - last > 120) S.slow += 1; S.gaps.push(nav.getBoundingClientRect().top - bar.getBoundingClientRect().bottom); S.tall.add(Math.round(nav.getBoundingClientRect().height)); }
          last = t;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        return start;
      });
      await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), from + 50);
      for (const dir of [1, -1]) for (let i = 0; i < 14; i += 1) { await page.mouse.wheel(0, dir * 180); await page.waitForTimeout(60); }
      await settled(page);
      const got = await page.evaluate(() => {
        const S = window.__bar, clipped = [];
        for (let e = document.querySelector(".sec-bar").parentElement; e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e); if (c.overflowX !== "visible" || c.overflowY !== "visible") clipped.push(e.id || e.className || e.tagName); }
        return { frames: S.frames, room: Math.round(S.room), off: S.gaps.filter((g) => Math.abs(g) > 0.5).length, worst: Math.max(0, ...S.gaps.map(Math.abs)), tall: [...S.tall], shifts: S.shifts, slow: S.slow, clipped };
      });
      expect(got.frames > 20 || got.room < 1500, "frames were measured while the bar was held", got);
      expect(got.off === 0, "the bar is against the site's bar in every frame", got);
      expect(got.tall.length === 1, "the bar keeps one height", got);
      expect(got.shifts < 0.01, "nothing on the page shifts", got);
      expect(got.slow <= 1, "no more than one frame takes over 120ms", got);
      expect(!got.clipped.length, "nothing that holds the bar clips or scrolls", got);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}
