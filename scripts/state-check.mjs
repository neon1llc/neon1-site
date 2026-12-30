// tools/state-check.mjs - Finds every control on the screens it's given, puts each in every state a person can, in every theme, and says which
// can't be read, move or change shape under the pointer, show no focus, zoom an iPhone, have odd corners, or do nothing when pressed.
// Nothing is listed by name. A round menu button went solid black in production (December 29, 2026) because its hover rule outranked its pressed
// look: each state was right alone, and only a press with the pointer still there showed it. So a control is really pressed here, and what the
// press leaves on the page, or opens, goes through the same states again.
// Each state class and attribute the page's own rules name (.armed, [aria-pressed=true]) is also tried on every control it could land on, so a
// state nobody pressed for is still read.
// state-walk.mjs opens the screens and presses the controls; this measures them. Chromium only: it holds :hover and :focus through DevTools.
// What is meant to look the way it does carries data-state-ok="moves: why", on the control or on anything around it: the rule it is let off, then why.


/** Every theme, light and dark, as the root attributes prefs.js sets */
export const LOOKS = ["sentinel", "matrix", "harbor", "ember", "dusk", "ink"].flatMap((pair) => ["light", "dark"].map((mode) => ({ name: `${pair} ${mode}`, pair, mode, effects: pair === "matrix", rule: pair !== "matrix" && pair !== "sentinel" })));

// What each state holds down. A phone has no pointer to rest, so it takes only the ones marked touch
const STATES = [
  { name: "resting", on: [], touch: true },
  { name: "hovered", on: ["hover"] },
  { name: "focused", on: ["focus", "focus-visible"], touch: true },
  { name: "hovered and focused", on: ["hover", "focus", "focus-visible"] },
  { name: "held down", on: ["hover", "active", "focus"], touch: true },
];

export const CONTROLS = "button, summary, a[href], select, textarea, input:not([type=hidden]), [role=button], [role=menuitem], [role=option], [role=switch], [role=tab], [role=checkbox], [role=radio]";


