// scripts/a11y-journeys.mjs - The site's long flows by keyboard alone: cookie settings, the contact form, a knowledge
// center form, and the Neo panel. Each control is reached with Tab, checked for a visible focus ring that nothing
// covers, and worked with keys, and what a screen reader would be told is recorded (live regions, the window that
// takes focus, names in the accessibility tree; not a real screen reader). Nothing is sent: the contact, Neo, and
// visit-counting routes are answered here. A built site folder is served on loopback; without one, BASE is used.
// Usage: node scripts/a11y-journeys.mjs .dev-build/site
//   or:  BASE=https://dev.neon1.tech STATE=gate.json node scripts/a11y-journeys.mjs [--only contact --verbose]


import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";


// A folder argument is a built site to serve; a directory answers with its index page
const DIR = process.argv.slice(2).find((a, i, all) => !a.startsWith("--") && all[i - 1] !== "--only");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".pdf": "application/pdf" };
let server;
if (DIR) {
  const root = resolve(DIR);
  server = createServer(async (req, res) => {
    let file = join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
    try {
      if (!file.startsWith(root)) throw new Error("outside");
      if ((await stat(file)).isDirectory()) file = join(file, "index.html");
      const body = await readFile(file);
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
}
const BASE = server ? `http://127.0.0.1:${server.address().port}` : process.env.BASE ?? "https://dev.neon1.tech";
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : ""; };
const only = arg("only").split(",").filter(Boolean);
const verbose = process.argv.includes("--verbose");
const failures = [];


// Everything announced since the last read: text put into a live region
const listen = () => {
  window.__said = [];
  const seen = new WeakMap();
  new MutationObserver(() => {
    for (const el of document.querySelectorAll("[aria-live], [role=status], [role=alert], [role=log]")) {
      const text = el.textContent.trim().replace(/\s+/g, " ").slice(0, 160);
      if (text && seen.get(el) !== text) window.__said.push(text);
      seen.set(el, text);
    }
  }).observe(document, { subtree: true, childList: true, characterData: true });
};

// One person at one keyboard; the demo's data stays in this context across page loads and people
class Keys {
  constructor(page, name) { this.page = page; this.name = name; this.step = ""; }
  async go(path) {
    await this.page.goto(BASE + path);
    await this.page.waitForLoadState("networkidle");
    await this.page.waitForTimeout(400);
    await this.named(path);
  }
  // The accessibility tree a screen reader walks: every control in it has a name
  async named(where) {
    const tree = await this.page.locator("body").ariaSnapshot();
    const bare = tree.split("\n").filter((l) => /^\s*- (button|link|textbox|combobox|checkbox|radio|menuitem|menuitemradio|tab|switch|spinbutton|searchbox|dialog|progressbar)( \[[^\]]*\])*:?\s*$/.test(l));
    if (bare.length) this.fail(`unnamed in the accessibility tree at ${where}: ${[...new Set(bare.map((l) => l.trim()))].join(", ")}`);
  }
  // The accessibility tree a screen reader walks: every control in it has a name
  async named(where) {
    const tree = await this.page.locator("body").ariaSnapshot();
    const bare = tree.split("\n").filter((l) => /^\s*- (button|link|textbox|combobox|checkbox|radio|menuitem|menuitemradio|tab|switch|spinbutton|searchbox|dialog|progressbar)( \[[^\]]*\])*:?\s*$/.test(l));
    if (bare.length) this.fail(`unnamed in the accessibility tree at ${where}: ${[...new Set(bare.map((l) => l.trim()))].join(", ")}`);
  }
  // A first visit's welcome is closed the way anyone would
  async dismiss() {
    if (await this.page.locator("dialog[open], [role=dialog]").filter({ hasText: /welcome|tour/i }).count()) await this.page.keyboard.press("Escape");
  }
  // Tab until the control has focus
  async reach(target, what) {
    this.step = what;
    const el = target.first();
    await el.waitFor({ state: "visible", timeout: 8000 }).catch(() => { throw new Error(`not on the page: ${what}`); });
    const has = () => el.evaluate((n) => n === document.activeElement);
    for (let i = 0; !(await has()); i++) {
      if (i > 250) throw new Error(`not reachable by Tab: ${what}`);
      await this.page.keyboard.press("Tab");
    }
    await this.page.waitForTimeout(60);
    const seen = await el.evaluate((n) => {
      // The ring may be drawn by the control, or by the row or label around it
      let ring = false;
      for (let at = n, i = 0; at && i < 4; at = at.parentElement, i++) {
        const s = getComputedStyle(at);
        if ((s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || (i === 0 && s.boxShadow !== "none")) ring = true;
      }
      const r = (n.closest("label") ?? n).getBoundingClientRect();
      const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 3, r.top + 3], [r.right - 3, r.bottom - 3], [r.right - 3, r.top + 3], [r.left + 3, r.bottom - 3]];
      const clear = pts.some(([x, y]) => { const t = document.elementFromPoint(x, y); return t && (n.contains(t) || t.contains(n) || t.closest("label")?.contains(n)); });
      // A form's pages show focus on the line being written: its wash and underline, plus the caret
      if (n.matches("[contenteditable=true]")) ring = true;
      return { ring, clear };
    });
    if (!seen.ring) this.fail(`no visible focus on ${what}`);
    if (!seen.clear) this.fail(`focus hidden behind something on ${what}`);
    return el;
  }
  button(name, scope = this.page) { return scope.getByRole("button", { name }); }
  async press(target, what, key = "Enter") {
    await this.reach(target, what);
    await this.page.evaluate(() => { window.__said = []; window.__here = true; });
    await this.page.keyboard.press(key);
    await this.page.waitForTimeout(1500);
    // A full page load starts at the top like any page; only a change in place can lose focus
    if (await this.page.evaluate(() => window.__here && document.activeElement === document.body)) this.fail(`focus is lost after ${what}`);
    await this.named(`after ${what}`);
  }
  async type(target, what, text) {
    await this.reach(target, what);
    await this.page.keyboard.press("ControlOrMeta+a");
    await this.page.keyboard.type(text);
  }
  async tick(target, what) {
    await this.reach(target, what);
    if (!(await target.first().isChecked())) await this.page.keyboard.press("Space");
  }
  // What was just announced, or the window that took focus, has to carry these words
  async told(words, what) {
    await this.page.waitForTimeout(300);
    const said = await this.page.evaluate(() => [...window.__said, document.activeElement === document.body ? "" : (document.activeElement?.closest("dialog, [role=dialog], [role=alertdialog]") ?? document.activeElement)?.textContent ?? ""].join(" | "));
    if (verbose) console.log(`    heard after ${what}: ${said.slice(0, 200)}`);
    if (!words.test(said)) this.fail(`nothing announced after ${what} (wanted ${words})`);
  }
  async shows(text, what) {
    await this.page.getByText(text).first().waitFor({ timeout: 8000 }).catch(() => { throw new Error(`did not happen: ${what}`); });
  }
  fail(message) { failures.push(`${this.name}: ${message}`); }
}


