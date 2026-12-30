// src/app/public/js/theme.js - Theme (sentinel, matrix, harbor, ember, dusk, or ink), light/dark/system, size and motion from one record across the site.
// A blocking head script sets the look before paint: the pair, its mode, and the effects layer (the page's CSS reads those and the role tokens).

(() => {
  const root = document.documentElement;
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  // ---- The one preference record (the same as @neon1llc/ui prefs.js, which the settings dialog writes through) ----
  // theme (sentinel, matrix, harbor, ember, dusk, or ink), mode (light, dark, system), size, motion. Read in this order: this product's own record
  // ("use here only"), the shared n1_look cookie, its localStorage mirror, then the older neon1.style and neon1.mode keys.
  // The older keys are still written, so a page not yet moved follows. System mode is opt-in; the default is light
  const KEY_PREFS = "neon1.prefs";
  const OWN = KEY_PREFS + ".site";
  const THEMES = ["sentinel", "matrix", "harbor", "ember", "dusk", "ink"];
  const PAIRS = ["harbor", "ember", "dusk", "ink"];   // the themes whose ground tints the browser bar (Sentinel and Matrix keep their own bar colors)
  const GROUND = { harbor: ["#F4F6F9", "#0E141C"], ember: ["#FAF6F1", "#17110D"], dusk: ["#F7F5FB", "#120F1C"], ink: ["#FFFFFF", "#000000"] };
  const memory = window.neon1Memory ||= new Map();   // shared with shared/ui/prefs.js, so a pick holds on this page when storage is blocked
  const parseKeep = (text) => {
    const m = /^(on|s|p|sp)(?:\.(\d+))?$/.exec(text || "");
    return m ? { value: m[1], at: m[2] ? Number(m[2]) : null } : null;
  };
  const keepState = () => {
    try {
      const cookie = /(?:^|;\s*)n1_keep=([^;]*)/.exec(document.cookie || "")?.[1] ?? null;
      const local = localStorage.getItem("neon1.privacy.keep");
      const sources = [cookie, local].map(parseKeep).filter(Boolean);
      if (!sources.length) return { value: "on", at: null };
      let record;
      if (sources.length === 1) record = sources[0];
      else {
        const [first, second] = sources;
        if (first.at !== null && second.at !== null && first.at !== second.at) record = first.at > second.at ? first : second;
        else record = { value: ["s", "p"].filter((code) => first.value.includes(code) || second.value.includes(code)).join("") || "on", at: first.at ?? second.at };
      }
      if (cookie !== null || local !== null) {
        const saved = record.at === null ? record.value : `${record.value}.${record.at}`;
        const host = location.hostname || "", domain = host === "neon1.tech" || host.endsWith(".neon1.tech") ? "; Domain=neon1.tech; Secure" : "";
        if (cookie !== saved) document.cookie = `n1_keep=${saved}; Path=/; Max-Age=34560000; SameSite=Lax${domain}`;
        if (local !== saved) localStorage.setItem("neon1.privacy.keep", saved);
      }
      return record;
    } catch { return { value: "on", at: null }; }
  };
  // With preferences switched off in the privacy panel, display settings last only as long as the tab (shared/ui/prefs.js)
  const keepsLook = () => {
    return !keepState().value.includes("p");
  };
  window.neon1Keeps = keepState;
  const store = () => (keepsLook() ? localStorage : sessionStorage);
  if (!keepsLook()) {
    const display = /^(neon1\.(prefs(\..+)?|theme(\..+)?|style|mode|rain|fill\.view|pill\.last)$|1neon\.(motion$|projects\.view|homeBoxes\.)|work-layout:|lens:)/;
    try { for (let i = localStorage.length - 1; i >= 0; i--) { const key = localStorage.key(i); if (display.test(key)) localStorage.removeItem(key); } } catch { /* storage blocked */ }
  }
  window.neon1Display = store;   // the rain, the pill, and the sheets keep how things look there too
  const read = (key) => { if (memory.has(key)) return memory.get(key); try { return store().getItem(key); } catch { return null; } };
  const write = (key, value) => { try { store().setItem(key, value); memory.delete(key); return true; } catch { memory.set(key, value); return false; } };
  const dark = (look) => ["plugged", "desert-of-the-real", "matrix", "lamp"].includes(look);
  // Sizes: controls 50 to 150 and content 50 to 200, steps of 10 (the cookie writes a whole percent as 3 digits; an older half step is 4 digits in tenths and snaps)
  const snapTo = (lo, hi) => (v) => { const n = Number(v); if (v === undefined || v === null || v === "" || !Number.isFinite(n)) return 100; return lo + Math.round((Math.min(hi, Math.max(lo, n)) - lo) / 10) * 10; };
  const snap = snapTo(50, 150), snapContent = snapTo(50, 200);
  const scaleCode = (n) => (Number.isInteger(n) ? String(n).padStart(3, "0") : String(Math.round(n * 10)).padStart(4, "0"));
  const clean = (r) => ({
    theme: THEMES.includes(r.theme) ? r.theme : "sentinel",
    mode: ["light", "dark", "system"].includes(r.mode) ? r.mode : "light",
    scale: snap(r.scale),
    content: snapContent(r.content),
    motion: r.motion === "reduced" ? "reduced" : "full",
  });
  const parseRec = (text) => {
    const m = /^([a-z]+)\.(light|dark|system)(?:\.(\d{3,4}))?(?:\.([fr]))?(?:\.c(\d{3}))?$/.exec(text || "");
    if (!m || !THEMES.includes(m[1])) return null;
    return clean({ theme: m[1], mode: m[2], scale: m[3] ? (m[3].length === 4 ? Number(m[3]) / 10 : Number(m[3])) : undefined, motion: m[4] === "r" ? "reduced" : "full", content: m[5] ? Number(m[5]) : undefined });
  };
  const legacyRec = () => {
    const family = read("neon1.style");
    const theme = family === "matrix" || family === "stylized" ? "matrix" : "sentinel";
    const saved = read("neon1.mode");
    if (saved === "light" || saved === "dark") return clean({ theme, mode: saved });
    const old = read(theme === "sentinel" ? "neon1.theme.business" : "neon1.theme");
    return clean({ theme, mode: dark(old) ? "dark" : "light" });
  };
  const jsonRec = (key) => { try { const j = JSON.parse(read(key) || "null"); return j ? clean(j) : null; } catch { return null; } };
  const cookieRec = () => { const m = keepsLook() && /(?:^|;\s*)n1_look=([^;]*)/.exec(document.cookie || ""); return m ? parseRec(m[1]) : null; };
  const rec = () => jsonRec(OWN) || cookieRec() || jsonRec(KEY_PREFS) || legacyRec();
  const style = () => (rec().theme === "matrix" ? "matrix" : "sentinel");
  const mode = () => { const m = rec().mode; return m === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : m; };
  const lookFor = (family, mode) => family === "sentinel" ? (mode === "dark" ? "desert-of-the-real" : "providence") : (mode === "dark" ? "plugged" : "awake");
  const wantedLook = () => lookFor(style(), mode());
  // A change from a switch in this page: with an own record it goes there, else to the shared record (cookie, mirror, older keys)
  function save(patch) {
    const next = clean({ ...rec(), ...patch });
    if (read(OWN) !== null) { write(OWN, JSON.stringify(next)); return; }
    const host = location.hostname || "";
    const parent = host === "neon1.tech" || host.endsWith(".neon1.tech") ? "; Domain=neon1.tech; Secure" : "";
    if (keepsLook()) document.cookie = `n1_look=${next.theme}.${next.mode}.${scaleCode(next.scale)}.${next.motion === "reduced" ? "r" : "f"}${next.content === 100 ? "" : `.c${String(next.content).padStart(3, "0")}`}; Path=/; Max-Age=34560000; SameSite=Lax${parent}`;
    write(KEY_PREFS, JSON.stringify(next));
    write("neon1.style", next.theme === "matrix" ? "matrix" : "sentinel");
    write("neon1.mode", mode());
    write("neon1.theme.shared", "1");
  }
  // The theme's palette, size and motion on the root, before first paint; the structure and light or dark follow below
  // On paper: the light side of the theme and no effects, whatever is chosen
  let paper = false;
  function extras() {
    const r = rec(), pair = r.theme;
    if (pair) { root.setAttribute("data-pair", pair); root.setAttribute("data-pair-mode", paper ? "light" : mode()); } else { root.removeAttribute("data-pair"); root.removeAttribute("data-pair-mode"); }
    // The marks the stylesheets read in place of a theme's name: the quiet accent blend (harbor, ember, dusk, ink) and the effects layer (matrix)
    if (PAIRS.includes(r.theme)) root.dataset.rule = "blend"; else delete root.dataset.rule;
    if (r.theme === "matrix" && !paper) root.dataset.effects = "matrix"; else delete root.dataset.effects;
    if (root.style && root.style.setProperty) root.style.setProperty("--ctl-user", String(r.scale / 100));
    if (root.style && root.style.setProperty) root.style.setProperty("--content-user", String(r.content / 100));
    root.dataset.ctlScale = String(r.scale); root.dataset.contentScale = String(r.content);
    if (r.motion === "reduced") root.dataset.motion = "off"; else if (root.dataset.motion === "off") delete root.dataset.motion;
  }
  extras();
  // An older saved choice moves to the common key once, so a page that has not moved still reads it
  if (read(OWN) === null && !cookieRec() && rec().mode !== "system") write("neon1.mode", mode());

  // ---- Applying it: the attributes the CSS keys on, the switch's state, the browser bar's color ----
  // What is on screen now (the look, its family, and its mode); the page itself carries only the pair attributes
  let shownLook = null, shownStyle = null, shownTheme = null, shownPair = null;
  // The home page's two screenshots of a screen (light and dark): the one for the mode in use is shown, the other hidden
  const shots = () => { if (document.querySelectorAll) document.querySelectorAll(".portal-shot img").forEach((i) => { i.hidden = i.classList.contains("ps-dark") !== (dark(shownLook) && !paper); }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", shots);
  const BAR = { providence: "#F5F8F4", "desert-of-the-real": "#121A14" };
  function apply(look) {
    const biz = look === "providence" || look === "desert-of-the-real";
    shownStyle = biz ? "sentinel" : "matrix";
    shownLook = look;
    shownPair = rec().theme;
    shownTheme = dark(look) ? "matrix" : "awake";
    document.querySelectorAll(".theme-sw").forEach((b) => {
      b.setAttribute("aria-checked", String(dark(look)));
      b.title = "light or dark";
    });
    // Light pages (the Knowledge Center, the blog) tint the browser's bar paper; in plugged it takes the dark ground; sentinel takes its own
    // plain grounds on every page, the landing included (its black belongs to the rain). The home page's bar color is otherwise left alone
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.dataset.awake ||= meta.content;
      const pr = PAIRS.includes(rec().theme) ? GROUND[rec().theme][dark(look) ? 1 : 0] : null;
      if (pr) meta.content = pr;
      else if (biz) meta.content = BAR[look];
      else if (meta.dataset.awake.toUpperCase() === "#F2F4F2") meta.content = dark(look) ? "#0F0A0D" : meta.dataset.awake;
      else meta.content = meta.dataset.awake;
      // Some phones keep the tint they first read when only the tag's value changes: a fresh tag with the new value makes the bar follow every switch, not only the first paint
      if (meta.dataset.tinted) { const fresh = meta.cloneNode(true); meta.replaceWith(fresh); }
      document.querySelector('meta[name="theme-color"]').dataset.tinted = "1";
    }
    shots();
    document.dispatchEvent(new CustomEvent("n1:theme", { detail: { theme: shownTheme, look, style: shownStyle } }));
  }

  // ---- A change eases, on the shared motion length; reduced motion makes it a plain change ----
  // css/frame.css gives every element a color transition only while html.theme-shift is set, so scrolling and hover
  // keep their own timing the rest of the time
  // The neon parts flicker instead of easing: going dark is one quick flick, and lighting up is a run of on, off, on, off, then a slow
  // on (css/frame.css, "Neon"). The class for it stays on for the longest of those runs
  let easing = 0, flicker = 0;
  function shift(next) {
    if (still.matches || root.dataset.motion === "off") return;
    const ms = parseFloat(getComputedStyle(root).getPropertyValue("--t-slow")) * 1000 || 450;
    root.classList.add("theme-shift");
    clearTimeout(easing);
    easing = setTimeout(() => root.classList.remove("theme-shift"), ms + 80);
    root.classList.remove("flick-on", "flick-off");
    void root.offsetWidth; // restart the animation if it was still running
    root.classList.add(dark(next) ? "flick-on" : "flick-off");
    clearTimeout(flicker);
    flicker = setTimeout(() => root.classList.remove("flick-on", "flick-off"), 2400);
  }

  // ---- Dark to awake is slow, as the eyes take the light after the dark (css/frame.css, "Dark to awake") ----
  // The change runs inside a view transition (the light page comes up over the dark one); a browser without one eases the colors
  // instead. Reduced motion or motion off: a plain change
  function dawn(change) {
    if (still.matches || root.dataset.motion === "off" || root.dataset.pill) { change(); return; } // the landing's pill brings its own transition
    root.classList.remove("flick-on", "flick-off", "theme-shift");
    const done = () => root.classList.remove("dawn-vt", "theme-dawn");
    // On the landing's rain screen everything stays dark but the logo's and Neo's glow, so they fade on the page itself: a view transition's
    // pictures of them vanished in Safari until it ended
    if (typeof document.startViewTransition === "function" && root.dataset.rainScreen === undefined) {
      root.classList.add("dawn-vt");
      try { const vt = document.startViewTransition(change); vt.ready.catch(() => {}); vt.finished.then(done, done); } catch { done(); change(); }
    } else {
      const ms = parseFloat(getComputedStyle(root).getPropertyValue("--dawn")) * 1000 || 2200;
      root.classList.add("theme-dawn");
      change();
      setTimeout(done, ms + 100);
    }
  }
  // Every change of theme after the first load goes through here. Matrix: leaving matrix is slow, entering it is the quick flick.
  // Sentinel: always one plain, instant change, with no flicker, fade, or easing at all (the effects belong to the matrix look)
  // Painting always reads the saved choice (storage) when it runs, never a value captured earlier: a dawn paints a frame or more
  // after it starts, and the choice may have moved on (another switch, another tab). `revision` also retires a dawn that a newer
  // change has replaced, so the page can only end on the newest saved choice, however quickly the switches are pressed
  let revision = 0, dawning = null;
  function change() {
    const next = wantedLook();
    // One choice can be announced more than once (a save writes several keys). A second dawn for the look already on its way would
    // cut the first short, and the page would change at once
    if (next === dawning) return;
    const current = ++revision;
    // Lighting up in Matrix: the classes go on before extras() switches the colors, so the logo's and Neo's glow starts from dark with its own
    // fade (css/frame.css, "Neon"). Set after, the fade had already started on the page's short timing
    const matrix = shownStyle === "matrix" && shownLook !== next && next !== "providence" && next !== "desert-of-the-real";
    if (matrix && shownTheme !== "matrix") shift(next);
    // Matrix going light: the colors switch inside the dawn, so it starts from the dark page. Switched before, the "old" picture was
    // already light, and the logo's and Neo's glow snapped off instead of fading
    if (matrix && shownTheme === "matrix") { dawning = next; dawn(() => { dawning = null; if (current === revision) { extras(); apply(wantedLook()); } }); return; }
    // Sentinel to Matrix changes the colors inside its transition (below), so the old picture is still the light page
    const dusk = shownStyle === "sentinel" && (next === "awake" || next === "plugged") && !root.dataset.pill && !still.matches && root.dataset.motion !== "off" && typeof document.startViewTransition === "function";
    if (!dusk) extras();
    // Themes that share a look (Sentinel and the four pairs) still need the bar tint and the announcement
    if (shownLook === next) { if (PAIRS.includes(rec().theme) || shownPair !== rec().theme) apply(next); return; }
    // Sentinel to Matrix: the light page goes down to the dark and the rain page comes up out of it. The browser's own fade between the two
    // let the light page show through the dark one as a grey haze, with the rain's glass area darker than the rest
    if (dusk) {
      root.classList.add("dusk-vt");
      const done = () => root.classList.remove("dusk-vt");
      try { const vt = document.startViewTransition(() => { if (current === revision) { extras(); apply(wantedLook()); } }); vt.ready.catch(() => {}); vt.finished.then(done, done); } catch { done(); extras(); apply(next); }
      return;
    }
    if (next === "providence" || next === "desert-of-the-real" || shownStyle === "sentinel") { apply(next); return; }
    apply(next);
  }

  apply(wantedLook());
  // The landing's pill (js/pill.js) asks for a theme by name; the mode stays the person's own
  window.n1Theme = { get: () => rec().theme, set: (theme) => { if (THEMES.includes(theme)) { save({ theme }); change(); } } };

  // The bar starts as it will rest. Sentinel's is always plain and light. The landing's Matrix bar is light once the rain is
  // behind it, as on a reload or a Back further down the page. js/page.js sets the same classes, but as a module it runs after
  // the page has shown, so the bar used to start as Matrix glass and fade over. The observer catches the header as the parser
  // adds it; its callback runs before the browser can paint that header
  const kind = typeof performance === "object" ? performance.getEntriesByType?.("navigation")[0]?.type : undefined;
  const returning = kind === "reload" || kind === "back_forward";
  // Past the landing's first screen: by this entry's remembered spot (a view, or pixels), else by the #section in the address
  const past = () => {
    const spot = returning && window.n1Entry?.get(window.n1Entry.id());
    if (spot) return spot.i === undefined ? spot.y >= innerHeight : spot.i > 0;
    return location.hash.length > 1 && location.hash !== "#top";
  };
  {
    const settle = () => {
      const bar = document.querySelector("header.n1-bar");
      if (!bar) return false;
      // window.n1Entry is set further down this file, so it is there by the time the header is
      if (shownStyle === "sentinel" || (root.dataset.pace === "index" && past())) {
        bar.classList.add("light");
        document.body?.classList.add("woke");
      }
      return true;
    };
    if (!settle()) {
      const watch = new MutationObserver(() => { if (settle()) watch.disconnect(); });
      watch.observe(root, { childList: true, subtree: true });
      addEventListener("DOMContentLoaded", () => watch.disconnect(), { once: true });
    }
  }

  // The landing names the modules and the font its Matrix look uses. Only a Matrix visitor preloads them, so Sentinel downloads none
  if (shownStyle === "matrix" && document.head) {
    const hint = (rel, href, extra = {}) => {
      const link = document.createElement("link");
      Object.assign(link, { rel, href }, extra);
      document.head.appendChild(link);
    };
    for (const href of (root.dataset.matrixPreload || "").split(" ").filter(Boolean)) hint("modulepreload", href);
    if (root.dataset.matrixFont) hint("preload", root.dataset.matrixFont, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  }

  // ---- The switches in the bar ----
  // Mode: off is light (sun, left), on is dark (moon, right), independent of family; from "system" it sets the opposite of what shows.
  // The theme, size, motion, and cookies are the settings dialog, which writes the same record and announces it with n1:prefs
  function wire() {
    document.querySelectorAll(".theme-sw").forEach((b) => {
      b.setAttribute("aria-checked", String(dark(wantedLook())));
      b.title = "light or dark";
      b.addEventListener("click", () => {
        save({ mode: mode() === "dark" ? "light" : "dark" });
        change();
      });
    });
  }
  const start = () => { wire(); };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", start); else start();

  // ---- Staying in step: other tabs, and a page restored by Back ----
  // A family change re-applies in place; the landing starts its Matrix effects only when needed
  addEventListener("storage", (e) => {
    if (e.key === null || e.key === KEY_PREFS || e.key === OWN || e.key === "neon1.style" || e.key === "neon1.mode") change();
  });
  // The settings dialog (or another script) announces a change it made to the record
  addEventListener("n1:prefs", () => change());
  addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    change();
  });
  // Printing: the paper's look goes on before the sheets are drawn and comes off after. Some browsers announce it with the events,
  // some only through the media query
  const print = (on) => { if (paper !== on) { paper = on; extras(); shots(); } };
  addEventListener("beforeprint", () => print(true));
  addEventListener("afterprint", () => print(false));
  matchMedia("print").addEventListener?.("change", (e) => print(e.matches));
  // A tab brought forward may have slept through a change made elsewhere
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    change();
  });
})();

