// tools/size-walk.mjs - Opens every screen with Controls and Content at their smallest and largest, reads it at the top, on the way down, and at
// the end, and says what comes apart: bars that stop touching, something over something else, words out of their box or cut, a sideways scroll, or
// a control that can't be pressed.
// The Knowledge Center's section bar let the page through above it at 50% and went under the site's bar at 150% (December 29, 2026). It took its
// place in pixels as it docked, so it was wrong only where the size changed with the page open and scrolled, and a page loaded at 50% was right.
// So the sizes are changed with the page open and half read, and both ends are loaded fresh too.
// What holds at both ends holds between them, so the sizes between are opened only for a screen where an end fails, to say where it starts.


import { CONTROLS } from "./state-check.mjs";


/** [Controls, Content], in percent. The first is what everyone starts with */
export const SIZES = [[100, 100], [50, 100], [150, 100], [100, 50], [100, 150], [50, 50], [150, 150]];
// Every size is reached with the page open. These are loaded too, for what is measured only as a page starts
const LOADED = [[50, 50], [150, 150]];
const BETWEEN = [60, 70, 80, 90, 110, 120, 130, 140];

/** The n1_look cookie that carries a theme and both sizes */
export const lookAt = ([controls, content], theme = "sentinel.light") => `${theme}.${String(controls).padStart(3, "0")}.f${content === 100 ? "" : `.c${String(content).padStart(3, "0")}`}`;


