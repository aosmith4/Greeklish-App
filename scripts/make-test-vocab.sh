#!/usr/bin/env bash
# Makes the two replacement vocabulary folders used by the throwaway-origin device test (Phase 4.3 kit).
# Usage: scripts/make-test-vocab.sh <edited|malformed> [out-dir]
#   edited     valid: a new chapter "99,Edited Row" and the first word (άντρας, man) moved into it
#              (a new "Edited Row" checkbox then appears in Exercises, so the change is easy to see)
#   malformed  the edited folder with one field removed from words.csv data row 2 (wrong column count -> "invalid")
# Source: public/vocab (override with VOCAB_SRC). Default output: .test-deploy/vocab/<kind>/{chapters,words,forms}.csv
set -euo pipefail
kind="${1:-}"
case "$kind" in edited|malformed) ;; *) echo "Usage: $0 <edited|malformed> [out-dir]" >&2; exit 2 ;; esac
root="$(cd "$(dirname "$0")/.." && pwd)"
src="${VOCAB_SRC:-$root/public/vocab}"
out="${2:-$root/.test-deploy/vocab/$kind}"
for f in chapters words forms; do [ -f "$src/$f.csv" ] || { echo "Not found: $src/$f.csv" >&2; exit 1; }; done
mkdir -p "$out"
cp "$src/forms.csv" "$out/forms.csv"
printf '%s\n' "$(cat "$src/chapters.csv")" '99,Edited Row' > "$out/chapters.csv"
# Line 2 is data row 1 (line 1 is the header). Its 8th column is the chapter.
sed -n '2p' "$src/words.csv" | grep -q '^antras,' || { echo "words.csv data row 1 is no longer antras; edit this script." >&2; exit 1; }
awk -F, -v OFS=, 'NR == 2 { $8 = "99" } { print }' "$src/words.csv" > "$out/words.csv"
if [ "$kind" = malformed ]; then
  sed -n '3p' "$out/words.csv" | grep -q '"' && { echo "words.csv data row 2 has quoted fields; edit this script." >&2; exit 1; }
  tmp="$(mktemp)"; sed '3s/,[^,]*$//' "$out/words.csv" > "$tmp"; mv "$tmp" "$out/words.csv"
fi
echo "$kind vocabulary written to $out"
for f in chapters words; do diff "$src/$f.csv" "$out/$f.csv" | sed "s/^/  $f: /" || true; done
