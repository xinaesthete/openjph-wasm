#!/bin/bash
# Build the OpenJPH WASM module (non-SIMD + SIMD) via the emscripten Docker image.
# Outputs ES6 module + wasm into dist/wasm/.
set -euo pipefail

cd "$(dirname "$0")"

if [ ! -f third_party/OpenJPH/CMakeLists.txt ]; then
  echo "third_party/OpenJPH is missing. Run: git submodule update --init --recursive" >&2
  exit 1
fi

# Pinned for reproducible builds: the same commit must always produce the same
# wasm. Bump deliberately (and note it in CHANGELOG.md); override for testing
# with EMSDK_IMAGE=emscripten/emsdk:<version> ./build.sh
EMSDK_IMAGE="${EMSDK_IMAGE:-emscripten/emsdk:7.0.4@sha256:b464d7ebaa6bd9998343abb6d79151d7c4ad3ed652113dccb3d4bd33fe2b8f8d}"
echo "Using $EMSDK_IMAGE"

mkdir -p dist/wasm

docker run --rm -e HOME=/tmp -v "$PWD":/work -w /work "$EMSDK_IMAGE" bash -lc '
  set -e
  # Baseline (no SIMD) build — broadest compatibility. The .mjs references
  # libopenjph.wasm by name, so keep the original filenames.
  emcmake cmake -S . -B build -DCMAKE_BUILD_TYPE=Release -DOJPH_DISABLE_SIMD=ON
  emmake make -C build -j"$(nproc)"
  cp build/libopenjph.mjs  dist/wasm/libopenjph.mjs
  cp build/libopenjph.wasm dist/wasm/libopenjph.wasm

  # SIMD build — faster where supported.
  emcmake cmake -S . -B build-simd -DCMAKE_BUILD_TYPE=Release -DOJPH_DISABLE_SIMD=OFF
  emmake make -C build-simd -j"$(nproc)"
  cp build-simd/libopenjph.wasm dist/wasm/libopenjph_simd.wasm
  sed "s/libopenjph.wasm/libopenjph_simd.wasm/g" build-simd/libopenjph.mjs > dist/wasm/libopenjph_simd.mjs
'

echo "WASM artifacts:"
ls -la dist/wasm