/** Runs in the page: puts the readings on self.__sz */
export function installSizes([CONTROLS, skip]) {
  const css = (e, p) => getComputedStyle(e, p), px = (v) => parseFloat(v) || 0, box = (e) => e.getBoundingClientRect(), r1 = (n) => Math.round(n * 10) / 10;
  const shown = (e) => { const r = box(e); return r.width > 1 && r.height > 1 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !css(e).clipPath.startsWith("inset(50%") && !e.closest("[inert]") && !(skip && e.closest(skip)); };
  const step = (e) => e.tagName.toLowerCase() + (e.id && e.id.length < 16 && !/\d/.test(e.id) ? `#${e.id}` : "") + [...e.classList].filter((c) => !/\d{3}|^(in|on|js-.*)$/.test(c)).slice(0, 3).map((c) => `.${c}`).join("");
  const path = (e) => { const out = []; for (let n = e; n && n !== document.body && out.length < 4; n = n.parentElement) out.unshift(step(n)); return out.join(" > "); };
  const said = (e) => (e.innerText || e.value || e.getAttribute("aria-label") || e.placeholder || "").trim().replace(/\s+/g, " ").slice(0, 40);
  const scroller = (e) => { for (let n = e.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) if (/auto|scroll/.test(css(n).overflowY) && n.scrollHeight > n.clientHeight + 1) return n; return null; };

  // What holds its place while the page moves: fixed, or sticky and standing at its stop
  const port = (e) => { for (let n = e.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) if (!/^(visible|clip)$/.test(css(n).overflowY)) return n; return null; };
  const holds = (e) => {
    const s = css(e); if (s.position === "fixed") return true; if (s.position !== "sticky") return false;
    const home = port(e); if (home && home.scrollHeight <= home.clientHeight + 1) return false;
    const top = home ? box(home).top : 0, end = home ? box(home).bottom : innerHeight, r = box(e);
    return (s.top !== "auto" && Math.abs(r.top - top - px(s.top)) < 1.5) || (s.bottom !== "auto" && Math.abs(end - r.bottom - px(s.bottom)) < 1.5);
  };
  const layer = (e) => { for (let n = e; n && n !== document.body; n = n.parentElement) if (holds(n)) return n; return null; };
  // What can hold its place somewhere on the page, holding it now or not: where it meets what scrolls by is for `held` to judge
  const floats = (e) => { for (let n = e; n && n !== document.body; n = n.parentElement) if (/fixed|sticky/.test(css(n).position)) return n; return null; };
  // A tab tucked behind the page's edge is pressed where it shows, so the ends count too
  const ACROSS = [0.5, 0.2, 0.8, 0.05, 0.95];
  const front = () => [...document.querySelectorAll("dialog:modal, [aria-modal=true]")].filter(shown).at(-1) ?? null;

  // The ink of each line of an element's own words: the line's box is taller than its letters
  const lines = (e) => {
    const size = px(css(e).fontSize), out = [], range = document.createRange();
    for (const n of e.childNodes) if (n.nodeType === 3 && n.data.trim()) { range.selectNodeContents(n); for (const q of range.getClientRects()) if (q.width > 1) { const mid = (q.top + q.bottom) / 2; out.push({ left: q.left, right: q.right, top: mid - size * 0.34, bottom: mid + size * 0.34, mid }); } }
    return out;
  };
  const drawn = (e) => { const s = css(e); return (px(s.borderTopWidth) > 0 && px(s.borderBottomWidth) > 0 && !/, 0\)$|transparent/.test(s.borderTopColor)) || !/, 0\)$|transparent/.test(s.backgroundColor); };
  const over = (a, b) => Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

  // Where the page stands now: the bars and what floats
  const held = (where) => {
    const out = [], note = (rule, e, detail) => out.push({ rule, at: path(e), words: said(e), detail, where });
    const face = front(), layers = [...document.querySelectorAll("body *")].filter((e) => !e.closest("svg") && /fixed|sticky/.test(css(e).position) && holds(e) && shown(e) && css(e).pointerEvents !== "none" && (!face || face.contains(e)));
    const outer = layers.filter((e) => !layers.some((o) => o !== e && o.contains(e))), onScreen = (r) => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    const bars = outer.filter((e) => { const r = box(e); return !port(e) && r.width >= innerWidth * 0.8 && r.height < innerHeight / 2 && r.top < innerHeight / 2 && onScreen(r); }).sort((a, b) => box(a).top - box(b).top);
    for (let i = 1; i < bars.length; i++) {
      const gap = box(bars[i]).top - box(bars[i - 1]).bottom;
      if (gap > 1) note("bars come apart", bars[i], `the page shows through ${r1(gap)}px between it and ${step(bars[i - 1])}`);
      if (gap < -1) note("bars overlap", bars[i], `${r1(-gap)}px of it is under or over ${step(bars[i - 1])}`);
    }
    // A bar's own words and controls are in front, and at either end of the page nothing is left under what floats, since no scroll can free it
    const start = scrollY < 2, end = scrollY + innerHeight > document.documentElement.scrollHeight - 2;
    for (const e of document.querySelectorAll(CONTROLS)) {
      // A mark a few pixels tall is a picture of progress, not a place to press
      if (!shown(e) || (face && !face.contains(e))) continue;
      const r = box(e), x = r.left + r.width / 2, y = r.top + r.height / 2; if (r.height < 8 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      const mine = layer(e), hit = document.elementFromPoint(x, y); if (!hit || e.contains(hit) || hit.contains(e) || hit.closest("label")?.control === e) continue;
      if (ACROSS.some((f) => { const h = document.elementFromPoint(r.left + r.width * f, y); return h && e.contains(h); })) continue;
      const theirs = layer(hit); if (!theirs || theirs === mine || theirs.contains(e)) continue;
      const open = hit.closest("dialog, [role=dialog], [role=menu], [role=listbox], [popover]");
      if ((open && !open.contains(e)) || panel(theirs) || (mine && (port(mine) || (scroller(e) && mine.contains(scroller(e)))))) continue;
      if (mine) note("covered", e, `${step(theirs)} is over it`);
      else if (!scroller(e) && ((start && y < innerHeight / 2) || (end && y > innerHeight / 2))) note("covered", e, `${step(theirs)} is over it at the ${start && y < innerHeight / 2 ? "top" : "end"} of the page, where no scroll frees it`);
    }
    return out;
  };

  // The part of a line or box that is on the page: less what is past the edge of a card that scrolls, a clamp, dots, or a closed fold
  const drawnPart = (e, q) => {
    let { left, right, top, bottom } = q;
    for (let n = e; n && n !== document.body; n = n.parentElement) {
      const s = css(n); if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      const r = box(n); left = Math.max(left, r.left); right = Math.min(right, r.right); top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom);
    }
    return right - left > 1 && bottom - top > 1 ? [{ left, right, top, bottom }] : [];
  };

  // The page itself, once: it is the same wherever it is scrolled
  const flow = () => {
    const out = [], note = (rule, e, detail) => out.push({ rule, at: path(e), words: said(e), detail, where: "page" }), wide = document.documentElement, face = front();
    const all = [...(face ?? document.body).querySelectorAll("*")].filter((e) => !e.closest("svg, canvas, [aria-hidden=true], .sr, .sr-only, [data-scale-exempt]"));
    if (wide.scrollWidth > wide.clientWidth + 1) {
      const last = all.filter((e) => shown(e) && box(e).right > wide.clientWidth + 1 && !scrolls(e)).sort((a, b) => box(b).right - box(a).right)[0];
      note("scrolls sideways", last ?? document.body, `the page is ${wide.scrollWidth}px in ${wide.clientWidth}px`);
    }
    const words = [];
    for (const e of all) {
      const own = lines(e); if (!own.length || !shown(e)) continue;
      // Cut by a box that hides what passes its edge and has no dots to say so
      for (let n = e, i = 0; n && n !== document.body && i < 6; n = n.parentElement, i++) {
        const s = css(n); if (/auto|scroll/.test(s.overflowX + s.overflowY)) break;
        if (!/hidden|clip/.test(s.overflowX + s.overflowY)) continue;
        if (s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none" || n.closest("[aria-roledescription], [aria-live]")) break;
        const r = box(n), cut = own.find((q) => (/hidden|clip/.test(s.overflowX) && (q.right - r.right > 2 || r.left - q.left > 2)) || (/hidden|clip/.test(s.overflowY) && (q.bottom - r.bottom > 2 || r.top - q.top > 2)));
        if (cut) { note("cut off", e, `${step(n)} hides part of its words`); break; }
      }
      const ctl = e.closest(CONTROLS);
      if (ctl && !ctl.matches("a:not(.btn)") && drawn(ctl) && !/auto|scroll/.test(css(ctl).overflowX + css(ctl).overflowY)) {
        let dots = false; for (let n = e; n && n !== ctl; n = n.parentElement) dots ||= css(n).textOverflow === "ellipsis";
        const r = box(ctl), out = !dots && own.find((q) => q.top < r.top - 0.5 || q.bottom > r.bottom + 0.5 || q.left < r.left - 0.5 || q.right > r.right + 0.5), size = px(css(e).fontSize);
        if (out) note("out of its box", ctl, `its words pass its edge by ${r1(Math.max(r.top - out.top, out.bottom - r.bottom, r.left - out.left, out.right - r.right))}px`);
        else if (own.length === 1 && r.height - px(css(ctl).borderTopWidth) - px(css(ctl).borderBottomWidth) < size * 1.2) note("cramped", ctl, `${r1(size)}px words in a box ${r1(r.height)}px tall`);
        else if (own.length === 1 && r.height < size * 3 && ctl.innerText?.trim() === e.innerText?.trim() && ![...ctl.querySelectorAll("*")].some((o) => !o.contains(e) && !e.contains(o) && shown(o) && (box(o).top > own[0].mid || box(o).bottom < own[0].mid))) { const off = own[0].mid - (r.top + r.bottom) / 2; if (Math.abs(off) > Math.max(2, r.height * 0.07)) note("off its middle", ctl, `its words stand ${r1(Math.abs(off))}px too ${off > 0 ? "low" : "high"}`); }
      }
      for (const q of own) for (const part of drawnPart(e, q)) words.push({ e, ...part });
    }
    // Words on words
    words.sort((a, b) => a.top - b.top);
    for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length && words[j].top < words[i].bottom; j++) {
      const a = words[i], b = words[j]; if (a.e === b.e || over(a, b) < 2 || floats(a.e) !== floats(b.e) || panel(a.e) !== panel(b.e)) continue;
      note("words overlap", b.e, `on "${said(a.e).slice(0, 24)}"`);
    }
    // A link that wraps is a box on each line, not one box around both
    const ctls = all.filter((e) => e.matches(CONTROLS) && shown(e)).flatMap((e) => [...e.getClientRects()].flatMap((r) => drawnPart(e.parentElement, r).map((part) => ({ e, ...part })))).sort((a, b) => a.top - b.top);
    for (let i = 0; i < ctls.length; i++) for (let j = i + 1; j < ctls.length && ctls[j].top < ctls[i].bottom; j++) {
      const a = ctls[i], b = ctls[j]; if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e) || over(a, b) < Math.max(3, 0.25 * Math.min(a.right - a.left, a.bottom - a.top, b.right - b.left, b.bottom - b.top)) || floats(a.e) !== floats(b.e) || panel(a.e) !== panel(b.e)) continue;
      note("controls overlap", b.e, `${r1(over(a, b))}px over "${said(a.e).slice(0, 24)}"`);
    }
    return out;
  };
  const scrolls = (e) => { for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) if (css(n).overflowX !== "visible") return true; return false; };
  // An open menu or panel is drawn over the page, not beside it
  const panel = (e) => { for (let n = e; n && n !== document.body; n = n.parentElement) { const s = css(n); if (n.matches("[popover], dialog, [role=menu], [role=listbox]") || (s.position === "absolute" && s.zIndex !== "auto" && !/, 0\)$|transparent/.test(s.backgroundColor))) return n; } return null; };

  // Each kind of control, brought to the middle of the window: a press there has to reach it
  // A skip link waits above the window until the keyboard reaches it, and a trap for form robots stands left of the page
  const parked = (e) => { if (box(e).right + scrollX <= 0) return true; const home = layer(e); return home && css(home).position === "fixed" && box(home).bottom <= 0; };
  const presses = async () => {
    const out = [], seen = new Set(), face = front(), was = scrollY;
    for (const e of (face ?? document).querySelectorAll(CONTROLS)) {
      const at = path(e); if (seen.has(at) || !shown(e) || e.disabled || box(e).height < 8 || parked(e)) continue; seen.add(at); if (seen.size > 150) break;
      const target = e.matches("input[type=checkbox], input[type=radio]") ? e.closest("label") ?? e : e;
      const reach = (inline) => {
        target.scrollIntoView({ block: "center", inline, behavior: "instant" });
        const parts = [...target.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
        if (!parts.length || parts.some((r) => ACROSS.some((f) => { const hit = document.elementFromPoint(r.left + r.width * f, r.top + r.height / 2); return hit && (target.contains(hit) || hit.closest("label")?.control === e || [...(e.labels ?? [])].some((l) => l.contains(hit))); }))) return null;
        const r = parts[0], hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        // Behind an open list or menu nothing is meant to be pressed
        const over = hit?.closest("dialog, [role=dialog], [role=menu], [role=listbox], [popover]"); if (over && !over.contains(target)) return null;
        return hit ? `${step(hit)} is in the way` : "it stands outside the window";
      };
      // A page can still be settling where the scroll landed, so a miss is looked at again, in the middle and at the end of a row that snaps or runs under a held column
      if (reach("nearest")) { await new Promise((ready) => setTimeout(ready, 350)); const detail = reach("center") && reach("end"); if (detail) out.push({ rule: "can't be pressed", at, words: said(e), detail, where: "page" }); }
    }
    // Every row and card back where it was, for the next size
    for (const e of document.querySelectorAll("body *")) if (e.scrollTop || e.scrollLeft) e.scrollTo({ top: 0, left: 0, behavior: "instant" });
    scrollTo({ top: was, behavior: "instant" });
    return out;
  };
  self.__sz = { held, flow, presses, tall: () => document.documentElement.scrollHeight - innerHeight };
}