// Runs in the page once, before anything else: the measuring, kept on self.__sc
export function install(CONTROLS) {
  if (self.__sc) return;
  const still = document.createElement("style");
  still.textContent = "*, ::before, ::after { transition: none !important; animation-duration: 0s !important; animation-delay: 0s !important; }";
  document.head.append(still);

  const pen = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true }), known = new Map();
  const cut = (s) => s.backgroundClip === "text" || s.webkitBackgroundClip === "text", STOPS = /(?:rgba?|color|oklab|oklch|lab|hsla?|color-mix)\([^()]*(?:\([^()]*\)[^()]*)*\)/g;
  const rgba = (c) => { if (!known.has(c)) { pen.clearRect(0, 0, 1, 1); pen.fillStyle = "#000"; pen.fillStyle = c; pen.fillRect(0, 0, 1, 1); const d = pen.getImageData(0, 0, 1, 1).data; known.set(c, [d[0], d[1], d[2], d[3] / 255]); } return known.get(c); };
  const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = (c) => { const [r, g, b] = c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

  // The grounds an element can stand on, bottom up: one flat color, or each stop of a gradient. Nothing for a picture, which has no one color
  const grounds = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e), flat = rgba(s.backgroundColor);
      // A gradient cut to the shape of its words is ink, not ground
      if (cut(s)) continue;
      // A rule drawn as a thin background is a line, not ground
      if (s.backgroundImage !== "none" && !(s.backgroundRepeat.includes("no-repeat") && s.backgroundSize.split(/[\s,]+/).some((v) => /^[0-3](\.\d+)?px$/.test(v)))) {
        if (/url\(|image\(|canvas/.test(s.backgroundImage)) return null;
        const stops = (s.backgroundImage.match(STOPS) ?? []).map(rgba);
        layers.push(stops); if (stops.length && stops.every((c) => c[3] > 0.99)) break;
      }
      if (flat[3]) { layers.push([flat]); if (flat[3] > 0.99) break; }
    }
    return layers.reverse().reduce((under, stops) => stops.length ? under.flatMap((b) => stops.map((c) => over(c, b))).slice(0, 16) : under, [[255, 255, 255, 1]]);
  };
  const opacity = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; };
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  // What of a box is left after everything around it that hides its overflow
  const left = (el, r) => { let [l, t, rr, b] = [r.left, r.top, r.right, r.bottom]; for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (e !== el && s.overflow === "visible") continue; if (s.overflow === "visible") continue; const q = e.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); rr = Math.min(rr, q.right); b = Math.min(b, q.bottom); } return Math.max(0, rr - l) * Math.max(0, b - t); };

  // Each run of words and each icon a control shows, with its worst contrast
  const parts = (ctl) => {
    const out = [], one = (el, kind, colors, need, said, r = el.getBoundingClientRect(), pick = Math.max) => {
      const at = [r.left, r.top, r.width, r.height];
      const o = opacity(el); if (o < 0.05 || !colors.length) return;
      const under = grounds(el); if (!under) { out.push({ kind, said, need, ratio: null, at }); return; }
      // An icon in several colors is read by its strongest
      const worst = Math.min(...under.map((g) => pick(...colors.map((c) => ratio(over([c[0], c[1], c[2], c[3] * o], g), g)))));
      out.push({ kind, said, need, ratio: worst, at });
    };
    const walk = document.createTreeWalker(ctl, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode, el = n.parentElement;
      if (!n.data.trim() || el.closest("svg, option, .sr, .sr-only, .visually-hidden") || !shown(el)) continue;
      const range = document.createRange(); range.selectNodeContents(n); const r = range.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || left(el, r) < 6) continue;
      const s = getComputedStyle(el), size = parseFloat(s.fontSize);
      // Words filled with a gradient are read at its faintest stop
      let from = el; while (from && from !== ctl.parentElement && !cut(getComputedStyle(from))) from = from.parentElement;
      const fill = rgba(s.webkitTextFillColor || s.color), stops = from && from !== ctl.parentElement && fill[3] < 0.05 ? (getComputedStyle(from).backgroundImage.match(STOPS) ?? []).map(rgba) : null;
      one(el, "words", stops ?? [fill], size >= 24 || (size >= 18.66 && +s.fontWeight >= 700) ? 3 : 4.5, n.data.trim().replace(/\s+/g, " ").slice(0, 32), r, stops ? Math.min : Math.max);
    }
    if (ctl.matches("input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file]), textarea, select")) {
      const blank = !ctl.value && ctl.placeholder, s = getComputedStyle(ctl, blank ? "::placeholder" : null);
      if (ctl.value || blank) one(ctl, "words", [[...rgba(s.color).slice(0, 3), rgba(s.color)[3] * (blank ? +s.opacity : 1)]], 4.5, blank ? "its placeholder" : "its value");
    }
    for (const svg of ctl.querySelectorAll("svg")) {
      const r = svg.getBoundingClientRect(); if (!shown(svg) || r.width < 4 || r.height < 4 || left(svg, r) < 6) continue;
      const colors = [];
      for (const shape of svg.querySelectorAll("path, circle, rect, line, polyline, polygon, ellipse, text, use")) {
        if (shape.closest("defs, clipPath, mask, symbol, pattern")) continue;
        const s = getComputedStyle(shape); if (s.display === "none" || s.visibility === "hidden" || +s.opacity < 0.05) continue;
        for (const [paint, much] of [[s.fill, s.fillOpacity], [s.stroke, s.strokeOpacity]]) if (paint !== "none" && !paint.startsWith("url") && rgba(paint)[3] * much > 0.05) colors.push([...rgba(paint).slice(0, 3), rgba(paint)[3] * much * s.opacity]);
      }
      one(svg, "icon", colors, 3, "its icon");
    }
    return out;
  };

  // Everything a person could notice about how a control is drawn, itself and up to three boxes around it (a field's ring is often its wrapper's)
  const LOOK = ["color", "backgroundColor", "backgroundImage", "borderTopColor", "borderBottomColor", "borderTopWidth", "outlineStyle", "outlineWidth", "outlineColor", "boxShadow", "textDecorationLine", "textDecorationColor", "opacity", "transform", "filter", "fontWeight"];
  const drawn = (ctl) => { const read = (e, p) => { const s = getComputedStyle(e, p); return LOOK.map((k) => k === "outlineColor" && s.outlineStyle === "none" ? "" : s[k]).join("|"); }; const out = [read(ctl), read(ctl, "::before"), read(ctl, "::after")]; for (let e = ctl.parentElement, i = 0; e && i < 3; e = e.parentElement, i++) out.push(read(e)); for (const c of [...ctl.children].slice(0, 6)) out.push(read(c)); return out.join("\n"); };

  // A drawn box's corners, and the size of what is typed. `odd` is a button or field cornered between square and the products' one size (--r-md):
  // The site had 4px buttons beside everyone else's 8 (December 29, 2026). A box that follows the corners of the one around it is let be
  const shape = (el) => {
    const s = getComputedStyle(el), px = (v) => parseFloat(v) || 0, corner = px(s.borderTopLeftRadius), typed = el.matches("select, textarea, input:not([type=checkbox], [type=radio], [type=file], [type=range], [type=color], [type=button], [type=submit])");
    const boxed = (px(s.borderTopWidth) > 0 && rgba(s.borderTopColor)[3] > 0.1) || rgba(s.backgroundColor)[3] > 0.1, out = { corner: boxed ? corner : null, typed: typed ? px(s.fontSize) : null, odd: null };
    if (!boxed || !corner || !(typed || el.matches("button, [role=button], .btn")) || s.borderTopLeftRadius.includes("%")) return out;
    const probe = document.createElement("i"); probe.style.cssText = "position:absolute;visibility:hidden;border-radius:var(--r-md)"; (el.parentElement ?? document.body).append(probe);
    const one = px(getComputedStyle(probe).borderTopLeftRadius); probe.remove();
    if (one && corner < one * 0.9 && !(px(getComputedStyle(el.parentElement).borderTopLeftRadius) > corner)) out.odd = one;
    return out;
  };

  // Where a control lives, the same for every one like it. What it says of itself (pressed, open, current) is part of it, since each is another look
  const NOISE = /^(in|at-once|js-.*)$/;
  const step = (e) => e.tagName.toLowerCase() + (e.id && e.id.length < 16 && !/\d/.test(e.id) ? `#${e.id}` : "") + [...e.classList].filter((c) => !NOISE.test(c) && !/\d{3}/.test(c)).slice(0, 4).map((c) => `.${c}`).join("");
  const says = (e) => ["aria-pressed", "aria-expanded", "aria-selected", "aria-checked", "aria-current", "aria-invalid", "data-state"].filter((a) => e.hasAttribute(a)).map((a) => `[${a}=${e.getAttribute(a)}]`).join("") + (e.checked ? ":checked" : "") + (e.open || (e.matches("summary") && e.parentElement.open) ? "[open]" : "") + (e.disabled ? ":disabled" : "");
  const path = (el) => { const out = []; for (let e = el, i = 0; e && e !== document.body && i < 4; e = e.parentElement, i++) out.unshift(step(e)); return out.join(" > ") + says(el); };
  const words = (el) => (el.getAttribute("aria-label") || el.innerText || el.value || el.placeholder || el.title || "").trim().replace(/\s+/g, " ").slice(0, 48);

  // Every rule in force that colors something, with nesting written out, as [selector, ...]
  const pieces = (text) => { const out = []; let deep = 0, now = ""; for (const x of text) { if ("([".includes(x)) deep++; if (")]".includes(x)) deep--; if (x === "," && !deep) { out.push(now.trim()); now = ""; } else now += x; } out.push(now.trim()); return out; };
  const HELD = /:(hover|focus-visible|focus-within|focus|active)\b/g, COLORS = ["color", "background-color", "background-image", "background", "fill", "stroke", "opacity"];
  let rules;
  const inForce = () => {
    if (rules) return rules; rules = [];
    const walk = (list, up) => { for (const r of list) { let sel = up; if (r instanceof CSSMediaRule && !matchMedia(r.conditionText).matches) continue; if (r.selectorText) { sel = pieces(r.selectorText).map((x) => (x.includes("&") ? x.replaceAll("&", `:is(${up})`) : up ? `:is(${up}) ${x}` : x)).join(", "); if (COLORS.some((c) => r.style.getPropertyValue(c))) rules.push(...pieces(sel)); } if (r.cssRules) walk(r.cssRules, sel); } };
    for (const s of [...document.styleSheets, ...document.adoptedStyleSheets]) { try { walk(s.cssRules, ""); } catch { /* another site's sheet can't be read */ } }
    return (rules = [...new Set(rules)]);
  };
  // What a rule colors under the pointer without being a control: a row, a card
  const hovered = () => { const out = new Set(); for (const one of inForce()) { const at = one.indexOf(":hover"); if (at < 0) continue; const base = one.slice(0, at).replace(HELD, "").replace(/:not\([^)]*$/, ""); if (!base.trim() || /[\s>+~(]$/.test(base)) continue; try { for (const el of document.querySelectorAll(base)) if (!el.matches(CONTROLS) && !el.closest(CONTROLS) && el !== document.body && el !== document.documentElement) out.add(el); } catch { /* half a selector */ } } return out; };
  // The state classes and attributes a rule gives a control that it isn't in now, as [name, value]
  const WAITING = /^(armed|on|active|open|sel|selected|current|checked|done|pressed|(is|has)-[\w-]+|busy|copied|dragging|over|late|unread|error|bad|ok|warn|now|picked|shown|expanded|collapsed|locked|saved|failed)$/;
  let could;
  const couldBe = (el) => {
    could ??= inForce().flatMap((one) => { const plain = one.replace(HELD, "").replace(/:not\(\s*[,\s]*\)/g, "").replace(/::[\w-]+(\([^)]*\))?/g, ""); return [...plain.matchAll(/\.([\w-]+)|\[(aria-(?:pressed|expanded|selected|checked|current|invalid)|data-state|open)(?:="?([\w-]+)"?)?\]/g)].filter((m) => !m[1] || WAITING.test(m[1])).map((m) => {
      // The whole compound the state sits in, without it: `.roll-btn.armed .roll-name` gives .roll-btn
      const before = plain.slice(0, m.index), after = plain.slice(m.index + m[0].length).match(/^[^\s>+~,)]*/)[0], base = before + after;
      return !base.trim() || /[\s>+~(]$/.test(base) ? null : { base, name: m[1] ? "class" : m[2], value: m[1] ?? m[3] ?? "" };
    }).filter(Boolean); });
    const out = new Map();
    for (const { base, name, value } of could) { if (name === "class" ? el.classList.contains(value) : el.getAttribute(name) === value) continue; try { if (el.matches(base)) out.set(`${name}=${value}`, [name, value]); } catch { /* half a selector */ } }
    return [...out.values()].slice(0, 8);
  };

  const covered = () => [...document.querySelectorAll("dialog:modal, [aria-modal=true]")].filter(shown).pop();
  // While controls are being read, the page's own timers wait: a pressed button that closes itself after four seconds stays pressed
  const wait = self.setTimeout.bind(self), waiting = []; let paused = false;
  self.setTimeout = (f, ms, ...a) => wait(() => { const run = () => (typeof f === "function" ? f(...a) : undefined); if (paused) waiting.push(run); else run(); }, ms);
  let last = 0;
  self.__sc = {
    pause(on) { paused = on; if (!on) for (const run of waiting.splice(0)) run(); },
    // Every control in reach, each marked so DevTools can find it. `press` is what tells two buttons of one look apart
    list(skip) {
      const over = covered(), out = [];
      const rows = hovered();
      for (const el of [...document.querySelectorAll(CONTROLS), ...rows]) {
        const r = el.getBoundingClientRect();
        if (!shown(el) || r.width < 2 || r.height < 2 || el.closest("[inert]") || (skip && el.closest(skip)) || (over && !over.contains(el)) || getComputedStyle(el).position === "absolute" && getComputedStyle(el).clipPath !== "none" && r.width < 3) continue;
        if (!el.dataset.sc) {
          // A ProseMirror editor redraws what someone else marks, mark and all, so it looks away meanwhile
          const editor = el.closest(".ProseMirror")?.editor?.view?.domObserver;
          editor?.stop(); el.dataset.sc = String(++last); editor?.start();
        }
        const look = path(el), row = el.closest("li, tr, article, [role=row], [role=option]");
        out.push({ id: el.dataset.sc, look, row: rows.has(el), could: rows.has(el) ? [] : couldBe(el), words: words(el), press: `${look} ${row ? "" : words(el).replace(/\d+/g, "#")}`, link: el.matches("a[href]"), chosen: el.matches("[aria-pressed=true], [aria-selected=true], [aria-checked=true][role=radio], [aria-current], input[type=radio]:checked"), label: el.matches("[type=checkbox], [type=radio]") && !!el.closest("label"), field: el.matches("select, textarea, input:not([type=checkbox], [type=radio], [type=button], [type=submit])"), off: el.disabled || el.getAttribute("aria-disabled") === "true", ok: el.closest("[data-state-ok]")?.dataset.stateOk });
      }
      return out;
    },
    // Chooses a theme the way another tab does (prefs.js reads the cookie again when the tab comes forward), so what scripts draw follows as well.
    // `keys` is a person on the keyboard: neon1.css shows no focus ring without it
    async look({ pair, mode, effects, rule }, keys) {
      const root = document.documentElement, set = (k, v) => (v ? root.setAttribute(k, v) : root.removeAttribute(k)), is = () => root.dataset.pair === pair && root.dataset.pairMode === mode;
      if (keys) root.setAttribute("data-keys", ""); else root.removeAttribute("data-keys");
      if (is()) return;
      document.cookie = `n1_look=${pair}.${mode}.100.f; path=/`; document.dispatchEvent(new Event("visibilitychange"));
      if (!is()) { set("data-pair", pair); set("data-pair-mode", mode); set("data-effects", effects ? "matrix" : ""); set("data-rule", rule ? "blend" : ""); root.classList.toggle("n1-dark", mode === "dark"); if (root.hasAttribute("data-theme")) root.setAttribute("data-theme", mode); }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    },
    // Reads each as it stands, then in every state class or attribute it could take
    read(ids, could) {
      const now = self.__sc.each(ids);
      for (const [id, list] of could) {
        const el = document.querySelector(`[data-sc="${id}"]`); if (!el) continue;
        for (const [name, value] of list) {
          const was = el.getAttribute(name); if (name === "class") el.classList.add(value); else el.setAttribute(name, value);
          now.push({ ...self.__sc.each([id])[0], as: name === "class" ? `.${value}` : `[${name}${value && `=${value}`}]` });
          if (was === null) el.removeAttribute(name); else el.setAttribute(name, was);
        }
      }
      return now;
    },
    // Puts a state class or attribute on a control until the next call, for a picture of it
    wear(id, as) {
      self.__sc.off?.(); self.__sc.off = null;
      const el = document.querySelector(`[data-sc="${id}"]`), m = /^(?:\.([\w-]+)|\[([\w-]+)(?:=(.*))?\])$/.exec(as ?? ""); if (!el || !m) return;
      const name = m[1] ? "class" : m[2], was = el.getAttribute(name); if (m[1]) el.classList.add(m[1]); else el.setAttribute(name, m[3] ?? "");
      self.__sc.off = () => (was === null ? el.removeAttribute(name) : el.setAttribute(name, was));
    },
    // The strongest contrast in a picture against its commonest color
    async seen(bytes) {
      const map = await createImageBitmap(new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))])), c = Object.assign(document.createElement("canvas"), { width: map.width, height: map.height }).getContext("2d"); c.drawImage(map, 0, 0);
      const d = c.getImageData(0, 0, map.width, map.height).data, n = new Map(); for (let i = 0; i < d.length; i += 4) { const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; n.set(k, (n.get(k) ?? 0) + 1); }
      const rgb = (k) => [k >> 16, (k >> 8) & 255, k & 255], ground = rgb([...n].sort((a, b) => b[1] - a[1])[0][0]);
      // Three pixels at least, so one stray edge doesn't count as ink
      let left = 3; for (const [k, many] of [...n].map(([k, m]) => [ratio(rgb(k), ground), m]).sort((a, b) => b[0] - a[0])) { left -= many; if (left <= 0) return k; } return 1;
    },
    each(ids) {
      return ids.map((id) => {
        const el = document.querySelector(`[data-sc="${id}"]`); if (!el || !shown(el)) return { id, gone: true };
        const r = el.getBoundingClientRect();
        return { id, parts: parts(el), ...shape(el), has: el.matches(":focus"), drawn: drawn(el), box: [r.left + scrollX, r.top + scrollY, r.width, r.height].map((n) => Math.round(n * 10) / 10) };
      });
    },
    // What a press changes: the page, its address, a dialog, a file, or a message
    watch() {
      let n = 0; const seen = new MutationObserver((l) => { n += l.filter((m) => m.attributeName !== "data-sc").length; });
      seen.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
      const at = location.href, open = window.open; window.open = () => { n++; return null; }; window.print = () => { n++; };
      // A form with something missing says so in the browser's own bubble, which no page can see, and some buttons only scroll to a place
      const missing = () => { n++; }; for (const e of ["invalid", "scroll"]) document.addEventListener(e, missing, true);
      // Nor can it see the system's own file window, or a file being saved
      const { click: choose } = HTMLInputElement.prototype, { click: follow } = HTMLAnchorElement.prototype;
      HTMLInputElement.prototype.click = function () { if (this.type === "file") n++; else choose.call(this); };
      HTMLAnchorElement.prototype.click = function () { n++; if (!this.hasAttribute("download")) follow.call(this); };
      return self.__scDone = () => { seen.disconnect(); window.open = open; for (const e of ["invalid", "scroll"]) document.removeEventListener(e, missing, true); HTMLInputElement.prototype.click = choose; HTMLAnchorElement.prototype.click = follow; return n + (location.href !== at); };
    },
    path: (id) => { const el = document.querySelector(`[data-sc="${id}"]`); return el && shown(el) ? path(el) : null; },
  };
}


