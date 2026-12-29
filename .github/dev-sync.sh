#!/usr/bin/env bash

# .github/dev-sync.sh - Merges main into dev, for dev-sync.yml. Dev's rule lets a commit in only after "states" has passed on it, so the merge
# goes to a branch of its own, is checked there, and only then becomes dev.
# RESTORED=true records the merge and keeps dev's own files: main holds an earlier release, and dev's next one brings the newer work back.
# The same file in neon1-site and neon1-1NEON: change both together.
set -euo pipefail

CHECK=states.yml
POLL="${POLL:-10}"
branch="sync/main-into-dev-${GITHUB_RUN_ID:?}"
say() { echo "$*" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"; }
stop() { echo "::error::$*"; say "$*"; exit 1; }

# Runs the check on the merge and waits for it. A push made with a workflow's token starts nothing, so it is started by name
check() {
  local sha=$1 id="" since
  since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  git push -q --force origin "$sha:refs/heads/$branch"
  trap 'git push -q origin --delete "$branch" || true' EXIT
  gh workflow run "$CHECK" --ref "$branch"
  for _ in $(seq 1 30); do
    id=$(gh run list --workflow "$CHECK" --branch "$branch" --event workflow_dispatch --limit 10 --json databaseId,headSha,createdAt \
      --jq "[.[] | select(.headSha == \"$sha\" and .createdAt >= \"$since\")][0].databaseId // empty")
    [ -n "$id" ] && break
    sleep "$POLL"
  done
  [ -n "$id" ] || stop "$CHECK did not start on the merge of main into dev, so dev has not moved. Merge main into dev by hand"
  gh run watch "$id" --exit-status --interval 10 >/dev/null \
    || stop "The merge of main into dev did not pass $CHECK (run $id), so dev has not moved. Fix what it found, and merge main into dev by hand"
}

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
if ! git ls-remote --exit-code --heads origin dev >/dev/null; then
  git push -q origin "origin/main:refs/heads/dev"
  say "dev was created from main"
  exit 0
fi

# Merge, never rebase or force: dev's own history stays as it was. Work that reached dev during the check means a new merge and a new check
for _ in 1 2 3; do
  git fetch -q origin dev
  git checkout -q -B dev origin/dev
  if git merge-base --is-ancestor origin/main dev; then echo "dev already has main"; exit 0; fi
  keep=(); if [ "${RESTORED:-}" = true ]; then keep=(-s ours); fi
  if ! git merge -q ${keep[@]+"${keep[@]}"} --no-edit -m "Merge main into dev" origin/main; then
    git merge --abort
    stop "main and dev conflict: merge main into dev by hand"
  fi
  check "$(git rev-parse HEAD)"
  if git push -q origin dev; then say "main is merged into dev"; exit 0; fi
  git fetch -q origin dev
  # Refused though dev stood still: a rule said no, and another try would hear the same
  git merge-base --is-ancestor origin/dev dev && stop "GitHub refused the merge of main into dev, though $CHECK passed. Merge it by hand"
  echo "dev moved during the check; merging again"
done
stop "dev kept moving during the check. Merge main into dev by hand"
