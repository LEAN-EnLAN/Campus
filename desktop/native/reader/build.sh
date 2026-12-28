#!/bin/sh
# Build the reader of PDFs and photocopies: build.sh <output> [arm64|x86_64]
# Called by src-tauri/build.rs and scripts/desktop.mjs, like the dictation helper.
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
out=$1
arch=${2:-$(uname -m)}
mkdir -p "$(dirname -- "$out")"
xcrun swiftc -O -swift-version 5 -parse-as-library -target "$arch-apple-macos13.0" \
  "$here/Core.swift" "$here/Reader.swift" -o "$out.tmp"
mv "$out.tmp" "$out"