/** Opens DevTools on a page, to hold states on its controls */
export async function hands(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable"); await cdp.send("CSS.enable");
  // Asked for once: asking again would give every node a new number, and a state held by its old one could never be let go
  const { root } = await cdp.send("DOM.getDocument", { depth: -1, pierce: false });
  let held = new Set();
  return {
    // Holds `on` for these controls and everything around each, as a real pointer does; whatever was held before is let go
    async hold(ids, on) {
      const want = new Map(), wanted = new Set(ids);
      const visit = (node, up) => {
        const at = node.attributes?.indexOf("data-sc") ?? -1, line = [...up, node.nodeId];
        if (at >= 0 && wanted.has(node.attributes[at + 1])) {
          want.set(node.nodeId, on);
          const around = on.flatMap((s) => (s === "hover" || s === "active" ? [s] : s === "focus" ? ["focus-within"] : []));
          for (const id of up) if (!want.has(id)) want.set(id, around);
        }
        for (const child of node.children ?? []) if (child.nodeType === 1) visit(child, line);
      };
      const html = root.children?.find((n) => n.nodeName === "HTML"); if (html) visit(html, []);
      const calls = [];
      for (const id of held) if (!want.has(id)) calls.push([id, []]);
      if (on.length || held.size) for (const [id, s] of want) calls.push([id, s]);
      held = on.length ? new Set(want.keys()) : new Set();
      await Promise.all(calls.map(([nodeId, forcedPseudoClasses]) => cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses }).catch(() => {})));
    },
    close: () => cdp.detach().catch(() => {}),
  };
}


