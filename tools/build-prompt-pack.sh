#!/usr/bin/env bash
# Builds the build prompt pack into dist/release-prompt/:
#   ReminderFoxAgain-<ver>-build-prompt.zip   build-prompt/ with its two empty folders filled in: reference/source/ (this
#                                             repository) and reference/screenshots/ (docs/screenshots/)
# It holds the last commit, so commit first. Two builds of one commit give identical SHA-256 hashes.
set -euo pipefail
cd "$(dirname "$0")/.."
export TZ=UTC LC_ALL=C SOURCE_DATE_EPOCH=1767225600   # 2026-01-01 00:00:00 UTC
umask 022
[ -z "$(git status --porcelain)" ] || { echo "there are changes that aren't committed; the pack holds the last commit"; exit 1; }
VER="$(node -p 'require("./package.json").version')"
OUT="dist/prompt"; REL="dist/release-prompt"
rm -rf "$OUT" "$REL"; mkdir -p "$OUT" "$REL"
git archive --format=tar HEAD build-prompt | tar -x -C "$OUT"
P="$OUT/build-prompt/reference"; mkdir -p "$P/source" "$P/screenshots"
git archive --format=tar HEAD -- . ':(exclude)build-prompt' | tar -x -C "$P/source"
git archive --format=tar HEAD:docs/screenshots | tar -x -C "$P/screenshots"
find "$OUT" -exec touch -h -d "@$SOURCE_DATE_EPOCH" {} +
ZIP="$(pwd)/$REL/ReminderFoxAgain-$VER-build-prompt.zip"
( cd "$OUT" && find build-prompt | sort | zip -q -X -9 "$ZIP" -@ )
touch -d "@$SOURCE_DATE_EPOCH" "$ZIP"
( cd "$REL" && ls -l && sha256sum * )
