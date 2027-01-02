// src/app/public/shared/chat-size.js - How a person has set the chat window: its size, its text, and what Enter does.
//
// The choices stay in this browser for 30 days after the chat was last used, or only until the person leaves, as they choose in the chat's
// settings. neon1.tech and 1NEON share an address, so each has its own record and its own choice.

const DAYS = 30;
const MOST = 20000;
/** The chat's own text sizes, as a percentage of what Preferences sets */
export const TEXT = [85, 100, 115, 130, 150];
const FRESH = { w: 0, h: 0, big: false, text: 100, enter: "send" };
const size = (n) => Number.isFinite(n) && n >= 0 && n <= MOST;
const sound = (v) => v && typeof v === "object" && size(v.w) && size(v.h) && typeof v.big === "boolean" && TEXT.includes(v.text) && ["send", "line"].includes(v.enter) && Number.isFinite(v.used);

/**
 * A page's record of the choices. `room` names it ("site", "1neon"); without one they last as long as the page. `choice`, where the chats
 * themselves are kept, is how long those stay ({ keepsVisit, keepVisit }), and the record follows it; elsewhere it has a choice of its own.
 */
export function look(room, choice) {
  const DATA = `neon1.chat.${room}`, KEEP = `${DATA}.keep`;
  let now = { ...FRESH };
  const own = { keepsVisit: () => { try { return localStorage.getItem(KEEP) === "visit"; } catch { return true; } },
    keepVisit: (on) => { try { on ? localStorage.setItem(KEEP, "visit") : localStorage.removeItem(KEEP); } catch { /* blocked */ } move(); } };
  const by = choice ?? own;
  const places = () => (by.keepsVisit() ? [sessionStorage, localStorage] : [localStorage, sessionStorage]);
  function write() {
    if (!room) return;
    try {
      const [here, other] = places();
      other.removeItem(DATA);
      Object.keys(FRESH).every((k) => now[k] === FRESH[k]) ? here.removeItem(DATA) : here.setItem(DATA, JSON.stringify({ ...now, used: Date.now() }));
    } catch { /* full or blocked: the choices last as long as the page */ }
  }
  const move = () => write();
  if (room) try {
    const [here] = places(), was = JSON.parse(here.getItem(DATA) ?? "null");
    if (sound(was) && was.used > Date.now() - DAYS * 86400000) now = Object.fromEntries(Object.keys(FRESH).map((k) => [k, was[k]]));
    else here.removeItem(DATA);
  } catch { /* blocked, or holds something else */ }
  return { get: () => now, set(change) { now = { ...now, ...change }; write(); }, used: write, move, ...by };
}

/**
 * The corner a person drags to resize the window: the one opposite where it opens from. The stylesheet holds the smallest and largest size
 * (.n1chat in shared/chat.css, where the page around it says only where its edges are), so both are measured here, never worked out twice.
 */
export function corner({ panel, launcher, kept, changed }) {
  const grip = document.createElement("button"), said = document.createElement("span");
  grip.type = "button";
  grip.className = "n1chat-grip";
  grip.setAttribute("aria-label", "Resize the chat. Arrow keys change its size. Enter goes between the largest and the smallest");
  said.className = "n1chat-size";
  said.setAttribute("aria-hidden", "true");
  let from = null, timer = 0;

  const ask = (w, h) => { panel.style.setProperty("--want-w", `${w}px`); panel.style.setProperty("--want-h", `${h}px`); };
  const apply = () => { const { w, h, big } = kept.get(); ask(...(big ? [MOST, MOST] : [w, h])); };
  const box = () => ({ w: panel.offsetWidth, h: panel.offsetHeight });
  function limits() {
    panel.classList.remove("n1chat-sizing");
    ask(0, 0);
    const least = box();
    ask(MOST, MOST);
    const most = box();
    apply();
    return { least, most };
  }
  function want(w, h, { least, most }) {
    w = Math.round(Math.max(least.w, Math.min(most.w, w)));
    h = Math.round(Math.max(least.h, Math.min(most.h, h)));
    // At the largest it stays the largest, whatever the browser window does later
    kept.set(w >= most.w && h >= most.h ? { big: true } : { big: false, w: w > least.w ? w : 0, h: h > least.h ? h : 0 });
    apply();
    said.textContent = `${w} × ${h}`;
    changed?.();
  }
  // Eased, for a change made in one step
  function step(make) {
    // From the size it was given, which an ease still under way hasn't reached
    const ends = limits(), { w, h, big } = kept.get(), now = big ? ends.most : { w: Math.min(ends.most.w, Math.max(ends.least.w, w)), h: Math.min(ends.most.h, Math.max(ends.least.h, h)) };
    panel.offsetWidth; // the start of its ease
    panel.classList.add("n1chat-sizing");
    clearTimeout(timer);
    timer = setTimeout(() => panel.classList.remove("n1chat-sizing"), 500);
    make(now, ends);
  }
  const flip = () => step((now, ends) => (now.w >= ends.most.w && now.h >= ends.most.h ? want(0, 0, ends) : want(MOST, MOST, ends)));
  // The window grows away from the button's side of the screen
  const right = () => { const b = launcher.getBoundingClientRect(); return b.left + b.width / 2 > innerWidth / 2; };
  function side() { panel.classList.toggle("n1chat-from-right", right()); }

  grip.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    e.preventDefault();
    grip.focus({ preventScroll: true, focusVisible: false });
    grip.setPointerCapture(e.pointerId);
    from = { x: e.clientX, y: e.clientY, way: right() ? -1 : 1, now: box(), ends: limits() };
  });
  grip.addEventListener("pointermove", (e) => {
    if (!from) return;
    const dx = (e.clientX - from.x) * from.way, dy = from.y - e.clientY;
    if (!panel.classList.contains("n1chat-dragged") && Math.hypot(dx, dy) < 3) return;
    panel.classList.add("n1chat-dragged");
    want(from.now.w + dx, from.now.h + dy, from.ends);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) grip.addEventListener(type, () => { from = null; panel.classList.remove("n1chat-dragged"); });
  grip.addEventListener("dblclick", flip);
  // Enter and Space press it with no pointer; two presses by a pointer are the double-click above
  grip.addEventListener("click", (e) => { if (e.detail === 0) flip(); });
  grip.addEventListener("keydown", (e) => {
    const by = e.shiftKey ? 96 : 24, way = right() ? -1 : 1;
    const d = { ArrowLeft: [-by * way, 0], ArrowRight: [by * way, 0], ArrowUp: [0, by], ArrowDown: [0, -by] }[e.key];
    if (!d) return;
    e.preventDefault();
    step((now, ends) => want(now.w + d[0], now.h + d[1], ends));
  });
  addEventListener("resize", side);
  apply();
  side();
  return { parts: [grip, said], side };
}
