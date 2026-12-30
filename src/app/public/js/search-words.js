// src/app/public/js/search-words.js - How the shared search (js/search-core.js) reads words: the ones that mean the same, the ones too common to
// count, their endings, and how far a misspelling is from a word.

// Words that mean the same thing to a reader. Each line is written the way normalize() leaves text, so
// "Wi-Fi" is "wi fi". A query that contains any variant matches a document that contains any other.
export const SYNONYMS = [
  ["passkey", "passkeys", "webauthn", "web authn"],
  ["authenticator", "authenticator app", "totp"],
  ["mfa", "2fa", "two factor", "multi factor", "multifactor", "two step"],
  ["wifi", "wi fi", "wireless"],
  ["phishing", "phish"],
  ["ransomware"],
  ["invoice", "invoices", "billing"],
  // Added 2026-11-15 from how the documents are worded (and how a reader would ask). Each variant is written the
  // way normalize() leaves text and is matched from a word start, so keep them specific: "fee" would also find
  // "feedback", and "phi" would find "phishing". A word may sit in only one group (a test checks)
  ["cost", "costs", "price", "prices", "pricing", "how much", "too high", "too much", "expensive", "affordable"],
  ["proposal", "proposals", "quote", "quotes", "estimate", "estimates", "statement of work"],
  ["backup", "backups", "back up", "back ups", "restore", "restores", "recover", "recovery"],
  ["hipaa", "baa", "business associate", "health information"],
  ["consultation", "book a call", "first call", "discovery call", "fit call", "free call"],
  ["privacy", "personal information", "personal data", "data policy"],
  ["cookie", "cookies", "tracker", "trackers", "tracking"],
  ["accessibility", "accessible", "wcag", "a11y", "screen reader"],
  ["incident", "incidents", "incident response", "outage", "outages", "downtime", "breach", "something goes wrong", "went wrong"],
  ["handover", "hand over", "handoff", "hand off"],
  ["contract", "contracts", "agreement", "agreements"],
  ["network", "networks", "networking", "router", "routers"],
  ["aws", "amazon web services", "cloud"],
  ["1neon", "client portal", "portal"],
  ["vulnerability", "vulnerabilities", "security disclosure", "security issue", "report a problem"],
  ["training", "seminar", "seminars", "workshop", "workshops", "awareness session"],
  ["household", "family", "families"],
  ["open source", "foss"],
  ["alternatives", "alternative", "ways to get"],
  ["pdf", "download", "printable"],
  ["hours", "business hours", "office hours", "opening hours", "open hours", "availability", "available"],
  ["remote", "on site", "onsite", "in person"],
  ["soc 2", "soc2"],
  // Added 2026-12-23 from a run of plain questions that missed the page that answers them
  ["policy", "policies"],
  ["about", "who is neon1", "who are you", "founder", "about neon1"],
  ["free account", "free accounts", "1neon account", "1neon accounts"],
  ["onboarding", "offboarding", "joiner", "joiners", "leaver", "leavers", "new hire", "new hires", "someone joins", "someone leaves", "employee leaves", "employee leaving"],
  // Added 2026-12-30 with the shared search's questions (scripts/search-questions.mjs)
  ["employee", "employees", "staff"],
  ["own", "owns", "owned", "owner", "ownership"],
  ["dentist", "dental"],
  ["kids", "kid", "child", "children"],
  ["older relative", "grandma", "grandpa", "grandparent", "grandparents", "elderly", "aging parents", "older adults"],
  ["fraud", "scam", "scams", "fake"],
  ["wire", "wire transfer", "transfer"],
  ["delete", "deletion", "close account", "close my account", "cancel account", "erase"],
]

// Words too common to narrow anything, unless the query holds nothing else (see parseQuery)
export const STOP = new Set("a an the and or of to for in on at by from is it be was were will my i do does did how what whats with who why where when can are should me you your we us our this that these those there their they if so as im ive cant dont get need want too very some any".split(" "))

// Lowercase, drop apostrophes and accents, and turn every other run of punctuation into one space
export function normalize(text) {
  return String(text ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/['\u2019]/g, "").replace(/[^a-z0-9]+/g, " ").trim()
}

// A word cut back to its root, so "pricing" and "price", "families" and "family", and "automating" and "automation" meet. Only a plain
// ending comes off, and never down to fewer than three letters or off a double s ("business", "access")
export function stem(word) {
  let w = word
  if (/[a-z]{2}ies$/.test(w) && w.length > 4) w = w.slice(0, -3) + "y"
  else for (const end of ["ing", "ed", "es", "s"]) {
    if (w.endsWith(end) && w.length - end.length >= 3 && !(end === "s" && w.endsWith("ss"))) { w = w.slice(0, -end.length); break }
  }
  if (w.endsWith("ion") && w.length >= 7) w = w.slice(0, -3)
  if (w.endsWith("e") && w.length > 3) w = w.slice(0, -1)
  // "planning" leaves "plann"
  return /([bdgmnprt])\1$/.test(w) && w.length > 4 ? w.slice(0, -1) : w
}

// A text's words, each with where it stands in the text, spelled as normalize() would
const WORD = /[\p{L}\p{N}\p{M}]+(?:['\u2019][\p{L}\p{N}]+)*/gu
export function tokens(text) {
  const out = []
  for (const m of text.matchAll(WORD)) for (const w of normalize(m[0]).split(" ")) if (w) out.push({ w, from: m.index, to: m.index + m[0].length })
  return out
}

// How many letters apart two words are, counting a swapped pair as one, or Infinity past the limit
export function distance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return Infinity
  let before = [], last = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1)
    }
    if (Math.min(...row) > limit) return Infinity
    before = last; last = row
  }
  // A slip on the first letter is rare, so it counts double
  const d = last[b.length] + (a[0] === b[0] ? 0 : 1)
  return d <= limit ? d : Infinity
}
// How many slips a word of this length may hold. Numbers and short words are never guessed at
export const slips = (word) => (/\d/.test(word) || word.length < 5 ? 0 : word.length < 8 ? 1 : 2)
