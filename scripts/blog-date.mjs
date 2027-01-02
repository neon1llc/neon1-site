// scripts/blog-date.mjs - Formats blog dates for the RSS feed in New York local time.

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const zone = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "longOffset" })

export function rfc822(iso) {
  const d = new Date(`${iso}T12:00:00Z`)
  const offset = zone.formatToParts(d).find((part) => part.type === "timeZoneName").value
    .replace("GMT", "").replace(":", "")
  return `${DAYS[d.getUTCDay()]}, ${String(d.getUTCDate()).padStart(2, "0")} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()} 12:00:00 ${offset}`
}
