#!/bin/bash
# npm run setup:photo - gets Intel's Open Image Denoise (Apache 2.0) and builds the photo renderer. Needs an Apple silicon Mac and Xcode or its command line tools.
set -euo pipefail; cd "$(dirname "$0")"
V=2.5.1 SUM=98e0aca8e7ab69e9f4f0191582a500fd8b0d9085d68662f18ab6469e934a6efd
[ "$(uname -sm)" = "Darwin arm64" ] || { echo "Photo quality needs a Mac with Apple silicon."; exit 1; }
command -v swiftc >/dev/null || { echo "Swift is missing. Run: xcode-select --install"; exit 1; }
mkdir -p bin
if [ "$(cat bin/oidn/.version 2>/dev/null)" != "$V" ]; then
  T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; echo "Getting the denoiser (50 MB)..."
  curl -fsSL -o "$T/oidn.tgz" "https://github.com/RenderKit/oidn/releases/download/v$V/oidn-$V.arm64.macos.tar.gz"
  echo "$SUM  $T/oidn.tgz" | shasum -a 256 -c - >/dev/null || { echo "The download does not match its checksum; stopped."; exit 1; }
  mkdir "$T/x"; tar -xzf "$T/oidn.tgz" -C "$T/x" --strip-components 1; rm -rf bin/oidn; mv "$T/x" bin/oidn; echo "$V" > bin/oidn/.version
fi
swiftc -O photo.swift -import-objc-header bridge.h -I bin/oidn/include -L bin/oidn/lib -lOpenImageDenoise -Xlinker -rpath -Xlinker @executable_path/oidn/lib -o bin/photo
echo "Photo quality is ready."