/** One open page, read from its top to its end. Returns [{ rule, at, words, detail, where }] */
export async function readSizes(page) {
  // Two frames, and a moment for a script that answers a scroll
  const go = (y) => page.evaluate((to) => new Promise((ready) => { scrollTo({ top: to === -1 ? document.documentElement.scrollHeight : self.__sz.tall() * to, behavior: "instant" }); requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ready, 80))); }), y);
  const out = [], tall = await page.evaluate(() => self.__sz.tall());
  for (const [where, y] of tall < 2 ? [["top", 0]] : [["scrolled", 0.12], ["scrolled", 0.5], ["end", -1], ["top", 0]]) { await go(y); if (y === -1) await go(y); out.push(...await page.evaluate((w) => self.__sz.held(w), where)); }
  out.push(...await page.evaluate(async () => [...self.__sz.flow(), ...await self.__sz.presses()]));
  return out;
}

/** The sizes changed on a page left open and half read, as from the settings panel: whatever a script measured before has to be measured again */
export async function resize(page, [controls, content]) {
  await page.evaluate(async ([a, b]) => {
    const root = document.documentElement, frame = () => new Promise((ready) => requestAnimationFrame(() => setTimeout(ready, 60)));
    const set = (c, t) => { root.style.setProperty("--ctl-user", String(c / 100)); root.style.setProperty("--content-user", String(t / 100)); root.dataset.ctlScale = c; root.dataset.contentScale = t; };
    // Each change starts from the size everyone has, or a script's old number would be the last size's
    scrollTo({ top: 0, behavior: "instant" }); set(100, 100); await frame(); scrollTo({ top: self.__sz.tall() / 2, behavior: "instant" }); await frame(); set(a, b);
  }, [controls, content]);
  // As long as a bar takes to ease to its new place
  await page.waitForTimeout(400);
  return (await page.evaluate(() => self.__sz.held("changed while open"))).map((f) => ({ ...f, open: true }));
}