// ---- Where each page was left: one record per history entry ----
// Every history entry carries its own id in history.state ("eid"): a page opened by a link, a #fragment entry, and a page that
// appears twice in the tab's history each get their own. Where an entry was scrolled is kept under its id in sessionStorage, which
// belongs to this tab only and starts empty in a new tab. js/scroll-memory.js and the home page's js/views.js save and restore
// through window.n1Entry; a new link has no record, so it opens at its top or its #fragment, and Back, Forward, and reload find theirs.
// Scripts that replace or push a state keep or get an id without knowing about it: both calls are wrapped here, before any other
// script runs
(() => {
  if (typeof history === "undefined" || !history.pushState) return; // not a browser page (the preference tests)
  const KEY = "n1.entries";
  // A new short entry id, and a state carrying one (an existing id is kept)
  const fresh = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const withId = (state, id) => (state && typeof state === "object" ? (state.eid ? state : { ...state, eid: id }) : { eid: id });
  const push = history.pushState.bind(history), replace = history.replaceState.bind(history);
  // A pushed entry is announced, so the scripts keeping its spot follow it (popstate and hashchange don't fire for a push)
  history.pushState = (state, title, url) => { push(withId(state, fresh()), title, url); dispatchEvent(new Event("n1:entry")); };
  history.replaceState = (state, title, url) => replace(withId(state, (history.state && history.state.eid) || fresh()), title, url);
  // A #fragment link followed natively makes an entry with no state; it gets its id the moment it arrives
  const id = () => {
    if (!(history.state && history.state.eid)) { try { replace(withId(history.state, fresh()), ""); } catch { return null; } }
    return history.state.eid;
  };
  id();
  addEventListener("hashchange", id);
  addEventListener("popstate", id);
  const all = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || "{}"); } catch { return {}; } };
  try { sessionStorage.removeItem("n1.spots"); } catch { /* the old record, kept by page address */ }
  window.n1Entry = {
    id,
    get: (eid) => (eid && all()[eid]) || null,
    set: (eid, spot) => {
      if (!eid) return;
      try {
        const m = all();
        delete m[eid]; // the newest goes last, so the oldest is the one let go
        m[eid] = spot;
        const keys = Object.keys(m);
        if (keys.length > 100) delete m[keys[0]];
        sessionStorage.setItem(KEY, JSON.stringify(m));
      } catch { /* storage off: pages open at their top */ }
    },
  };
})();

