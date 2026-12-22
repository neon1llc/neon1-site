#!/usr/bin/env bash

# scripts/tokens.sh - Copies the shared stylesheets out of the pinned @neon1llc/tokens package, or checks that the
# copies in this repo still match it. The pin lives in tokens/package.json (exact version, moved by Dependabot).
#   scripts/tokens.sh sync    write the copies from the pinned package
#   scripts/tokens.sh check   fail if a copy differs from the pinned package
# Reading the package needs a token with read:packages: NODE_AUTH_TOKEN, else `gh auth token`.
# TOKENS_TARBALL=path/to/neon1llc-tokens-x.y.z.tgz uses a local pack instead (testing a version before it is published).
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
# package path : repo path
MAP=(
  "src/styles/neon1.css:src/app/public/shared/neon1.css"
)
mode="${1:-check}"
case "$mode" in sync|check) ;; *) echo "usage: $0 sync|check" >&2; exit 2 ;; esac
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
if [ -n "${TOKENS_TARBALL:-}" ]; then
  tarball="$TOKENS_TARBALL"
else
  ver="$(node -p "require('$root/tokens/package.json').devDependencies['@neon1llc/tokens']")"
  export NODE_AUTH_TOKEN="${NODE_AUTH_TOKEN:-$(gh auth token)}"
  (cd "$tmp" && npm pack "@neon1llc/tokens@$ver" --userconfig "$root/.npmrc" --silent >/dev/null)
  tarball="$(ls "$tmp"/*.tgz)"
fi
tar -xzf "$tarball" -C "$tmp"
status=0
for pair in "${MAP[@]}"; do
  src="$tmp/package/${pair%%:*}"; dest="$root/${pair#*:}"
  if [ "$mode" = sync ]; then
    cp "$src" "$dest"; echo "${pair#*:} <- @neon1llc/tokens ${pair%%:*}"
  elif ! cmp -s "$src" "$dest"; then
    echo "${pair#*:} differs from @neon1llc/tokens ${pair%%:*}; run scripts/tokens.sh sync" >&2; status=1
  fi
done
exit $status