/** Walks the screens at every size and returns { bad, rows }.
 * `screens` are { name, open: async (look) => page }; `look` goes in the n1_look cookie before the page loads.
 * `skip` is a selector for what is left out, such as a skip link. `exceptions` are { rule, at, why }; one nothing needed is
 * named unless `whole` is false, for a run of some screens. A fault that is there at 100% too is one for the layout checks, so it is told and not failed, unless it is
 * about bars or a press, which hold at every size */
export async function sizeWalk(screens, { sizes = SIZES, lanes = 5, exceptions = [], skip = "", whole = true, theme = "sentinel.light", say = console.log } = {}) {
  for (const e of exceptions) if (!e.why) throw new Error(`an exception needs a why: ${e.rule} ${e.at}`);
  const start = Date.now(), found = new Map(), broken = [], used = new Set(), ALWAYS = /^(bars|covered|can't)/; let opened = 0;
  const name = ([c, t]) => (c === t ? `both ${c}%` : t === 100 ? `Controls ${c}%` : c === 100 ? `Content ${t}%` : `Controls ${c}%, Content ${t}%`);
  const visit = async (screen, some, keep, loaded) => {
    let page, now = [100, 100];
    try {
      if (loaded) now = some[0];
      page = await screen.open(lookAt(now, theme)); opened++; await page.evaluate(installSizes, [CONTROLS, skip]);
      for (const size of some) {
        now = size;
        if (!loaded && size.some((z) => z !== 100)) for (const f of await resize(page, size)) keep(f, screen, size);
        for (const f of await readSizes(page)) keep(f, screen, size);
      }
    } catch (e) { broken.push(`${screen.name}, ${name(now)}${loaded ? ", loaded" : ""}: ${e.message.split("\n")[0]}`); } finally { await page?.context().close().catch(() => {}); }
  };
  const run = async (jobs) => { await Promise.all(Array.from({ length: lanes }, async () => { for (let j; (j = jobs.shift());) await visit(...j); })); };
  const keep = (f, screen, size) => {
    const let_off = exceptions.find((e) => e.rule === f.rule && f.at.includes(e.at)); if (let_off) { used.add(let_off); return; }
    const key = `${f.rule} ${f.at}`, was = found.get(key) ?? { ...f, sizes: new Map(), on: new Map() };
    was.sizes.set(name(size), size); if (!was.on.has(screen.name)) was.on.set(screen.name, { screen, size, detail: f.detail, where: f.where }); found.set(key, was);
  };
  const tell = setInterval(() => console.error(`  ${Math.round((Date.now() - start) / 1000)}s: ${opened} of ${screens.length * (1 + LOADED.length)} opened, ${found.size} kinds of fault so far`), 30_000);
  await run(screens.flatMap((s) => [[s, sizes, keep], ...LOADED.map((z) => [s, [z], keep, true])]));
  const base = name(sizes[0]), rows = [...found.values()].filter((f) => ALWAYS.test(f.rule) || !f.sizes.has(base)), also = found.size - rows.length;
  // Where each starts, on one screen that shows it
  const jobs = new Map();
  for (const f of rows) { const { screen, size } = [...f.on.values()][0]; if (size.every((z) => z === 100)) continue; const id = `${screen.name} ${size}`, job = jobs.get(id) ?? { screen, size, rows: [] }; job.rows.push(f); jobs.set(id, job); }
  await run([...jobs.values()].map(({ screen, size, rows: mine }) => {
    const steps = BETWEEN.filter((z) => size.some((s) => s !== 100 && (s < 100 ? z < 100 : z > 100)));
    return [screen, steps.map((z) => size.map((end) => (end === 100 ? 100 : z))), (f, _, now) => { const row = mine.find((r) => r.rule === f.rule && r.at === f.at); if (row) (row.between ??= new Set()).add(now.find((n) => n !== 100)); }];
  }));
  clearInterval(tell);
  rows.sort((a, b) => b.on.size - a.on.size);
  for (const f of rows) {
    const [place, first] = [...f.on][0], also = f.between ? `, and at ${[...f.between].sort((a, b) => a - b).join(", ")}% between` : "";
    say(`${f.rule}  "${f.words}": ${first.detail}\n    ${f.at}\n    ${[...f.sizes.keys()].join("; ")}${also}\n    ${place}${first.where === "page" ? "" : `, ${first.where}`}${f.on.size > 1 ? `, and ${f.on.size - 1} more` : ""}`);
  }
  for (const b of broken) say(`did not finish  ${b}`);
  if (whole) for (const e of exceptions) if (!used.has(e)) say(`not needed any more  ${e.rule} ${e.at}: ${e.why}`);
  const bad = rows.length + broken.length;
  say(`${bad ? `sizes: ${bad} to fix` : "sizes: ok"} (${screens.length} screens at ${sizes.length} sizes, ${opened} pages opened${also ? `, ${also} more that 100% has too, left to the layout checks` : ""}, ${Math.round((Date.now() - start) / 1000)}s)`);
  return { bad, rows };
}