// ---- The cross-fade between pages: only for a move from one neon1 page to the next ----
// The browser's own page transition (@view-transition) runs only when both pages opt in. Opting in from the stylesheet
// left a page blank on first open in some iPhone browsers built on WebKit (DuckDuckGo: a link from Gmail, or a typed
// address, showed a black page until the address was entered again), so a page opts in from here instead:
// - at once, before the first paint, when the visitor came from another neon1 page (a same-site referrer), so that move fades;
// - otherwise only once the page is showing, so an arrival from outside never waits on a transition, and the next move
//   inside the site still fades.
// Script-built stylesheets are not inline styles, so the strict CSP allows them. Reduced motion never fades.
(() => {
  if (!("adoptedStyleSheets" in document) || typeof CSSStyleSheet !== "function") return;
  // The opt-in is one stylesheet, added or removed as the look changes in this page: a visitor who switches to Matrix here gets the
  // fade on the next move, and one who switches to Sentinel loses it, though the page loaded the other way
  let sheet = null;
  const optIn = () => {
    if (sheet || document.documentElement.dataset.effects !== "matrix") return;
    try {
      const next = new CSSStyleSheet();
      next.replaceSync("@media (prefers-reduced-motion: no-preference) { @view-transition { navigation: auto; } }");
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, next];
      sheet = next;
    } catch { /* no fade: pages simply change */ }
  };
  const optOut = () => {
    if (!sheet) return;
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
    sheet = null;
  };
  document.addEventListener("n1:theme", (e) => { if (e.detail.style === "sentinel") optOut(); else optIn(); });
  // A move the next page doesn't join (back or forward to a page that hasn't opted in yet) skips the fade; that skip is
  // expected, so its rejected promises are handled here rather than logged as errors
  const quiet = (e) => { const vt = e.viewTransition; if (vt) for (const k of ["ready", "finished", "updateCallbackDone"]) vt[k]?.catch(() => {}); };
  addEventListener("pageswap", quiet);
  addEventListener("pagereveal", quiet);
  // Chromium also rejects the arriving page's own transition, which no event hands to a script, when that page comes
  // back from history before it has opted in. Only that one skip is silenced
  addEventListener("unhandledrejection", (e) => { if (e.reason?.name === "InvalidStateError" && /^Transition was aborted/.test(e.reason.message ?? "")) e.preventDefault(); });
  // The sentinel theme has no page effects at all, so pages simply change
  if (document.documentElement.dataset.effects !== "matrix") return;
  let inside = false;
  try { inside = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch { /* treat as outside */ }
  if (inside) optIn();
  // A browser with page transitions also has pagereveal, which fires just before the first paint; a frame after it the
  // page is showing, and opting in then only affects the next move
  else if ("onpagereveal" in window) addEventListener("pagereveal", () => requestAnimationFrame(() => setTimeout(optIn)), { once: true });
})();

