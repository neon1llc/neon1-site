#!/usr/bin/env bash

# scripts/vendor-editor.sh - Rebuilds js/vendor/tiptap-<version>.min.js, the editor the knowledge center's forms and
# templates are written in (js/fill.js), as one ES module, and its license file. The site has no build step, so the
# bundle is made once here and committed. Run from the repo root: scripts/vendor-editor.sh 3.35.2
set -euo pipefail
v="${1:?usage: scripts/vendor-editor.sh <tiptap version>}"
root="$(pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$work"
npm init -y >/dev/null
npm i -s "@tiptap/core@$v" "@tiptap/starter-kit@$v" "@tiptap/extension-table@$v" "@tiptap/extension-list@$v" "@tiptap/extensions@$v" "@tiptap/pm@$v" esbuild@0.28.2
cat > entry.js <<'JS'
export { Editor, Node, Extension, mergeAttributes } from "@tiptap/core";
export { default as StarterKit } from "@tiptap/starter-kit";
export { TableKit } from "@tiptap/extension-table";
export { TaskList, TaskItem } from "@tiptap/extension-list";
export { Placeholder } from "@tiptap/extensions";
export { TextSelection, Plugin, PluginKey } from "@tiptap/pm/state";
export { Decoration, DecorationSet } from "@tiptap/pm/view";
JS
npx esbuild entry.js --bundle --format=esm --minify --legal-comments=none --metafile=meta.json --outfile="$root/src/app/public/js/vendor/tiptap-$v.min.js"
# Every package in the bundle, with its license text
node -e '
const fs = require("fs"), m = require("./meta.json");
const pk = new Set(Object.keys(m.inputs).map((p) => { const s = p.split("node_modules/")[1] || ""; return s.startsWith("@") ? s.split("/").slice(0, 2).join("/") : s.split("/")[0]; }).filter(Boolean));
let out = `# Third-party licenses: js/vendor/tiptap-${process.argv[2]}.min.js\n\nOne ES module bundle of the TipTap editor and the ProseMirror libraries it is built on, made by scripts/vendor-editor.sh. Every package in it, with its license:\n`;
// Packages with the same license text, word for word, share one section
const by = new Map();
for (const p of [...pk].sort()) { const d = "node_modules/" + p, j = require("./" + d + "/package.json"), lf = fs.readdirSync(d).find((f) => /^licen[cs]e/i.test(f)), t = lf ? fs.readFileSync(d + "/" + lf, "utf8").trim() : "License: " + j.license; by.set(t, [...(by.get(t) || []), `${p} ${j.version} (${j.license})`]); }
for (const [t, names] of by) out += `\n## ${names[0]}${names.length > 1 ? ` and ${names.length - 1} more` : ""}\n\n${names.length > 1 ? names.map((n) => "- " + n).join("\n") + "\n\n" : ""}${t}\n`;
fs.writeFileSync(process.argv[1], out);' "$root/src/app/public/js/vendor/tiptap-LICENSE.md" "$v"
