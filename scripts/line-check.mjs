// tools/line-check.mjs - Finds everything drawn beside words on a rendered page and says how far it stands from the words' middle.
// The rule is neon1.css, "The middle line": a drawing's own middle stands on a capital's middle when its words have a capital or a number, and on a
// lowercase letter's middle when they have neither. ink.js reads the words, for the page and for this check alike, and only that one height passes.
// Until January 2, 2027 whichever of the two was nearer passed, so a drawing beside "1NEON" hung low and this said nothing.
// Nothing is listed by name. A check that measures only the classes it knows passes a new row in silence, which is how the menu's portal marks
// (December 29, 2026) and the (i) before them came back. Here a drawing is anything small and painted (an svg, an image, a dot, a switch, a
// ::before or ::after), and it's measured when words stand next to it on its line.
// Usage, from a product's own check: `const rows = await lineCheck(page)`, then `misses(rows)`, in Chromium or WebKit.
// Words that wrap, or a name with a line under it, may also have the drawing on the middle of all their lines, from the first one's top to the last one's foot.
// A fold with the browser's own triangle in place of the shared arrow is reported too.
// Open Chromium at a real dense scale (--force-device-scale-factor=2), as phones and Macs have: Playwright's deviceScaleFactor still moves text to whole CSS
// pixels, which alone is up to 0.8px, where a real dense screen stays within 0.4.
// Browsers round a font's height and depth to whole pixels in different ways, and one iPhone drew an arrow that was placed from its word's bottom edge
// a pixel lower than every computer and simulator did. `otherRounding(page)` gives the page's fonts boxes rounded up instead, so a mark that depends on that
// edge moves here too.
// What is off on purpose carries data-off-line="why", on the drawing or on anything around it.

import { glowClips } from "./glow-check.mjs";
import { inkOf, inkWords } from "./ink.js";

/** Farthest a drawing's middle may stand from the words' line, in CSS px. Chromium lays text on whole pixels, which takes up to half of it */
export const LIMIT = 0.75;
/** The same for the outbound arrow, which is small and stands in a sentence, where half a pixel is seen. In words over 17px it is 3% of their size:
 * the arrow grows with them, and Chromium still puts both on whole pixels, each on its own */
export const ARROW_LIMIT = 0.5;
const arrowLimit = (size = 0) => Math.max(ARROW_LIMIT, size * 0.03);
const ARROW = ".ext, .ext-end, .n1chat-ext, .n1chat-end";


