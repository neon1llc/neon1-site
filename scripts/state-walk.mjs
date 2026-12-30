// tools/state-walk.mjs - Opens each screen it's given, presses every kind of button once, and puts what is there and what a press leaves or opens
// through state-check.mjs. Prints what is wrong, each kind once, with the way in.
// It also keeps the map of which classes stand on which screen, behind which presses. change-trace.mjs reads a change, and the map says where to go,
// so a small change opens a few screens, not all of them.


import { writeFileSync } from "node:fs";
import { CONTROLS, hands, install, judge, LOOKS } from "./state-check.mjs";


// Buttons that look the same but say different things (a calendar's days, a board's cards) open much the same, so this many of them are pressed on a screen, and one behind a press
const SAME = 2;

// Shared parts that are meant to do what a rule catches. A product adds its own the same way: { rule, at, why }
const MEANT = [
  { rule: "moves", at: "button.n1chat-launch", why: "its name slides out beside it" },
  { rule: "does nothing", at: "button.n1chat-send", why: "an empty message has nothing to send" },
];

// Runs in the page: every tag, class, and id drawn on it now
const drawnNames = () => { const out = new Set(); for (const el of document.querySelectorAll("body, body *")) if (el.checkVisibility()) { out.add(el.localName); for (const c of el.classList) out.add(`.${c}`); if (el.id && !/\d{2}/.test(el.id)) out.add(`#${el.id}`); } return [...out]; };


// A file still on its way through a check's own route would fail after its page is gone, so routes are let go first
const shut = async (page) => { await page?.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {}); await page?.context().unrouteAll({ behavior: "ignoreErrors" }).catch(() => {}); await page?.context().close().catch(() => {}); };


// Every control a change reaches, one row each, in every theme
const sheet = (all, looks, rows) => {
  const safe = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  // What failed leads the page, each with what is wrong with it
  const wrong = (c) => rows.filter((f) => f.at === c.look), badly = (c) => wrong(c).reduce((n, f) => n + f.in.size, 0), shown = [...all].sort((a, b) => badly(b) - badly(a));
  const places = (on) => (on.length < 4 ? safe(on.join("; ")) : `${safe(on[0])} <details><summary>and ${on.length - 1} more places</summary>${safe(on.slice(1).join("; "))}</details>`);
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>What this change reaches</title><style>body{font:14px/1.5 system-ui;margin:24px;background:#fff;color:#111}section{margin:0 0 32px}h2{font-size:16px;margin:0}p{margin:4px 0 12px;color:#555}div{display:flex;flex-wrap:wrap;gap:12px}figure{margin:0}img{display:block;border:1px solid #ddd}figcaption{font-size:11px;color:#555}.bad{color:#b00020;font-weight:600}</style><h1>What this change reaches: ${all.length} kinds of control</h1>${all.some((c) => c.pictures?.length) ? "" : "<p>The change can reach everything, so this lists the controls without a picture of each.</p>"}${rows.length ? `<p class="bad">${rows.length} to fix</p>` : "<p>Nothing to fix</p>"}${shown.map((c) => `<section><h2>${safe(c.words || c.look)}</h2><p>${safe(c.window)}${c.after && `, ${safe(c.after)}`} on ${places([...c.on])}<br><code>${safe(c.look)}</code></p>${wrong(c).map((f) => `<p class="bad">${safe(f.rule)}: ${safe(f.detail)} (${safe(f.look)}, ${safe(f.state)}${f.in.size > 1 ? `, and ${f.in.size - 1} more` : ""})</p>`).join("")}${["resting", "hovered", "held down"].map((state) => `<div>${looks.map((l) => (c.pictures ?? []).find((p) => p.look === l.name && p.state === state)).filter(Boolean).map((p) => `<figure><img alt="" src="data:image/png;base64,${p.png}"><figcaption>${p.look}, ${p.state}</figcaption></figure>`).join("")}</div>`).join("")}</section>`).join("")}`;
};


// Presses a control where it shows: a tab cut to a shape, or half under something, may not show at its middle
/** Runs in the page: is this control under an open panel it isn't part of? */
const behindPanel = (id) => {
  const el = document.querySelector(`[data-sc="${id}"]`); if (!el) return false;
  // The tries before this one left the page scrolled anywhere
  el.scrollIntoView({ block: "center", behavior: "instant" });
  const r = el.getBoundingClientRect(), over = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("dialog, [role=dialog], [role=menu], [role=listbox], [popover]");
  return !!over && !over.contains(el);
};
const touch = async (page, c) => {
  const it = page.locator(c.label ? `label:has([data-sc="${c.id}"])` : `[data-sc="${c.id}"]`).first();
  await it.scrollIntoViewIfNeeded({ timeout: 3000 });
  const position = await it.evaluate((el) => { const r = el.getBoundingClientRect(); for (const x of [0.5, 0.25, 0.75, 0.08, 0.92]) for (const y of [0.5, 0.2, 0.8]) { const at = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y); if (at && el.contains(at)) return x === 0.5 && y === 0.5 ? null : { x: r.width * x - el.clientLeft, y: r.height * y - el.clientTop }; } return null; });
  await it.click({ timeout: 3000, ...(position && { position }) });
};


