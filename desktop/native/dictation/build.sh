#!/bin/sh
# Build the dictation helper: build.sh <output> [arm64|x86_64]
# Called by src-tauri/build.rs and scripts/desktop.mjs. Needs Xcode 26 or later
# (the on-device speech API); the result runs on macOS 13, where only Groq works.
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
out=$1
arch=${2:-$(uname -m)}
mkdir -p "$(dirname -- "$out")"
# The Info.plist inside the binary is what macOS reads when it is started
# outside Campus.app (campus-serve from a terminal).
xcrun swiftc -O -swift-version 5 -parse-as-library -target "$arch-apple-macos13.0" \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$here/Info.plist" \
  "$here/Core.swift" "$here/Keychain.swift" "$here/Recorder.swift" \
  "$here/SpeechEngine.swift" "$here/Dictation.swift" -o "$out.tmp"
mv "$out.tmp" "$out"
