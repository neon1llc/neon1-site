// src/app/public/shared/chat.js - Neo, neon1's assistant window, shared by the site and 1NEON.
//
// Answers come from neon1-chat at /chat/api/chat on this origin, so the strict CSP needs no
// exceptions. Replies are built as DOM nodes, never HTML: paragraphs, "- " lists, and
// Markdown links to http(s), mailto, and tel only. Chats sit in folder tabs (shared/chat-tabs.js).
// They last as long as the page, or stay in this browser where the host asks for it (shared/chat-save.js).

import { tabRow, icon, face, centerLetters } from "./chat-tabs.js";
import * as saved from "./chat-save.js";
import { corner, look, TEXT } from "./chat-size.js";

const ENDPOINT = "/chat/api/chat";

// The conversation contract shared with the API (neon1-chat app/src/contract.mjs); change both
// together, the API first. Turns alternate visitor and Neo, start and end with the visitor, and
// number at most `turns`; each is at most `chars` characters after trimming, whoever wrote it;
// together they hold at most `total`. Characters are string length, as maxlength counts them
const LIMITS = { turns: 11, chars: 1200, total: 6000 };

// How long one question may wait. The API gives up at 15 seconds with a clear message, so this
// only fires when that message can't arrive (a dropped connection, say)
const DEADLINE_MS = 25000;

// A script that puts away its own scenery says so, or shared/ui/changes.js plays a second, fading copy of it
const OWN_EXIT = Symbol.for("n1.leaving");

// Longest open and close animations, plus a margin: each completes on time even when the browser
// never reports its end (cancelled, hidden by an overlay, motion turned off, or no stylesheet)
const GROW_MS = 1000;
const FOLD_MS = 450;

// Starting points for a first-time visitor, and the ways to reach a person
const SUGGESTIONS = ["What does neon1 do?", "How does a project work?", "What is 1NEON?", "When are you available?"];
const BOOKING = "https://calendly.com/book-neon1/initial";
const SIGNUP = "/1NEON/?signup=1";
const EMAIL = "mailto:hello@neon1.tech";
const PHONE = "tel:+14243263661";

const SVG = "http://www.w3.org/2000/svg";
const motion = matchMedia("(prefers-reduced-motion: reduce)");
// Read at each use, so a change to the setting applies without a reload
const reduce = () => motion.matches;

// The invisible bot check (Cloudflare Turnstile). The API's health answer carries the site key only
// while the check is on, and nothing from Cloudflare loads until then and until Neo is opened
const TURNSTILE = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
// How long a question waits for a token before going without one
const TOKEN_MS = 4000;

let turnstileScript = null;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  turnstileScript ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const failed = () => { turnstileScript = null; script.remove(); reject(new Error("turnstile")); };
    Object.assign(script, { src: TURNSTILE, async: true, onload: () => (window.turnstile ? resolve(window.turnstile) : failed()), onerror: failed });
    document.head.append(script);
  });
  return turnstileScript;
}

// What goes up with a question: the pass from an earlier answer, else a fresh token, else nothing.
// The API answers either way, so a check that can't load never silences Neo
function botCheck(endpoint, host) {
  let pass = "", token = "", widget = null, starting = null, off = false, own = null;
  let waiting = [];
  // Counted from the start, not once the check has loaded: a suggested question can be picked before that.
  // Counts as watch() in js/check/solve.js does
  const seen = { keys: 0, pointers: 0, touches: 0 };
  document.addEventListener("keydown", () => seen.keys++);
  document.addEventListener("pointerdown", (e) => (e.pointerType === "touch" ? seen.touches++ : seen.pointers++));
  document.addEventListener("click", (e) => { if (e.isTrusted) seen.pointers++; });
  const settle = (value) => { token = value; for (const done of waiting.splice(0)) done(value); };
  async function start() {
    const res = await fetch(endpoint.replace(/chat$/, "health"), { signal: AbortSignal.timeout(TOKEN_MS) });
    const health = res.ok ? await res.json() : {};
    // neon1's own check (js/check/) where the API says so; loaded only then, and takes Turnstile's place. Never inside
    // 1NEON, whose people have signed in: a question from there uses the allowance for unchecked ones
    if (health.verify && location.pathname.startsWith("/1NEON")) { off = true; return; }
    if (health.verify) {
      const [{ solve }, { FACES }] = await Promise.all([import("/js/check/solve.js"), import("/js/check/faces.js"), sheet("/css/check.css")]);
      own = { solve, FACES, signals: () => ({ ...seen, webdriver: navigator.webdriver === true }) };
      return;
    }
    const key = health.check;
    if (!key) { off = res.ok; return; }
    const turnstile = await loadTurnstile();
    widget = turnstile.render(host, {
      sitekey: key,
      action: "neo",
      size: "flexible",
      appearance: "interaction-only",
      callback: settle,
      "expired-callback": () => (token = ""),
      "error-callback": () => { settle(""); return true; },
    });
  }
  // Once at a time; a failure is tried again at the next opening or question
  const prepare = () => {
    if (off || own || widget !== null) return Promise.resolve();
    return (starting ??= start().catch(() => {}).finally(() => (starting = null)));
  };
  // A new challenge for one question, undefined when none can be had
  async function ask() {
    const res = await fetch(endpoint.replace(/chat$/, "challenge"), { signal: AbortSignal.timeout(TOKEN_MS) }).catch(() => null);
    return res?.ok ? (await res.json()).challenge : undefined;
  }
  // The answer to one challenge, with the puzzle first when it carries one. null: the visitor closed it
  async function solved(challenge) {
    const answer = challenge.puzzle ? await own.FACES[challenge.puzzle.face](challenge.puzzle, { byCode: true }) : undefined;
    if (challenge.puzzle && answer === undefined) return null;
    // The emailed code instead: once the address is proven, the next challenge carries no puzzle
    if (answer === "code") {
      const { humanCheck } = await import("/js/check/flow.js");
      if (!(await humanCheck(host, "neo").verify())) return null;
      const next = await ask();
      return next ? solved(next) : {};
    }
    let monitoring;
    try { monitoring = localStorage.getItem("neon1.privacy") !== "off"; } catch { monitoring = true; }
    return { verify: { id: challenge.id, nonce: await own.solve(challenge, "neo"), ...(answer === undefined ? {} : { answer }), ...(monitoring ? { signals: own.signals() } : { monitoring }) } };
  }
  async function fields() {
    // A pass starts with the time it runs out
    if (pass && Number(pass.split(".")[0]) * 1000 > Date.now() + DEADLINE_MS) return { pass };
    pass = "";
    await Promise.race([prepare(), new Promise((r) => setTimeout(r, TOKEN_MS))]);
    if (own) {
      // A challenge that can't be had leaves the question to the unchecked allowance
      const challenge = await ask();
      return challenge ? solved(challenge) : {};
    }
    if (widget === null) return {};
    const value = token || (await new Promise((done) => { waiting.push(done); setTimeout(() => done(""), TOKEN_MS); }));
    return value ? { check: value } : {};
  }
  // A token is good once. After each answer keep the new pass, or drop one the API didn't take
  function answered(sent, data) {
    if (data.pass) pass = data.pass;
    else if (data.unchecked || data.code === "unchecked") pass = "";
    if (sent.check) { token = ""; if (widget !== null) window.turnstile.reset(widget); }
  }
  return { prepare, fields, answered, solved };
}

// A stylesheet added once, from this origin
function sheet(href) {
  if (document.querySelector(`link[href="${href}"]`)) return Promise.resolve();
  return new Promise((done) => document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href, onload: done, onerror: done })));
}

// Small element helper: tag, class, text, and attributes
function el(tag, cls, text, attrs = {}) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

