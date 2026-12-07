#!/bin/sh
# Prints the section "## <version>" of a changelog without its heading, up to the next "## ".
# Exits with 1 if there is no such section. Used by release.yml for the text of a release.
#
#   .github/scripts/changelog-section.sh 1.2.3 CHANGELOG.md
set -eu
[ $# -eq 2 ] || { echo "usage: $0 <version> <changelog>" >&2; exit 2; }
# $(...) drops the blank lines at the end, awk skips those at the start.
text=$(awk -v v="$1" '
  /^## / { if (found) exit; if ($0 == "## " v || index($0, "## " v " ") == 1) { found = 1; next } }
  found && (started || NF) { started = 1; print }
  END { if (!found) exit 1 }
' "$2")
printf '%s\n' "$text"
