#!/usr/bin/env bash
# Builds every file of a release into dist/all/, with their checksums in SHA256SUMS.txt: Windows, Linux, macOS, the
# Thunderbird add-on and the build prompt pack. Commit first (the pack holds the last commit); the macOS build needs
# rcodesign (see build-macos.sh). Two runs on one commit give identical hashes.
set -euo pipefail
cd "$(dirname "$0")/.."
export LC_ALL=C
[ -z "$(git status --porcelain)" ] || { echo "there are changes that aren't committed"; exit 1; }
./build.sh                    # first: it empties dist/
./build-linux.sh
./build-macos.sh
./build-thunderbird.sh
tools/build-prompt-pack.sh
ALL="dist/all"; rm -rf "$ALL"; mkdir -p "$ALL"
cp -p dist/release/* dist/release-linux/* dist/release-macos/* dist/release-thunderbird/* dist/release-prompt/* "$ALL/"
SUMS="$(cd "$ALL" && sha256sum -- *)"
printf '%s\n' "$SUMS" > "$ALL/SHA256SUMS.txt"
echo "== $(ls "$ALL" | wc -l) files in $ALL, from commit $(git rev-parse --short HEAD)"
printf '%s\n' "$SUMS"