const JOURNEYS = {
  // First visit: open Settings from the notice, say No to everything with the arrows, save; then reopen and Escape
  async cookies(k) {
    await k.go("/");
    await k.press(k.page.getByRole("region", { name: "Visit counting" }).getByRole("button", { name: "Settings" }), "Settings in the notice");
    const dialog = k.page.getByRole("dialog", { name: "Privacy settings" });
    await dialog.waitFor();
    for (const group of ["Page views", "Link and search use", "Time on sections", "Scroll depth"]) {
      await k.reach(dialog.getByRole("radiogroup", { name: group }).getByRole("radio", { checked: true }), group);
      await k.page.keyboard.press("ArrowRight");
    }
    await k.press(dialog.getByRole("button", { name: "Save" }), "Save");
    await dialog.waitFor({ state: "hidden" });
    await k.press(k.button("privacy settings"), "privacy settings in the footer");
    await k.page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    if (!(await k.button("privacy settings").evaluate((n) => n === document.activeElement))) k.fail("Escape doesn't return focus to privacy settings");
  },

  // Contact: open the fold, send it empty to hear the errors, fill it, send (answered here)
  async contact(k) {
    await k.page.route("**/1NEON/api/contact", (route) => route.fulfill({ json: { ok: true } }));
    await k.go("/#contact");
    await k.press(k.page.locator("#cfold summary"), "send a message");
    await k.press(k.page.locator("#cform [type=submit]"), "Send, empty");
    await k.told(/Say what's going on/, "sending it empty");
    await k.type(k.page.locator("#cform [name=today]"), "what's going on", "The office printer stopped working on Monday.");
    await k.type(k.page.locator("#cform [name=name]"), "name", "Keyboard Test");
    await k.type(k.page.locator("#cform [name=email]"), "email", "test@neon1.tech");
    await k.press(k.page.locator("#cform [type=submit]"), "Send");
    await k.page.locator("#cdone").waitFor();
    await k.told(/test@neon1\.tech|sent|thank/i, "sending");
  },

  // A knowledge center form: open one from the index, write in it, reach Download PDF
  async forms(k) {
    await k.go("/knowledge/#forms");
    await k.press(k.page.getByRole("link", { name: /^Intake/ }), "the Intake form");
    await k.page.locator(".kc-sheet [contenteditable=true]").first().waitFor();
    await k.type(k.page.locator(".kc-sheet [contenteditable=true]"), "the form's pages", "Keyboard");
    await k.page.keyboard.press("Escape");
    const actions = k.page.locator(".kc-actions");
    await k.reach(actions.getByRole("link", { name: "Download PDF" }), "Download PDF");
    await k.press(actions.getByRole("link", { name: "Example" }), "Example");
    await k.press(k.button("Back to yours"), "Back to yours");
  },

  // Neo: open the panel, ask, hear the answer, close, land back on the launcher
  async neo(k) {
    await k.page.route("**/chat/api/**", (route) => route.request().method() === "POST"
      ? route.fulfill({ status: 200, contentType: "text/event-stream", body: 'data: {"type":"delta","text":"A stand-in answer."}\n\ndata: {"type":"done"}\n\n' })
      : server ? route.fulfill({ json: {} }) : route.continue());
    await k.go("/");
    const launch = k.button("Ask Neo, neon1's assistant");
    await k.press(launch, "Ask Neo");
    await k.type(k.page.locator(".n1chat textarea"), "a question", "What does neon1 do?");
    await k.page.evaluate(() => { window.__said = []; });
    await k.page.keyboard.press("Enter");
    await k.page.waitForTimeout(2500);
    await k.told(/./, "asking");
    await k.page.keyboard.press("Escape");
    await k.page.waitForTimeout(600);
    if (!(await launch.evaluate((n) => n === document.activeElement))) k.fail("closing Neo doesn't return focus to its button");
  },
};


const browser = await chromium.launch();
for (const [name, run] of Object.entries(JOURNEYS)) {
  if (only.length && !only.includes(name)) continue;
  const context = await browser.newContext({ storageState: process.env.STATE || undefined, viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await context.addInitScript(listen);
  const page = await context.newPage();
  page.on("pageerror", (e) => failures.push(`${name}: page error ${e.message}`));
  await page.route("**/amplify/v1/**", (route) => route.fulfill({ json: { sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(), policyVersion: "analytics-preview-1", capabilities: {}, analytics: true, sessionActive: true } }));
  const k = new Keys(page, name);
  const before = failures.length;
  try {
    await run(k);
  } catch (e) {
    failures.push(`${name}: stopped at "${k.step}": ${e.message.split("\n")[0]}`);
    if (verbose) console.log((await page.locator("body").ariaSnapshot().catch(() => "")).slice(0, 2500));
  }
  console.log(`${failures.length === before ? "ok  " : "FAIL"} ${name}`);
  await context.close();
}
await browser.close();
server?.close();
for (const line of failures) console.log(line);
console.log(`\n${failures.length ? "FAIL" : "PASS"}: ${failures.length} findings`);
process.exitCode = failures.length ? 1 : 0;
