// src/app/public/shared/chat-tabs.js - The row of folder tabs in the chat window (shared/chat.js), and the drawings in its head.
//
// It only draws: chat.js says which tabs there are and hears what was pressed. The open tab takes the room that is left,
// the others stay small, and the ones that don't fit wait under "...". A tab's shape is a path, redrawn as its width eases,
// so the feet and corners never stretch.

const SVG = "http://www.w3.org/2000/svg";
const OWN_EXIT = Symbol.for("n1.leaving");

// Widths in pixels at Controls 100: a small tab, how far each tab reaches over the one on its left, and the least and the most the open one takes
const SMALL = 48, TOUCH = 58, LAP = 14, OPEN = 150, WIDE = 300;
// How long a finger rests on a small tab before its full name shows, and how long the name stays
const HOLD_MS = 400, STAY_MS = 1200;

function make(tag, cls, text, attrs = {}) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

const DRAWN = {
  x: ["M6 6l12 12M18 6L6 18"],
  plus: ["M12 5v14M5 12h14"],
  more: ["M5 12v.1M12 12v.1M19 12v.1"],
  info: ["M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 11v5", "M12 7.6v.1"],
  cog: ["M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"],
  group: ["M5.8 8a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0-6.4 0M3 19c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 13.8c2.1.7 3.5 2.6 3.5 5.2"],
};
/** One of the window's line drawings, in the text color */
export function icon(name) {
  const svg = document.createElementNS(SVG, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", "aria-hidden": "true", class: `n1chat-icon n1chat-icon-${name}` })) svg.setAttribute(k, v);
  for (const d of DRAWN[name]) { const path = document.createElementNS(SVG, "path"); path.setAttribute("d", d); svg.append(path); }
  return svg;
}

// ---- Initials in a round or square icon, centered by their painted letters ----

// Letters are drawn, not laid out: a browser rounds a line of text to whole pixels, and letters sit unevenly inside the width they
// advance. So the paint is measured, and the text is put where its middle is the icon's
let brush = null;
/** Puts the letters of a drawn icon (face()) in its middle: across by their own paint, up and down by a capital's height */
export function centerLetters(text) {
  const css = getComputedStyle(text);
  brush ??= document.createElement("canvas").getContext("2d");
  if (!brush) return;
  brush.font = `${css.fontStyle} ${css.fontWeight} 100px ${css.fontFamily}`;
  const size = Number(text.getAttribute("font-size")) / 100, m = brush.measureText(text.textContent), cap = brush.measureText("H");
  text.setAttribute("x", (12 - ((m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2) * size).toFixed(3));
  text.setAttribute("y", (12 + ((cap.actualBoundingBoxAscent - cap.actualBoundingBoxDescent) / 2) * size).toFixed(3));
}
/** What a small tab shows: { text } for a number, { initials, square } for a person or an organization, { icon } for a drawing */
export function face(spec) {
  if (spec.icon) { const box = make("span", "n1chat-face"); box.append(icon(spec.icon)); return box; }
  if (!spec.initials) return make("span", "n1chat-face n1chat-face-text", spec.text);
  const box = make("span", `n1chat-face n1chat-face-${spec.square ? "org" : "person"}`);
  const svg = document.createElementNS(SVG, "svg"), letters = document.createElementNS(SVG, "text");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", "aria-hidden": "true" })) svg.setAttribute(k, v);
  for (const [k, v] of Object.entries({ "font-size": "11", x: "4", y: "16" })) letters.setAttribute(k, v);
  letters.textContent = spec.initials;
  svg.append(letters);
  box.append(svg);
  return box;
}

// ---- The folder: feet curve out at the base, the sides lean in, and the corners round over ----
function outline(w, h) {
  const k = Math.min(1, w / 44), l = (n) => +(n * k).toFixed(2), r = (n) => +(w - n * k).toFixed(2);
  return `M0 ${h}C${l(5)} ${h} ${l(7)} ${h - 2} ${l(7.8)} ${h - 7}L${l(10)} 9C${l(11)} 3.2 ${l(13.5)} .8 ${l(19)} .8H${r(19)}C${r(13.5)} .8 ${r(11)} 3.2 ${r(10)} 9L${r(7.8)} ${h - 7}C${r(7)} ${h - 2} ${r(5)} ${h} ${w} ${h}`;
}
function trace(node) {
  const w = node.offsetWidth, h = node.offsetHeight - .5;
  if (w < 2) return;
  const d = outline(w, h), [ground, line] = node.querySelectorAll(".n1chat-folder path");
  ground.setAttribute("d", `${d}V${h + 1}H0Z`);
  line.setAttribute("d", d);
}

/**
 * The row. `panel` is the window, for the name that shows over it. Each tab given to `draw` is
 * { id, kind, title, name, face, count, arrived }: `name` is what a screen reader says, `arrived` is true once when a title was just written.
 */
export function tabRow({ panel, pick, shut, add, more }) {
  const el = make("div", "n1chat-bar", null, { "data-content": "" });
  // A group of buttons, one marked current: a tab list may hold only tabs, and each of these has a close button that a screen reader on a phone must reach
  const list = make("div", "n1chat-tabs", null, { role: "group", "aria-label": "Open chats" });
  const end = make("div", "n1chat-bar-end");
  const rest = make("button", "n1chat-tool n1chat-more", null, { type: "button", "aria-label": "More open chats", hidden: "" });
  const plus = make("button", "n1chat-tool n1chat-plus", null, { type: "button", "aria-label": "New chat" });
  rest.append(icon("more"));
  plus.append(icon("plus"));
  end.append(rest, plus);
  el.append(list, end);
  // The band of the open tab's color that the folder opens into
  const lip = make("div", "n1chat-lip", null, { "aria-hidden": "true" });
  const nodes = new Map();
  let tabs = [], current = null, away = [], held = false;
  rest.addEventListener("click", () => more(rest));
  plus.addEventListener("click", () => add());

  // Width by width as it eases, so the drawn edge is right in every frame
  const sizes = new ResizeObserver((all) => { for (const { target } of all) target === el ? lay() : trace(target); });
  sizes.observe(el);

  function lay() {
    if (!el.clientWidth) return;
    // A length the stylesheet sets to 100px at Controls 100 says how large Controls is
    const css = getComputedStyle(el), k = parseFloat(css.scrollMarginTop) / 100 || 1, touch = css.getPropertyValue("--touch").trim() === "1";
    const small = Math.round((touch ? TOUCH : SMALL) * k), lap = Math.round(LAP * k), button = plus.offsetWidth;
    const room = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - button - 2;
    const at = tabs.findIndex((t) => t.id === current);
    const fits = (spare) => Math.max(0, Math.floor((room - Math.min(OPEN * k, room) - spare) / (small - lap)));
    let n = fits(0);
    if (tabs.length - 1 > n) n = fits(button);
    // The neighbors nearest the open tab stay, from both sides
    let from = at, to = at;
    while (to - from < n && (from > 0 || to < tabs.length - 1)) {
      if (from > 0 && (at - from <= to - at || to === tabs.length - 1)) from--; else to++;
    }
    away = tabs.filter((_, i) => i < from || i > to);
    const open = Math.min(room - (away.length ? button : 0) - (to - from) * (small - lap), WIDE * k);
    tabs.forEach((t, i) => {
      const node = nodes.get(t.id), off = i < from || i > to;
      node.style.width = `${off ? 0 : i === at ? open : small}px`;
      node.style.marginRight = off ? "0px" : `${-lap}px`;
      node.classList.toggle("n1chat-away", off);
      node.inert = off;
    });
    rest.hidden = !away.length;
  }

  function draw(next, open) {
    tabs = next;
    current = open;
    const still = el.offsetWidth === 0 || !nodes.size;
    for (const [id, node] of nodes) if (!tabs.some((t) => t.id === id)) {
      nodes.delete(id);
      sizes.unobserve(node);
      // It narrows to nothing by itself, so the shared watcher leaves it alone (shared/ui/changes.js)
      node[OWN_EXIT] = true;
      node.inert = true;
      node.classList.add("n1chat-away");
      Object.assign(node.style, { width: "0px", marginRight: "0px" });
      const gone = () => node.remove();
      const ms = still ? 0 : Math.max(0, ...getComputedStyle(node).transitionDuration.split(",").map(parseFloat)) * 1000;
      ms ? setTimeout(gone, ms + 20) : gone();
    }
    let before = null;
    for (const t of tabs) {
      let node = nodes.get(t.id);
      if (!node) {
        node = make("div", "n1chat-tab", null, { "data-motion-ok": "width" });
        const svg = document.createElementNS(SVG, "svg");
        svg.setAttribute("class", "n1chat-folder");
        svg.setAttribute("aria-hidden", "true");
        svg.append(document.createElementNS(SVG, "path"), document.createElementNS(SVG, "path"));
        const hit = make("button", "n1chat-tab-hit", null, { type: "button" });
        const x = make("button", "n1chat-tab-x", null, { type: "button", tabindex: "-1" });
        x.append(icon("x"));
        hit.addEventListener("click", () => { if (held) { held = false; return; } say(null); pick(t.id); });
        x.addEventListener("click", () => shut(t.id));
        node.append(svg, hit, x);
        if (!still) node.style.width = "0px";
        nodes.set(t.id, node);
        before ? before.after(node) : list.prepend(node);
        sizes.observe(node);
        node.offsetWidth; // the start of its ease
      } else if (before ? before.nextSibling !== node : list.firstChild !== node) before ? before.after(node) : list.prepend(node);
      before = node;
      const on = t.id === open, [, hit, x] = node.children;
      node.dataset.kind = t.kind;
      node.classList.toggle("n1chat-tab-on", on);
      on ? hit.setAttribute("aria-current", "true") : hit.removeAttribute("aria-current");
      hit.tabIndex = on ? 0 : -1;
      // The open tab is named by its own title; a small one, which shows a number or initials, by its full name
      on ? hit.removeAttribute("aria-label") : hit.setAttribute("aria-label", t.name);
      x.setAttribute("aria-label", `Close ${t.title}`);
      const look = JSON.stringify([t.title, t.face, t.count]);
      if (node.dataset.look === look) continue;
      const was = hit.querySelector(".n1chat-tab-name")?.textContent;
      node.dataset.look = look;
      const mark = face(t.face);
      mark.setAttribute("aria-hidden", "true");
      const title = make("span", "n1chat-tab-name", t.title);
      if (was !== undefined && was !== t.title) title.classList.add(t.arrived ? "n1chat-written" : "n1chat-renamed");
      hit.replaceChildren(mark, title);
      if (t.face.initials) centerLetters(mark.querySelector("text"));
      if (t.count > 0) hit.append(make("b", "n1chat-badge n1chat-tab-count", t.count > 9 ? "9+" : String(t.count), { "aria-hidden": "true" }));
    }
    lip.dataset.kind = tabs.find((t) => t.id === open)?.kind ?? "";
    el.dataset.kind = lip.dataset.kind;
    lay();
  }

  // A font that arrives late has other letters, so the initials are measured again
  document.fonts?.addEventListener?.("loadingdone", () => { for (const span of panel.querySelectorAll(".n1chat-face text")) centerLetters(span); });

  // ---- A small tab's full name: on hover, on keyboard focus, or under a resting finger ----
  let tip = null, timer = 0;
  function say(node) {
    tip?.remove();
    tip = null;
    const t = node && tabs.find((x) => nodes.get(x.id) === node);
    if (!t || t.id === current) return;
    tip = make("div", "n1chat-tip", t.name, { "aria-hidden": "true" });
    tip[OWN_EXIT] = true;
    panel.append(tip);
    const a = node.getBoundingClientRect(), b = panel.getBoundingClientRect();
    tip.style.top = `${a.bottom - b.top + 4}px`;
    tip.style.left = `${Math.max(6, Math.min(b.width - tip.offsetWidth - 8, a.left - b.left))}px`;
  }
  const of = (e) => (e.target instanceof Element ? e.target.closest(".n1chat-tab") : null);
  list.addEventListener("pointerover", (e) => { if (e.pointerType === "mouse") say(of(e)); });
  list.addEventListener("pointerleave", () => say(null));
  list.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) say(of(e)); });
  list.addEventListener("focusout", () => say(null));
  list.addEventListener("pointerdown", (e) => {
    held = false;
    if (e.pointerType === "mouse") return;
    const node = of(e);
    timer = setTimeout(() => { held = !node?.classList.contains("n1chat-tab-on"); say(node); }, HOLD_MS);
  });
  for (const type of ["pointerup", "pointercancel"]) list.addEventListener(type, () => { clearTimeout(timer); if (held) setTimeout(() => say(null), STAY_MS); });
  list.addEventListener("contextmenu", (e) => { if (held) e.preventDefault(); });

  // ---- Keys, as the W3C's tabs pattern has them: arrows, Home, and End move; Delete closes ----
  const focus = () => nodes.get(current)?.children[1].focus({ preventScroll: true });
  list.addEventListener("keydown", (e) => {
    const at = tabs.findIndex((t) => t.id === current), n = tabs.length;
    const to = { ArrowRight: (at + 1) % n, ArrowLeft: (at - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); pick(tabs[to].id); focus(); }
    else if (e.key === "Delete") { e.preventDefault(); shut(current, true); }
  });

  return { el, lip, draw, focus, fit: lay, away: () => away, hush: () => say(null) };
}
