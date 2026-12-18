// shared/pause-banner.js - Validates the public status response and builds the notice model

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
    until = `${new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(time)} ET`;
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
    banner.append(doc.createTextNode("1NEON is read only for now."));
    if (model.note) banner.append(doc.createTextNode(` ${model.note}`));
    if (model.until) banner.append(doc.createTextNode(` Back by ${model.until}.`));
    doc.body.prepend(banner);
  } catch { /* A missing status endpoint leaves the page unchanged */ }
}
