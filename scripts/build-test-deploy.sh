#!/usr/bin/env bash
# Builds a labelled copy of the app for the throwaway test origin (Phase 4.3 device test).
# Usage: scripts/build-test-deploy.sh <label> [vocab-dir]
#   <label>     shown in Settings > App version, e.g. "t1" (letters, digits, . _ -, max 32)
#   [vocab-dir] a folder with chapters.csv, words.csv and forms.csv that replaces public/vocab in the build
#               (make one with scripts/make-test-vocab.sh)
# Environment:
#   SOURCE_REF  build this git ref instead of the working tree (e.g. SOURCE_REF=aa2caba for the 4.1 build; that build
#               predates the version marker, so the label is ignored)
#   OUT_DIR     output directory (default .test-deploy/site). It is deleted and recreated.
# The build happens in a temporary copy, so the working tree, public/ and dist/ are never touched.
# The output is the site root: push its contents to the root of the test repo's Pages branch (see the owner guide).
set -euo pipefail
label="${1:-}"; vocab="${2:-}"
[[ "$label" =~ ^[A-Za-z0-9._-]{1,32}$ ]] || { echo "Usage: $0 <label> [vocab-dir]   (label: letters, digits, . _ -, max 32)" >&2; exit 2; }
root="$(cd "$(dirname "$0")/.." && pwd)"
[ -d "$root/node_modules" ] || { echo "Run npm ci first." >&2; exit 1; }
if [ -n "$vocab" ]; then
  for f in chapters words forms; do [ -f "$vocab/$f.csv" ] || { echo "Not found: $vocab/$f.csv" >&2; exit 1; }; done
  vocab="$(cd "$vocab" && pwd)"
fi
out="${OUT_DIR:-$root/.test-deploy/site}"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
mkdir "$work/src"
if [ -n "${SOURCE_REF:-}" ]; then
  git -C "$root" archive "$SOURCE_REF" | tar -x -C "$work/src"
  git -C "$root" diff --quiet "$SOURCE_REF" HEAD -- package-lock.json || echo "warning: package-lock.json differs from $SOURCE_REF; building with the current node_modules" >&2
  git -C "$root" cat-file -e "$SOURCE_REF:src/buildInfo.ts" 2>/dev/null || echo "note: $SOURCE_REF predates the version marker; Settings will not show the label" >&2
  source_desc="git $SOURCE_REF ($(git -C "$root" rev-parse --short "$SOURCE_REF"))"
else
  tar -C "$root" --exclude=./node_modules --exclude=./dist --exclude=./.git --exclude=./.test-deploy -cf - . | tar -x -C "$work/src"
  source_desc="working tree at $(git -C "$root" rev-parse --short HEAD)$(git -C "$root" diff --quiet HEAD -- . 2>/dev/null || echo ' + uncommitted changes')"
fi
ln -s "$root/node_modules" "$work/src/node_modules"
[ -z "$vocab" ] || { mkdir -p "$work/src/public/vocab"; cp "$vocab"/chapters.csv "$vocab"/words.csv "$vocab"/forms.csv "$work/src/public/vocab/"; }
(cd "$work/src" && VITE_BUILD_LABEL="$label" npx vite build --outDir "$work/out" --emptyOutDir >"$work/build.log" 2>&1) || { cat "$work/build.log" >&2; exit 1; }
touch "$work/out/.nojekyll"
rm -rf "$out"; mkdir -p "$(dirname "$out")"; mv "$work/out" "$out"
echo "Built label '$label' from $source_desc"
echo "  output : $out"
if [ -f "$out/vocab/words.csv" ]; then
  echo "  vocab  : ${vocab:-public/vocab (unchanged)}  words.csv sha256 $(sha256sum "$out/vocab/words.csv" | cut -c1-12)"
else
  echo "  vocab  : Greek Vocab.csv (build predates public/vocab)"
fi
echo "  sw.js  : md5 $(md5sum "$out/sw.js" | cut -c1-32)   <- after pushing, 'curl -s <url>/sw.js | md5sum' shows when Pages serves this build"
echo "  files  : $(find "$out" -type f | wc -l)"
