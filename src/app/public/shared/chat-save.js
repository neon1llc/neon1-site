// src/app/public/shared/chat-save.js - Keeps Neo's chats in this browser between pages and visits.
//
// Nothing here goes to neon1. A chat is kept 30 days after it was last used, or only until the visitor leaves, as they choose in the
// chat's settings or the privacy panel ("chats"). Only answered questions are kept, never what is still in the box.

const DATA = "neon1.chats";
const KEEP = "neon1.chats.keep";   // "visit", or absent for 30 days
const DAYS = 30;
// Past this many the least recently used go, so the browser's room is never the limit
const MOST = 30;

const text = (v, max) => typeof v === "string" && v.length <= max;
// A saved chat as chat.js wrote it; anything else is dropped
const sound = (c) => c && typeof c === "object" && Number.isFinite(c.used) && Number.isFinite(c.made) && (c.title === null || text(c.title, 200)) &&
  Array.isArray(c.lines) && c.lines.length > 0 && c.lines.every((l) => Array.isArray(l) && (l[0] === "you" || l[0] === "bot") && text(l[1], 20000)) &&
  Array.isArray(c.history) && c.history.every((t) => t && (t.role === "user" || t.role === "assistant") && text(t.content, 20000) && (t.sig === undefined || text(t.sig, 200)));

export const keepsVisit = () => { try { return localStorage.getItem(KEEP) === "visit"; } catch { return true; } };
const place = (visit = keepsVisit()) => (visit ? sessionStorage : localStorage);

function read(visit) {
  try {
    const all = JSON.parse(place(visit).getItem(DATA) ?? "{}"), since = Date.now() - DAYS * 86400000;
    if (!all || typeof all !== "object") return {};
    return Object.fromEntries(Object.entries(all).filter(([id, c]) => text(id, 60) && sound(c) && c.used > since).sort(([, a], [, b]) => b.used - a.used).slice(0, MOST));
  } catch { return {}; }   // storage is blocked, or holds something else
}
function write(all, visit) {
  try { Object.keys(all).length ? place(visit).setItem(DATA, JSON.stringify(all)) : place(visit).removeItem(DATA); } catch { /* full or blocked: the chat lasts as long as the page */ }
}

/** The kept chats, oldest first, with the ones past their time taken out of the browser */
export function kept() {
  const all = read();
  write(all);
  return Object.entries(all).map(([id, c]) => ({ id, ...c })).sort((a, b) => a.made - b.made);
}
// Each write starts from what is there now, so two open pages never undo each other
export function keep({ id, ...chat }) { const all = read(); all[id] = chat; write(all); }
export function forget(id) { const all = read(); delete all[id]; write(all); }
export function forgetAll() { for (const visit of [true, false]) write({}, visit); }

/** Keeps chats only until the visitor leaves (true) or for 30 days (false), and moves the ones there are */
export function keepVisit(visit) {
  if (visit === keepsVisit()) return;
  const all = read();
  write({});
  try { visit ? localStorage.setItem(KEEP, "visit") : localStorage.removeItem(KEEP); } catch { return; }
  write(all);
  document.dispatchEvent(new Event("n1:chats"));
}
/** Calls back when another page of this browser changed the chats or the choice */
export function onChange(fn) { addEventListener("storage", (e) => { if (e.key === DATA || e.key === KEEP || e.key === null) fn(); }); }
