// packages/ui/src/load-line.js - The loading line, for every neon1 bar (the site's, a sign-in's, and a portal's top bar).
// The bar's bottom edge empties and grows from left to right while something asked for arrives. It follows what has
// arrived, creeps a little between pieces, fills once all of it is there, and never makes anything wait for it. A page change
// always shows it; any other wait under 150 ms leaves it alone, and it rests once it has crept as far as it can. No framework: a portal draws it with
// React (@neon1llc/portal/load-line), any other page with drawLoadLine(). The look is in @neon1llc/tokens (neon1.css).
// Prior art: NProgress (trickle, one fill at the end) and Turbo's progress bar (shown only after a delay).

import { still } from "./motion.js";

const SHOW_AFTER_MS = 150;
const CREEP_EVERY_MS = 200;
const FULL_FOR_MS = 250;
// As long as its fade out in the styles (--t-base)
const LEAVE_MS = 300;
// A page change is shown at least this long, however soon the page was there. The page itself never waits for it
const SEEN_MS = 200;
// Where the line starts on a page that has just arrived, having left the last one part way
const ARRIVED = 0.6;
// How long a pressed link may go unanswered before the line gives up: a download, or a move the browser called off, never arrives
const GIVE_UP_MS = 10_000;
// Left for the next page to find: this one was left by a pressed link
const MOVING = "n1-moving";
// What pieces and creeping can reach; only `done` fills the rest
const CEILING = 0.9;
const START = 0.08;
// Closer to the ceiling than this, creeping would no longer show, so it stops: nothing moves forever on a page left open
const NEAR = 0.005;

const REST = { phase: "rest", value: 1 };


export function createLoadLine(reduced = still) {
  let state = REST;
  let total = 0, arrived = 0, failed = false, busy = false, turn = 0, drawn = 0;
  // Waits given one at a time (`hold`): how many are still out, and whether they opened this load themselves
  let held = 0, loose = false;
  let show, creep, rest;
  // While a page change is being shown: its timer, and whether the page was ready before the time was up
  let seen, ready = false;
  const heard = new Set();
  const set = (next) => { state = next; heard.forEach((f) => f()); };
  const stop = () => { clearTimeout(show); clearInterval(creep); clearTimeout(rest); clearTimeout(seen); show = creep = rest = seen = undefined; ready = false; };
  const real = () => (total ? START + (CEILING - START) * (arrived / total) : START);
  // It fades where it stands, however long the wait was
  const leave = () => {
    if (reduced()) return set(REST);
    set({ phase: "leaving", value: state.value });
    rest = setTimeout(() => set(REST), LEAVE_MS);
  };
  const grow = (from = real()) => {
    clearTimeout(rest);
    clearInterval(creep);
    drawn++;
    set({ phase: "loading", value: from });
    if (reduced()) return;
    creep = setInterval(() => {
      if (CEILING - state.value < NEAR) { clearInterval(creep); creep = undefined; return; }
      set({ phase: "loading", value: state.value + (CEILING - state.value) * 0.05 });
    }, CREEP_EVERY_MS);
  };
  const line = {
    /** A new section was asked for. Mid-load, the line starts over from the left at once, unless it is only just showing
     *  a page change, which it carries on. With `now` it shows without the 150 ms wait */
    begin({ now = false } = {}) {
      const showing = state.phase === "loading";
      const carried = seen !== undefined;
      if (carried) { clearTimeout(show); ready = false; }
      else stop();
      turn++;
      total = arrived = held = 0;
      failed = loose = false;
      busy = true;
      if (carried) return;
      if (showing) grow();
      else if (now) grow();
      else {
        if (state.phase !== "rest") leave();
        show = setTimeout(() => grow(), SHOW_AFTER_MS);
      }
      if (now) this.linger();
    },
    /** Keeps the line up for a moment though the page may be ready at once */
    linger() {
      clearTimeout(seen);
      seen = setTimeout(() => { seen = undefined; if (ready) line.done(); }, SEEN_MS);
    },
    /** A page changed: on a page that has just loaded, or in an app that drew the next one itself. The line always shows.
     *  Where the page's own reads are counted, they carry it from here */
    arrive(from) {
      if (busy) {
        if (state.phase !== "loading") { clearTimeout(show); grow(from ?? real()); line.linger(); }
        return;
      }
      line.begin({ now: true });
      if (from !== undefined) set({ phase: "loading", value: from });
      line.done();
    },
    /** One piece of the section: a read, or its code. Pieces of a section already left don't count */
    track(piece) {
      if (!busy) return piece;
      const mine = turn;
      total++;
      const settle = (ok) => {
        if (mine !== turn || !busy) return;
        arrived++;
        failed ||= !ok;
        // Never backwards: a piece asked for late only slows what is left
        if (state.phase === "loading") set({ phase: "loading", value: Math.max(state.value, real()) });
      };
      void piece.then(() => settle(true), () => settle(false));
      return piece;
    },
    /** The section is on screen. After a failed piece the line goes back to rest without filling: the page says what failed */
    done() {
      if (!busy) return;
      if (seen !== undefined) { ready = true; return; }
      busy = false;
      stop();
      if (state.phase === "rest") return;
      if (state.phase !== "loading" || failed) return leave();
      set({ phase: "filling", value: 1 });
      rest = setTimeout(leave, FULL_FOR_MS);
    },
    /** One wait with no section around it (a form sent, a search's first read): the line runs until every held wait is over.
     *  During a section's own load it is one more piece of that section */
    hold(piece) {
      if (!busy) { line.begin(); loose = true; }
      const mine = turn, own = loose;
      if (own) held++;
      line.track(piece);
      const over = () => { if (own && mine === turn && busy && --held === 0) line.done(); };
      void piece.then(over, over);
      return piece;
    },
    /** Back to rest without filling: what was waited for is no longer coming (a page change called off) */
    drop() {
      busy = false;
      stop();
      turn++;
      if (state.phase !== "rest") leave();
    },
    subscribe(f) { heard.add(f); return () => { heard.delete(f); }; },
    state: () => state,
    /** Which showing this is, 0 before the first: the drawn line is a new element for each, so it starts empty instead of shrinking back */
    turn: () => drawn,
  };
  return line;
}

