#!/bin/sh
# Build what reads scripts aloud and draws them: build.sh <output> [arm64|x86_64]
# Called by src-tauri/build.rs and scripts/desktop.mjs, like the dictation helper.
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
out=$1
arch=${2:-$(uname -m)}
mkdir -p "$(dirname -- "$out")"
xcrun swiftc -O -swift-version 5 -parse-as-library -target "$arch-apple-macos13.0" \
  "$here/Core.swift" "$here/FilmPlan.swift" "$here/Glass.swift" "$here/Easel.swift" \
  "$here/Film.swift" "$here/Voice.swift" -o "$out.tmp"
mv "$out.tmp" "$out"
