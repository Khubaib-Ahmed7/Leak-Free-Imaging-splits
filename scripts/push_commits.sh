#!/usr/bin/env bash
# Commit every pending change as its own commit (one file per commit) and push them one by one.
#
#   scripts/push_commits.sh               # commit + push each file
#   scripts/push_commits.sh --dry-run     # only show what would be committed
#   scripts/push_commits.sh --push-at-end # commit each file, push once at the end
#   scripts/push_commits.sh README.md docs/  # only these paths (files or folder prefixes)
#
# Commits are authored with YOUR git identity (git config user.name / user.email) and carry no
# co-author trailers. Files are committed in a readable order: core library, scripts, tests,
# results, Streamlit app, web app, then docs/config. If a push fails (e.g. the network drops), the
# script stops; the commits stay local and the next run pushes them.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

DRY=0
EACH=1
ONLY=()
for a in "$@"; do
  case "$a" in
    --dry-run) DRY=1 ;;
    --push-at-end) EACH=0 ;;
    -*) echo "unknown option: $a" >&2; exit 2 ;;
    *) ONLY+=("$a") ;;
  esac
done
wanted() {  # with no path arguments every change is wanted
  [[ ${#ONLY[@]} -eq 0 ]] && return 0
  local p="$1" o
  for o in "${ONLY[@]}"; do [[ "$p" == "$o" || "$p" == "${o%/}/"* ]] && return 0; done
  return 1
}

NAME="$(git config user.name || true)"
EMAIL="$(git config user.email || true)"
if [[ -z "$NAME" || -z "$EMAIL" ]]; then
  echo "Set your identity first: git config --global user.name 'Your Name'; git config --global user.email you@example.com" >&2
  exit 1
fi
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
REMOTE="${REMOTE:-origin}"
echo "Author: $NAME <$EMAIL>   branch: $BRANCH   remote: $REMOTE"

# priority of a path (lower = committed earlier)
prio() {
  case "$1" in
    src/*) echo 1 ;; scripts/*) echo 2 ;; tests/*) echo 3 ;; configs/*) echo 4 ;;
    results/*|report/*) echo 5 ;; app/*|.streamlit/*) echo 6 ;; web/*) echo 7 ;; *) echo 8 ;;
  esac
}

# human-readable commit message from status + path
message() {
  local st="$1" p="$2" verb base area
  case "$st" in
    "??"|A*) verb="add" ;; D*|" D") verb="remove" ;; R*) verb="rename" ;; *) verb="update" ;;
  esac
  base="$(basename "$p")"
  case "$p" in
    src/leakfree/*)       area="core";       base="${p#src/leakfree/}" ;;
    scripts/*)            area="scripts" ;;
    tests/*)              area="tests" ;;
    results/*)            area="results" ;;
    report/*)             area="report" ;;
    app/story/*)          area="story" ;;
    app/*|.streamlit/*)   area="streamlit";  base="${p#app/}" ;;
    web/src/chapters/*)   area="web";        base="chapter ${base%.jsx}" ;;
    web/src/*)            area="web";        base="${p#web/src/}" ;;
    web/public/data/*)    area="web";        base="generated data ($base)" ;;
    web/*)                area="web" ;;
    *)                    area="docs" ;;
  esac
  echo "$area: $verb $base"
}

# collect pending changes (NUL-separated to survive spaces in names)
entries=()
while IFS= read -r -d '' e; do
  st="${e:0:2}"; p="${e:3}"
  if [[ "$st" == R* ]]; then IFS= read -r -d '' _old || true; fi
  wanted "$p" || continue
  entries+=("$(prio "$p")"$'\t'"$st"$'\t'"$p")
done < <(git status --porcelain -z -uall)

if [[ ${#entries[@]} -eq 0 ]]; then echo "Nothing to commit."; exit 0; fi

git reset -q    # start from an empty index so each commit holds exactly one path
count=0
while IFS=$'\t' read -r _ st p; do
  msg="$(message "$st" "$p")"
  count=$((count + 1))
  if [[ $DRY -eq 1 ]]; then printf '%3d  %-4s %s\n' "$count" "$st" "$msg"; continue; fi
  git add -A -- "$p"
  if git diff --cached --quiet; then continue; fi
  git commit -q -m "$msg"
  printf '%3d  %s\n' "$count" "$msg"
  if [[ $EACH -eq 1 ]]; then git push -q "$REMOTE" "$BRANCH"; fi
done < <(printf '%s\n' "${entries[@]}" | sort -t$'\t' -k1,1n -k3,3)

if [[ $DRY -eq 0 && $EACH -eq 0 ]]; then git push -q "$REMOTE" "$BRANCH"; fi
[[ $DRY -eq 1 ]] && echo "(dry run: nothing committed)" || echo "Done: $count commit(s) pushed to $REMOTE/$BRANCH."
