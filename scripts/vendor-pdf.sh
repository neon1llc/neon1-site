#!/usr/bin/env bash

# scripts/vendor-pdf.sh - Rebuilds js/vendor/pdf-lib-<version>.min.js, what js/blanks.js fills a guide's PDF with, as one
# ES module, and its license file. Run from the repo root: scripts/vendor-pdf.sh 1.17.1
set -euo pipefail
v="${1:?usage: scripts/vendor-pdf.sh <pdf-lib version>}"
root="$(pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$work"
npm init -y >/dev/null
npm i -s "pdf-lib@$v" esbuild@0.28.2
cat > entry.js <<'JS'
export { PDFDocument, StandardFonts } from "pdf-lib";
JS
npx esbuild entry.js --bundle --format=esm --platform=browser --minify --legal-comments=none --metafile=meta.json --outfile="$root/src/app/public/js/vendor/pdf-lib-$v.min.js"
node -e '
const fs = require("fs"), m = require("./meta.json");
const pk = new Set(Object.keys(m.inputs).map((p) => { const s = p.split("node_modules/").pop(); if (s === p) return ""; return s.startsWith("@") ? s.split("/").slice(0, 2).join("/") : s.split("/")[0]; }).filter(Boolean));
let out = `# Third-party licenses: js/vendor/pdf-lib-${process.argv[2]}.min.js\n\nOne ES module bundle of pdf-lib, made by scripts/vendor-pdf.sh. Every package in it, with its license:\n`;
for (const p of [...pk].sort()) { const d = "node_modules/" + p, j = require("./" + d + "/package.json"), lf = fs.readdirSync(d).find((f) => /^licen[cs]e/i.test(f)); out += `\n## ${p} ${j.version} (${j.license})\n` + (lf ? `\n${fs.readFileSync(d + "/" + lf, "utf8").trim()}\n` : ""); }
fs.writeFileSync(process.argv[1], out);' "$root/src/app/public/js/vendor/pdf-lib-LICENSE.md" "$v"
