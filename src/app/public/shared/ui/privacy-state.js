// packages/ui/src/privacy-state.js - Resolves shared essential choices and the one-time return-visit migration.

export function reconcileKeeps(cookie, local) {
  const sources = [cookie, local].filter((value) => value === "on" || value === "s" || value === "p" || value === "sp");
  if (!sources.length || sources.includes("on") && sources.every((value) => value === "on")) return "on";
  return ["s", "p"].filter((code) => sources.some((value) => value.includes(code))).join("") || "on";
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

export function returnsLocked(keeps) {
  return String(keeps || "on").includes("s") && String(keeps || "on").includes("p");
}
