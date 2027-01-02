// scripts/wait-for-page.cjs - Waits for visible document state to stop changing.
"use strict";

async function waitForRenderedPage(page) {
  await page.waitForFunction(async () => {
    await document.fonts.ready;
    let previous = "", steady = 0;
    while (steady < 3) {
      await new Promise(requestAnimationFrame);
      const active = document.getAnimations().some((animation) => {
        const timing = animation.effect?.getComputedTiming();
        return animation.playState === "running" && timing?.iterations !== Infinity;
      });
      const root = document.documentElement, body = document.body;
      const current = [scrollX, scrollY, root.scrollWidth, root.scrollHeight, body?.scrollWidth, body?.scrollHeight,
        ...[root, body].flatMap((element) => {
          const rect = element?.getBoundingClientRect();
          return rect ? [rect.x, rect.y, rect.width, rect.height] : [];
        })].join(":");
      steady = !active && current === previous ? steady + 1 : 0;
      previous = current;
    }
    return true;
  });
}

module.exports = { waitForRenderedPage };
