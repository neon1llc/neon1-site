#!/usr/bin/env node
// scripts/drops.cjs - The bar's two dropdowns (discover, cultivate) and what a resting mouse does to every other dropdown.
//  1. A pointer passing over the bar opens nothing; one that rests opens the menu, and the arrow and panel take the same time.
//  2. A pointer on its way to the panel keeps it open; the other trigger switches at once, so one is open at a time; leaving closes it.
//  3. Keys: Enter opens, Down steps in, Escape closes and gives focus back, and Tab past the last row closes.
//  4. A tap is a plain toggle, and a tap elsewhere closes. With less motion hover still opens, at once.
//  5. Every other dropdown: hover only turns the arrow (data-arm), a press opens, and with less motion nothing turns.
//  6. Old addresses of the highlights section still land on it.
// Usage: node scripts/drops.cjs   (make drops; needs Playwright. ENGINES=chromium,webkit)
const path = require("path");
const { serve } = require("./static-server.cjs");
let pw; try { pw = require("playwright"); } catch { console.error("drops: Playwright is not installed"); process.exit(1); }
const ENGINES = (process.env.ENGINES || "chromium").split(",");
(async () => {
  const root = path.resolve(process.env.SITE_DIR || path.join(__dirname, "../src/app/public"));
  const { base, server } = await serve(root);
  const bad = []; let n = 0;
  const expect = (ok, what, got) => { n++; if (!ok) bad.push(`${what}${got === undefined ? "" : `: ${JSON.stringify(got)}`}`); };
  const settled = (p) => p.waitForFunction(() => !document.getAnimations().some((a) => a.playState === "running" && Number.isFinite(a.effect?.getComputedTiming().endTime)));
  for (const name of ENGINES) {
    const b = await pw[name].launch();
    const open = (p) => p.evaluate(() => [...document.querySelectorAll(".links .n1-drop[data-open]")].map((e) => e.id));
    const fresh = async (o = {}) => {
      const c = await b.newContext({ viewport: { width: 1440, height: 800 }, ...o });
      const p = await c.newPage();
      await p.goto(`${base}/#services`); await settled(p);
      await p.evaluate(() => document.querySelectorAll(".amplify-banner").forEach((e) => e.remove()));
      const box = async (s) => { const r = await p.locator(s).boundingBox(); return { ...r, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; };
      return { c, p, box };
    };
    {
      const { c, p, box } = await fresh();
      const d = await box('[aria-controls="drop-discover"]'), cu = await box('[aria-controls="drop-cultivate"]');
      // 1. Passing over, then resting
      await p.mouse.move(d.cx - 200, d.cy); await p.mouse.move(d.cx, d.cy); await p.waitForTimeout(40); await p.mouse.move(d.cx, d.cy + 300); await p.waitForFunction(() => !document.querySelector(".links .n1-drop[data-open]"));
      expect((await open(p)).length === 0, `${name}: a pointer passing over discover opened it`, await open(p));
      await p.mouse.move(d.cx, d.cy); await p.waitForFunction(() => document.querySelector('[aria-controls="drop-discover"]')?.getAttribute("aria-expanded") === "true");
      expect((await open(p)).join() === "drop-discover", `${name}: a resting pointer did not open discover`, await open(p));
      const times = await p.evaluate(() => { const t = (e) => getComputedStyle(e).transitionDuration.split(",")[0].trim(); return [t(document.querySelector('[aria-controls="drop-discover"] .arr')), t(document.getElementById("drop-discover"))]; });
      expect(times[0] === times[1] && parseFloat(times[0]) > 0, `${name}: the arrow and the panel take different times`, times);
      await settled(p);
      const ended = await p.evaluate(() => [getComputedStyle(document.querySelector('[aria-controls="drop-discover"] .arr')).rotate, getComputedStyle(document.getElementById("drop-discover")).opacity, document.querySelector('[aria-controls="drop-discover"]').getAttribute("aria-expanded")]);
      expect(ended.join() === "-90deg,1,true", `${name}: discover's open state is wrong`, ended);
      // 2. To the panel's far corner, across the gap and past cultivate's column
      const panel = await box("#drop-discover");
      await p.mouse.move(panel.x + panel.width - 6, panel.y + panel.height - 6, { steps: 12 }); await p.waitForFunction(() => document.querySelector('[aria-controls="drop-discover"]')?.getAttribute("aria-expanded") === "true");
      expect((await open(p)).join() === "drop-discover", `${name}: discover closed while the pointer went to its panel`, await open(p));
      await p.mouse.move(cu.cx, cu.cy, { steps: 6 }); await p.waitForFunction(() => document.querySelector('[aria-controls="drop-cultivate"]')?.getAttribute("aria-expanded") === "true");
      expect((await open(p)).join() === "drop-cultivate", `${name}: moving to cultivate did not switch at once, one open`, await open(p));
      await p.mouse.move(cu.cx, cu.cy + 420, { steps: 4 }); await p.waitForFunction(() => !document.querySelector(".links .n1-drop[data-open]"));
      expect((await open(p)).length === 0, `${name}: cultivate stayed open after the pointer left`, await open(p));
      // A press on a menu hover just opened keeps it; a later press closes it
      await p.mouse.move(d.cx, d.cy); await p.waitForFunction(() => document.querySelector('[aria-controls="drop-discover"]')?.getAttribute("aria-expanded") === "true"); await p.mouse.down(); await p.mouse.up();
      expect((await open(p)).join() === "drop-discover", `${name}: a press right after hover opened discover closed it`, await open(p));
      await p.mouse.down(); await p.mouse.up();
      expect((await open(p)).length === 0, `${name}: a later press did not close discover`, await open(p));
      await p.mouse.move(d.cx, d.cy + 420);
      // 3. Keys
      await p.locator('[aria-controls="drop-discover"]').focus(); await p.keyboard.press("Enter");
      expect((await open(p)).join() === "drop-discover", `${name}: Enter did not open discover`, await open(p));
      await p.keyboard.press("ArrowDown");
      expect(await p.evaluate(() => document.activeElement.getAttribute("href")) === "/knowledge/company/about/", `${name}: Down did not step into the panel`);
      await p.keyboard.press("Escape");
      expect((await open(p)).length === 0 && await p.evaluate(() => document.activeElement.getAttribute("aria-controls")) === "drop-discover", `${name}: Escape did not close discover and give focus back`);
      await p.keyboard.press("Enter"); for (let i = 0; i < 4; i++) await p.keyboard.press("Tab");
      expect((await open(p)).length === 0, `${name}: Tab past the last row left discover open`, await open(p));
      // 5. Other dropdowns: hover arms, a press opens
      const fold = await p.locator("#products details.n1-fold:not([open]) > summary").first().elementHandle();
      await fold.scrollIntoViewIfNeeded(); await settled(p); await fold.hover(); await p.waitForFunction(() => document.querySelector("#products details.n1-fold summary")?.dataset.arm === "down");
      const armed = await fold.evaluate((s) => [s.dataset.arm, s.parentElement.open, getComputedStyle(s, "::after").transform !== "none"]);
      expect(armed.join() === "down,false,true", `${name}: hover on a fold did not only turn its arrow`, armed);
      await p.mouse.move(5, 400); await p.waitForFunction(() => document.querySelector("#products details.n1-fold summary")?.dataset.arm === undefined);
      expect(await fold.evaluate((s) => s.dataset.arm === undefined), `${name}: a fold stayed armed after the pointer left`);
      await fold.click(); await p.waitForFunction(() => document.querySelector("#products details.n1-fold")?.open);
      expect(await fold.evaluate((s) => s.parentElement.open && s.dataset.arm === undefined), `${name}: a press did not open the fold`);
      // 6. Old addresses
      for (const old of ["#articles", "#writing"]) {
        await p.goto(`${base}/${old}`); await p.waitForFunction(() => location.hash === "#highlights", null, { timeout: 3000 }).catch(() => {});
        expect(await p.evaluate(() => location.hash) === "#highlights" && await p.locator("#highlights").count() === 1, `${name}: ${old} no longer lands on highlights`);
      }
      await c.close();
    }
    {
      // 4. Touch: a tap toggles, a tap elsewhere closes
      const { c, p } = await fresh({ hasTouch: true });
      await p.tap('[aria-controls="drop-cultivate"]');
      expect((await open(p)).join() === "drop-cultivate", `${name}: a tap did not open cultivate`, await open(p));
      await p.tap('[aria-controls="drop-cultivate"]');
      expect((await open(p)).length === 0, `${name}: a second tap did not close cultivate`, await open(p));
      await p.tap('[aria-controls="drop-discover"]'); await p.touchscreen.tap(8, 700);
      expect((await open(p)).length === 0, `${name}: a tap elsewhere left discover open`, await open(p));
      await c.close();
    }
    {
      // Less motion: hover opens at once, and no other arrow turns on hover
      const { c, p, box } = await fresh({ reducedMotion: "reduce" });
      const d = await box('[aria-controls="drop-discover"]');
      await p.mouse.move(d.cx, d.cy); await p.waitForFunction(() => document.querySelector('[aria-controls="drop-discover"]')?.getAttribute("aria-expanded") === "true");
      const now = await p.evaluate(() => [getComputedStyle(document.getElementById("drop-discover")).opacity, getComputedStyle(document.querySelector('[aria-controls="drop-discover"] .arr')).rotate]);
      expect(now.join() === "1,-90deg", `${name}: with less motion hover did not open discover at once`, now);
      const fold = await p.locator("#products details.n1-fold:not([open]) > summary").first().elementHandle();
      await fold.scrollIntoViewIfNeeded(); await fold.hover(); await p.waitForFunction(() => document.querySelector("#products details.n1-fold summary")?.dataset.arm === "down");
      expect(await fold.evaluate((s) => s.dataset.arm === undefined), `${name}: with less motion a fold's arrow turned on hover`);
      await c.close();
    }
    await b.close();
  }
  server.close();
  if (bad.length) { console.error(bad.map((x) => `drops: ${x}`).join("\n")); console.error(`drops: ${bad.length} of ${n} checks failed`); process.exit(1); }
  console.log(`drops: ${n} checks pass (${ENGINES.join(", ")})`);
})();