/** Walks the screens and returns { rows, map, reached, bad }.
 * `screens` are { name, touch, open: async () => page }; `open` gives a fresh page each time, as a new visitor, so one press never decides what the
 * next one finds. `trace`, from change-trace.mjs, keeps it to the controls a change reaches, and `map`, from an earlier full walk, to the places they
 * are. `depth` is how many presses deep it goes. `exceptions` are { rule, at, why }, each used or reported. `report` is a file: a page showing every
 * control the change reaches, at rest and under the pointer, in every theme, and the screens it stands on.
 * `whole` is false for one part of several: what it never saw another part may have, so `unseen` is handed back and not failed.
 * `rules`, with no trace, are selectors to look for on the way: the ones never drawn come back as `unseen` */
export async function stateWalk(screens, { looks = LOOKS, trace = null, map = null, skip = "", depth = 2, hands: workers = 6, exceptions = [], report = "", whole = true, rules = null, minutes = 30, say = console.log } = {}) {
  if (trace && !trace.all && !trace.selectors.length) { say("states: ok (nothing that is drawn changed)"); return { bad: 0, rows: [], map: map ?? {}, reached: [], seen: 0, broken: [], unseen: [] }; }
  if (trace) say(trace.all ? `this change can reach anything: ${trace.why.slice(0, 5).join("; ")}` : `changed: ${trace.files.join(", ")}`);
  for (const e of exceptions) if (!e.why) throw new Error(`an exception needs a why: ${e.rule} ${e.at}`);
  const used = new Set(), letOff = (rule, at) => { const e = [...MEANT, ...exceptions].find((x) => x.rule === rule && at.includes(x.at)); if (e) used.add(e); return !!e; };
  const found = new Map(), seen = new Map(), pressed = new Map(), broken = [], start = Date.now(), reached = new Map(), places = {};
  const total = { readings: 0, pictures: 0, over: 0, presses: 0, screens: new Set() };
  const window = (s) => (s.touch ? "phone" : "desktop"), way = (job) => [job.screen.name, ...job.trail.map((t) => t.press)].join(" >> "), said = (job) => [job.screen.name, ...job.trail.map((t) => t.words)].join(" > ");

  const keep = (list, where) => {
    for (const f of list) {
      if (letOff(f.rule, f.at)) continue;
      const key = `${f.rule} ${f.at}`, was = found.get(key), here = `${f.look}, ${f.state}`;
      if (!was) found.set(key, { ...f, where, in: new Set([here]) });
      else { was.in.add(here); if (f.worst < was.worst) Object.assign(was, { detail: f.detail, worst: f.worst, look: f.look, state: f.state }); }
    }
  };
  // Of these controls, the ones the change reaches: themselves, something in them, or something around them
  const met = new Set();
  const wanted = trace && !trace.all ? trace.selectors : rules ?? [];
  const meet = async (page) => { const left = wanted.filter((s) => !met.has(s)); if (left.length) for (const s of await page.evaluate((all) => all.filter((s) => { try { return document.querySelector(s); } catch { return true; } }), left)) met.add(s); };
  const near = async (page, list) => {
    if (!trace || trace.all || !list.length) return list;
    const yes = await page.evaluate(([ids, selectors]) => {
      const hit = new Set(); for (const s of selectors) try { for (const el of document.querySelectorAll(s)) hit.add(el); } catch { /* not a selector a page can ask for */ }
      return ids.map((id) => { const el = document.querySelector(`[data-sc="${id}"]`); if (!el) return false; for (let e = el, i = 0; e && i < 3; e = e.parentElement, i++) if (hit.has(e)) return true; for (const c of el.querySelectorAll("*")) if (hit.has(c)) return true; return false; });
    }, [list.map((c) => c.id), trace.selectors]);
    return list.filter((_, i) => yes[i]);
  };
  // Judges what no worker has judged in this window yet
  const check = async (page, job, list, after = "") => {
    const mine = [];
    for (const c of await near(page, list)) {
      const key = `${window(job.screen)} ${after} ${c.look}`;
      if (trace) { if (!reached.has(key)) reached.set(key, { ...c, window: window(job.screen), after, on: new Set() }); reached.get(key).on.add(said(job)); }
      if (!seen.has(key)) { seen.set(key, c); mine.push(c); }
    }
    if (!mine.length) return;
    const pictures = report && trace && !trace.all ? [] : null, hand = await hands(page), r = await judge(page, hand, mine, { looks, touch: job.screen.touch, after, pictures });
    await hand.close();
    for (const c of pictures ? mine : []) reached.get(`${window(job.screen)} ${after} ${c.look}`).pictures = pictures.filter((p) => p.id === c.id);
    total.readings += r.readings; total.pictures += r.pictures; total.over += r.over ?? 0; keep(r.found, said(job));
  };
  const listed = (page) => page.evaluate((s) => self.__sc.list(s), skip);
  // Up to the last press of a way in; nothing when a control on the way isn't there
  const enter = async (job, trail = job.trail) => {
    const page = await job.screen.open(); await page.evaluate(install, CONTROLS);
    for (const t of trail) { const c = (await listed(page)).find((x) => x.press === t.press); if (!c) { await shut(page); return null; } await touch(page, c); await page.waitForTimeout(300); }
    return page;
  };
  const queue = [];
  // Kinds of button nobody has pressed yet, each a job of its own
  const alike = new Map();
  // Where else a kind of button stands, for one that turns out to lie behind an open panel on the first screen it was found on
  const spare = new Map(), behind = new Map();
  const line = (job, list) => { if (job.trail.length >= depth) return; for (const c of list) { const key = `${window(job.screen)} ${c.press}`; if (c.row || c.link || c.field || c.off || c.ok) continue; const trail = [...job.trail, { press: c.press, words: c.words }]; if (pressed.has(key)) { if (pressed.get(key) !== job.screen.name && !spare.has(key)) spare.set(key, { screen: job.screen, trail }); continue; } pressed.set(key, job.screen.name); const like = `${window(job.screen)} ${c.look}`, n = alike.get(like) ?? 0; if (n >= (job.trail.length ? 1 : SAME)) continue; alike.set(like, n + 1); queue.push({ screen: job.screen, trail }); } };

  // One way in. The first is the screen as it opens; the others end in a press, which is itself checked
  const go = async (job) => {
    let page;
    try {
      const last = job.trail.at(-1);
      page = await enter(job, job.trail.slice(0, -1)); if (!page) return;
      total.screens.add(job.screen.name);
      const list = await listed(page);
      if (!last) { places[way(job)] = await page.evaluate(drawnNames); await meet(page); await check(page, job, list); if (!map) line(job, list); return; }
      const me = list.find((x) => x.press === last.press); if (!me) return;
      total.presses++;
      await page.evaluate(() => { self.__sc.watch(); });
      const hit = await touch(page, me).then(() => "", (e) => e.message.split("\n").find((l) => /intercepts|outside|not visible|not stable|not enabled|detached/.test(l))?.trim() ?? e.message.split("\n")[0]);
      const mine = (await near(page, [me]).catch(() => [])).length;
      // Behind an open panel (a list of notifications over a phone's page) nothing is meant to be pressed: the same button is tried where it stands free
      if (hit && mine && await page.evaluate(behindPanel, me.id).catch(() => false)) {
        const key = `${window(job.screen)} ${me.press}`, other = spare.get(key); spare.delete(key);
        if (other) { pressed.set(key, other.screen.name); queue.push(other); } else { pressed.delete(key); alike.delete(`${window(job.screen)} ${me.look}`); behind.set(key, me.words); }
        return;
      }
      // A press that doesn't land is tried once more on a fresh page: a busy machine can miss one, a control that's really covered misses both
      if (hit && mine && !job.again) { queue.push({ ...job, again: true }); return; }
      if (hit) { if (mine) keep([{ rule: "can't be pressed", at: me.look, words: me.words, detail: hit.slice(0, 120), look: "sentinel light", state: "resting" }], said(job)); return; }
      await page.waitForTimeout(300);
      // A press that leaves for another page has done its work, and that page is a screen of its own
      const changed = await page.evaluate(() => (self.__scDone ? self.__scDone() : -1)).catch(() => -1); if (changed === -1) return;
      if (!changed && mine && !me.chosen) keep([{ rule: "does nothing", at: me.look, words: me.words, detail: "a press changes nothing on the page", look: "sentinel light", state: "pressed" }], said(job));
      places[way(job)] = await page.evaluate(drawnNames); await meet(page);
      const now = await listed(page), itself = now.find((x) => x.id === me.id), known = new Set(list.map((x) => x.look));
      if (itself && itself.look !== me.look) await check(page, job, [itself], "pressed");
      const brought = now.filter((x) => x.id !== me.id && !known.has(x.look));
      await check(page, job, brought);
      if (!map) line(job, brought);
    } catch (e) {
      // A busy machine can miss a press on the way in too, so a way in that breaks is taken once more
      if (!job.again) queue.push({ ...job, again: true }); else broken.push(`${said(job)}: ${e.message.split("\n")[0]}`);
    } finally { await shut(page); }
  };

  // With a map, only the ways in where something the change names is drawn. A screen the map doesn't know, or a name it has never seen, is walked in full
  const names = trace && !trace.all ? new Set(trace.names) : null, drawn = new Set(Object.values(map ?? {}).flat());
  // A name the map never saw is new since it was made: only the whole walk can find where it is drawn
  if (map && names && [...names].some((n) => /^[.#]/.test(n) && !drawn.has(n))) map = null;
  if (names && map) {
    for (const s of screens) for (const [key, list] of Object.entries(map)) { const [name, ...trail] = key.split(" >> "); if (name === s.name && list.some((n) => names.has(n))) queue.push({ screen: s, trail: trail.map((press) => ({ press, words: press.split(" ").slice(-2).join(" ") })) }); }
    for (const s of screens) if (!map[s.name]) queue.push({ screen: s, trail: [] });
  } else for (const s of screens) queue.push({ screen: s, trail: [] });

  let busy = 0, done = 0;
let told = 0;
  const tell = setInterval(() => {
    console.error(`  ${Math.round((Date.now() - start) / 1000)}s: ${done} ways in done, ${queue.length} left, ${seen.size} kinds of control, ${found.size} to fix`);
    for (const f of [...found.values()].slice(told)) console.error(`    ${f.rule}: "${f.words}", ${f.detail}, ${f.look}, ${f.state}`);
    told = found.size;
  }, 30_000);
  await Promise.all(Array.from({ length: workers }, async () => {
    for (;;) {
      if ((Date.now() - start) / 60_000 > minutes) { if (queue.length) { broken.push(`stopped after ${minutes} minutes with ${queue.length} left`); queue.length = 0; } return; }
      const job = queue.shift();
      if (!job) { if (!busy) return; await new Promise((r) => setTimeout(r, 100)); continue; }
      busy++; try { await go(job); } finally { busy--; done++; }
    }
  }));

  clearInterval(tell);
  // A rule nobody saw drawn was not checked: a screen or a state is missing from the list, or the rule is dead
  // A rule that changed has to be drawn once. A class that only a changed script names may be for a moment no screen here has, so it is told and not failed
  const missed = wanted.filter((s) => !met.has(s) && !letOff("never seen", s)), ruled = (s) => !trace?.from || (trace.from[s] ?? []).some((f) => /\.css\b/.test(f)), unseen = missed.filter(ruled);
  for (const m of whole ? missed.filter((s) => !ruled(s)) : []) say(`not drawn here  ${m}, named in ${trace.from[m].join(", ")}`);
  const all = [...reached.values()].sort((a, b) => b.on.size - a.on.size);
  if (trace && !trace.all) { say(`this change reaches ${all.length} kinds of control:`); for (const c of all) say(`  ${c.window}${c.after && `, ${c.after}`}  "${c.words}"  ${c.look}\n      on ${[...c.on].slice(0, 4).join("; ")}${c.on.size > 4 ? `; and ${c.on.size - 4} more` : ""}`); }
  if (!seen.size && !trace) broken.push("no control was found on any screen");
  const rows = [...found.values()].sort((a, b) => (a.worst ?? 9) - (b.worst ?? 9));
  if (report && all.length) writeFileSync(report, sheet(all, looks, rows));
  for (const f of rows) say(`${f.rule}  "${f.words}": ${f.detail}\n    ${f.at}\n    ${f.look}, ${f.state}${f.in.size > 1 ? `, and ${f.in.size - 1} more` : ""}\n    ${f.where}`);
  for (const b of broken) say(`did not finish  ${b}`);
  if (whole && trace) for (const u of unseen) say(`never seen  ${u} changed, and no screen drew it`);
  const bad = rows.length + broken.length + (whole && trace ? unseen.length : 0);
  const never = [...behind].filter(([key]) => !pressed.has(key));
  if (never.length) say(`not pressed, behind an open panel on every screen that shows them: ${never.map(([, words]) => `"${words}"`).join(", ")}`);
  say(`states: ${bad ? `${bad} to fix` : "ok"} (${seen.size} kinds of control in ${looks.length} themes, ${total.presses} presses, ${total.screens.size} screens, ${total.readings} readings, ${total.pictures} confirmed by picture, ${total.over} over a photo and not judged, ${Math.round((Date.now() - start) / 1000)}s)`);
  return { bad, rows, map: places, reached: all, seen: seen.size, broken, unseen };
}