/** Puts these controls in every state and theme, and gives what is wrong with each. `after` says what was done to them first */
export async function judge(page, hand, controls, { looks, touch, after = "", pictures = null }) {
  const could = controls.filter((c) => c.could.length).map((c) => [c.id, c.could]), ids = controls.map((c) => c.id), by = new Map(controls.map((c) => [c.id, c])), rest = new Map(), found = [], sum = { readings: 0, pictures: 0 };
  const states = STATES.filter((s) => !touch || s.touch);
  // The press left real focus behind, which would make every look a focused one. The pause keeps what listens for the focus leaving from acting
  await page.evaluate(() => self.__sc.pause(true));
  // Theme by theme, since a new theme redraws the whole page and a new state only these controls
  for (const look of looks) {
    for (const state of states) {
      await hand.hold(ids, state.on);
      const rows = await page.evaluate(async ([l, i, more, keys]) => { await self.__sc.look(l, keys); return self.__sc.read(i, more); }, [look, ids, could, state.name === "focused"]);
      for (const row of rows) {
        const c = by.get(row.id), where = { look: look.name, state: after ? `${after}, ${state.name}` : state.name };
        if (row.gone) continue;
        const add = (rule, detail, worst, p) => c.ok?.startsWith(`${rule}:`) || found.push({ rule, at: c.look, id: c.id, words: c.words, detail, worst, said: p?.said, need: p?.need, as: row.as, ...where });
        // A state tried on by hand may be one the page never pairs with this place, so only words or an icon that all but go are reported
        if (row.as) {
          const was = rest.get(`${row.id} ${look.name}`)?.parts ?? [];
          for (const p of row.parts) { const then = was.find((q) => q.said === p.said); sum.readings++; if (p.ratio !== null && !c.off && p.ratio < 1.8 && (!then || then.ratio > p.ratio + 0.3)) add("vanishes", `${p.said === "its icon" ? p.said : `"${p.said}"`} at ${p.ratio.toFixed(2)} to 1 with ${row.as}, needs ${p.need}`, p.ratio, p); }
          continue;
        }
        for (const p of row.parts) {
          sum.readings++;
          if (p.ratio === null) sum.over = (sum.over ?? 0) + 1;
          else if (!c.off && p.ratio < p.need - 0.02) add(p.ratio < 1.5 ? "vanishes" : "hard to read", `${p.said === "its icon" || p.said.startsWith("its ") ? p.said : `"${p.said}"`} at ${p.ratio.toFixed(2)} to 1, needs ${p.need}`, p.ratio, p);
        }
        const key = `${row.id} ${look.name}`;
        if (!state.on.length) {
          rest.set(key, row);
          // Safari zooms the whole page in on a field whose words are under 16px
          if (touch && row.typed && row.typed < 15.9) add("zooms an iPhone", `its words are ${row.typed}px, needs 16`);
          if (row.odd) add("odd corners", `${row.corner}px, where buttons and fields have ${row.odd}px`);
          continue;
        }
        const was = rest.get(key); if (!was || c.off) continue;
        if (!c.row && was.corner !== null && row.corner !== null && Math.abs(was.corner - row.corner) > 0.5) add("changes shape", `its corners go from ${was.corner}px to ${row.corner}px`);
        const had = was.parts.length, has = row.parts.length;
        if (has < had) add("loses a part", `${had - has} of its ${had} words and icons go`);
        const moved = Math.max(...row.box.map((n, i) => Math.abs(n - was.box[i])));
        if (state.name !== "held down" && moved > 2.5) add("moves", `by ${moved.toFixed(1)}px`);
        if (state.name === "focused" && !c.row && !was.has && row.drawn === was.drawn) add("shows no focus", "looks the same with and without it");
      }
    }
  }
  // A page that moves on its own (a chat, a clock) looks like a control that moves. Each such finding is asked again by itself: at rest, in the
  // state, and at rest once more, and it stands only if the two rests agree
  const sure = [], asked = new Map(), HOW = { moves: 1, "loses a part": 1, "shows no focus": 1 };
  // Styles say what a word stands on only through what it's inside. Words laid over a bar beside them, or under a picture, stand on something else,
  // so each unreadable part is photographed once, at its worst, and dropped if the picture can be read
  const worst = new Map(), pic = (f) => `${f.id} ${f.said} ${f.as ?? ""}`;
  for (const f of found) if (f.said && f.worst < (worst.get(pic(f))?.worst ?? 99)) worst.set(pic(f), f);
  for (const [key, f] of worst) {
    const l = looks.find((x) => x.name === f.look), state = STATES.find((s) => f.state === s.name || f.state.endsWith(`, ${s.name}`));
    try {
      await hand.hold([f.id], state.on);
      const at = await page.evaluate(async ([k, id, as, said, keys]) => { await self.__sc.look(k, keys); self.__sc.wear(id, as); const el = document.querySelector(`[data-sc="${id}"]`); el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }); return self.__sc.each([id])[0].parts?.find((p) => p.said === said)?.at; }, [l, f.id, f.as, f.said, state.name === "focused"]);
      if (!at) continue;
      const clip = { x: Math.max(0, at[0]), y: Math.max(0, at[1]), width: Math.max(2, at[2]), height: Math.max(2, at[3]) };
      const shot = await page.screenshot({ clip, animations: "allow" }); sum.pictures++;
      const real = await page.evaluate((b) => self.__sc.seen(b), shot.toString("base64"));
      if (real >= f.need) worst.set(key, null);
    } catch { /* off the window: the styles' answer stands */ } finally { await page.evaluate(() => self.__sc.wear()).catch(() => {}); }
  }
  for (const f of found) {
    if (f.said && worst.get(pic(f)) === null) continue;
    if (!HOW[f.rule]) { sure.push(f); continue; }
    const key = `${f.rule} ${f.id} ${f.state}`;
    if (!asked.has(key)) {
      const state = STATES.find((s) => f.state.endsWith(s.name)), l = looks.find((x) => x.name === f.look);
      const read = async (on) => { await hand.hold([f.id], on); return (await page.evaluate(async ([k, i, keys]) => { await self.__sc.look(k, keys); return self.__sc.each([i]); }, [l, f.id, state.name === "focused"]))[0]; };
      const a = await read([]), b = await read(state.on), c = await read([]);
      const same = !a.gone && !b.gone && !c.gone && a.drawn === c.drawn && a.box.every((n, i) => Math.abs(n - c.box[i]) < 0.6);
      asked.set(key, same && (f.rule === "moves" ? Math.max(...b.box.map((n, i) => Math.abs(n - a.box[i]))) > 2.5 : f.rule === "loses a part" ? b.parts.length < a.parts.length : a.drawn === b.drawn));
    }
    if (asked.get(key)) sure.push(f);
  }
  // For a person to look over: each control at rest and under the pointer, or held down on a phone, in every theme
  if (pictures) for (const look of looks) for (const state of states.filter((s) => ["resting", touch ? "held down" : "hovered"].includes(s.name))) {
    for (const c of controls) try {
      await hand.hold([c.id], state.on);
      const at = await page.evaluate(async ([l, id]) => { await self.__sc.look(l, false); const el = document.querySelector(`[data-sc="${id}"]`); el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" }); const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }, [look, c.id]);
      const clip = { x: Math.max(0, at[0] - 8), y: Math.max(0, at[1] - 8), width: Math.min(360, at[2] + 16), height: Math.min(120, at[3] + 16) };
      pictures.push({ look: look.name, state: state.name, id: c.id, png: (await page.screenshot({ clip })).toString("base64") });
    } catch { /* gone, or off the window */ }
  }
  await hand.hold(ids, []); await page.evaluate(() => { self.__sc.pause(false); });
  return { found: sure, ...sum };
}