// The bug's line drawing, the one the footer's and 1NEON's "report a bug" use (16px grid, outline, current text color)
function bugMark() {
  const svg = document.createElementNS(SVG, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 -.55 16 16", "aria-hidden": "true", class: "n1chat-bugmark ink-x" })) svg.setAttribute(k, v);
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", "M5.5 5.2V4a2.5 2.5 0 0 1 5 0v1.2M4.4 6.2h7.2v3.6a3.6 3.6 0 0 1-7.2 0zM8 6.4v7M1.8 7.6l2.6.9M14.2 7.6l-2.6.9M2.2 12.2l2.5-1.2M13.8 12.2 11.3 11");
  svg.append(path);
  return svg;
}

// The speech bubble the footer's "feedback" uses, in the same 16px outline style
function feedbackMark() {
  const svg = document.createElementNS(SVG, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 16 16", "aria-hidden": "true", class: "n1chat-bugmark ink-x" })) svg.setAttribute(k, v);
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", "M2.5 3h11v7.2H8.4L5.2 13v-2.8H2.5zM5.4 5.8h5.2M5.4 7.6h3.2");
  svg.append(path);
  return svg;
}

// The neon1 mark (the site logo's eight arcs), drawn in the current text color
function mark() {
  const svg = document.createElementNS(SVG, "svg");
  for (const [k, v] of Object.entries({ viewBox: "3 4 58 58", fill: "none", stroke: "currentColor", "stroke-width": "3.4", "stroke-linecap": "round", "aria-hidden": "true", class: "n1chat-mark" })) svg.setAttribute(k, v);
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", "M6 6a24 24 0 0 1 24 24v30M6 12a18 18 0 0 1 18 18v30M6 18a12 12 0 0 1 12 12v30M6 24a6 6 0 0 1 6 6v30M34 6a24 24 0 0 1 24 24v30M34 12a18 18 0 0 1 18 18v30M34 18a12 12 0 0 1 12 12v30M34 24a6 6 0 0 1 6 6v30");
  svg.append(path);
  return svg;
}

// ---- The history: what goes up with each question ----

// Markdown links and bare URLs: a cut inside one would leave a broken or wrong link
const LINKISH = /\[[^\]]*\]\([^)\s]*\)|(?:https?:\/\/|mailto:|tel:)\S+/g;

// The API's rule for a reply too long for the history (contract.mjs clip): cut at the last
// sentence end, else the last space, never inside a link, with "…" marking a mid-sentence cut.
// The API already keeps replies this short; this keeps the history valid if one isn't
function clip(text, max) {
  if (text.length <= max) return text;
  const room = max - 1;
  const spans = [...text.matchAll(LINKISH)].map((m) => [m.index, m.index + m[0].length]);
  // A cut point is free when it falls outside every link
  const free = (i) => !spans.some(([a, b]) => i > a && i < b);
  let sentence = -1, space = -1;
  for (let i = room; i > 0; i--) {
    if (!free(i)) continue;
    // Chinese puts no space after a sentence
    if (sentence < 0 && (/[。！？]/.test(text[i - 1]) || (/[.!?]/.test(text[i - 1]) && (i === text.length || /\s/.test(text[i]))))) sentence = i;
    if (space < 0 && /\s/.test(text[i])) space = i;
    if (sentence >= 0) break;
  }
  if (sentence >= room / 2) return text.slice(0, sentence).trimEnd();
  // A space far back, as in Chinese or before one long word, would throw most of the text away
  let cut = space >= room / 2 ? space : (spans.find(([a, b]) => room > a && room < b)?.[0] ?? room);
  if (/[\uD800-\uDBFF]/.test(text[cut - 1] ?? "")) cut--;
  return `${text.slice(0, cut).trimEnd()}…`;
}

// The turns to send: the kept history plus the new question, dropping the oldest question and
// answer together until the turn count and total fit. The history holds whole pairs and the
// question fits on its own, so the newest question always goes up and the order stays valid
function fit(history, question) {
  const turns = [...history, { role: "user", content: question }];
  // Characters across every kept turn
  const size = () => turns.reduce((n, t) => n + t.content.length, 0);
  while (turns.length > LIMITS.turns || size() > LIMITS.total) turns.splice(0, 2);
  return turns;
}

