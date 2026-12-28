// shared/pause-banner.mjs - Shows the 1NEON read-only notice on neon1.tech pages while the portal is paused.
// Validates the public status response and builds the notice from plain text.

// Only a valid, current pause can add page content
export function pauseBanner(status, now = Date.now()) {
  const pause = status?.pause;
  if (!pause || typeof pause !== "object" || Array.isArray(pause)) return null;
  if (typeof pause.at !== "string" || !Number.isFinite(Date.parse(pause.at)) || typeof pause.note !== "string") return null;
  const note = pause.note.slice(0, 400);
  let until;
  if (typeof pause.until === "string") {
    const time = Date.parse(pause.until);
    if (!Number.isFinite(time) || time <= now) return null;
    const at = (opts) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", ...opts }).format(time);
    until = `${at({ month: "short", day: "numeric" })}, ${at({ hour: "numeric", minute: "2-digit" })} ET`;
  }
  return { note, until };
}

// Append plain text only, so the super's note is never interpreted as markup
export async function showPauseBanner(doc = document, fetcher = fetch) {
  if (location.hostname === "standby.neon1.tech") return;
  try {
    const response = await fetcher("/1NEON/api/status", { credentials: "same-origin" });
    if (!response.ok) return;
    const model = pauseBanner(await response.json());
    if (!model) return;
    const banner = doc.createElement("aside");
    banner.className = "pause-banner";
    banner.setAttribute("role", "status");
    // The note is the whole message (1NEON fills in its default when super leaves it empty), as on the portal
    banner.append(doc.createTextNode(model.note || "1NEON is read only for now."));
    if (model.until) banner.append(doc.createTextNode(` Ends ${model.until}.`));
    doc.body.prepend(banner);
    // The bar is fixed, so the notice is too: both read their offset from --pause-h
    const root = doc.documentElement;
    const fit = () => root.style.setProperty("--pause-h", `${banner.offsetHeight}px`);
    root.classList.add("paused");
    fit();
    if (typeof ResizeObserver === "function") new ResizeObserver(fit).observe(banner);
  } catch { /* A missing status endpoint leaves the page unchanged */ }
}