// Runs in the page: every small painted thing with words beside it, as { words, off, what, path, why }. `boxes` holds the pseudo-elements' boxes
function collect([boxes, ignore, ARROW], inkOf, inkWords) {
  // A shadow root is a page within the page: its drawings and words are measured with each other
  const roots = [document], out = [];
  for (const root of roots) for (const el of root.querySelectorAll("*")) if (el.shadowRoot) roots.push(el.shadowRoot);
  for (const root of roots) out.push(...within(root));
  return out;

  function within(page) {
  const SMALLEST = 4, TALLEST = 48, NEAR = 28, TOUCH = 1.5, EVEN = 1;
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: false }) && !el.closest("[inert], .sr, .sr-only, .visually-hidden") && !(el.offsetWidth <= 1 && getComputedStyle(el).overflow === "hidden");
  // An id made from a heading or a record says which one it is, not what kind
  const named = (e) => e.id && e.id.length < 16 && !/\d/.test(e.id);
  const path = (el) => { const out = []; for (let e = el; e && e !== document.body && out.length < 4; e = e.parentElement) { const c = [...e.classList].filter((x) => !/^(in|is-|js-)/.test(x)).slice(0, 2); out.unshift(e.tagName.toLowerCase() + (named(e) ? "#" + e.id : "") + c.map((x) => "." + x).join("")); if (named(e)) break; } return out.join(" > "); };

  // Each line of words, with its baseline from the font's own metrics
  const pen = document.createElement("canvas").getContext("2d"), fonts = new Map();
  const metrics = (s) => {
    const key = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    if (!fonts.has(key)) {
      // Measured large and scaled down: at its own size a canvas answers in whole pixels, which moved the middle of a button's words by one
      const k = parseFloat(s.fontSize) / 500; pen.font = `${s.fontStyle} ${s.fontWeight} 500px ${s.fontFamily}`;
      const x = pen.measureText("x"), h = pen.measureText("H");
      fonts.set(key, { ascent: x.fontBoundingBoxAscent * k, descent: x.fontBoundingBoxDescent * k, x: x.actualBoundingBoxAscent * k, cap: h.actualBoundingBoxAscent * k });
    }
    return fonts.get(key);
  };
  // How far the baseline is under a line's top. Chromium rounds the ascent and descent, each on its own, to the screen's pixels or to whole ones
  const drop = (height, m) => {
    for (const k of [devicePixelRatio, 1]) { const up = Math.round(m.ascent * k) / k; if (Math.abs(height - up - Math.round(m.descent * k) / k) < 0.1) return up; }
    return (height - m.ascent - m.descent) / 2 + m.ascent;
  };
  // Scrolled out of sight inside a panel, words still have a place on the page, where something else is drawn
  const cut = (el, t, b) => { const mid = (t + b) / 2; for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.overflowY !== "visible" && e !== el) { const r = e.getBoundingClientRect(); if (mid < r.top || mid > r.bottom) return true; } if (s.position === "fixed") break; } return false; };
  const lines = [];
  const walk = document.createTreeWalker(page.body ?? page, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const text = walk.currentNode, el = text.parentElement;
    if (!el || !/[a-z0-9]/i.test(text.data) || el.closest("svg, script, style, noscript, template, select, textarea") || !shown(el)) continue;
    const s = getComputedStyle(el), m = metrics(s), range = document.createRange();
    range.selectNodeContents(text);
    for (const r of range.getClientRects()) {
      if (r.width < 3 || r.height < 5) continue;
      const base = r.top + drop(r.height, m), data = s.textTransform === "lowercase" ? text.data.toLowerCase() : text.data;
      lines.push({ el, text: data.trim().replace(/\s+/g, " "), l: r.left, r: r.right, t: r.top, b: r.bottom, base, low: m.x, high: m.cap, lowered: s.textTransform === "lowercase", turned: /uppercase|capitalize/.test(s.textTransform) || (getComputedStyle(el, "::first-letter").textTransform === "uppercase" && s.display !== "inline"), size: parseFloat(s.fontSize) });
    }
  }

  // A box's visible edge: a ground of its own, or a border at its sides (a rule above or below is no edge)
  const edged = (el) => { const s = getComputedStyle(el); return s.backgroundImage !== "none" || (s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent") || (parseFloat(s.borderLeftWidth) > 0 && s.borderLeftStyle !== "none" && s.borderLeftColor !== "rgba(0, 0, 0, 0)"); };

  // Each drawing, by the ink it paints
  const things = [];
  const add = (el, what, box, own = el) => { if ((!ignore || !el.closest(ignore)) && box.b - box.t >= SMALLEST && box.b - box.t <= TALLEST && box.r - box.l >= SMALLEST && box.r - box.l <= TALLEST * 2) things.push({ el, own, what, ...box }); };
  for (const svg of page.querySelectorAll("svg")) {
    if (svg.parentElement?.closest("svg") || !shown(svg)) continue;
    const at = { l: 1e9, t: 1e9, r: -1e9, b: -1e9 };
    for (const shape of svg.querySelectorAll("path, circle, rect, line, polyline, polygon, ellipse, text, use")) {
      if (shape.closest("defs, clipPath, mask, symbol, pattern")) continue;
      const s = getComputedStyle(shape), stroke = s.stroke !== "none" && +s.strokeOpacity ? parseFloat(s.strokeWidth) || 0 : 0;
      if (s.display === "none" || s.visibility === "hidden" || +s.opacity < 0.05 || (!stroke && (s.fill === "none" || !+s.fillOpacity || s.fill === "rgba(0, 0, 0, 0)"))) continue;
      let q; try { q = shape.getBBox(); } catch { continue; }
      const m = shape.getScreenCTM(); if (!m || (!q.width && !q.height)) continue;
      const pad = stroke / 2, k = s.vectorEffect === "non-scaling-stroke" ? 1 / (Math.hypot(m.a, m.b) || 1) : 1;
      for (const [x, y] of [[q.x, q.y], [q.x + q.width, q.y], [q.x, q.y + q.height], [q.x + q.width, q.y + q.height]].map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f])) {
        const w = pad * k * Math.hypot(m.a, m.b); at.l = Math.min(at.l, x - w); at.r = Math.max(at.r, x + w); at.t = Math.min(at.t, y - w); at.b = Math.max(at.b, y + w);
      }
    }
    if (at.r > at.l) add(svg, "svg", at);
  }
  const paints = (s) => (s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent") || s.backgroundImage !== "none" || (parseFloat(s.borderTopWidth) && s.borderTopStyle !== "none" && s.borderTopColor !== "rgba(0, 0, 0, 0)") || (s.maskImage && s.maskImage !== "none");
  for (const el of page.querySelectorAll("img, i, b, span, em, input[type=checkbox], input[type=radio]")) {
    if (el.closest("svg") || el.textContent.trim() || el.querySelector("svg, img") || !shown(el)) continue;
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    if (el.matches("img, input") || (paints(s) && r.width < r.height * 3)) add(el, el.matches("img, input") ? el.tagName.toLowerCase() : "dot", { l: r.left, r: r.right, t: r.top, b: r.bottom });
  }
  for (const [id, side, l, t, r, b] of boxes) {
    const el = page.querySelector(`[data-lc="${id}"]`);
    // Longer than it's tall three times over is an underline or a rule, not a mark
    // One centered past its own box's edge joins that box to the next (a path's chevron)
    if (!el || !shown(el) || r - l >= (b - t) * 3) continue;
    const own = el.getBoundingClientRect(), mid = (l + r) / 2;
    if (!((mid > own.right || mid < own.left) && edged(el))) add(el, side, { l, t, r, b });
  }

  // A drawing belongs to the nearest words on its line, inside the smallest box that holds both
  const out = [];
  for (const d of things) {
    const mid = (d.t + d.b) / 2, high = d.b - d.t;
    // A fold's arrow stands on a line of its summary's words. On a row of its own it has no words beside it, so nothing below would report it
    if (d.what === "::after" && d.own.matches(".n1-fold > summary") && !lines.some((w) => d.own.contains(w.el) && mid > w.t && mid < w.b)) {
      const said = lines.filter((w) => d.own.contains(w.el));
      if (said.length && mid > Math.max(...said.map((w) => w.b))) out.push({ words: said[0].text.slice(0, 32), off: Infinity, what: "the fold's arrow, on a row of its own,", path: path(d.el), why: d.el.closest("[data-off-line]")?.dataset.offLine });
    }
    const near = lines.filter((w) => mid > w.t - 2 && mid < w.b + 2 && high < w.size * 2.1).map((w) => ({ ...w, gap: w.l >= d.r - 1 ? w.l - d.r : w.r <= d.l + 1 ? d.l - w.r : Infinity })).filter((w) => w.gap <= Math.max(NEAR, w.size * 1.6)).sort((a, b) => a.gap - b.gap);
    // As near on both sides, it belongs to the words in its own piece
    near.sort((a, b) => (Math.abs(a.gap - b.gap) > 1 ? 0 : (d.own.parentElement?.contains(b.el) ?? 0) - (d.own.parentElement?.contains(a.el) ?? 0)));
    // An outbound arrow belongs to the link's words, never to those after it, which may stand closer
    const ends = d.what === "::after" && d.own.matches(ARROW) && !d.own.closest(".btn") && near.find((w) => d.own.contains(w.el) && w.r <= d.l + 1);
    if (ends) ends.row = d.own;
    const gone = near.length > 0 && cut(d.own, d.t, d.b);
    const w = ends || near.find((w) => {
      if (cut(w.el, w.t, w.b) !== gone) return false;
      // Inside a button with a visible edge, or a cell or card of its own, a drawing keeps to that box, not to the words outside it
      let box = d.own; while (box && !box.contains(w.el)) { if (box !== d.own && edged(box)) return false; box = box.parentElement; }
      if (!box || box === document.body) return false;
      w.row = box;
      for (let e = w.el; e !== box; e = e.parentElement) if (edged(e)) return false;
      // Something else drawn or a control's own edge between the two means they're neighbors, not a pair
      return !things.some((o) => o !== d && Math.abs((o.t + o.b) / 2 - mid) < 12 && (w.l > d.r ? o.l >= d.r && o.r <= w.l : o.l >= w.r && o.r <= d.l));
    });
    if (!w) continue;
    // Which middle: asked of the words, as the page itself does. Words the styles turn into capitals are capitals
    const words = inkWords(d.own, d.own === d.el && /^::/.test(d.what)) || w.text, mark = w.turned ? "A" : inkOf(w.lowered ? words.toLowerCase() : words), tall = (line) => (mark === "A" ? line.high : line.low);
    // The capital or number that decided may be drawn in another size than the words nearest the drawing (the 1 of neon1), and its height is the one that counts
    const decides = mark === "A" && !w.turned && inkOf(w.text) !== "A" && lines.filter((o) => w.row.contains(o.el) && Math.abs(o.base - w.base) < 2 && inkOf(o.text) === "A").sort((a, b) => Math.abs(a.l - w.l) - Math.abs(b.l - w.l))[0];
    const arrow = w === ends, offs = [mid - (w.base - tall(decides || w) / 2)];
    // Words on more than one line: the middle of them all, from the first line's top to the last one's foot
    const column = lines.filter((o) => w.row.contains(o.el) && o.l < w.r && o.r > w.l);
    if (!arrow) for (const block of [column, column.filter((o) => o.el === w.el)]) if (block.some((o) => Math.abs(o.base - w.base) > w.size * 0.8)) { const all = block.toSorted((x, y) => x.base - y.base); offs.push(mid - (all[0].base - tall(all[0]) + all.at(-1).base) / 2); }
    const off = offs.sort((a, b) => Math.abs(a) - Math.abs(b))[0];
    out.push({ words: w.text.slice(0, 32), mark, off: +off.toFixed(2), what: arrow ? "the outbound arrow" : d.what, arrow: arrow || undefined, size: arrow ? w.size : undefined, path: path(d.el), why: d.el.closest("[data-off-line]")?.dataset.offLine });
  }
  // A drawing its words run into, in one link, button, or row: a longer name in a wider font fills the room its arrow stood in
  for (const d of things) {
    const row = d.own.closest("a, button, summary, label, [role=menuitem], [role=option]"); if (!row) continue;
    // Words cut off with dots go only as far as the box that cuts them
    const seen = (w) => { let { l, r } = w; for (let e = w.el; e && e !== row; e = e.parentElement) if (getComputedStyle(e).overflowX !== "visible") { const q = e.getBoundingClientRect(); l = Math.max(l, q.left); r = Math.min(r, q.right); } return [l, r]; };
    const hit = lines.find((w) => { if (!row.contains(w.el) || Math.min(w.base, d.b) - Math.max(w.base - w.low, d.t) <= 1) return false; const [l, r] = seen(w); return r > l && Math.min(r, d.r) - Math.max(l, d.l) > -TOUCH; });
    if (hit) out.push({ words: hit.text.slice(0, 32), off: Infinity, what: `${d.what} touching the words`, path: path(d.el), why: d.el.closest("[data-off-line]")?.dataset.offLine });
  }
  // A button alone in a corner stands as far from the side as from the top, measured to what is seen of it
  for (const el of page.querySelectorAll("button, [role=button]")) {
    const said = el.getAttribute("aria-label") || el.title || el.textContent.trim(); if (!/^(close|dismiss|hide)\b/i.test(said) || said.length > 24 || !shown(el)) continue;
    let pane = el.closest("dialog, [role=dialog], [aria-modal], [popover]") ?? el.parentElement; while (pane && pane !== document.body && !edged(pane)) pane = pane.parentElement; if (!pane || pane === document.body) continue;
    const mark = edged(el) ? null : things.find((d) => el.contains(d.own)), r = el.getBoundingClientRect(), p = pane.getBoundingClientRect(), ways = [{ l: r.left, r: r.right, t: r.top }, ...(mark ? [mark] : [])].map((at) => [at.t - p.top, Math.min(at.l - p.left, p.right - at.r)]);
    // By the target's own box, or by the drawing in it: one of the two is enough, since a drawing beside a title goes by the title's words
    const [top, side] = ways.at(-1);
    if (p.height > 3 * r.height && ways.every(([t, e]) => t >= 0 && e >= 0 && t < 48 && e < 48 && Math.abs(t - e) > EVEN)) out.push({ words: said, off: Infinity, what: `a corner button ${Math.round(top * 10) / 10}px from the top and ${Math.round(side * 10) / 10}px from the side`, path: path(el), why: el.closest("[data-off-line]")?.dataset.offLine });
  }
  // A fold that shows the browser's own triangle: every fold ends in the shared arrow (.n1-fold)
  for (const el of page.querySelectorAll("summary")) {
    const s = getComputedStyle(el);
    if (shown(el) && s.display.includes("list-item") && s.listStyleType.startsWith("disclosure") && getComputedStyle(el, "::marker").content === "normal") out.push({ words: el.textContent.trim().replace(/\s+/g, " ").slice(0, 32), off: Infinity, what: "the browser's own triangle, not the shared arrow,", path: path(el), why: el.closest("[data-off-line]")?.dataset.offLine });
  }
  return out;
  }
}


