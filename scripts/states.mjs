#!/usr/bin/env node

// scripts/states.mjs - Every control on each kind of page, and in what a press opens, in every state and theme, then axe-core on the same pages.
// The measuring is shared and runs from the pinned @neon1llc/tokens (`make states` installs it in tokens/); this opens the pages for it.
// axe-core reads what the walk can't: names, roles, and how parts belong together (WCAG 2.2 A and AA).
// Usage: node scripts/states.mjs [site folder, default src/app/public] [--since <commit>] [--only <regex>] [--screens desktop,phone]
//   [--looks "ink light"] [--map <file>] [--part states|motion|sizes|axe] [--depth <presses>]. A folder with no Knowledge Center or blog is checked without them.


import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { serve } from "./static-server.cjs";
import { changeTrace } from "../tokens/node_modules/@neon1llc/tokens/src/tools/change-trace.mjs";
import { LOOKS } from "../tokens/node_modules/@neon1llc/tokens/src/tools/state-check.mjs";
import { motionWalk } from "../tokens/node_modules/@neon1llc/tokens/src/tools/motion-walk.mjs";
import { sizeWalk } from "../tokens/node_modules/@neon1llc/tokens/src/tools/size-walk.mjs";
import { stateWalk } from "../tokens/node_modules/@neon1llc/tokens/src/tools/state-walk.mjs";


const require = createRequire(import.meta.url), { chromium } = require("playwright");
const { values: args, positionals } = parseArgs({ allowPositionals: true, options: { only: { type: "string" }, depth: { type: "string", default: "1" }, screens: { type: "string", default: "desktop,phone" }, looks: { type: "string" }, lanes: { type: "string", default: "6" }, map: { type: "string" }, since: { type: "string" }, report: { type: "string" }, part: { type: "string" } } });
const root = resolve(positionals[0] ?? new URL("../src/app/public", import.meta.url).pathname);

// One page of each kind: they share their shell, so another of the same kind draws the same controls. A form and a template are pages to write on. A #q= address shows a search's results
const PAGES = ["/", "/knowledge/", "/knowledge/guides/", "/knowledge/guides/first-hour/", "/knowledge/company/about/", "/knowledge/company/whats-new/", "/knowledge/engagement/pricing/", "/knowledge/guides/cloud-bills/", "/knowledge/company/architecture/", "/knowledge/case-studies/neon1-runs-itself/", "/knowledge/guides/backups-you-can-trust/", "/knowledge/engagement/service-agreement/", "/knowledge/engagement/capabilities/", "/blog/ai-for-homework/", "/knowledge/faq/working-with-neon1/", "/knowledge/case-studies/", "/knowledge/forms/", "/knowledge/forms/intake/", "/knowledge/templates/", "/knowledge/templates/proposal/", "/blog/", "/blog/timeline/", "/blog/why-neon1/", "/blog/autonomous-engineering-for-the-people/", "/knowledge/#q=backup+zebra", "/knowledge/#q=xylophone", "/blog/#q=tax+documents", "/blog/timeline/#q=tax+documents", "/report-bug/", "/feedback/"]
  .filter((page) => existsSync(join(root, page.split("#")[0], "index.html")) && (!args.only || new RegExp(args.only).test(page)));
const WINDOWS = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true }, narrow: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true } };

const { base, server } = await serve(root), browser = await chromium.launch();

