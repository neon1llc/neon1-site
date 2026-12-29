// scripts/print-check.cjs - Prints one page of each kind from every light and dark look, and fails when the paper is dark, text is pale,
// the bar, footer, or a menu is on it, something runs past the sheet, or the screen doesn't get its own look back.
// Usage: node scripts/print-check.cjs <built site folder> [folder for PDFs]   (NODE_PATH must reach playwright; ONLY=<text> narrows it)

const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const dir = process.argv[2], out = process.argv[3];
const only = process.env.ONLY;
const post = fs.readdirSync(path.join(dir, 'blog'), { withFileTypes: true }).find((e) => e.isDirectory())?.name;
const pages = ['/', '/knowledge/', '/knowledge/company/architecture/', '/knowledge/policies/privacy/', '/knowledge/company/about/', '/knowledge/forms/discovery/', '/blog/', `/blog/${post}/`, '/feedback/']
  .filter((p) => !only || p.includes(only));
if (!pages.length) { console.log(`FAIL: no page matches ${only}`); process.exit(1); }
const LOOKS = ['sentinel.light', 'sentinel.dark', 'matrix.light', 'matrix.dark', 'harbor.dark', 'ink.dark'];
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png' };

// What a sheet of this page would get wrong, read in print
function wrong() {
  const found = [], lum = (rgb) => { const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]); };
  const px = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const color = (c) => { px.clearRect(0, 0, 1, 1); px.fillStyle = c; px.fillRect(0, 0, 1, 1); const d = px.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const name = (e) => `${e.tagName.toLowerCase()}.${[...e.classList].slice(0, 2).join('.')}`;
  // The ground under an element: every background from it up to the paper, laid over white
  const ground = (e) => {
    const layers = [];
    for (; e; e = e.parentElement) { const s = getComputedStyle(e), c = color(s.backgroundColor); if (s.backgroundImage.includes('gradient')) return null; layers.push(c); if (c[3] === 1) break; }
    return layers.reverse().reduce((under, c) => under.map((v, i) => c[i] * c[3] + v * (1 - c[3])), [255, 255, 255]);
  };
  if (/dark/.test(getComputedStyle(document.documentElement).colorScheme)) found.push('the margins print black: the page has a dark color scheme');
  for (const e of [document.documentElement, document.body, document.querySelector('main'), document.querySelector('.awake')]) {
    if (e && color(getComputedStyle(e).backgroundColor)[3] > 0 && lum(ground(e) ?? [255, 255, 255]) < 0.95) found.push(`${name(e)} has a tinted ground: ${getComputedStyle(e).backgroundColor}`);
  }
  for (const s of ['.n1-bar', '.menu', 'footer', '.skip', 'dialog', '.n1chat-launch', '.n1chat', 'canvas']) if ([...document.querySelectorAll(s)].some((e) => e.checkVisibility({ visibilityProperty: true }))) found.push(`${s} is on the paper`);
  // Anything fixed to the window prints over the words of every sheet
  for (const e of document.body.querySelectorAll('*')) if (getComputedStyle(e).position === 'fixed' && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.getBoundingClientRect().height) found.push(`${name(e)} floats over the paper`);
  const pale = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const t = walk.currentNode.textContent.trim(), e = walk.currentNode.parentElement;
    if (!t || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.closest('[aria-hidden="true"], svg, .sr, .sr-only, [disabled]')) continue;
    const g = ground(e); if (!g) continue;
    const c = color(getComputedStyle(e).color), ink = c.slice(0, 3).map((v, i) => v * c[3] + g[i] * (1 - c[3]));
    const [hi, lo] = [lum(ink), lum(g)].sort((a, b) => b - a), ratio = (hi + 0.05) / (lo + 0.05);
    if (ratio < 4.5) pale.add(`${name(e)} "${t.slice(0, 24)}" ${ratio.toFixed(1)}:1`);
  }
  if (pale.size) found.push(`pale: ${[...pale].slice(0, 5).join('; ')}${pale.size > 5 ? `; and ${pale.size - 5} more` : ''}`);
  const over = document.documentElement.scrollWidth - innerWidth;
  if (over > 1) found.push(`${over}px wider than the sheet`);
  if (!document.querySelector('main')?.innerText.trim()) found.push('no words');
  // The landing's turning words print as the finished sentence, never as the strip caught mid-turn
  const say = document.querySelector('.pitch .pf-say');
  if (say?.parentElement.checkVisibility()) {
    if (document.querySelector('.pf-strip').checkVisibility()) found.push('the turning words are on the paper');
    if (say.getBoundingClientRect().width < 200) found.push('the sentence of who neon1 works for is not on the paper');
  }
  return found;
}
// The screen's own look, to compare before and after
const look = () => { const r = document.documentElement, b = getComputedStyle(document.body); return [r.dataset.pair, r.dataset.pairMode, r.dataset.effects, b.color, b.backgroundColor].join(' '); };

const server = http.createServer((q, r) => {
  let f = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(0, '127.0.0.1', async () => {
  const base = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch();
  let failed = 0;
  if (out) fs.mkdirSync(out, { recursive: true });
  await Promise.all(LOOKS.map(async (chosen) => {
    // As wide as a Letter sheet inside its margins, with motion on: a color still fading when the sheet is drawn prints pale
    const context = await browser.newContext({ viewport: { width: 720, height: 930 }, reducedMotion: 'no-preference' });
    await context.addCookies([{ name: 'n1_look', value: `${chosen}.100.f`, url: base }]);
    for (const url of pages) {
      const page = await context.newPage(), found = [];
      await page.goto(base + url, { waitUntil: 'load' });
      await page.waitForTimeout(700);
      // The visit-counting notice, as a first visit shows it
      await page.evaluate(() => { let n = document.querySelector('.amplify-banner'); if (!n) { n = document.createElement('section'); n.className = 'amplify-banner'; n.dataset.amplifyUi = ''; n.textContent = 'Visit counting'; document.body.append(n); } n.hidden = false; });
      const before = await page.evaluate(look);
      await page.emulateMedia({ media: 'print' });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      found.push(...await page.evaluate(wrong));
      if (out) await page.pdf({ path: path.join(out, `${url.replaceAll('/', '_')}.${chosen}.pdf`), format: 'Letter', printBackground: true, margin: { top: '0.4in', bottom: '0.4in', left: '0.4in', right: '0.4in' } });
      await page.emulateMedia({ media: 'screen' });
      let after;
      for (let i = 0; i < 30 && (after = await page.evaluate(look)) !== before; i++) await page.waitForTimeout(100);
      if (after !== before) found.push(`the screen kept the paper's look: ${after}, not ${before}`);
      // A print dialog announces itself before the media changes
      const mode = await page.evaluate(() => { dispatchEvent(new Event('beforeprint')); const m = document.documentElement.dataset.pairMode; dispatchEvent(new Event('afterprint')); return m; });
      if (mode !== 'light') found.push(`the page stays ${mode} when a print dialog opens`);
      if (found.length) { failed++; console.log(`${url} ${chosen}\n${found.map((f) => `  ${f}`).join('\n')}`); }
      await page.close();
    }
    await context.close();
  }));
  await browser.close(); server.close();
  console.log(failed ? `FAIL: ${failed} of ${pages.length * LOOKS.length} printed pages` : `PASS: ${pages.length * LOOKS.length} printed pages`);
  process.exit(failed ? 1 : 0);
});
