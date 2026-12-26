#!/usr/bin/env bash
# scripts/dev-current.sh - Stops a dev deploy that would undo newer work: HEAD must contain origin/dev, or
# differ from it in nothing that ships. Exit 3 means a newer dev commit exists and this one is already in
# it. ROLLBACK=true deploys an older or side commit on purpose.
# Usage: scripts/dev-current.sh [path that ships...]
set -euo pipefail

git fetch -q origin dev
head=$(git rev-parse HEAD)
live=$(git rev-parse FETCH_HEAD)

git merge-base --is-ancestor "$live" "$head" && exit 0
[ $# -gt 0 ] && git diff --quiet "$head" "$live" -- "$@" && exit 0

what=$(git log -1 --format='%h %s (%cr)' "$live")
if [ "${ROLLBACK:-}" = true ]; then
  echo "Rolling dev back past $what"
  exit 0
fi
echo "${head:0:7} doesn't contain what dev should be running: $what. Merge dev first, or ask for a rollback to replace it on purpose." >&2
git merge-base --is-ancestor "$head" "$live" && exit 3
exit 1
