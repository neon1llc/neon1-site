// board-4/src/shoot.mjs - Screenshots every screen at desktop and phone in all four looks, after motion settles.
// Usage: node src/shoot.mjs [page-name ...]

import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execSync } from "node:child_process";

// Playwright comes from the global install, so the board needs no package.json
const require = createRequire(join(execSync("npm root -g").toString().trim(), "/"));
const { chromium } = require("playwright");

const board = join(dirname(fileURLToPath(import.meta.url)), "..");
const PAGES = ["home", "service-workflow-automation", "1neon-project", "admin-overview", "kc-security-readiness"];
const LOOKS = [["sentinel", "light"], ["sentinel", "dark"], ["matrix", "light"], ["matrix", "dark"]];
const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const only = process.argv.slice(2);


// One context per size, so the phone gets touch and a coarse pointer
const browser = await chromium.launch();
for (const [size, viewport] of Object.entries(SIZES)) {
  const phone = size === "phone";
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 3 : 1, hasTouch: phone, isMobile: phone });
  for (const name of PAGES.filter((p) => !only.length || only.includes(p))) {
    for (const [style, mode] of LOOKS) {
      const page = await ctx.newPage();
      const url = pathToFileURL(join(board, `${name}.html`)).href + `?style=${style}&mode=${mode}&rabbit=now`;
      await page.goto(url, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(2600);
      // Settle every appear-on-scroll block so the full-page shot shows the content
      await page.evaluate(() => document.querySelectorAll(".reveal").forEach((el) => el.classList.add("in")));
      await page.waitForTimeout(700);
      const base = join(board, "shots", `${name}-${size}-${style}-${mode}`);
      await page.screenshot({ path: `${base}.png` });
      if (style === "sentinel") await page.screenshot({ path: `${base}-full.png`, fullPage: true });
      await page.close();
    }
  }
  // Extras: the menu settled open, and the proof mechanic mid-play
  if (!only.length) {
    for (const [style, mode] of LOOKS) {
      const page = await ctx.newPage();
      await page.goto(pathToFileURL(join(board, "home.html")).href + `?style=${style}&mode=${mode}&menu=open`);
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(1500);
      await page.screenshot({ path: join(board, "shots", `menu-${size}-${style}-${mode}.png`) });
      await page.close();
    }
    const page = await ctx.newPage();
    await page.goto(pathToFileURL(join(board, "service-workflow-automation.html")).href + "#proof");
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(8200);
    await page.screenshot({ path: join(board, "shots", `proof-${size}-sentinel-light.png`) });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log("shots done");
