// scripts/site-frame.cjs - Checks <n1-frame> (shared/site-frame.js) against the home page in a real browser: in every theme, light and dark, on a desktop
// and a phone, its bar and footer have the same parts in the same places with the same colors and type, and the landing's own background is behind it.
// Also: nothing saved means Sentinel light, whatever the device prefers, and the switch and the menu work.
// Usage: node scripts/site-frame.cjs [site folder]
const { chromium } = require("playwright");
const { createServer } = require("node:http");
const { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const { tmpdir } = require("node:os");
const { join, extname, normalize } = require("node:path");

// A built copy: the desktop size is applied when the site is built (scripts/bundle.mjs)
const SITE = mkdtempSync(join(tmpdir(), "site-frame-"));
process.on("exit", () => rmSync(SITE, { recursive: true, force: true }));
cpSync(process.argv[2] || "src/app/public", SITE, { recursive: true });
execFileSync(process.execPath, [join(__dirname, "bundle.mjs"), SITE], { stdio: "ignore" });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png", ".json": "application/json" };
// A product's page, with a base text size of its own, which must not reach the frame
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>frame</title>
<link rel="stylesheet" href="/shared/neon1.css"><link rel="stylesheet" href="/shared/pairs.css"><script type="module" src="/shared/site-frame.js"></script>
<style>html { font-size: 113% !important; } body { margin: 0; background: var(--page); } main { margin: auto; padding: 2rem; }</style></head>
<body><n1-frame product="bright" landing><main><div data-landing-center>Sign in</div></main></n1-frame></body></html>`;

const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (path === "/frame-check.html") return res.writeHead(200, { "content-type": "text/html" }).end(PAGE);
  let file = join(SITE, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(readFileSync(file));
});

// Each visible part of the bar and the footer: what it is, where it stands (the footer from its own top), and how it is drawn
const read = () => {
  const root = document.querySelector("n1-frame")?.shadowRoot ?? document, out = {};
  for (const [name, box] of [["bar", root.querySelector(".n1-bar")], ["footer", root.querySelector("footer")]]) {
    const from = box.getBoundingClientRect();
    out[name] = [box, ...box.querySelectorAll("a, button, h2, h3, p, span, svg, nav, ul")].filter((el) => el.checkVisibility() && el.getClientRects().length).map((el) => {
      const r = el.getBoundingClientRect(), c = getComputedStyle(el), text = el.children.length ? "" : el.textContent.trim();
      return [el.tagName.toLowerCase(), text, Math.round(r.x), Math.round(r.y - from.y), Math.round(r.width), Math.round(r.height), c.color, c.backgroundColor, c.fontFamily.split(",")[0], c.fontSize, c.fontWeight, c.borderTopColor].join(" | ");
    });
  }
  return out;
};

(async () => {
  await new Promise((up) => server.listen(0, "127.0.0.1", up));
  const base = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch(), faults = [];
  const visit = async (path, { look, phone, wide, dark = false }) => {
    const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: wide ? 2200 : 1440, height: 900 }, isMobile: phone, hasTouch: phone, colorScheme: dark ? "dark" : "light", reducedMotion: "reduce" });
    if (look) await context.addCookies([{ name: "n1_look", value: look, url: base }]);
    const page = await context.newPage();
    page.on("pageerror", (e) => faults.push(`${path} ${look}: ${e.message}`));
    await page.goto(base + path);
    await page.waitForFunction(() => document.fonts.status === "loaded" && (document.querySelector("n1-frame")?.shadowRoot ?? document).querySelector("footer"));
    await page.waitForTimeout(700);
    return page;
  };
  const ground = (page) => page.evaluate(() => {
    const root = document.querySelector("n1-frame").shadowRoot, shown = (s) => root.querySelector(s)?.checkVisibility() ?? false;
    return { rain: shown("#rain"), water: shown(".water .hero-sea"), dark: root.querySelector(".theme-sw").getAttribute("aria-checked") === "true" };
  });
  const jobs = [];
  for (const theme of ["sentinel", "matrix", "harbor", "ember", "dusk", "ink"]) for (const mode of ["light", "dark"]) for (const size of ["desktop", "phone", ...(theme === "sentinel" && mode === "light" ? ["wide desktop"] : [])]) jobs.push(async () => {
    const phone = size === "phone", wide = size === "wide desktop", at = `${theme} ${mode} ${size}`, look = `${theme}.${mode}.100.f`;
    const home = await visit("/", { look, phone, wide }), frame = await visit("/frame-check.html", { look, phone, wide });
    const [a, b] = [await home.evaluate(read), await frame.evaluate(read)];
    for (const part of ["bar", "footer"]) {
      const wrong = a[part].map((line, i) => (line === b[part][i] ? "" : `    home:  ${line}\n    frame: ${b[part][i]}`)).filter(Boolean);
      if (a[part].length !== b[part].length || wrong.length) faults.push(`${at}: the ${part} differs in ${wrong.length} of ${a[part].length} parts (the frame has ${b[part].length})\n${wrong.slice(0, 3).join("\n")}`);
    }
    const g = await ground(frame);
    if (g.rain !== (theme === "matrix") || g.water === (theme === "matrix")) faults.push(`${at}: the wrong background, ${JSON.stringify(g)}`);
    await home.context().close(); await frame.context().close();
  });
  jobs.push(async () => {
    const page = await visit("/frame-check.html", { dark: true });
    const pair = () => page.evaluate(() => `${document.documentElement.dataset.pair} ${document.documentElement.dataset.pairMode}`);
    if (await pair() !== "sentinel light") faults.push(`nothing saved shows ${await pair()}, not sentinel light`);
    await page.locator("n1-frame .theme-sw").click();
    if (await pair() !== "sentinel dark" || !(await ground(page)).dark) faults.push(`the switch left ${await pair()}`);
    await page.context().close();
  });
  jobs.push(async () => {
    const page = await visit("/frame-check.html", { phone: true });
    await page.locator("n1-frame .n1-bar button[aria-controls=menu]").click();
    if (!(await page.locator("n1-frame #menu").isVisible())) faults.push("the phone menu doesn't open");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    if (await page.locator("n1-frame #menu").isVisible()) faults.push("Escape doesn't close the phone menu");
    await page.context().close();
  });
  const count = jobs.length;
  await Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) await jobs.shift()(); }));
  await browser.close(); server.close();
  if (faults.length) { console.error(faults.join("\n")); process.exit(1); }
  console.log(`site-frame: ${count} checks passed; the bar, footer, and background match the home page in every theme`);
})();