const show = async (window, path, look = LOOKS[0], cookie = `${look.pair}.${look.mode}.100.f`, paused = false, moving = false, from = browser) => {
  const context = await from.newContext({ ...WINDOWS[window], reducedMotion: moving ? "no-preference" : "reduce", colorScheme: look.mode, locale: "en-US" });
  // Nothing leaves this machine
  await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  // 1NEON's pause, answered as the portal answers it, so the notice and the room it takes are drawn
  if (paused) await context.route("**/1NEON/api/status", (route) => route.fulfill({ json: { pause: { at: new Date().toISOString(), note: "1NEON is read only for now." } } }));
  await context.addCookies([{ name: "n1_look", value: cookie, url: base }]);
  const page = await context.newPage(); await page.goto(base + path); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(600);
  return page;
};
// The home page with Neo open on an answer whose outside link is followed by a comma, answered here as neon1-chat answers
const answered = async (window) => {
  const page = await show(window, "/");
  await page.route("**/chat/api/chat", (route) => route.fulfill({ json: { reply: "Start with the [AWS Backup guide](https://docs.aws.amazon.com/aws-backup/), then ask again." } }));
  await page.click(".n1chat-launch"); await page.fill(".n1chat-input", "Where are backups explained?"); await page.click(".n1chat-send");
  await page.locator(".n1chat-end").waitFor();
  return page;
};
// A change of theme or mode, on the landing's first screen, further down it, and on an inner page, from the bar and from Preferences. The walk presses each
// kind of button once, wherever it meets it first, so a place where the same button does something else is looked at here. Returns how many went wrong
const themesFade = async (kinds) => {
  const look = (name) => LOOKS.find((l) => l.name === name), wrong = [], moves = [["ember dark", null], ["sentinel light", null], ["sentinel light", { theme: "ember" }], ["matrix dark", { theme: "ember" }]];
  const jobs = kinds.flatMap((window) => [["/", 0], ["/", 1], ["/knowledge/", 0]].flatMap(([path, down]) => moves.flatMap(([from, set]) => [true, false].map((moving) => ({ window, path, down, from, set, moving })))));
  let seen = 0;
  const one = async ({ window, path, down, from, set, moving }) => {
    if (args.only && !new RegExp(args.only).test(path)) return;
    const page = await show(window, path, look(from), undefined, false, moving);
    if (down) { await page.evaluate(() => scrollTo({ top: 2 * innerHeight, behavior: "instant" })); await page.waitForTimeout(500); }
    const ground = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page")), was = await ground();
    await page.evaluate(() => { self.n1Faded = 0; const tick = () => { if (document.getAnimations().some((a) => a.effect?.pseudoElement?.startsWith("::view-transition"))) self.n1Faded++; requestAnimationFrame(tick); }; tick(); });
    if (set) await page.evaluate(async (patch) => { (await import("/shared/ui/prefs.js")).createPrefs({ product: "site" }).set(patch); }, set);
    else await page.evaluate(() => document.querySelector(".theme-sw").click());
    await page.waitForTimeout(900);
    const frames = await page.evaluate(() => self.n1Faded), where = `${window} ${path}${down ? " scrolled down" : ""}, ${from} ${set ? `to ${set.theme} in Preferences` : "with the bar's switch"}`;
    if ((await ground()) === was) wrong.push(`${where}: nothing changed`);
    else if (moving ? frames < 2 : frames > 0) wrong.push(`${where}: ${moving ? "blinks with motion on" : "still moves with it reduced"}`);
    seen++; await page.context().close();
  };
  await Promise.all(Array.from({ length: +args.lanes || 4 }, async () => { for (let job; (job = jobs.shift());) await one(job); }));
  for (const w of wrong) console.log(w);
  console.log(`themes: ${wrong.length ? `${wrong.length} wrong` : "ok"} (${seen} changes of theme or mode)`);
  return wrong.length;
};
const windows = args.screens.split(",");
let bad = 0;

