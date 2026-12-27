// packages/ui/src/privacy-state.js - Resolves shared essential choices and the one-time return-visit migration.

const KEEP = /^(on|s|p|sp)(?:\.(\d+))?$/;

function parseKeeps(value) {
  const match = KEEP.exec(value || "");
  return match ? { value: match[1], at: match[2] ? Number(match[2]) : null } : null;
}

export function reconcileKeeps(cookie, local) {
  const sources = [cookie, local].map(parseKeeps).filter(Boolean);
  if (!sources.length) return { value: "on", at: null };
  if (sources.length === 1) return sources[0];
  const [first, second] = sources;
  if (first.at !== null && second.at !== null && first.at !== second.at) return first.at > second.at ? first : second;
  if (first.at !== null && second.at === null) return first;
  if (second.at !== null && first.at === null) return second;
  const value = ["s", "p"].filter((code) => first.value.includes(code) || second.value.includes(code)).join("") || "on";
  return { value, at: first.at };
}

export function encodeKeeps(record) {
  return record.at === null ? record.value : `${record.value}.${record.at}`;
}

export function stampKeeps(value, prior, now = Date.now()) {
  const at = Math.max(Math.floor(now), (prior?.at ?? 0) + 1);
  return { value, at };
}

export function migrateReturns({ skip = "", keeps = "on", done = false } = {}) {
  const skipped = new Set(String(skip).split(",").filter(Boolean));
  if (done) return { done: true, skip: [...skipped].join(","), removeVisitor: false };
  const removeVisitor = skipped.has("return") || (keeps.includes("s") && keeps.includes("p"));
  if (keeps.includes("s") && keeps.includes("p")) skipped.add("return");
  return { done: true, skip: [...skipped].join(","), removeVisitor };
}

export function allowsReturns(skip) {
  return !new Set(String(skip || "").split(",").filter(Boolean)).has("return");
}