// A chat's name when the API sent none: the question's first words, without the ones every question starts with
function named(question) {
  const words = question.replace(/\s+/g, " ").trim().replace(/[?.!]+$/, "");
  const core = words.replace(/^(?:(?:please|hi|hello|hey)[, ]+)?(?:(?:can|could|would) you (?:tell me |explain )?|tell me |what(?:'s| is| are) |how (?:do|does|can|would) (?:i|we|you) |do you |i (?:want|need) to )/i, "") || words;
  const short = core.replace(/^(?:a|an|the|my|our) /i, "").split(" ").slice(0, 5).join(" ").slice(0, 40).trim();
  return short ? short[0].toUpperCase() + short.slice(1) : "Chat";
}

// ---- Reply rendering: inline links, then paragraphs and lists ----

const LINK = /\[([^\]]+)\]\(((?:https?:\/\/|mailto:|tel:)[^\s)]+)\)|(https?:\/\/[^\s<>"')]+[^\s<>"').,;:!?])/g;

// Long bare URLs show as their host and the start of the path
function short(url) {
  const text = url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return text.length > 30 ? `${text.slice(0, 28)}…` : text;
}

// Appends text with its Markdown and bare links turned into anchors; outside links open in a new tab
function inline(target, text) {
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    target.append(text.slice(last, m.index));
    const href = m[2] ?? m[3];
    // The last word carries the arrow and never parts from it at a line break (as css/frame.css a.ext .ext-end)
    const label = m[1] ?? short(m[3]);
    const cut = label.lastIndexOf(" ") + 1;
    const a = el("a", "n1chat-link", label.slice(0, cut), { href });
    a.append(el("span", "n1chat-end", label.slice(cut)));
    if (href.startsWith("http")) Object.assign(a, { target: "_blank", rel: "noopener" });
    target.append(a);
    last = m.index + m[0].length;
  }
  target.append(text.slice(last));
}

// Blank lines split paragraphs; a run of "- " lines becomes one list
function render(target, text) {
  for (const block of text.trim().split(/\n\s*\n/)) {
    const lines = block.split("\n").filter((line) => line.trim());
    let list = null, para = null;
    for (const line of lines) {
      const item = line.match(/^\s*[-*•]\s+(.*)$/);
      if (item) {
        list ??= target.appendChild(el("ul"));
        para = null;
        inline(list.appendChild(el("li")), item[1]);
      } else {
        list = null;
        if (para) para.append(" ");
        else para = target.appendChild(el("p"));
        inline(para, line.trim());
      }
    }
  }
}

/**
 * Mount Neo. `light` says whether the page around it is in its light ("awake") look; it's
 * checked on scroll and whenever an element in `watch` changes, so Neo follows the page.
 * `className` lets a host page place the window; "n1chat-right" anchors it bottom-right.
 * `suggest` is a list that replaces the first starting questions (a page's own, as js/neo.js asks); an empty
 * or too long one keeps the default at its place.
 * `save` keeps Neo's chats in this browser between pages (neon1.tech). Without it they last as long as the page.
 * `place` names the page's own record of the window's size, text size, and Enter key; neon1.tech's is "site".
 */
export function chat({ root = document.body, endpoint = ENDPOINT, className = "", light = () => false, watch = [], suggest = [], save = false, place = save ? "site" : "" } = {}) {

  // ---- The launcher: a round mark that stretches to show "ask Neo" ----
  const launcher = el("button", "n1chat-launch", null, { type: "button", "aria-expanded": "false", "aria-controls": "n1chat", "aria-label": "Ask Neo, neon1's assistant" });
  launcher.append(mark(), el("span", "n1chat-label", "ask Neo", { "aria-hidden": "true" }));

  // ---- The window ----
  const panel = el("div", "n1chat", null, { id: "n1chat", role: "dialog", "aria-label": "Neo, neon1's assistant", hidden: "" });

  // The head and the tabs take their own text size (data-content, shared/neon1.css), smaller than the chat's largest
  const head = el("div", "n1chat-head", null, { "data-content": "" });
  const title = el("strong", "n1chat-title");
  title.append(mark(), "Neo");
  const tool = (name, label) => { const b = el("button", "n1chat-tool", null, { type: "button", "aria-label": label }); b.append(icon(name)); return b; };
  const about = tool("info", "About this chat");
  const cog = tool("cog", "Chat settings");
  const close = tool("x", "Close");
  for (const b of [about, cog]) b.setAttribute("aria-expanded", "false");
  const tools = el("span", "n1chat-tools");
  tools.append(about, cog, close);
  head.append(title, tools);

  const starts = SUGGESTIONS.map((q, i) => (typeof suggest[i] === "string" && suggest[i].trim() && suggest[i].trim().length <= LIMITS.chars ? suggest[i].trim() : q));
  // A chat with Neo starts with a greeting that says plainly that Neo is automated, and the suggested questions, shown until the first is asked
  function newLog() {
    const log = el("div", "n1chat-log", null, { role: "log", "aria-live": "polite", "aria-label": "Chat with Neo" });
    const hello = el("div", "n1chat-msg n1chat-bot");
    // "automated assistant" links to how neon1 works with AI, in a new tab so the conversation stays open
    const greeting = el("p");
    greeting.append("I'm Neo, neon1's ", el("a", "n1chat-plain", "automated assistant", { href: "/knowledge/policies/ai-use/", target: "_blank", rel: "noopener" }), ". Ask about services, process, case studies, or 1NEON.");
    hello.append(greeting);
    const chips = el("div", "n1chat-chips");
    for (const q of starts) {
      const chip = el("button", "n1chat-chip", q, { type: "button" });
      chip.addEventListener("click", () => ask(q));
      chips.append(chip);
    }
    log.append(hello, chips);
    return { log, chips };
  }

  const form = el("form", "n1chat-form");
  const input = el("textarea", "n1chat-input", null, { rows: "1", maxlength: String(LIMITS.chars), "aria-label": "Your question", "aria-describedby": "n1chat-note", placeholder: "Ask Neo" });
  // Keep the box one line until wrapping needs more room, then scroll inside it past the limit
  const fitInput = () => {
    input.style.height = "auto";
    const max = 160;
    input.style.height = `${Math.min(input.scrollHeight, max)}px`;
    input.style.overflowY = input.scrollHeight > max ? "auto" : "hidden";
  };
  input.addEventListener("input", fitInput);
  addEventListener("resize", fitInput);
  window.visualViewport?.addEventListener("resize", fitInput);
  const send = el("button", "n1chat-send", "send", { type: "submit" });
  form.append(input, send);

  // A reminder by the box: Neo needs nothing private. The policy opens in a new tab, so the chat stays in view
  const note = el("p", "n1chat-note", "Don't share passwords, health details, or anything private. ", { id: "n1chat-note", "data-content": "" });
  note.append(el("a", "n1chat-plain", "Privacy", { href: "/knowledge/policies/privacy/", target: "_blank", rel: "noopener" }));

  // A person is always one click away, whatever Neo says
  // The last link keeps its full stop, so the stop never starts a line of its own
  const last = el("span", "n1chat-last");
  last.append(el("a", "n1chat-plain n1chat-ext", "call", { href: PHONE }), ".");
  const human = el("p", "n1chat-human", null, { "data-content": "" });
  human.append(
    "Reach a person: ",
    // Chat is in 1NEON, with an account: this opens sign-up, where a free account is enough
    el("a", "n1chat-plain n1chat-ext", "chat", { href: SIGNUP, target: "_blank", rel: "noopener", title: "Chat with neon1 in 1NEON, with a free account" }),
    ", ",
    el("a", "n1chat-plain n1chat-ext", "book", { href: BOOKING, target: "_blank", rel: "noopener" }),
    ", ",
    el("a", "n1chat-plain n1chat-ext", "email", { href: EMAIL, target: "_blank", rel: "noopener" }),
    ", or ",
    last,
  );

  // Bottom right: "report bug \\ feedback", each a form page in a new tab, so a bug seen or a thought had while talking to Neo is one
  // click away (?from=neo picks "Neo chat" on the page). Both always show, on the form pages too, so the pair never changes shape
  const bug = el("p", "n1chat-bug", null, { "data-content": "" });
  const bugLink = el("a", "n1chat-plain n1chat-ext n1chat-buglink", "", { href: "/report-bug/?from=neo", target: "_blank", rel: "noopener", "aria-label": "report a bug" });
  bugLink.append(bugMark(), "bug");
  const feedbackLink = el("a", "n1chat-plain n1chat-ext n1chat-buglink", "", { href: "/feedback/?from=neo", target: "_blank", rel: "noopener", "aria-label": "report feedback" });
  feedbackLink.append(feedbackMark(), "feedback");
  bug.append(el("span", "n1chat-lead", "report"), bugLink, el("span", "n1chat-sep", "\\", { "aria-hidden": "true" }), feedbackLink);

  // Stays empty unless Cloudflare needs the visitor to do something
  const gate = el("div", "n1chat-check");
  const check = botCheck(endpoint, gate);

  // The window closes itself: without this the shared motion watcher fades a full-size copy of it out again after the fold
  panel[OWN_EXIT] = true;

  // ---- The chats: each is one tab. Neo's are this file's own; a host page adds other kinds (1NEON adds Trin and Chat) ----

  // A kind is { id, label, many, badge }. `many` kinds open as many tabs as a person likes; the others have one place
  const neoKind = { id: "neo", label: "Neo", many: true, count: 0 };
  const kinds = [neoKind];
  const tabs = [];
  let cur = null;
  let uses = 0;
  const fromNow = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);

  // Neo's: `history` holds answered turns only, as whole question and answer pairs, each already within the contract;
  // `lines` is what was said, as it is kept
  function neoTab(was = {}) {
    const t = { id: was.id ?? fromNow(), kind: neoKind, title: was.title ?? null, history: was.history ?? [], lines: was.lines ?? [], draft: "", used: was.used ?? 0, made: was.made ?? Date.now(), opened: ++uses, count: 0, asked: false, ...newLog() };
    for (const [who, text] of t.lines) { const m = el("div", `n1chat-msg n1chat-${who}`); who === "you" ? (m.textContent = text) : render(m, text); t.log.append(m); }
    if (t.lines.length) { t.asked = true; t.chips.hidden = true; }
    return t;
  }
  // A host's: its content goes in `el`, and the handle it gets names the tab and says when it has started
  function hostTab(kind, id = fromNow()) {
    const t = { id, kind, title: kind.many ? null : kind.title ?? kind.label, asked: !kind.many, opened: ++uses, count: 0, face: null };
    t.el = kind.many ? el("div", "n1chat-extra", null, { hidden: "" }) : kind.el;
    if (kind.many) form.before(t.el);
    t.handle = {
      id, el: t.el,
      // With its first question, which names it until the host has a better name
      started(question) { t.asked = true; if (question && t.title === null) { t.title = named(question); t.arrived = true; } paint(); },
      name(text, { face: icon } = {}) { t.arrived = t.title !== text; t.title = text; if (icon) t.face = icon; paint(); },
    };
    kind.onopen?.(t.handle);
    return t;
  }
  const make = (kind, id) => (kind === neoKind ? neoTab({ id }) : hostTab(kind, id));
  // Nothing was asked in it yet, so it can still become another kind
  const blank = (t) => t.kind.many && !t.asked;

  const row = tabRow({
    panel,
    pick: (id) => select(tabs.find((t) => t.id === id)),
    shut: (id, byKey) => shut(tabs.find((t) => t.id === id), byKey),
    add: () => add(cur.kind.many ? cur.kind : neoKind),
    more: (button) => pop("more", button),
  });

  let active = null;
  let { log } = (cur = neoTab());
  tabs.push(cur);
  // How the person has set the window; on neon1.tech it stays as long as the chats do
  const set = look(place, save ? saved : undefined);
  const size = corner({ panel, launcher, kept: set });
  const textSize = () => panel.style.setProperty("--chat-text", String(set.get().text / 100));
  textSize();
  panel.append(head, row.el, row.lip, log, gate, form, note, human, bug, ...size.parts);
  // A box written in wraps anew at each width
  new ResizeObserver(() => { if (!panel.hidden) fitInput(); }).observe(panel);
  for (const cls of className.split(/\s+/).filter(Boolean)) for (const node of [launcher, panel]) node.classList.add(cls);
  // It fades in once the page has a moment to draw the fade: a page still at work (1NEON adds its kinds now) would skip to the middle of it
  launcher.style.opacity = "0";
  const arrive = () => { launcher.style.opacity = ""; };
  if (window.requestIdleCallback) requestIdleCallback(arrive, { timeout: 800 }); else setTimeout(arrive, 100);
  root.append(launcher, panel);

  const neoParts = [gate, form, note, human];
  const launchLabel = launcher.querySelector(".n1chat-label");
  const launchAria = launcher.getAttribute("aria-label");
  const launchText = launchLabel.textContent;
  const badge = (n) => { const b = el("b", "n1chat-badge", n > 0 ? String(n > 9 ? "9+" : n) : "", { "aria-hidden": "true" }); b.hidden = !(n > 0); return b; };
  // Each kind hears whether one of its tabs is the one in view (shown and the window open), so a conversation reads only while someone can see it
  const tell = () => { for (const k of kinds) k.onselect?.(cur.kind === k && !panel.hidden, cur.handle); };

  // Draws the row and the head from what there is
  function paint() {
    const several = kinds.length > 1, nth = new Map();
    panel.classList.toggle("n1chat-kinds", several);
    row.draw(tabs.map((t) => {
      const n = (nth.get(t.kind) ?? 0) + 1;
      nth.set(t.kind, n);
      const title = t.title ?? (several ? `New ${t.kind.label}` : "New chat");
      const count = t.kind.many ? t.count : t.kind.count;
      const text = several ? `${t.kind.label[0].toUpperCase()}${t.kind.many ? n : ""}` : String(n);
      const arrived = !!t.arrived;
      t.arrived = false;
      return { id: t.id, kind: several ? t.kind.tone ?? t.kind.id : "", title, arrived, count: t === cur ? 0 : count, face: t.face ?? t.kind.face ?? { text },
        name: `${several && !title.includes(t.kind.label) ? `${t.kind.label}: ` : ""}${title}${count > 0 && t !== cur ? `, ${count} new` : ""}` };
    }), cur.id);
    for (const k of kinds) {
      if (!k.button) continue;
      k.button.setAttribute("aria-pressed", String(k === cur.kind));
      // A count shows on the tab; with no tab open for it, on the kind's own name
      const n = tabs.some((t) => t.kind === k) ? 0 : k.count;
      k.button.querySelector(".n1chat-badge").replaceWith(badge(n));
      k.button.setAttribute("aria-label", n > 0 ? `${k.label} ${n > 9 ? `9+ (${n})` : n} new` : k.label);
    }
  }

  function select(t, { keep = false } = {}) {
    if (!t) return;
    unpop();
    if (cur.kind === neoKind) { cur.draft = input.value; cur.scroll = log.scrollTop; }
    const was = cur;
    cur = t;
    t.opened = ++uses;
    t.count = 0;
    const neo = t.kind === neoKind;
    if (neo) {
      if (log !== t.log) { log.replaceWith(t.log); log = t.log; }
      if (was !== t && !keep) { input.value = t.draft; t.log.scrollTop = t.scroll ?? t.log.scrollHeight; }
    }
    log.hidden = !neo;
    for (const n of neoParts) n.hidden = !neo;
    for (const o of tabs) if (o.el) o.el.hidden = o !== t;
    if (neo) fitInput();
    paint();
    tell();
  }

  // Puts a new tab of a kind at a place in the row, in place of `old` when given: the tab keeps its id, so it changes where it stands
  function put(kind, old) {
    const t = make(kind, old?.id);
    if (old) { tabs.splice(tabs.indexOf(old), 1, t); if (old.el) leave(old); }
    else tabs.push(t);
    select(t);
  }
  function leave(t) { t.kind.onclose?.(t.handle); if (t.kind.many) t.el?.remove(); else t.el.hidden = true; }
  const latest = (kind) => tabs.filter((t) => t.kind === kind).sort((a, b) => b.opened - a.opened)[0];

  // "+": one blank tab at a time, so pressing it again goes to the one there is
  function add(kind) {
    const spare = tabs.find(blank);
    if (spare) return spare.kind === kind ? select(spare) : put(kind, spare);
    put(kind);
  }
  // A kind's name in the head: a blank tab becomes that kind; from a started one it goes to that kind's latest tab, or opens one
  function choose(kind) {
    if (kind === cur.kind) return unpop();
    const there = latest(kind);
    if (blank(cur)) {
      if (kind.many || !there) return put(kind, cur);
      const spare = cur;
      select(there);
      return drop(spare);
    }
    there ? select(there) : add(kind);
  }

  function drop(t) {
    const i = tabs.indexOf(t);
    if (i < 0) return;
    if (active?.tab === t) cancel();
    tabs.splice(i, 1);
    if (t.el) leave(t);
    if (save && t.kind === neoKind) saved.forget(t.id);
    if (!tabs.length) tabs.push(make(t.kind.many ? t.kind : neoKind));
    if (t === cur) { cur = t; select(tabs[Math.min(i, tabs.length - 1)]); } else paint();
  }
  // The x: a started chat with software asks first, since its words go with it. A conversation with people only leaves the row
  function shut(t, byKey) {
    if (!t) return;
    if (t !== cur) select(t);
    if (!t.kind.many || blank(t)) { drop(t); if (byKey) row.focus(); return; }
    unpop();
    const box = el("div", "n1chat-ask", null, { role: "alertdialog", "aria-label": "Delete this chat?" });
    const words = el("span", "", "Delete this chat?");
    words.append(el("small", "", save ? "It's erased from this browser." : "It can't be brought back."));
    const keep = el("button", "n1chat-choice", "Keep", { type: "button" }), gone = el("button", "n1chat-choice n1chat-danger", "Delete", { type: "button" });
    keep.addEventListener("click", () => { unpop(); row.focus(); });
    gone.addEventListener("click", () => { drop(t); row.focus(); });
    box.append(words, keep, gone);
    (t.el ?? log).after(box);
    opened = { node: box };
    keep.focus({ preventScroll: true });
  }

  // ---- What opens over the chat: the tabs that don't fit, what this chat can do, and its settings. One at a time ----
  let opened = null;
  function unpop() {
    if (!opened) return false;
    opened.node.remove();
    opened.button?.setAttribute("aria-expanded", "false");
    opened = null;
    return true;
  }
  const para = (text, cls) => el("p", cls, text);
  function pop(what, button) {
    const again = opened?.button === button;
    unpop();
    if (again) return;
    row.hush();
    const node = el("div", `n1chat-pop n1chat-pop-${what}`, null, { role: what === "about" ? "note" : "group", "aria-label": button.getAttribute("aria-label"), tabindex: "-1" });
    ({ more: fillMore, about: fillAbout, cog: fillCog })[what](node);
    (what === "more" ? row.el : head).after(node);
    button.setAttribute("aria-expanded", "true");
    opened = { node, button };
    for (const text of node.querySelectorAll(".n1chat-face text")) centerLetters(text);
    (node.querySelector("button, input:checked") ?? node).focus({ preventScroll: true });
  }
  function fillMore(node) {
    for (const r of row.away()) {
      const b = el("button", "n1chat-pick", null, { type: "button" });
      b.append(face(r.face), el("span", "", r.title));
      if (r.count > 0) b.append(el("small", "", `${r.count} new`));
      b.addEventListener("click", () => { select(tabs.find((t) => t.id === r.id)); row.focus(); });
      node.append(b);
    }
  }
  function fillAbout(node) {
    const words = cur.kind.about ?? ["Neo answers questions about neon1 from its public pages: services, process, case studies, and 1NEON. It can also help with general technology questions.", "It's automated and can be wrong. It can't see your account or your work, and it changes nothing."];
    node.append(el("strong", "", cur.kind.label), ...words.map((w) => para(w)));
  }
  // One choice among a few, as buttons side by side
  function choices(name, now, options, pick) {
    const group = el("div", "n1chat-seg", null, { role: "group", "aria-label": name });
    for (const [value, label] of options) {
      const b = el("button", "", label, { type: "button", "aria-pressed": String(value === now) });
      b.addEventListener("click", () => { for (const o of group.children) o.setAttribute("aria-pressed", String(o === b)); pick(value); });
      group.append(b);
    }
    return group;
  }
  // What a chat says, as plain text: each message under who wrote it. A host's messages are read as they show, without their buttons
  function words(t) {
    const from = { you: "You", bot: t.kind.label };
    if (t.lines) return t.lines.map(([who, text]) => `${from[who]}:\n${text}`);
    return [...t.el.querySelectorAll(".n1chat-log > .n1chat-msg, .n1chat-log .n1chat-msg")].filter((m) => !m.matches(".n1chat-typing")).map((m) => {
      const copy = m.cloneNode(true);
      for (const n of copy.querySelectorAll("button, details, [aria-hidden=true]")) n.remove();
      for (const n of copy.querySelectorAll("p, li, div, small, br")) n.append("\n");
      return `${m.classList.contains("n1chat-you") ? "You:\n" : t.kind.many ? `${t.kind.label}:\n` : ""}${copy.textContent.replace(/\n{2,}/g, "\n").trim()}`;
    });
  }
  const nameOf = (t) => t.title ?? `${t.kind.label} chat`;
  function saveCopy(t) {
    const day = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    const url = URL.createObjectURL(new Blob([`${nameOf(t)}\nSaved ${day}\n\n${words(t).join("\n\n")}\n`], { type: "text/plain" }));
    const link = el("a", "", "", { href: url, download: `${nameOf(t).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "chat"}.txt` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function fillThis(node) {
    const t = cur;
    node.append(el("strong", "", "This chat"));
    if (blank(t)) return node.append(para("Nothing in it yet.", "n1chat-quiet"));
    if (t.kind.many) {
      const rename = el("button", "n1chat-act", "Rename", { type: "button" });
      rename.addEventListener("click", () => {
        const line = el("form", "n1chat-rename"), field = el("input", "", null, { type: "text", maxlength: "60", "aria-label": "Chat name" }), done = el("button", "n1chat-choice", "Save", { type: "submit" });
        field.value = nameOf(t);
        line.append(field, done);
        line.addEventListener("submit", (e) => {
          e.preventDefault();
          const name = field.value.trim();
          if (name) { t.title = name; t.arrived = false; if (t.kind === neoKind && t.used) store(t); paint(); }
          line.replaceWith(rename);
          rename.focus({ preventScroll: true });
        });
        rename.replaceWith(line);
        field.select();
      });
      node.append(rename);
    }
    const copy = el("button", "n1chat-act", "Save a copy", { type: "button" });
    copy.addEventListener("click", () => saveCopy(t));
    node.append(copy);
  }
  function fillCog(node) {
    fillThis(node);
    node.append(el("strong", "n1chat-part", "Every chat"));
    // The chat's own text size, over the one in Preferences
    const line = el("div", "n1chat-step"), less = el("button", "", "\u2212", { type: "button", "aria-label": "Smaller text" }), more = el("button", "", "+", { type: "button", "aria-label": "Larger text" }), at = el("output", "", "", { "aria-live": "polite" });
    const show = () => { const i = TEXT.indexOf(set.get().text); at.textContent = `${TEXT[i]}%`; less.setAttribute("aria-disabled", String(i === 0)); more.setAttribute("aria-disabled", String(i === TEXT.length - 1)); };
    for (const [b, by] of [[less, -1], [more, 1]]) b.addEventListener("click", () => {
      const next = TEXT[TEXT.indexOf(set.get().text) + by];
      if (!next) return;
      set.set({ text: next });
      textSize();
      fitInput();
      row.fit();
      show();
    });
    show();
    line.append(el("span", "", "Text size"), less, at, more);
    node.append(line, para("Enter key", "n1chat-label-line"), choices("Enter key", set.get().enter, [["send", "Sends"], ["line", "New line"]], (enter) => set.set({ enter })));
    const keep = el("fieldset"), visit = set.keepsVisit();
    keep.append(el("legend", "", save ? "Keep my chats and settings" : "Keep my chat settings"));
    for (const [value, label] of [[false, "30 days after I last use them"], [true, "Until I leave"]]) {
      const line = el("label"), dot = el("input", null, null, { type: "radio", name: "n1chat-keep", value: value ? "visit" : "days" });
      dot.checked = value === visit;
      dot.addEventListener("change", () => set.keepVisit(value));
      line.append(dot, label);
      keep.append(line);
    }
    const several = kinds.some((k) => k.id === "trin");
    node.append(keep, para(save ? "They're saved only in this browser. Some browsers clear them sooner." : `${several ? "Neo and Trin" : "Neo"} chats last until you close or reload this page.`, "n1chat-quiet"));
    const all = el("button", "n1chat-act n1chat-danger", kinds.length > 1 ? `Delete all Neo${several ? " and Trin" : ""} chats` : "Delete all chats", { type: "button" });
    // Two presses, the second on other words, since every chat goes
    all.addEventListener("click", () => {
      if (!all.dataset.sure) { all.dataset.sure = "1"; all.textContent = "Delete them all now"; return; }
      for (const t of tabs.filter((t) => t.kind.many)) { if (active?.tab === t) cancel(); if (t.el) leave(t); tabs.splice(tabs.indexOf(t), 1); }
      if (save) saved.forgetAll();
      put(cur.kind.many ? cur.kind : neoKind);
      row.focus();
    });
    node.append(all);
  }
  about.addEventListener("click", () => pop("about", about));
  cog.addEventListener("click", () => pop("cog", cog));
  // A press elsewhere in the window closes it. The question about deleting stays until it is answered
  panel.addEventListener("pointerdown", (e) => { if (opened?.button && !opened.node.contains(e.target) && !opened.button.contains(e.target)) unpop(); });

  // ---- Chats kept in this browser ----
  function store(t) { if (save) saved.keep({ id: t.id, title: t.title, lines: t.lines, history: t.history, used: (t.used = Date.now()), made: t.made }); }
  // Matches the row to what is kept: at the start, and when another page of this browser adds, answers, or deletes a chat
  function sync() {
    const there = saved.kept(), had = new Set(there.map((c) => c.id));
    for (const t of tabs.filter((t) => t.kind === neoKind && t.used && !had.has(t.id))) { if (active?.tab === t) continue; t.used = 0; drop(t); }
    for (const c of there) {
      const t = tabs.find((x) => x.id === c.id);
      if (t && (t.used >= c.used || active?.tab === t)) continue;
      const fresh = neoTab(c);
      if (t) {
        fresh.draft = t === cur ? input.value : t.draft;
        fresh.opened = t.opened;
        tabs.splice(tabs.indexOf(t), 1, fresh);
        if (t === cur) { select(fresh, { keep: true }); fresh.log.scrollTop = fresh.log.scrollHeight; }
      } else {
        // Kept chats stand in the order they were made, before a blank one
        const at = tabs.findIndex((x) => x.kind === neoKind && (blank(x) || x.made > c.made));
        tabs.splice(at < 0 ? tabs.length : at, 0, fresh);
      }
    }
    paint();
  }
  if (save) {
    sync();
    // The chat used last is the open one, and the blank one that stood in for it goes
    const last = tabs.filter((t) => t.used).sort((a, b) => b.used - a.used)[0];
    if (last) { const spare = tabs.find(blank); select(last); if (spare) drop(spare); }
    saved.onChange(sync);
    document.addEventListener("n1:chats", () => { set.move(); for (const dot of opened?.node.querySelectorAll("[name=n1chat-keep]") ?? []) dot.checked = (dot.value === "visit") === saved.keepsVisit(); });
  }

  const total = () => kinds.reduce((n, k) => n + k.count, 0);
  function paintLauncher() {
    const n = total();
    launcher.querySelector(".n1chat-badge")?.remove();
    if (n > 0) launcher.append(Object.assign(badge(n), { className: "n1chat-badge n1chat-badge-launch" }));
    // With other kinds the launcher stands for everything to talk to here, so it says "chat"; Neo alone keeps "ask Neo"
    const other = kinds[1];
    launchLabel.textContent = other ? other.launcher?.label || "chat" : launchText;
    launcher.setAttribute("aria-label", `${other ? other.launcher?.aria ?? launchAria : launchAria}${n > 0 ? `, ${n > 9 ? `9+ (${n})` : n} new` : ""}`);
    settleTuck();
  }

  // The head with more than one kind: the neon1 mark, then each kind's name as a button
  let names = null;
  function nameKind(k) {
    k.button = el("button", "n1chat-kind", null, { type: "button", "aria-pressed": "false", "data-kind": k.tone ?? k.id });
    k.button.append(el("span", "n1chat-kind-name", k.label), " ", badge(0));
    k.button.addEventListener("click", () => choose(k));
    names.append(k.button);
  }
  /**
   * Another kind of chat beside Neo. { id, label, tone: "trin" or "chat" (its color), many, about: [lines], face, launcher: { label, aria },
   * onopen(tab), onclose(tab), onselect(inView, tab) }. With `many`, each tab is its own chat and onopen gets { id, el, started(question), name(text) }
   * to fill; without it there is one place, `el` on what this returns, and its tab opens when someone goes there.
   */
  function addKind(spec) {
    const k = { ...spec, count: 0 };
    if (!k.many) { k.el = el("div", "n1chat-extra", null, { hidden: "" }); form.before(k.el); }
    if (!names) {
      names = el("span", "n1chat-names", null, { role: "group", "aria-label": "Kind of chat" });
      const bar = el("span", "n1chat-heads");
      bar.append(mark(), names);
      title.replaceWith(bar);
      names.bar = bar;
      nameKind(neoKind);
    }
    kinds.push(k);
    nameKind(k);
    paint();
    paintLauncher();
    tell();
    return {
      el: k.el,
      // How many are new in this kind: on its tab, or its name while it has none, and on the launcher
      badge(n) { k.count = n; paint(); paintLauncher(); },
      show() { open(true); if (cur.kind !== k) choose(k); },
      // What its one tab is called and shows
      name(text, icon) { k.face = icon ?? k.face; k.title = text; for (const t of tabs) if (t.kind === k) { t.title = text; } paint(); },
      remove() {
        kinds.splice(kinds.indexOf(k), 1);
        k.button.remove();
        for (const t of tabs.filter((t) => t.kind === k)) { if (t === cur && tabs.length > 1) select(tabs.find((o) => o.kind !== k) ?? t); drop(t); }
        k.el?.remove();
        if (kinds.length === 1) { names.bar.replaceWith(title); names = null; neoKind.button = null; }
        paint();
        paintLauncher();
      },
    };
  }
  // The earlier way to add one (1NEON before its folder tabs): one place, with its label as the tab's name
  const addTab = ({ id, label, launcher: spec, onselect }) => addKind({ id, label, tone: id === "trin" ? "trin" : "chat", launcher: spec, onselect: (on) => onselect?.(on) });
  paint();

  // ---- Follow the page between its dark and light looks ----
  let frame = 0;
  const theme = () => {
    frame = 0;
    const on = !!light();
    launcher.classList.toggle("n1chat-light", on);
    panel.classList.toggle("n1chat-light", on);
  };
  const queue = () => (frame ||= requestAnimationFrame(theme));
  addEventListener("scroll", queue, { passive: true });
  const seen = new MutationObserver(queue);
  // Changes are batched into one check per frame, so busy pages cost almost nothing
  for (const node of watch) if (node) seen.observe(node, { attributes: true, attributeFilter: ["class"], childList: true, subtree: true });
  theme();

  // ---- The launcher peeks open once for each page opened, so the round mark reads as a way to talk. Among a host's own kinds (1NEON) it holds still ----
  if (!reduce()) {
    setTimeout(() => { if (kinds.length === 1) launcher.classList.add("n1chat-peek"); }, 1500);
    setTimeout(() => launcher.classList.remove("n1chat-peek"), 5000);
  }

  // ---- Open and close: the round button itself becomes the window, and the window becomes the button again ----

  // Where the button rests right now: a page may have moved it (above a bar, say), and a move still under way is skipped to its end
  function atRest(change) {
    const was = launcher.style.transition;
    launcher.style.transition = "none";
    change?.();
    const box = launcher.getBoundingClientRect(), css = getComputedStyle(launcher);
    const look = { x: box.left, y: box.top, w: box.width, h: box.height, r: `${Math.min(parseFloat(css.borderTopLeftRadius) || 0, box.height / 2)}px`,
      bg: css.backgroundColor, line: css.borderTopColor, shadow: css.boxShadow };
    // The button's face, as it looks at this moment, to fade into the window's contents and back
    const face = el("span", "n1chat-ghost", null, { "aria-hidden": "true", "data-motion-ok": "morph" });
    for (const k of ["color", "font", "letterSpacing"]) face.style[k] = css[k];
    face.style.width = `${box.width - 2}px`;
    face.style.height = `${box.height - 2}px`;
    for (const part of launcher.children) {
      if (part.classList.contains("n1chat-badge")) continue;
      const copy = part.cloneNode(true), from = getComputedStyle(part);
      for (const k of ["width", "height", "maxWidth", "opacity", "marginLeft"]) copy.style[k] = from[k];
      face.append(copy);
    }
    face[OWN_EXIT] = true;
    launcher.offsetWidth; // the styles are read with no transition before it comes back
    launcher.style.transition = was;
    return { look, face };
  }

  // Gives the window the two ends of its change, and holds its contents at their full size so nothing re-wraps on the way.
  // Returns the way to undo it
  function morph({ look, face }) {
    const box = panel.getBoundingClientRect(), css = getComputedStyle(panel);
    if (!look.w || !box.width) return null;
    const parts = [...panel.children].map((part) => [part, part.getBoundingClientRect()]).filter(([, b]) => b.height);
    for (const [part, b] of parts) Object.assign(part.style, { flex: "none", width: `${b.width}px`, height: `${b.height}px` });
    const ends = { "x0": `${look.x}px`, "y0": `${look.y}px`, "w0": `${look.w}px`, "h0": `${look.h}px`, "corner-from": look.r, "bg0": look.bg, "line0": look.line, "shadow0": look.shadow,
      "x1": `${box.left}px`, "y1": `${box.top}px`, "w1": `${box.width}px`, "h1": `${box.height}px`, "corner-to": css.borderTopLeftRadius, "bg1": css.backgroundColor, "line1": css.borderTopColor, "shadow1": css.boxShadow };
    for (const [k, v] of Object.entries(ends)) panel.style.setProperty(`--m-${k}`, v);
    // The face sits in the window's corner nearest the button, so it stays where the button is
    face.classList.toggle("n1chat-ghost-right", look.x + look.w / 2 > box.left + box.width / 2);
    panel.append(face);
    return () => {
      face.remove();
      for (const [part] of parts) for (const k of ["flex", "width", "height"]) part.style.removeProperty(k);
      for (const k of Object.keys(ends)) panel.style.removeProperty(`--m-${k}`);
    };
  }

  // The running grow or fold, as a function that completes it now. It runs once, whichever comes
  // first: the panel's own animation ending or being cancelled, the time limit, or a new open/close
  let finish = null;
  function animate(cls, ms, after) {
    const end = (e) => {
      if (!e || e.target === panel) complete(); // a message sliding in inside the panel doesn't count
    };
    const timer = setTimeout(end, ms);
    const complete = () => {
      if (finish !== complete) return;
      finish = null;
      clearTimeout(timer);
      panel.removeEventListener("animationend", end);
      panel.removeEventListener("animationcancel", end);
      panel.classList.remove(cls);
      after();
    };
    finish = complete;
    panel.addEventListener("animationend", end);
    panel.addEventListener("animationcancel", end);
    panel.classList.add(cls);
    // No animation to wait for (motion off, the stylesheet missing, or the panel hidden by an overlay)
    if (panel.getAnimations && !panel.getAnimations().length) complete();
  }

  // While the window is open on a narrow screen, the page behind it holds its position
  let pinnedAt = null;
  const holdPage = () => { if (pinnedAt !== null && scrollY !== pinnedAt) scrollTo({ top: pinnedAt, left: 0, behavior: "instant" }); };
  function pin(on) {
    if (on === (pinnedAt !== null)) return;
    document.body.classList.toggle("n1chat-open", on);
    dispatchEvent(new Event("n1chat-pin"));
    if (on) { pinnedAt = scrollY; addEventListener("scroll", holdPage, { passive: true }); if (window.visualViewport) visualViewport.addEventListener("scroll", holdPage); }
    else { removeEventListener("scroll", holdPage); if (window.visualViewport) visualViewport.removeEventListener("scroll", holdPage); pinnedAt = null; }
  }

  let folding = false;
  // Shows or hides the panel, animating unless motion is reduced
  function open(show) {
    // Already there, or already on the way out; otherwise any animation still running ends now
    if (folding ? !show : show === !panel.hidden) return;
    if (show) noted("opened");
    finish?.();
    // Measured before the page hears the window is open, since that can move the button
    const from = show && !reduce() ? atRest() : null;
    if (show) launcher.setAttribute("aria-expanded", "true");

    // On a narrow screen the open window covers the page, so the page stays exactly where it was: iOS
    // scrolls the page when the box takes focus and the keyboard rises, and the page's own scroll steering
    // would then follow it, one step at a time. The window's own log still scrolls
    pin(show && narrow.matches);

    if (show) {
      size.side();
      if (place) set.used();
      launcher.classList.add("n1chat-hidden");
      panel.hidden = false;
      check.prepare();
      const undo = from && morph(from);
      if (undo) {
        // Held at the button's shape until that has been drawn: a slow first frame would otherwise open part way there
        panel.classList.add("n1chat-hold");
        animate("n1chat-grow", GROW_MS, () => { panel.classList.remove("n1chat-hold"); undo(); fitInput(); });
        requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.remove("n1chat-hold")));
      } else requestAnimationFrame(fitInput);
      // Focus lands on the window, not the box, so phones don't raise the keyboard until someone taps in
      if (!panel.hasAttribute("tabindex")) panel.tabIndex = -1;
      panel.focus({ preventScroll: true });
      return;
    }

    // Runs once per close (animate sees to that). Focus returns to the launcher only if it was in
    // the window (or nowhere), so a menu or case study that opened meanwhile keeps its focus
    let undo = null;
    const done = () => {
      folding = false;
      const focused = document.activeElement;
      const ours = !focused || focused === document.body || panel.contains(focused);
      // The button is back in its place at once, where the window ended, with nothing to fade or slide
      atRest(() => {
        launcher.setAttribute("aria-expanded", "false");
        launcher.classList.remove("n1chat-hidden");
      });
      panel.hidden = true;
      undo?.();
      if (ours) launcher.focus({ preventScroll: true });
    };
    if (reduce()) return done();
    // Where the button will be once the window is closed: asked for and taken back before anything is drawn
    const to = atRest(() => launcher.setAttribute("aria-expanded", "false"));
    atRest(() => launcher.setAttribute("aria-expanded", "true"));
    undo = morph(to);
    if (!undo) return done();
    folding = true;
    animate("n1chat-fold", FOLD_MS, done);
  }
  launcher.addEventListener("click", () => open(true));
  close.addEventListener("click", () => open(false));
  // Tabs hear when the window opens or closes (it is hidden at the start of each fold's end and shown at each open)
  new MutationObserver(() => { tell(); settleTuck(); }).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  panel.addEventListener("keydown", (e) => {
    // Escape closes what is open over the chat first, then the window
    if (e.key === "Escape") {
      const back = opened && (opened.button ?? null), was = opened;
      if (unpop()) { e.stopPropagation(); return was.button ? back.focus({ preventScroll: true }) : row.focus(); }
      return open(false);
    }
    // On a narrow screen the window covers the page, so it behaves as a modal there: Tab and Shift+Tab
    // wrap inside it rather than moving focus to links hidden behind it. Wider screens stay nonmodal
    if (e.key !== "Tab" || !narrow.matches) return;
    const stops = [...panel.querySelectorAll("button, a[href], textarea, input")].filter((n) => !n.disabled && n.tabIndex >= 0 && n.offsetParent !== null && !n.closest("[inert]"));
    if (!stops.length) return;
    const first = stops[0], last = stops[stops.length - 1], at = document.activeElement;
    if (e.shiftKey && (at === first || at === panel)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
  });
  // aria-modal follows the same width rule, so assistive technology hears what the keyboard gets
  const narrow = matchMedia("(max-width: 600px)");
  // When Neo is open, a click on any page control closes it first, while the original
  // pointer/click still reaches that control. This also covers controls rendered in portals.
  const dismissFromControl = (event) => {
    if (panel.hidden || !(event.target instanceof Element)) return;
    if (panel.contains(event.target) || launcher.contains(event.target)) return;
    // Neo's own puzzle and email step open over the page; working them is not leaving the window
    if (event.target.closest?.("dialog.n1v, dialog.n1s")) return;
    // Changing light or dark, or a preference, restyles the window rather than leaving it
    if (event.target.closest?.(".theme-sw, .menu-theme-switch, .n1-settings")) return;
    if (!event.target.closest("button, a[href], input, select, textarea, [role=button]")) return;
    open(false);
  };
  document.addEventListener("pointerdown", dismissFromControl, true);
  document.addEventListener("click", dismissFromControl, true);
  const modality = () => panel.setAttribute("aria-modal", String(narrow.matches));
  modality();
  narrow.addEventListener?.("change", modality);
  // Turned or widened while open, the page is held only while the window covers it
  narrow.addEventListener?.("change", () => pin(!panel.hidden && narrow.matches));
  // Turning motion off midway ends the animation at once rather than waiting out the timer
  motion.addEventListener?.("change", () => finish?.());

  // ---- Tuck: the button slides below the screen edge only to clear a visible field. It never leaves a phone's corner while the
  // page scrolls, so it stays where the toolbar hides and shows ----

  const phone = matchMedia("(max-width: 640px), (hover: none)");
  // Never tucked while the window is open or the button has keyboard focus. The button never covers a field (below), at any width
  let tuckField = false;
  const tuckApply = () => {
    const held = !panel.hidden || launcher.matches(":focus-visible");
    launcher.classList.toggle("n1chat-tucked", !held && tuckField);
  };

  // The button never sits on a visible field, whatever the width or the scroll: a phone turned sideways puts the landing's
  // box under it. A field within 8px of the button's resting place tucks it at once; it returns once the place has been
  // clear for 200ms, so fields passing under during a scroll do not make it flicker
  const FIELDS = "input, textarea, select, [contenteditable]";
  // A document's share buttons span the line the button rests on, and are used as a field is
  const KEEP = `${FIELDS}, .kc-share :is(a, button)`;
  // On a phone turned sideways the button is a seventh of the screen's height, so a link or a button under it counts too.
  // Cards and other tall links do not: the button covers a corner of those, not their words
  const SIDEWAYS = 480, SMALL = 64;
  const CLEAR = 8, CLEAR_MS = 200, AWAY_MS = 500;
  // 1NEON's signed-in screens are dense with row buttons and end in room to scroll the last one clear, so there the
  // button stays for a link or a button that scrolling can free, and tucks only for one that it can't
  const inApp = () => Boolean(document.querySelector(".shell:not(.example)"));
  // How much further the content around an element can scroll up: its own scrolling box's room, or the page's
  const room = (el) => {
    let box = document.scrollingElement;
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.position === "fixed" || (n !== el && /auto|scroll/.test(cs.overflowY) && n.scrollHeight > n.clientHeight)) { box = n; break; }
    }
    return box.scrollHeight - box.clientHeight - box.scrollTop;
  };
  let clearSince = 0, clearTimer = 0, fieldFrame = 0;
  // Where the button rests, from its computed place and size: its rect moves while it is tucked or in transition
  function restingBox() {
    const cs = getComputedStyle(launcher);
    const w = launcher.offsetWidth, h = launcher.offsetHeight;
    if (!w || !h) return null;
    const left = cs.left !== "auto" ? parseFloat(cs.left) : document.documentElement.clientWidth - parseFloat(cs.right) - w;
    // A page may lift the button above a bar of its own; tucking moves it the other way, which isn't its resting place
    const lift = Math.min(0, parseFloat(cs.translate.split(" ")[1]) || 0);
    const top = document.documentElement.clientHeight - parseFloat(cs.bottom) - h + lift;
    return { l: left - CLEAR, t: top - CLEAR, r: left + w + CLEAR, b: top + h + CLEAR };
  }
  const visibleField = (f) => {
    if (f.type === "hidden" || panel.contains(f)) return false;
    const r = f.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    return f.checkVisibility ? f.checkVisibility({ visibilityProperty: true, opacityProperty: true }) : f.getClientRects().length > 0;
  };
  function checkFields() {
    fieldFrame = 0;
    clearTimeout(clearTimer);
    if (!panel.hidden) return tuckApply();
    const box = restingBox();
    const sideways = phone.matches && innerHeight < SIDEWAYS;
    const app = sideways && inApp();
    const over = box && [...document.querySelectorAll([KEEP, sideways && "a[href], button"].filter(Boolean).join(", "))].some((f) => {
      const r = f.getBoundingClientRect();
      if (r.left >= box.r || r.right <= box.l || r.top >= box.b || r.bottom <= box.t) return false;
      if (f === launcher || (!f.matches(KEEP) && r.height > SMALL)) return false;
      if (app && !f.matches(KEEP) && room(f) >= r.bottom - box.t) return false;
      return visibleField(f);
    });
    // A field can also leave without a sign of it (a card above it grows as the page loads), so while the button is away it looks again
    if (over) { clearSince = 0; tuckField = true; clearTimer = setTimeout(checkFields, AWAY_MS); }
    else if (tuckField) {
      clearSince ||= performance.now();
      const wait = CLEAR_MS - (performance.now() - clearSince);
      if (wait <= 0) { tuckField = false; clearSince = 0; }
      else clearTimer = setTimeout(checkFields, wait + 10);
    }
    tuckApply();
  }
  const queueFields = () => (fieldFrame ||= requestAnimationFrame(checkFields));
  addEventListener("resize", queueFields);
  addEventListener("orientationchange", queueFields);
  addEventListener("load", queueFields);
  new ResizeObserver(queueFields).observe(document.body);
  // A field added, shown, or hidden in place moves nothing else, so the page's size says nothing. Text changes are not fields
  new MutationObserver((records) => {
    if (records.some((m) => m.type === "attributes" || [...m.addedNodes, ...m.removedNodes].some((n) => n instanceof Element))) queueFields();
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "open"] });
  // A field that opens or fades in without the page changing size (the landing's box, once its words have turned to "you") is
  // seen when its own transition or animation ends
  document.addEventListener("transitionend", queueFields, true);
  document.addEventListener("animationend", queueFields, true);
  queueFields();
  // Focus changes settle a frame later, when :focus-visible has its answer
  function settleTuck() { tuckApply(); requestAnimationFrame(tuckApply); }
  // Fields pass under the button as the page scrolls, so each scroll re-checks them (a frame at most)
  // A box that holds no field, such as a row of words that turns by itself, moves none
  document.addEventListener("scroll", (e) => { if (!(e.target instanceof Element) || e.target.querySelector(`${FIELDS}, a[href], button`)) queueFields(); }, { capture: true, passive: true });
  launcher.addEventListener("focusin", settleTuck);
  launcher.addEventListener("focusout", settleTuck);

  // ---- One request at a time, owned by one conversation ----

  // `active` is the request in flight, if any: the chat it belongs to, its abort controller, its deadline timer, and
  // its typing dots. Its answer lands in its own chat, whichever is open by then, and nowhere if that chat was deleted

  // While Neo is cooling down for this visitor (the API said how long), the send button rests too,
  // so a question isn't sent just to be refused. The API enforces the wait either way
  let restUntil = 0;
  let restTimer = 0;
  const resting = () => Date.now() < restUntil;
  function rest(seconds) {
    if (!(seconds > 0)) return;
    restUntil = Date.now() + seconds * 1000;
    send.disabled = true;
    clearTimeout(restTimer);
    restTimer = setTimeout(() => {
      if (!active) send.disabled = false;
    }, seconds * 1000);
  }
  // Roughly how long is left, in words
  function left() {
    const s = Math.max(1, Math.ceil((restUntil - Date.now()) / 1000));
    if (s >= 20 * 3600) return "until tomorrow";
    if (s >= 3000) return `for about ${Math.round(s / 3600)} hour${s >= 5400 ? "s" : ""}`;
    return s >= 90 ? `for about ${Math.round(s / 60)} minutes` : "for a moment";
  }

  // Hand the controls back, once, and only for the request that still owns them
  function release(req) {
    if (active !== req) return;
    active = null;
    clearTimeout(req.timer);
    req.dots.remove();
    send.disabled = resting();
  }

  // The request in flight is called off with the chat it belongs to
  function cancel() {
    const req = active;
    release(req);
    req.controller.abort();
  }

  // With Enter set to start a new line, it does so in every box of the window, a host's too, and Ctrl or Command with it sends
  panel.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || set.get().enter !== "line" || e.isComposing || e.keyCode === 229 || !e.target.matches?.(".n1chat-input")) return;
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.target.form?.requestSubmit(); }
  }, true);

  // Enter sends, Shift+Enter adds a line. The Enter that confirms an input method's candidate (Japanese,
  // Chinese, Korean, and others) belongs to the composition, not to Send
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    ask(input.value.trim());
  });

  // For the visit record (js/amplify-consent.js): that something happened, never what was said
  function noted(step) { document.dispatchEvent(new CustomEvent("n1:neo", { detail: { step } })); }

  // Each message slides up into place; the log keeps the newest in view
  function say(text, who, { log } = cur) {
    const msg = el("div", `n1chat-msg n1chat-${who} n1chat-in`);
    if (who === "you") msg.textContent = text;
    else render(msg, text);
    log.append(msg);
    // Your own message and a short answer end at the bottom; a long answer opens at its first line
    log.scrollTop = log.scrollHeight;
    if (who !== "you" && msg.offsetHeight > log.clientHeight) log.scrollTop += msg.getBoundingClientRect().top - log.getBoundingClientRect().top - 8;
    return msg;
  }

  // Three dots while Neo writes
  function typing({ log }) {
    const dots = el("div", "n1chat-msg n1chat-bot n1chat-typing n1chat-in", null, { "aria-label": "Neo is typing" });
    dots.append(el("span"), el("span"), el("span"));
    log.append(dots);
    log.scrollTop = log.scrollHeight;
    return dots;
  }

  // What to say when a question gets no answer. A long question and a long conversation are
  // told apart: the first is the visitor's to shorten, the second the window fixes itself
  function trouble(res, data, late) {
    if (late) return "Neo is taking too long to answer. Try again in a moment.";
    if (data.code === "closed") return "Not sent.";
    if (!res) return "No connection. Try again in a moment.";
    if (data.code === "question_too_long") return `Keep your question under ${LIMITS.chars.toLocaleString("en-US")} characters.`;
    if (data.code === "conversation_too_long") return "This conversation is too long for Neo to follow, so Neo will start fresh with your next question.";
    return data.error ?? "Neo couldn't answer. Try again in a moment.";
  }

  // ---- Ask: the recent turns go up, one reply comes back ----
  async function ask(q) {
    q = q.trim();
    if (!q || active) return;
    // Still resting: the question stays in the box for later, and nothing is sent
    if (resting()) {
      // A suggestion's words go to the box only when nothing else is being typed there
      if (!input.value) { input.value = q; fitInput(); }
      return void say(`Neo is still resting ${left()}.${input.value.trim() === q ? " Your question stays in the box." : ""}`, "bot");
    }
    // The box can't hold more than the limit, but a pasted or scripted question still gets words
    if (q.length > LIMITS.chars) return void say(trouble({}, { code: "question_too_long" }), "bot");

    // A suggestion leaves a draft in the box alone
    if (input.value.trim() === q) input.value = "";
    fitInput(); // an inline height from typing would otherwise stay on the empty box
    const tab = cur;
    tab.chips.hidden = true;
    tab.asked = true;
    say(q, "you", tab);
    noted("asked");
    const messages = fit(tab.history, q);

    // This request owns the controls until it settles, its chat is deleted, or its deadline passes
    const req = { tab, controller: new AbortController(), dots: typing(tab) };
    req.timer = setTimeout(() => req.controller.abort(), DEADLINE_MS);
    active = req;
    send.disabled = true;

    let res = null, data = {}, sent = {};
    // The deadline covers the requests, never the time a person spends on a puzzle
    const held = async (work) => {
      clearTimeout(req.timer);
      try { return await work(); } finally { req.timer = setTimeout(() => req.controller.abort(), DEADLINE_MS); }
    };
    const post = async () => {
      // The chat may have been deleted, or the deadline come, while the check ran
      req.controller.signal.throwIfAborted();
      // "busy" is load on the human check, so it is tried again quietly before the visitor hears of it
      for (const wait of [800, 2000, 0]) {
        res = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ messages, ...sent }),
          signal: req.controller.signal,
        });
        data = (await res.json().catch(() => null)) ?? {};
        if (data.code !== "busy" || !wait) break;
        await new Promise((done) => setTimeout(done, wait + Math.random() * 400));
      }
    };
    try {
      sent = await held(() => check.fields());
      if (sent) await post();
      for (let tries = 0; data.code === "check_again" && tries < 3; tries++) {
        sent = await held(() => check.solved(data.challenge));
        if (!sent) break;
        await post();
      }
      // A closed puzzle: nothing more is sent, and the question goes back in the box
      if (!sent) { res = null; data = { code: "closed" }; sent = {}; }
    } catch {
      res = null; // offline, refused, or aborted
    }
    check.answered(sent, data);

    // Its chat was deleted; this answer or error belongs to none
    if (active !== req) return;
    const late = req.controller.signal.aborted;
    release(req);

    if (res?.ok && typeof data.reply === "string" && data.reply.trim()) {
      say(data.reply, "bot", tab);
      noted("answered");
      // Only an answered question joins the history, with its answer kept within the contract
      tab.history.splice(0, tab.history.length, ...messages, { role: "assistant", content: clip(data.reply.trim(), LIMITS.chars), ...(data.sig && { sig: data.sig }) });
      tab.lines.push(["you", q], ["bot", data.reply]);
      if (tab.title === null) { tab.title = typeof data.title === "string" && data.title.trim() ? data.title.trim().slice(0, 60) : named(q); tab.arrived = true; }
      if (tab !== cur) tab.count++;
      store(tab);
      paint();
    } else {
      // The history itself was refused, so it goes; the question waits in the box to send again,
      // unless the visitor has already started typing another
      if (data.code === "conversation_too_long") tab.history.length = 0;
      // A cooldown or the daily rest: hold the send button for as long as the API asked
      if (res?.status === 429) rest(Number(res.headers.get("retry-after")));
      const back = tab === cur ? !input.value : !tab.draft;
      if (back && tab === cur) { input.value = q; fitInput(); } else if (back) tab.draft = q;
      say(`${trouble(res, data, late)}${back ? " Your question is back in the box." : ""}`, "bot", tab);
    }
    // Back to the box only if the visitor is still in the window (or nowhere): a reply that arrives
    // after they moved on to the page, a menu, or a case study leaves their focus where it is
    const now = document.activeElement;
    if (!panel.hidden && tab === cur && !opened && (!now || now === document.body || panel.contains(now))) input.focus({ preventScroll: true });
  }

  return { open: () => open(true), close: () => open(false), addTab, addKind, show: (id) => { open(true); const k = kinds.find((k) => k.id === id); if (k && k !== cur.kind) choose(k); } };
}