const part = (name) => !args.part || args.part === name;
if (part("states")) {
  const looks = args.looks ? LOOKS.filter((l) => args.looks.split(",").includes(l.name)) : LOOKS;
  const screens = windows.flatMap((window) => [...PAGES.map((path) => ({ name: `${window} ${path}`, touch: window === "phone", open: () => show(window, path) })),
    { name: `${window} / while 1NEON is paused`, touch: window === "phone", open: () => show(window, "/", undefined, undefined, true) },
    { name: `${window} / with Neo's answer`, touch: window === "phone", open: () => answered(window) }]);
  const trace = args.since ? changeTrace({ base: args.since, styles: ["src/app/public"], source: ["src/app/public"] }) : null;
  const exceptions = [
    { rule: "never seen", at: ".glitch", why: "a shared rule no page here draws: the 404 heading of admin's sign-in gate and the shared style catalog use it" },
    { rule: "never seen", at: "header.top > .load-line", why: "the shared line's rule for a portal's top bar (shared/pairs.css): this site's bar is .n1-bar, which the walk draws" },
    { rule: "does nothing", at: "dialog.n1-settings", why: "manage cookies opens the consent window, whose script comes from another host, and this run stays on the machine" },
    { rule: "hard to read", at: "ProseMirror.kc-editing > p > a", why: "a phone shows a whole printed page at once, so its dark green on white is too small for a picture to measure; a press brings the page to print size" },
    { rule: "hard to read", at: "ProseMirror.kc-editing > p.colophon > a", why: "the same, in the line at a page's foot" },
    { rule: "never seen", at: ".kc-draft-coming .kc-sheet", why: "worn for at most a second while a saved draft is on its way, before the editor this walk waits for; scripts/whole-load.cjs holds it" },
    { rule: "never seen", at: ".kc-sheet span.f-line", why: "drawn only until the editor arrives (css/fill.css), and this walk waits for it; scripts/whole-load.cjs holds the first paint" },
    { rule: "never seen", at: ".kc-sheet span.blank", why: "drawn only until the editor arrives (css/fill.css), and this walk waits for it; scripts/whole-load.cjs holds the first paint" },
    { rule: "never seen", at: ".kc-sheet li.task span.blank", why: "drawn only until the editor arrives (css/fill.css), and this walk waits for it; scripts/whole-load.cjs holds the first paint" },
    { rule: "never seen", at: ".kc-sheet .callout span.blank", why: "drawn only until the editor arrives (css/fill.css), and this walk waits for it; scripts/whole-load.cjs holds the first paint" },
    { rule: "never seen", at: ".kc-sheet .f-filled > span", why: "drawn only until the editor arrives (css/fill.css), and this walk waits for it; scripts/whole-load.cjs holds the first paint" },
    { rule: "never seen", at: ".kc-sheet .titles .filled .kc-head-field", why: "a wash on a blank or a title that no page this walk opens has (care plan, decision review, a filled-in date)" },
    { rule: "never seen", at: ".kc-sheet li.task textarea.blank", why: "a wash on a blank or a title that no page this walk opens has (care plan, decision review, a filled-in date)" },
    { rule: "never seen", at: ".kc-sheet .callout textarea.blank", why: "a wash on a blank or a title that no page this walk opens has (care plan, decision review, a filled-in date)" },
    { rule: "never seen", at: ".kc-sheet .callout p.line", why: "a wash on a blank or a title that no page this walk opens has (care plan, decision review, a filled-in date)" },
    { rule: "zooms an iPhone", at: "textarea.blank.f-inline", why: "js/fill.js makes a blank 16px as it is pressed, held at its printed size (pin)" },
  ];
  const walked = await stateWalk(screens, { looks, trace, exceptions, report: args.report, hands: +args.lanes, skip: ".skip" });
  if (args.map) writeFileSync(args.map, JSON.stringify(walked.map));
  bad += walked.bad;
}

// With motion on every change of state eases, and with it reduced every one happens at once (docs/DESIGN.md, "Motion")
if (part("motion")) {
  const screens = windows.flatMap((window) => PAGES.map((path) => ({ name: `${window} ${path}`, touch: window === "phone", open: (reduced) => show(window, path, undefined, undefined, false, !reduced), film: (own, look, reduced) => show(window, path, look, undefined, false, !reduced, own) })));
  bad += (await motionWalk(screens, { depth: +args.depth, hands: +args.lanes, skip: ".skip", whole: !args.only && windows.length > 1, chromium, film: { exceptions: [{ at: "i.n1-caret", why: "the caret stands where the keyboard is: it comes and goes with the field, as the browser's own does" }] } })).bad;
  bad += await themesFade(windows);
}

// Controls and Content at 50% and 150%, on the narrowest phone and a computer, top to end
if (part("sizes")) {
  const screens = ["narrow", "desktop"].flatMap((window) => PAGES.map((path) => ({ name: `${window} ${path}`, open: (cookie) => show(window, path, LOOKS[0], cookie) })));
  bad += (await sizeWalk(screens, { lanes: +args.lanes, skip: ".skip" })).bad;
}

if (part("axe")) {
  const axe = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"), found = new Map();
  // Two looks: the lightest and the darkest. Contrast in every theme is the walk's
  const jobs = windows.flatMap((window) => PAGES.flatMap((path) => LOOKS.filter((l) => ["sentinel light", "matrix dark"].includes(l.name)).map((look) => [window, path, look]))), all = jobs.length;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job; (job = jobs.shift()); ) {
      const [window, path, look] = job, page = await show(window, path, look);
      await page.evaluate(axe);
      const { violations } = await page.evaluate(() => self.axe.run(document, { resultTypes: ["violations"], runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] }));
      for (const v of violations) for (const n of v.nodes) { const key = `${v.id} ${n.target.join(" ")}`; if (!found.has(key)) found.set(key, { id: v.id, impact: v.impact, help: v.help, at: n.target.join(" "), html: n.html.slice(0, 140), where: `${window} ${path}, ${look.name}`, n: 0 }); found.get(key).n++; }
      await page.context().close();
    }
  }));
  for (const f of found.values()) console.log(`axe ${f.id} (${f.impact}): ${f.help}\n    ${f.at}\n    ${f.html}\n    ${f.where}${f.n > 1 ? `, and ${f.n - 1} more` : ""}`);
  console.log(`axe: ${found.size ? `${found.size} to fix` : "ok"} (${all} pages)`);
  bad += found.size;
}
await browser.close();
server.close();
process.exit(bad ? 1 : 0);
