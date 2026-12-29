#!/usr/bin/env bash

# .github/dev-sync.test.sh - What .github/dev-sync.sh puts on dev, against a throwaway repository, with GitHub's CLI replaced by a stand-in.
# The same file in neon1-site and neon1-1NEON: change both together.
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/dev-sync.sh"; work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
cat > "$work/bin/gh" <<'G'
#!/usr/bin/env bash
# CHECK_RESULT is how the check ends. MOVES=1 puts a commit on dev while the first check runs
echo "$*" >> "$CALLS"
case "$1 $2" in
  "run list") echo 7 ;;
  "run watch")
    if [ "${MOVES:-}" = 1 ] && [ ! -e "$CALLS.moved" ]; then
      touch "$CALLS.moved" && git -C "$WORK/other" pull -q && echo n > "$WORK/other/during" && git -C "$WORK/other" add . \
        && git -C "$WORK/other" commit -qm during && git -C "$WORK/other" push -q origin dev
    fi
    exit "${CHECK_RESULT:-0}" ;;
esac
G
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH" WORK="$work" CALLS="$work/calls" GITHUB_RUN_ID=5 POLL=0
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com

# main has a fix that dev lacks, and dev has work that main lacks
fresh() {
  cd "$work"; rm -rf "$work/origin" "$work/repo" "$work/other" "$CALLS" "$CALLS.moved"; : > "$CALLS"
  git init -q --bare -b main "$work/origin"; git clone -q "$work/origin" "$work/repo" 2>/dev/null
  cd "$work/repo"; git checkout -q -B main
  echo 1 > file; git add .; git commit -qm one; git push -q origin main
  git checkout -q -b dev; echo dev > new; git add .; git commit -qm work; git push -q origin dev
  git checkout -q main; echo 2 > "${1:-fix}"; git add .; git commit -qm fix; git push -q origin main
  git clone -q -b dev "$work/origin" "$work/other"
}
dev() { git --git-dir "$work/origin" "$@"; }
fail() { echo "FAIL $1"; cat "$work/out"; exit 1; }
ok() { echo "ok   $1"; }
clean() { [ -z "$(dev branch --list 'sync/*')" ] || fail "$1: the branch is left behind"; }

fresh; "$script" > "$work/out" 2>&1 || fail "a merge that passes"
dev merge-base --is-ancestor main dev || fail "a merge that passes reaches dev"
[ "$(dev show dev:new)" = dev ] || fail "dev keeps its work"
grep -q "workflow run states.yml --ref sync/main-into-dev-5" "$CALLS" || fail "the merge is checked"
clean "a merge that passes"; ok "a merge that passes reaches dev"
: > "$CALLS"; "$script" > "$work/out" 2>&1 || fail "nothing to merge"
[ ! -s "$CALLS" ] || fail "nothing to merge starts no check"; ok "nothing to merge starts no check"

fresh; before=$(dev rev-parse dev)
if CHECK_RESULT=1 "$script" > "$work/out" 2>&1; then fail "a merge that fails the check"; fi
[ "$(dev rev-parse dev)" = "$before" ] || fail "a merge that fails the check leaves dev alone"
clean "a merge that fails"; ok "a merge that fails the check leaves dev alone"

fresh; MOVES=1 "$script" > "$work/out" 2>&1 || fail "work that arrives during the check"
[ "$(dev show dev:during)" = n ] && dev merge-base --is-ancestor main dev || fail "work that arrives during the check is kept"
[ "$(grep -c '^workflow run' "$CALLS")" = 2 ] || fail "the second merge is checked too"
clean "work that arrives"; ok "work that arrives during the check is kept, and checked again"

fresh new; before=$(dev rev-parse dev)
if "$script" > "$work/out" 2>&1; then fail "a conflict"; fi
[ "$(dev rev-parse dev)" = "$before" ] || fail "a conflict leaves dev alone"; ok "a conflict stops and leaves dev alone"
RESTORED=true "$script" > "$work/out" 2>&1 || fail "after a rollback"
[ "$(dev show dev:new)" = dev ] && dev merge-base --is-ancestor main dev || fail "after a rollback dev keeps its files"
ok "after a rollback dev keeps its files"