// Runs in the page: marks every element whose ::before or ::after is painted and has no words of its own, and the outbound arrows
function mark() {
  let n = 0;
  const roots = [document];
  for (const root of roots) for (const el of (root.body ?? root).querySelectorAll("*")) {
    if (el.shadowRoot) roots.push(el.shadowRoot);
    if (el.closest("svg")) continue;
    for (const side of ["::before", "::after"]) {
      const s = getComputedStyle(el, side);
      if (s.content === "none" || s.content === "normal" || !/^(""|url|linear|''|"\u2197")/.test(s.content) || s.display === "none" || +s.opacity < 0.05 || s.visibility === "hidden") continue;
      // The outbound arrow is a letter of a font of its own (neon1.css), so its ink is its words' color and its box is the letter's
      const painted = s.content.startsWith('"\u2197"') || (s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent") || s.backgroundImage !== "none" || (parseFloat(s.borderTopWidth) && s.borderTopStyle !== "none" && s.borderTopColor !== "rgba(0, 0, 0, 0)");
      if (painted) { el.dataset.lc ??= String(++n); el.dataset.lcSides = (el.dataset.lcSides ?? "") + side; }
    }
  }
  return n;
}


// Runs in the page: where each marked pseudo-element is, for an engine that can't be asked. An element with the same styles takes the place of each, all
// at once so the page is laid out once, and is measured there
function twins() {
  const pairs = [], roots = [document];
  for (const root of roots) for (const el of root.querySelectorAll("*")) if (el.shadowRoot) roots.push(el.shadowRoot);
  for (const el of roots.flatMap((root) => [...root.querySelectorAll("[data-lc]")])) for (const side of ["::before", "::after"]) {
    if (!el.dataset.lcSides.includes(side)) continue;
    const s = getComputedStyle(el, side), twin = document.createElement("span");
    twin.style.cssText = [...s].filter((name) => !/^(-webkit-)?(content|transition|animation|counter)/.test(name)).map((name) => `${name}: ${s.getPropertyValue(name)} !important`).join(";");
    if (s.content.includes("\u2197")) twin.textContent = "\u2197";
    pairs.push([el, side, twin]);
  }
  const hide = new CSSStyleSheet(), sheets = roots.map((root) => root.adoptedStyleSheets), tops = roots.map((root) => root.host ?? root.documentElement);
  hide.replaceSync(':root[data-lc-off] [data-lc-sides*="before"]::before, :root[data-lc-off] [data-lc-sides*="after"]::after, :host([data-lc-off]) [data-lc-sides*="before"]::before, :host([data-lc-off]) [data-lc-sides*="after"]::after { content: none !important; display: none !important; }');
  roots.forEach((root, i) => { root.adoptedStyleSheets = [...sheets[i], hide]; tops[i].dataset.lcOff = ""; });
  for (const [el, side, twin] of pairs) if (side === "::before") el.prepend(twin); else el.append(twin);
  const out = pairs.map(([el, side, twin]) => { const r = twin.getBoundingClientRect(); return [el.dataset.lc, side, r.left, r.top, r.right, r.bottom]; });
  for (const [, , twin] of pairs) twin.remove();
  // Taking the sheet away alone leaves the real ones unpainted in WebKit, and their words then move
  roots.forEach((root, i) => { delete tops[i].dataset.lcOff; root.adoptedStyleSheets = sheets[i]; });
  return out;
}


// Runs in the page: takes mark()'s names off again
function unmark() {
  const roots = [document];
  for (const root of roots) for (const el of root.querySelectorAll("*")) { if (el.shadowRoot) roots.push(el.shadowRoot); if (el.dataset?.lc) { delete el.dataset.lc; delete el.dataset.lcSides; } }
}


// A page is measured once it is finished: its fonts are in, and nothing more is being added. A stand-in font has another middle, so a font that
// failed is an error of its own and never a drawing off the line. A font named Fallback is the machine's own, which a test machine may not have
async function settled(page) {
  const lost = await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter((f) => f.status === "error" && !/ Fallback"?$/.test(f.family)).map((f) => f.family); });
  if (lost.length) throw new Error(`the font ${[...new Set(lost)].join(", ")} did not load, so nothing here can be measured`);
  const size = () => page.evaluate(() => `${document.querySelectorAll("body *").length} ${document.body.scrollHeight}`);
  for (let was = await size(), tries = 0; tries < 20; tries++) { await page.waitForTimeout(150); const now = await size(); if (now === was) return; was = now; }
}


/** Every drawing with words beside it on the page as it stands, with how far its middle is from the words' line. `ignore` names illustrations that
 * only happen to stand near words */
export async function lineCheck(page, { ignore = "" } = {}) {
  await settled(page);
  // A pointer left on a link nudges its arrow, so it is taken off the page first. A menu the pointer holds open would shut, and until January 2, 2027 was never measured
  if (await page.evaluate(() => !!document.querySelector(":is(a, button, summary, label):hover") && !document.querySelector("[aria-expanded=true]:hover"))) { await page.mouse.move(0, 0); await page.waitForTimeout(250); }
  const marked = await page.evaluate(mark), chromium = page.context().browser()?.browserType().name() === "chromium";
  const boxes = marked && !chromium ? await page.evaluate(twins) : [];
  if (marked && chromium) {
    const cdp = await page.context().newCDPSession(page);
    const { root } = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
    const asked = [];
    const visit = (node) => {
      const at = node.attributes?.indexOf("data-lc") ?? -1;
      if (at >= 0) {
        const sides = node.attributes[node.attributes.indexOf("data-lc-sides") + 1];
        for (const p of node.pseudoElements ?? []) if (sides.includes(`::${p.pseudoType}`)) asked.push(cdp.send("DOM.getBoxModel", { backendNodeId: p.backendNodeId }).then(({ model: { border: q } }) => boxes.push([node.attributes[at + 1], `::${p.pseudoType}`, Math.min(q[0], q[2], q[4], q[6]), Math.min(q[1], q[3], q[5], q[7]), Math.max(q[0], q[2], q[4], q[6]), Math.max(q[1], q[3], q[5], q[7])]), () => {}));
      }
      for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) visit(child);
    };
    visit(root);
    await Promise.all(asked);
    await cdp.detach();
  }
  const rows = await page.evaluate(`(${collect})(${JSON.stringify([boxes, ignore, ARROW])}, ${inkOf}, ${inkWords})`);
  await page.evaluate(unmark);
  rows.push(...await page.evaluate(glowClips, ignore));
  // A page shown in a frame (a lesson's simulation, a preview) is measured as a page of its own, where its pseudo-elements can't be asked for
  for (const frame of page.frames().slice(1)) {
    const host = await frame.frameElement().catch(() => null);
    if (!host || !(await host.isVisible().catch(() => false)) || (ignore && await host.evaluate((el, ignore) => !!el.closest(ignore), ignore))) continue;
    try {
      await frame.evaluate(() => document.fonts.ready.then(() => {}));
      const own = (await frame.evaluate(mark)) ? await frame.evaluate(twins) : [];
      for (const row of await frame.evaluate(`(${collect})(${JSON.stringify([own, ignore, ARROW])}, ${inkOf}, ${inkWords})`)) { delete row.arrow; rows.push({ ...row, path: `iframe > ${row.path}` }); }
      await frame.evaluate(unmark);
    } catch { /* it closed, or went to another page, while it was read */ }
  }
  // Safari's engine rounds the words' box and the arrow's letter apart, which the boxes show and the picture doesn't, so there the arrow gets the ordinary limit
  if (!chromium) for (const row of rows) delete row.arrow;
  return rows;
}


/** Gives every web font on the page a box with its height and depth rounded up to whole pixels, at the size most of the page's words have.
 * Call it once the page is open and before lineCheck */
export async function otherRounding(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const size = parseFloat(getComputedStyle(document.querySelector("main p, p") ?? document.body).fontSize), pen = document.createElement("canvas").getContext("2d");
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of rules) {
        if (!(rule instanceof CSSFontFaceRule) || !/url\(/.test(rule.style.src || rule.style.getPropertyValue("src"))) continue;
        pen.font = `500px ${rule.style.getPropertyValue("font-family")}`;
        const m = pen.measureText("x"), up = (part) => `${(100 * (Math.ceil((part * size) / 500 + 0.001))) / size}%`;
        const face = new FontFace(rule.style.getPropertyValue("font-family").replace(/["']/g, ""), rule.style.getPropertyValue("src").replace(/url\("?([^")]+)"?\)/g, (_, at) => `url("${new URL(at, sheet.href ?? location.href)}")`), { weight: rule.style.getPropertyValue("font-weight") || "normal", style: rule.style.getPropertyValue("font-style") || "normal", ascentOverride: up(m.fontBoundingBoxAscent), descentOverride: up(m.fontBoundingBoxDescent), lineGapOverride: "0%" });
        await face.load(); document.fonts.add(face);
      }
    }
  });
}


