// scripts/behavior/section-bar.cjs - The section bar (js/section-bar.js): its reading line fills on a phone, a chosen year or
// group is the one it names and lands with its band's top line under the bar, and the list shuts when focus leaves it
const { check, expect, open } = require("./harness.cjs");

check("browser", "sections bar: on a phone the reading line fills as a post is read", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 750 }, hasTouch: true, isMobile: true });
  try {
    await page.goto(new URL("/blog/autonomous-engineering-for-the-people/", page.url()).href);
    await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight * 0.5, behavior: "instant" }));
    await page.locator(".sec-bar.is-stuck").waitFor();
    await page.waitForTimeout(500);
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
      await page.evaluate(() => scrollTo({ top: 900, behavior: "instant" }));
      await page.locator(".sec-bar.is-stuck").waitFor();
      await page.locator(".sec-bar summary").click();
      const year = await page.evaluate(() => { const a = document.querySelectorAll(".sec-bar a[data-group]")[1]; a.click(); return a.firstChild.textContent.trim(); });
      await page.waitForTimeout(900);
      const at = await page.evaluate((y) => {
        const bar = document.querySelector(".sec-bar summary").getBoundingClientRect(), head = document.querySelector(`#y${y} .kc-group-head`).getBoundingClientRect();
        return { says: document.querySelector(".sec-bar summary span").textContent, gap: Math.round(head.top - bar.bottom), open: document.querySelector(".sec-bar-fold").open };
      }, year);
      expect(new RegExp(`${year}$`).test(at.says), `the bar names a month of ${year}`, at);
      expect(at.gap >= 0 && at.gap <= 12, "the band's top line is just under the bar", at);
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
    await page.waitForTimeout(300);
    expect(!(await page.evaluate(() => document.querySelector(".sec-bar-fold").open)), "the list is shut once focus is past it");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});
