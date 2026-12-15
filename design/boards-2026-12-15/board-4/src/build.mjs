// board-4/src/build.mjs - Inlines the shared frame, fonts, and images into each page so every HTML file stands alone.
// Usage: node src/build.mjs

import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const src = dirname(fileURLToPath(import.meta.url)), out = join(src, "..");
const read = (f) => readFileSync(join(src, f), "utf8");
const b64 = (f) => readFileSync(join(src, "assets", f)).toString("base64");


// Fonts are the site's own woff2 files (SIL OFL 1.1; licenses in src/assets)
const fonts = `/* Figtree and JetBrains Mono, SIL Open Font License 1.1 */
@font-face { font-family: "Figtree"; font-style: normal; font-weight: 300 900; font-display: swap; src: url(data:font/woff2;base64,${b64("figtree-latin-wght-normal.woff2")}) format("woff2"); }
@font-face { font-family: "JetBrains Mono"; font-style: normal; font-weight: 100 800; font-display: swap; src: url(data:font/woff2;base64,${b64("jetbrains-mono-latin-wght-normal.woff2")}) format("woff2"); }`;

const head = `<style>${fonts}\n${read("base.css")}</style>\n<script>${read("theme-init.js")}</script>`;
const parts = { head, bar: read("bar.html"), footer: read("footer.html"), js: `<script>${read("base.js")}</script>` };
const assets = { portrait: `data:image/webp;base64,${b64("pradeep-480.webp")}` };


// Each page names the bar entry it lives under with <!--@bar:name-->
for (const f of readdirSync(join(src, "pages")).filter((n) => n.endsWith(".html"))) {
  let html = readFileSync(join(src, "pages", f), "utf8");
  html = html.replace(/<!--@bar(?::(\w+))?-->/g, (_, cur) =>
    cur ? parts.bar.replace(`data-nav="${cur}"`, `data-nav="${cur}" aria-current="page"`) : parts.bar);
  html = html.replace(/<!--@(head|footer|js)-->/g, (_, k) => parts[k]);
  html = html.replace(/\{\{(\w+)\}\}/g, (_, k) => assets[k] ?? "");
  writeFileSync(join(out, f), html);
  console.log("wrote", f, Math.round(html.length / 1024), "KB");
}