/** The rows that miss the line and don't say why, one for each kind of drawing in each place */
export function misses(rows, limit = LIMIT) {
  const seen = new Map();
  for (const r of rows) if (!r.why && Math.abs(r.off) > (r.arrow ? Math.min(limit, arrowLimit(r.size)) : limit)) { const key = `${r.path} ${r.what}`, was = seen.get(key); if (!was || Math.abs(r.off) > Math.abs(was.off)) seen.set(key, r); }
  return [...seen.values()];
}


/** Measures many screens and prints what misses, each kind once with where it was seen; the number of misses is the answer.
 * `lanes` are lists of [where, async () => page] that run side by side, each list in turn, or line-press.mjs's, which opens what a page keeps closed. A run that measures fewer than `least` pairs fails too:
 * a screen that didn't open has nothing off the line */
export async function lineRun(lanes, { least = 1, limit = LIMIT, ignore = "" } = {}) {
  const found = new Map(), broken = [];
  let pairs = 0, screens = 0;
  await Promise.all(lanes.map(async (lane) => {
    for await (const [where, show] of lane) {
      try {
        const page = await show();
        let rows = await lineCheck(page, { ignore });
        // A panel still sliding moves between the two looks a measurement takes, so a miss is measured again once it has settled
        if (misses(rows, limit).length) { await page.waitForTimeout(900); rows = await lineCheck(page, { ignore }); }
        pairs += rows.length; screens++;
        for (const m of misses(rows, limit)) { const key = `${m.path} ${m.what}`, was = found.get(key); found.set(key, { ...(was && Math.abs(was.off) >= Math.abs(m.off) ? was : m), at: [...(was?.at ?? []), where] }); }
      } catch (e) { broken.push(`${where}: ${e.message.split("\n")[0]}`); }
    }
  }));
  for (const m of [...found.values()].sort((a, b) => Math.abs(b.off) - Math.abs(a.off))) console.log(`${m.off === Infinity ? "wrong" : `${m.off > 0 ? "low " : "high"} ${Math.abs(m.off).toFixed(2)}px`}  ${m.what} beside "${m.words}"\n    ${m.path}\n    ${m.at.slice(0, 3).join(", ")}${m.at.length > 3 ? `, +${m.at.length - 3}` : ""}`);
  for (const b of broken) console.log(`did not open  ${b}`);
  const short = pairs < least;
  if (short) console.log(`only ${pairs} drawings beside words were found; at least ${least} were expected`);
  const bad = found.size + broken.length + (short ? 1 : 0);
  console.log(`line: ${bad ? `${bad} to fix` : "ok"} (${pairs} drawings beside words, ${screens} screens, limit ${limit}px)`);
  return bad;
}
