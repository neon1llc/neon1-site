// src/app/public/js/where-from.js - The report and feedback forms' "Where?" and "About?" dropdown, set to the neon1 page the
// visitor came from. A link names it (?from=), else the page before this one says; a person can change it.
// Values are the API's (1NEON's routes/bug.ts WHERE).

/** The place a link or the page before this one names, or "" when neither does. */
function guess(offered) {
  const from = new URLSearchParams(location.search).get("from")?.toLowerCase();
  if (from && offered(from)) return from;
  let p = "";
  try { const u = new URL(document.referrer); if (u.origin === location.origin) p = u.pathname; } catch { /* no referrer */ }
  if (/^\/1NEON\/live/i.test(p)) return "walkthrough";
  if (/^\/1NEON\/(example|demo)/i.test(p)) return "demo";
  if (/^\/1NEON/i.test(p)) return "1neon";
  if (/^\/bright(\/|$)/i.test(p) && offered("bright")) return "bright";
  if (p.startsWith("/knowledge")) return "kc";
  if (p.startsWith("/blog")) return "blog";
  return p ? "site" : "";
}

/** Choose the place in the dropdown, whose options are the list of places. */
export function prefillWhere(select) {
  const where = guess((value) => [...select.options].some((o) => o.value === value));
  if (where) select.value = where;
}