/** Runs the line through every change of page: at once on a pressed link, and again as the next page arrives, by a link,
 *  Back, or Forward. For a site's bar; an app that draws its own pages calls `line.arrive()` on each. Returns what undoes it */
export function wirePageChanges(line, win = window) {
  let giveUp;
  // Storage can be switched off; the next page then arrives without the line
  const mark = (on) => { try { if (on) win.sessionStorage.setItem(MOVING, String(Date.now())); else win.sessionStorage.removeItem(MOVING); } catch { /* off */ } };
  const marked = () => { try { return Date.now() - Number(win.sessionStorage.getItem(MOVING)) < GIVE_UP_MS; } catch { return false; } };
  const click = (e) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.composedPath().find((n) => n?.tagName === "A" && n.href);
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const to = new URL(link.href), at = win.location;
    // Only another page is a wait: a place on this one is there already, and mail or a phone number opens an app
    if (!/^https?:$/.test(to.protocol) || (to.origin === at.origin && to.pathname === at.pathname && to.search === at.search)) return;
    line.begin({ now: true });
    mark(true);
    clearTimeout(giveUp);
    giveUp = setTimeout(() => { mark(false); line.drop(); }, GIVE_UP_MS);
  };
  const arrive = () => { clearTimeout(giveUp); mark(false); line.drop(); line.arrive(ARRIVED); };
  // A page kept in memory comes back as it was left
  const show = (e) => { if (e.persisted) arrive(); };
  win.addEventListener("click", click);
  win.addEventListener("pageshow", show);
  if (marked() || win.performance?.getEntriesByType("navigation")[0]?.type === "back_forward") arrive();
  return () => { clearTimeout(giveUp); win.removeEventListener("click", click); win.removeEventListener("pageshow", show); };
}

// How long a wait lasts before it is said aloud: long enough to wonder about
const SAY_AFTER_MS = 1_000;

/** Draws the line as the last thing inside `bar`, which must be positioned (fixed and sticky are). Returns what takes it away */
export function drawLoadLine(bar, line, { label = "Loading" } = {}) {
  const doc = bar.ownerDocument;
  const say = doc.createElement("span");
  say.className = "load-line-say";
  say.setAttribute("role", "status");
  let el = null, key = null, saying;
  const draw = () => {
    const { phase, value } = line.state();
    const loading = phase === "loading";
    // A new element for each load, and for rest: a line that starts over is empty at once, never seen shrinking back
    const now = phase === "rest" ? "rest" : line.turn();
    if (now !== key) {
      const next = doc.createElement("span");
      next.className = "load-line";
      if (el) el.replaceWith(next); else bar.insertBefore(next, say);
      el = next;
      key = now;
    }
    el.dataset.phase = phase;
    // The bar's own line coming back after a load, not there from the start
    if (now === "rest" && line.turn()) el.dataset.back = "";
    el.style.setProperty("--load", String(value));
    if (loading) {
      el.removeAttribute("aria-hidden");
      el.setAttribute("role", "progressbar");
      el.setAttribute("aria-label", label);
      el.setAttribute("aria-valuemin", "0");
      el.setAttribute("aria-valuemax", "100");
      el.setAttribute("aria-valuenow", String(Math.round(value * 100)));
      saying ??= setTimeout(() => { say.textContent = label; }, SAY_AFTER_MS);
    } else {
      for (const name of ["role", "aria-label", "aria-valuemin", "aria-valuemax", "aria-valuenow"]) el.removeAttribute(name);
      el.setAttribute("aria-hidden", "true");
      clearTimeout(saying);
      saying = undefined;
      say.textContent = "";
    }
  };
  bar.append(say);
  draw();
  const unsubscribe = line.subscribe(draw);
  return () => { unsubscribe(); clearTimeout(saying); el?.remove(); say.remove(); };
}
