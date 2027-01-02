#!/usr/bin/env bash

# scripts/tokens.sh - Copies the shared stylesheets and the settings modules out of the pinned @neon1llc/tokens and @neon1llc/ui packages, or checks that the
# copies in this repo still match it. The pin lives in tokens/package.json (exact version, moved by Dependabot).
#   scripts/tokens.sh sync    write the copies from the pinned package
#   scripts/tokens.sh check   fail if a copy differs from the pinned package
# Reading the package needs a token with read:packages: NODE_AUTH_TOKEN, else `gh auth token`.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
# package : path in the package : path in this repo
MAP=(
  "tokens:src/styles/neon1.css:src/app/public/shared/neon1.css"
  "tokens:src/fonts/neon1-arrow-1.woff2:src/app/public/fonts/neon1-arrow-1.woff2"
  "tokens:src/styles/pairs.css:src/app/public/shared/pairs.css"
  "tokens:src/tools/desktop-scale.mjs:scripts/desktop-scale.mjs"
  "tokens:src/tools/scale-audit.mjs:scripts/scale-audit.mjs"
  "tokens:src/tools/size-check.mjs:scripts/size-check.mjs"
  "tokens:src/tools/line-check.mjs:scripts/line-check.mjs"
  "tokens:src/tools/glow-check.mjs:scripts/glow-check.mjs"
  "tokens:src/tools/line-press.mjs:scripts/line-press.mjs"
  "tokens:src/tools/ink.js:scripts/ink.js"
  "tokens:src/tools/ink.js:src/app/public/shared/ink.js"
  "tokens:src/tools/ink-stamp.mjs:scripts/ink-stamp.mjs"
  "tokens:src/tools/widths-check.mjs:scripts/widths-check.mjs"
  "ui:src/prefs.js:src/app/public/shared/ui/prefs.js"
  "ui:src/privacy-state.js:src/app/public/shared/ui/privacy-state.js"
  "ui:src/look.js:src/app/public/shared/ui/look.js"
  "ui:src/pairs.js:src/app/public/shared/ui/pairs.js"
  "ui:src/gear.js:src/app/public/shared/ui/gear.js"
  "ui:src/scroll.js:src/app/public/shared/ui/scroll.js"
  "ui:src/edge-pan.js:src/app/public/shared/ui/edge-pan.js"
  "ui:src/motion.js:src/app/public/shared/ui/motion.js"
  "ui:src/load-line.js:src/app/public/shared/ui/load-line.js"
  "ui:src/changes.js:src/app/public/shared/ui/changes.js"
  "ui:src/exits.js:src/app/public/shared/ui/exits.js"
  "ui:src/drop-hover.js:src/app/public/shared/ui/drop-hover.js"
  "ui:src/drop-arm.js:src/app/public/shared/ui/drop-arm.js"
  "ui:src/theme-lint.mjs:scripts/theme-lint.mjs"
  "ui:src/settings.js:src/app/public/shared/ui/settings.js"
)
mode="${1:-check}"
case "$mode" in sync|check) ;; *) echo "usage: $0 sync|check" >&2; exit 2 ;; esac
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
# Each package is unpacked once into $tmp/<name>. TOKENS_TARBALL and UI_TARBALL use a local pack instead (testing a version before it is published)
export NODE_AUTH_TOKEN="${NODE_AUTH_TOKEN:-$(gh auth token 2>/dev/null || true)}"
for name in tokens ui; do
  mkdir -p "$tmp/$name"
  var="$(echo "${name}_TARBALL" | tr a-z A-Z)"
  if [ -n "${!var:-}" ]; then
    tarball="${!var}"
  else
    ver="$(node -p "require('$root/tokens/package.json').devDependencies['@neon1llc/$name']")"
    (cd "$tmp/$name" && npm pack "@neon1llc/$name@$ver" --userconfig "$root/.npmrc" --silent >/dev/null)
    tarball="$(ls "$tmp/$name"/*.tgz)"
  fi
  tar -xzf "$tarball" -C "$tmp/$name"
done
status=0
for entry in "${MAP[@]}"; do
  IFS=: read -r pkg from to <<<"$entry"
  src="$tmp/$pkg/package/$from"; dest="$root/$to"
  if [ "$mode" = sync ]; then
    mkdir -p "$(dirname "$dest")"; cp "$src" "$dest"; echo "$to <- @neon1llc/$pkg $from"
  elif ! cmp -s "$src" "$dest"; then
    echo "$to differs from @neon1llc/$pkg $from; run scripts/tokens.sh sync" >&2; status=1
  fi
done
# The not-found page and the frame other products load are made from these styles, so they move with them
[ "$mode" = check ] || make -C "$root" --no-print-directory frame
exit $status