// ---- A stylesheet that failed to load: one reload ----
// A page whose own stylesheet failed (a request cut short by a release switch or a dropped connection) shows as plain
// unstyled text. A failed stylesheet leaves link.sheet null or empty (an error page parses to no rules), so after load the
// page asks once more, and only once per tab and address, so a stylesheet that stays down can never loop
addEventListener("load", () => {
  try {
    const failed = [...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => !l.sheet || l.sheet.cssRules.length === 0);
    const key = "neon1.reload:" + location.pathname;
    if (!failed) { sessionStorage.removeItem(key); return; }
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    location.reload();
  } catch { /* storage blocked: leave the page as it is */ }
});

// Settings (the dialog's module) load when the gear is first pointed at or pressed, or long after the page is up, so the menu and the first screen never wait for it
{
  {
  let loading;
  const load = () => (loading ||= Promise.all(["look", "prefs", "pairs", "gear"].map((m) => import(`/shared/ui/${m}.js`)).concat(import("/shared/ui/settings.js"))).catch(() => { loading = null; }));
  const gear = (e) => e.target.closest?.("[data-n1-settings-open]");
  document.addEventListener("click", (e) => { const b = gear(e); if (b && !customElements.get("n1-settings")) { e.preventDefault(); (window.n1Load?.hold(load()) ?? load()).then(() => customElements.get("n1-settings") && b.click()); } }, true);
  for (const type of ["pointerover", "focusin", "touchstart"]) document.addEventListener(type, (e) => { if (gear(e)) load(); }, { capture: true, passive: true });
  const later = () => (window.requestIdleCallback ? requestIdleCallback(() => document.querySelector("n1-settings") && load(), { timeout: 8000 }) : setTimeout(() => document.querySelector("n1-settings") && load(), 4000));
  if (document.readyState === "complete") later(); else addEventListener("load", later, { once: true });
}
}
