#!/usr/bin/env bash
# Makes the two replacement vocabulary files used by the Phase 4.3 device test.
# Usage: scripts/make-test-csv.sh <edited|malformed> [out-file]
#   edited     one valid row changed: data row 1 moves to a new chapter "99 - Edited Row"
#              (a new chapter checkbox then appears in Exercises, so the change is easy to see)
#   malformed  the edited file with one field removed from data row 2 (wrong column count -> "invalid")
# Source: public/Greek Vocab.csv (override with CSV_SRC). Default output: .test-deploy/csv/<kind>.csv
set -euo pipefail
kind="${1:-}"
case "$kind" in edited|malformed) ;; *) echo "Usage: $0 <edited|malformed> [out-file]" >&2; exit 2 ;; esac
root="$(cd "$(dirname "$0")/.." && pwd)"
src="${CSV_SRC:-$root/public/Greek Vocab.csv}"
out="${2:-$root/.test-deploy/csv/$kind.csv}"
[ -f "$src" ] || { echo "Source CSV not found: $src" >&2; exit 1; }
mkdir -p "$(dirname "$out")"
# Line 2 is data row 1, line 3 is data row 2 (line 1 is the header). Both must be plain unquoted rows.
sed -n '2p;3p' "$src" | grep -q '"' && { echo "Unexpected quoted fields in rows 1-2; edit this script." >&2; exit 1; }
sed -n '2p' "$src" | grep -q ',1 - Welcome\r\?$' || { echo "Data row 1 no longer ends with the chapter '1 - Welcome'; edit this script." >&2; exit 1; }
sed '2s/,1 - Welcome\(\r\?\)$/,99 - Edited Row\1/' "$src" > "$out"
if [ "$kind" = malformed ]; then
  tmp="$(mktemp)"; sed '3s/,[^,]*\(\r\?\)$/\1/' "$out" > "$tmp"; mv "$tmp" "$out"
fi
cmp -s "$src" "$out" && { echo "Output equals the source; nothing was changed." >&2; exit 1; }
echo "$kind CSV written to $out"
diff <(cat "$src") <(cat "$out") | sed 's/^/  /' || true
