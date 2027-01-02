// scripts/behavior/folds.cjs - The home page's dropdowns.

"use strict";
const { waitForRenderedPage } = require("../wait-for-page.cjs");
const { check, expect, open } = require("./harness.cjs");

check("browser", "home: close all shuts each products row once", async () => {
  const { page, context } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
  try {
    await page.goto(new URL("#products", page.url()).href);
    await waitForRenderedPage(page);
    const rows = "#products details.n1-fold";
    if (!(await page.locator(rows).first().evaluate((d) => d.open))) await page.locator(`${rows} > summary`).first().click();
    await waitForRenderedPage(page);
    await page.locator("#products .n1-closeall").click();
    // A height that rises while a row is shutting is the close played again
    const heights = await page.evaluate((q) => new Promise((done) => {
      const d = document.querySelector(q), seen = [], t0 = performance.now();
      (function frame() { seen.push(d.getBoundingClientRect().height); if (performance.now() - t0 < 2500) requestAnimationFrame(frame); else done(seen); })();
    }), rows);
    const rose = heights.filter((h, i) => i && h > heights[i - 1] + 3).length;
    expect(!rose && !(await page.locator(rows).first().evaluate((d) => d.open)), "a products row shut more than once, or stayed open", { rose });
  } finally { await context.close(); }
});
