// src/app/public/js/frame.js - What every page's frame does: the footer year and the phone menu. Each page loads it as a module; pages react to the menu through the
// "n1:menu" event instead of reaching into it.
// A missing or failed notice module never stops the frame
import("/shared/pause-banner.mjs").then((m) => m.showPauseBanner()).catch(() => {});
// An icon or arrow beside words that a script writes or changes takes its height from them (the fixed ones are marked in the page already)
import("/shared/ink.js").then((m) => m.watchInk()).catch(() => {});
// Folds, and what a press adds, takes away, or rewords, ease (docs/DESIGN.md, "Motion")
import("/shared/ui/changes.js").then((m) => m.easeChanges()).catch(() => {});
const barH = () => parseFloat(getComputedStyle(document.querySelector(".n1-bar") ?? document.body).height) || 64; // the top bar grows with the desktop scale
// Old landing addresses: about became a page and work became craft (2026-12-18); writing, then articles, became highlights (2026-12-30)
{
  const MOVED = { "#why": "/knowledge/company/about/", "#work": "#craft", "#writing": "#highlights", "#articles": "#highlights" };
  // Old home-page anchors go to where their sections moved
  const follow = () => { const to = location.pathname === "/" && MOVED[location.hash]; if (to) location.replace(to); };
  follow();
  addEventListener("hashchange", follow);
}
{
  // Footer year; without the script the line still reads "© neon1 LLC"
  const yr = document.getElementById("yr");
  if (yr) yr.textContent = new Date().getFullYear();

  // shared:keys (scripts/site-frame.mjs copies the parts marked shared: into shared/site-frame.js, for the pages that are not this site's)
  // ---- Focus rings for the keyboard only ----
  // Tab, arrows, or F6 (outside a text field's own caret) mark html[data-keys]; a pointer or touch clears it. shared/neon1.css
  // hides :focus-visible rings without it, the same rule 1NEON's lib/keys.ts sets
  {
    const root = document.documentElement;
    const moves = new Set(["Tab", "F6", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"]);
    const field = (t) => t instanceof Element && t.matches("input:not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable='true']");
    addEventListener("keydown", (e) => { if (moves.has(e.key) && !(e.key.startsWith("Arrow") && field(e.target))) root.dataset.keys = ""; }, true);
    addEventListener("pointerdown", () => { delete root.dataset.keys; }, true);
  }
  // /shared:keys

  // ---- A tab left open across a deploy ----
  // The page in an old tab is the old release's, but the scripts it loads later (the white rabbit's scene, a lazy import)
  // come from the live one, so the two can disagree. When the tab is looked at again, it asks /version.json what is live and,
  // if that is not its own release, reloads, unless that would lose something (words typed in a form, an open case study,
  // the white rabbit); it asks again the next time the tab is shown.
  {
    const mine = document.querySelector('meta[name="version"]')?.content;
    let asked = 0;
    // Words typed into an editable page (a form or template being filled in) count too
    let wrote = false;
    addEventListener("input", (e) => { if (e.target.isContentEditable) wrote = true; }, true);
    const busy = () => wrote || [...document.querySelectorAll("textarea, input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button])")].some((f) => f.value)
      || document.querySelector(".case-layer:not([hidden])") || document.body.classList.contains("white-rabbit-on") || document.body.classList.contains("white-rabbit-cover");
    const check = async () => {
      if (!mine || document.hidden || Date.now() - asked < 30000) return;
      asked = Date.now();
      try {
        const live = (await (await fetch("/version.json", { cache: "no-store" })).json()).version;
        if (live && live !== mine && !busy()) location.reload();
      } catch { /* offline, or no such file in a preview: stay as it is */ }
    };
    document.addEventListener("visibilitychange", check);
    addEventListener("pageshow", (e) => { if (e.persisted) check(); });
  }

  // Focus an in-page destination without scrolling (the caller or the browser does that), making a
  // section or heading focusable for the moment. Shared with js/views.js through window.n1focus
  function focusTarget(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const at = el.matches("section, .view, .hero") ? (el.querySelector("h1, h2") || el) : el;
    if (!at.matches("a[href], button, input, textarea, select, [tabindex]")) at.setAttribute("tabindex", "-1");
    at.focus({ preventScroll: true });
  }
  window.n1focus = focusTarget;
  // Any link to a part of this page (from the menu, a case study, or the text) leaves keyboard focus at its
  // destination once the jump is done, whether the page glides there (js/views.js) or the browser jumps
  // natively (reduced motion). Checked after the click settles, so it only fills in when focus went nowhere
  document.addEventListener("click", (e) => {
    // "/#contact" counts too on the home page, where it is this page (a service panel's contact link, RC-C1)
    const a = e.target instanceof Element && e.target.closest(location.pathname === "/" ? 'a[href^="#"], a[href^="/#"]' : 'a[href^="#"]');
    const id = a && a.getAttribute("href").split("#")[1].split("?")[0];
    if (!id || id.startsWith("case-") || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // case links focus their card
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el && !el.contains(document.activeElement)) focusTarget(id);
    }, 0);
  });

  // ---- Menu: open/close, Esc, close on link; returns focus to the button ----
  // The page behind an open menu is inert, so Tab moves only between the menu and its button.
  // One overlay owns the screen at a time: an open case study (js/cases.js) or white rabbit makes the
  // bar inert too, so the menu can't open over them, and the menu makes their openers unreachable.
  // Looked up each time, because the chat window arrives after the page starts; missing parts are skipped
  // The Matrix landing menu is dark only while its rain hero is the active screen
  const rain = document.getElementById("rain"), nextView = rain && document.querySelector(".view");
  if (nextView) {
    const syncRainScreen = () => {
      const nextTop = nextView.getBoundingClientRect().top + scrollY - barH();
      document.documentElement.toggleAttribute("data-rain-screen", scrollY < nextTop - 2);
    };
    syncRainScreen();
    addEventListener("scroll", syncRainScreen, { passive: true });
    addEventListener("resize", syncRainScreen, { passive: true });
    addEventListener("pageshow", syncRainScreen);
  }
  wireMenu(document, () => document.querySelectorAll(".top, .awake, .rainctl, .n1chat-launch, .n1chat"));
  wireLoad(document.querySelector(".n1-bar"), import("/shared/ui/load-line.js"));
  // Dropdowns arrive on their own, so the menu never waits on a slow connection for them
  import("/shared/ui/drop-hover.js").then((m) => wireDrops(document, m.hoverMenu)).catch(() => {});
  // Every other dropdown on the page (folds, the forms' selects): a resting mouse only turns its arrow toward the side it will open on
  import("/shared/ui/drop-arm.js").then((m) => m.armDropdowns(document, { top: barH })).catch(() => {});
}
// shared:drops
// The bar's dropdowns (discover, cultivate), in the page or in a shadow root (`scope`): a resting mouse opens one, and so does a press or Enter;
// Escape closes it. `hover` is hoverMenu from shared/ui/drop-hover.js, which holds the waits and the keys for every product
function wireDrops(scope, hover) {
  const links = scope.querySelector(".n1-bar .links");
  if (links?.querySelector(".n1-drop")) hover(links);
}
// /shared:drops
// shared:cover
// Whether something covers the page: a modal dialog, the open menu, a case panel, or Neo filling a phone. Moving backgrounds hold their last frame meanwhile
// (shared/sea.js, shared/rain.js, js/hero-for.js). window.n1Covered() answers, "n1:cover" on the document says it changed, and menuCover(open) is the menu's own word
function watchCover() {
  const body = document.body.classList;
  let menu = false, on = false;
  const modal = (d) => { try { return d.matches(":modal"); } catch { return true; } };
  const look = () => {
    const now = menu || body.contains("case-open") || body.contains("n1chat-open") || [...document.querySelectorAll("dialog[open]")].some(modal);
    if (now === on) return;
    on = now;
    // A dialog can also be taken out of the page while open, so additions and removals are heard only while the page is covered
    watch();
    document.dispatchEvent(new Event("n1:cover"));
  };
  const seen = new MutationObserver(look);
  const watch = () => {
    seen.disconnect();
    seen.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["open"], childList: on });
    seen.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  };
  watch();
  look();
  window.n1Covered = () => on;
  return (open) => { menu = open; look(); };
}
const menuCover = watchCover();
// /shared:cover
// shared:load
// ---- The loading line on the bar's bottom edge ----
// One line for every neon1 bar, by shared/ui/load-line.js (drawn as .load-line, with .load-line-say for screen readers). It shows only while something
// a visitor asked for is on its way: the next page after a link is pressed, and any wait a page hands it with window.n1Load?.hold(promise) (a form sent,
// a search's first read, a sign-in). A wait under 150 ms shows nothing, and neither does what a page fetches unasked. It is not reading progress:
// the Knowledge Center's "On this page" bar keeps that on its own line
async function wireLoad(bar, module) {
  // A missing or failed module leaves the bar as it was
  const { createLoadLine, drawLoadLine } = await module.catch(() => ({}));
  if (!bar || !createLoadLine) return;
  const line = window.n1Load ??= createLoadLine();
  drawLoadLine(bar, line);
  // How long a pressed link may go unanswered before the line gives up: a download, or a move the browser called off, never arrives
  const GIVE_UP_MS = 10_000;
  let leaving;
  addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.composedPath().find((n) => n instanceof HTMLAnchorElement && n.href);
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const to = new URL(link.href);
    // Only another page is a wait: a place on this one is there already, and mail or a phone number opens an app
    if (!/^https?:$/.test(to.protocol) || (to.origin === location.origin && to.pathname === location.pathname && to.search === location.search)) return;
    line.begin();
    clearTimeout(leaving);
    leaving = setTimeout(() => line.drop(), GIVE_UP_MS);
  });
  // Back to a page kept in memory: the move it was waiting on is long over
  addEventListener("pageshow", (e) => { if (e.persisted) { clearTimeout(leaving); line.drop(); } });
}
// /shared:load
// shared:menu
// The bar's menu button and the full-screen menu, in the page or in a shadow root (`scope`). `behind` lists what goes inert under it
function wireMenu(scope, behind) {
  const menu = scope.getElementById("menu"), menuBtn = scope.getElementById("menuBtn"), header = scope.querySelector(".n1-bar");
  if (!menu || !menuBtn) return;
  // Closing by Escape, the button, or a click outside gives focus back to the button. Choosing a link
  // doesn't: the page focuses where the link went (js/views.js), or the browser follows it (AS-02)
  // Opening and closing ease (css/frame.css); a close keeps the overlay up while it fades, then hides it
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  // Making the page behind inert restyles all of it, which took tens of milliseconds on a phone. Done in the frame the menu
  // opened or closed, it held back the first frame of the fade, so the menu stuttered. Now the menu moves first: the page goes
  // inert once the entrance has played, and comes back once the fade out is over. The chat steps aside at once (a class on
  // its own two elements, which costs nothing), since it sits above the menu
  let fading = 0, settling = 0, turn = 0;
  const chatAway = (away) => document.querySelectorAll(".n1chat, .n1chat-launch").forEach((el) => el.classList.toggle("under-menu", away));
  // How long this option's motion takes (css/frame.css, --menu-open and --menu-close, in ms), so the page waits exactly as long as the panes move
  const ms = (name, fallback) => { const v = getComputedStyle(menu).getPropertyValue(name).trim(); return v.endsWith("ms") ? parseFloat(v) : fallback; };
  function setMenu(open, restore = true) {
    clearTimeout(fading); clearTimeout(settling);
    const moving = !still.matches && document.documentElement.dataset.motion !== "off";
    // The entrance plays again on the next open. A close leaves "shown" on: dropping it would replay the links' rise as the fade starts
    if (open) menu.classList.remove("shown");
    menu.classList.toggle("closing", !open && !menu.hidden && moving);
    const closing = menu.classList.contains("closing");
    if (open || !closing) menu.hidden = !open;
    menuBtn.setAttribute("aria-expanded", String(open));
    // What restyles or reflows the page (the bar's menu look, the scroll lock that brings the scrollbar back) waits for the fade's
    // first frame, so that frame carries only the fade
    const mine = ++turn;
    const frame = () => {
      if (mine !== turn) return; // opened or closed again meanwhile
      menuBtn.textContent = open ? "close" : "menu";
      header.classList.toggle("menu-open", open);
      document.body.style.overflow = open ? "hidden" : "";
    };
    if (closing) requestAnimationFrame(() => requestAnimationFrame(frame)); else frame();
    if (open) { chatAway(true); menuCover(true); }
    // The home page restores its rain controls' own inert state when the menu closes, so the event follows the page's own restore
    const settle = () => {
      behind().forEach((el) => (el.inert = open));
      if (!open) { menu.hidden = true; menu.classList.remove("closing"); chatAway(false); menuCover(false); }
      document.dispatchEvent(new CustomEvent("n1:menu", { detail: { open } }));
    };
    if (open && moving) settling = setTimeout(settle, ms("--menu-open", 800)); // the panes' arrival is over
    else if (closing) fading = setTimeout(settle, ms("--menu-close", 440)); // the panes' departure is over
    else settle();
    if (open) menu.querySelector("a").focus(); else if (restore) menuBtn.focus({ preventScroll: true });
  }
  {
    // The last link has arrived: drop the entrance animations so a screenshot or restyle can't replay them from the first frame
    menu.addEventListener("animationend", (e) => { if (e.target === menu.querySelector("li:last-child") && !menu.hidden && !menu.classList.contains("closing")) menu.classList.add("shown"); });
    menuBtn.addEventListener("click", () => setMenu(menu.hidden || menu.classList.contains("closing")));
    menu.addEventListener("click", (e) => {
      const a = e.target.closest("a");
      if (!a && e.target !== menu) return;
      setMenu(false, !a);
    });
    addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) setMenu(false); });
    // A wider window or smaller controls bring back the bar's links, so the menu closes. The menu button
    // is hidden at that width, so focus goes to the same link in the bar, or the logo, never to nothing
    const links = header.querySelector(".links");
    if (links) new ResizeObserver(() => {
      if (!links.offsetWidth || menu.hidden) return;
      const href = menu.contains(scope.activeElement) && scope.activeElement.getAttribute("href");
      setMenu(false, false);
      const same = href && [...scope.querySelectorAll(".links a")].find((l) => l.getAttribute("href") === href);
      (same || header.querySelector(".n1-logo"))?.focus({ preventScroll: true });
    }).observe(links);
  }
}
// /shared:menu
