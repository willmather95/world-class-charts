#!/usr/bin/env bash
# Lists repo files changed since the skill was last synced.
# Exit 0: in sync. Exit 1: drift. Exit 2: setup problem (fail loud).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

SKILL_DIR="${WCC_SKILL_DIR:-$(git config --path --get wcc.skillDir || true)}"
if [ -z "$SKILL_DIR" ] || [ ! -d "$SKILL_DIR" ]; then
  echo "skill-drift: skill folder not set or missing. Set git config wcc.skillDir <path> or WCC_SKILL_DIR." >&2
  exit 2
fi
if [ ! -f "$SKILL_DIR/SYNCED_FROM" ]; then
  echo "skill-drift: $SKILL_DIR/SYNCED_FROM not found." >&2
  exit 2
fi
SHA="$(tr -d '[:space:]' < "$SKILL_DIR/SYNCED_FROM")"
if ! git cat-file -e "${SHA}^{commit}" 2>/dev/null; then
  echo "skill-drift: SYNCED_FROM sha '$SHA' is not a commit in this repo." >&2
  exit 2
fi

# Repo path -> skill path.
map() {
  case "$1" in
    src/*)          echo "templates/${1#src/}" ;;
    docs/SKILL.md)  echo "SKILL.md" ;;
    docs/*)         echo "${1#docs/}" ;;   # docs/references -> references, docs/harness -> harness
  esac
}

drift=0
while IFS=$'\t' read -r status path rest; do
  [ -z "${status:-}" ] && continue
  case "$status" in
    R*) # rename: report the old path as a removal, then the new path
      old="$(map "$path")"
      if [ -n "$old" ]; then
        [ "$drift" -eq 0 ] && echo "skill-drift: repo changed since skill sync at $SHA:"
        printf '  %-45s -> %-40s (%s)\n' "$path" "$old" "renamed in repo, remove from skill"
        drift=1
      fi
      path="$rest" ;;
    C*) path="$rest" ;;
  esac
  dest="$(map "$path")"
  [ -z "$dest" ] && continue
  if [ "${status:0:1}" = "D" ]; then
    note="deleted in repo, remove from skill"
  elif [ ! -e "$SKILL_DIR/$dest" ]; then
    note="missing from skill"
  else
    note="changed since sync"
  fi
  if [ "$drift" -eq 0 ]; then
    echo "skill-drift: repo changed since skill sync at $SHA:"
  fi
  printf '  %-45s -> %-40s (%s)\n' "$path" "$dest" "$note"
  drift=1
done < <(git diff --name-status "$SHA"..HEAD -- src docs)

if [ "$drift" -eq 1 ]; then
  echo "port these to the skill, keep the skill-only colors, provenance lines and brand lists, then update SYNCED_FROM"
  exit 1
fi
echo "skill-drift: skill in sync with $SHA..HEAD (src, docs)"
