// Screenshots every screen at desktop and phone, dark and light, after animations settle.
// Run: node _src/shoot.mjs [screen-filter]   (needs Playwright; uses the global install)
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(join(execSync('npm root -g').toString().trim(), 'noop.js'));
const { chromium } = require('playwright');
const BOARD = join(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(BOARD, 'shots');
mkdirSync(SHOTS, { recursive: true });

const screens = ['home', 'workflow-automation', '1neon-project', 'admin', 'kc-security-readiness'];
const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } };
const filter = process.argv[2];
const extra = process.argv.includes('--menu');

const browser = await chromium.launch();
const errors = [];
for (const s of screens.filter(s => !filter || filter === 'all' || s.includes(filter))) {
  for (const [sz, vp] of Object.entries(sizes)) {
    for (const theme of ['dark', 'light']) {
      const { width, height, ...rest } = vp;
      const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: theme, ...rest });
      const page = await ctx.newPage();
      page.on('console', m => m.type() === 'error' && errors.push(`${s} ${sz} ${theme}: ${m.text()}`));
      page.on('pageerror', e => errors.push(`${s} ${sz} ${theme}: ${e.message}`));
      const url = pathToFileURL(join(BOARD, `${s}.html`)).href + `?theme=${theme}&still`;
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 0) errors.push(`${s} ${sz} ${theme}: horizontal overflow ${over}px`);
      const small = await page.evaluate(() => [...document.querySelectorAll('a,button,input,select')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && r.height < 40 && !e.closest('.prose p,.prose li,dd,p,small,.crumbs span') && getComputedStyle(e).display !== 'inline'; }).map(e => (e.textContent || e.id).trim().slice(0, 24)));
      if (small.length) errors.push(`${s} ${sz} ${theme}: small targets ${small.join(' | ')}`);
      await page.screenshot({ path: join(SHOTS, `${s}-${sz}-${theme}.png`) });
      await page.screenshot({ path: join(SHOTS, `${s}-${sz}-${theme}-full.png`), fullPage: true });
      if (extra && s === 'home') {
        await page.click('[data-menu-open]');
        await page.waitForTimeout(1400);
        await page.screenshot({ path: join(SHOTS, `menu-${sz}-${theme}.png`) });
      }
      await ctx.close();
    }
  }
}
await browser.close();
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
