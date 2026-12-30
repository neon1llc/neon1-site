// packages/ui/src/theme-lint.mjs - Fails when a product keys a selector or script on a theme's name.
//
// A theme is only a palette: it fills the one fixed set of role tokens (ground, surface, ink, accent, ...) in @neon1llc/tokens.
// Components read roles, never a theme's name; structure, layout and behavior never change by theme. The one place a name may
// appear is the tokens package (generated pairs.css) and the opt-in effects layer, which reads data-effects, not the theme.
//
// Run from the repo's root:
//   node node_modules/@neon1llc/ui/src/theme-lint.mjs check     fail if any file names a theme more often than its baseline, or a new file does
//   node node_modules/@neon1llc/ui/src/theme-lint.mjs update    write the baseline (only ever lower it: fix a reference, then update)
//   node node_modules/@neon1llc/ui/src/theme-lint.mjs list      print every reference
// Config: theme-lint.json there: { "roots": ["src"], "ignore": ["generated or synced paths"] }.
// The baseline (theme-lint.baseline.json) is a ratchet: the count per file may fall, never rise.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const cfg = JSON.parse(readFileSync(join(root, "theme-lint.json"), "utf8"));
const BASE = join(root, "theme-lint.baseline.json");
const EXT = /\.(css|js|mjs|cjs|ts|tsx|html)$/;
// A theme named in an attribute selector or read from the root: data-style, data-site-style, data-theme, data-site-theme, data-site-look, data-pair, data-pair-mode
const NAME = /\[data-(?:site-)?(?:style|theme|look)\b|\[data-pair(?:-mode)?\b|dataset\.(?:siteStyle|siteTheme|siteLook|pair|pairMode)\b|getAttribute\(\s*["']data-(?:site-)?(?:style|theme|look|pair)/g;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name), rel = relative(root, p);
    if (name === "node_modules" || name.startsWith(".") || cfg.ignore?.some((i) => rel === i || rel.startsWith(i.endsWith("/") ? i : i + "/"))) continue;
    const st = statSync(p);
    if (st.isDirectory()) yield* walk(p); else if (EXT.test(name) && !/\.min\./.test(name) && !/\.(test|spec)\./.test(name)) yield p;
  }
}
let read = 0;
export function scan() {
  const out = {};
  for (const r of cfg.roots) { const d = join(root, r), files = existsSync(d) ? [...walk(d)] : [];
    // A folder that moved, or a wrong name, has no faults in it either
    if (!files.length) { console.error(`theme-lint: nothing was read in ${r}, so nothing was checked`); process.exit(1); }
    read += files.length;
    for (const f of files) { const n = (readFileSync(f, "utf8").match(NAME) || []).length; if (n) out[relative(root, f)] = n; } }
  return out;
}
const mode = process.argv[2] || "check", now = scan();
if (mode === "list") { for (const [f, n] of Object.entries(now).sort()) console.log(String(n).padStart(4), f); process.exit(0); }
if (mode === "update") { writeFileSync(BASE, JSON.stringify(Object.fromEntries(Object.entries(now).sort()), null, 2) + "\n"); console.log(`theme-lint: baseline ${Object.values(now).reduce((a, b) => a + b, 0)} references in ${Object.keys(now).length} files`); process.exit(0); }
const base = existsSync(BASE) ? JSON.parse(readFileSync(BASE, "utf8")) : {};
const bad = Object.entries(now).filter(([f, n]) => n > (base[f] ?? 0));
if (bad.length) {
  console.error("theme-lint: a theme is named where a role belongs (use the role tokens, or the effects layer's data-effects):");
  for (const [f, n] of bad) console.error(`  ${f}: ${n} references, baseline ${base[f] ?? 0}`);
  process.exit(1);
}
const total = Object.values(now).reduce((a, b) => a + b, 0), was = Object.values(base).reduce((a, b) => a + b, 0);
console.log(`theme-lint: ok (${read} files read, ${total} references, baseline ${was})${total < was ? "; lower it with: theme-lint.mjs update" : ""}`);
