#!/usr/bin/env bash

# scripts/releases.sh - Gathers what the Knowledge Center's releases page is written from (make releases-export).
# Usage: scripts/releases.sh OUT_DIR
#
# For every public neon1 repository it writes OUT_DIR/<repo>.tags (each tag and the day of the commit it names, so a tag made later still shows when the work was done) and
# OUT_DIR/<repo>.md (CHANGELOG.md at the newest vX.Y.Z tag, so only released work shows). neon1-site's own
# changelog is this checkout's, since the release being built isn't tagged until it's live. OUT_DIR/pin.txt names
# the tag read from each other repository; RELEASES_PIN (the same repo@tag list, comma separated) fixes the set,
# which the deploy job does so its checks and its deploy read the same releases. Only commits and tags are
# cloned; git fetches the one changelog it shows. A repository that can't be read or has no release is left out with
# a warning, so it never blocks a release of the site.
set -euo pipefail
out=${1:?usage: scripts/releases.sh OUT_DIR}
REPOS=$(cat "$(dirname "$0")/release-repos.txt")
rm -rf "$out"
mkdir -p "$out/git"

clone() { rm -rf "$2"; git clone -q --bare --filter=tree:0 "https://github.com/neon1llc/$1.git" "$2"; }
skip() { echo "${GITHUB_ACTIONS:+::warning::}releases: $1; left off the releases page" >&2; }

pin=()
for repo in neon1-site $REPOS; do
  g="$out/git/$repo.git"
  # A second try, since one dropped connection would take a product off the page until the next build
  if ! clone "$repo" "$g" && ! { sleep 3; clone "$repo" "$g"; }; then
    [ "$repo" = neon1-site ] && { echo "releases: can't read neon1-site" >&2; exit 1; }
    skip "$repo can't be read"; continue
  fi
  git -C "$g" for-each-ref --format='%(refname:short) %(if)%(*committerdate:short)%(then)%(*committerdate:short)%(else)%(committerdate:short)%(end)' 'refs/tags/v*' > "$out/$repo.tags"
  [ "$repo" = neon1-site ] && continue
  # The pinned tag when the deploy job gave one, else the newest release (pre-releases left out)
  tag=$(tr ',' '\n' <<< "${RELEASES_PIN:-}" | sed -n "s|^$repo@||p")
  [ -n "$tag" ] || tag=$(git -C "$g" tag -l 'v*' --sort=-v:refname | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -1 || true)
  [ -n "$tag" ] || { skip "$repo has no release tag"; rm "$out/$repo.tags"; continue; }
  git -C "$g" show "$tag:CHANGELOG.md" > "$out/$repo.md" || { skip "$repo has no changelog at $tag"; rm "$out/$repo".*; continue; }
  pin+=("$repo@$tag")
done
cp CHANGELOG.md "$out/neon1-site.md"
(IFS=,; echo "${pin[*]}") > "$out/pin.txt"
rm -rf "$out/git"
echo "releases: $(tr ',' ' ' < "$out/pin.txt")"
