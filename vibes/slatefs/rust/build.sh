#!/bin/sh
# Builds the wasm module and its JS bindings into ../pkg.
#   ./build.sh          release build
#   ./build.sh --dev    debug build (faster to compile, slow to run)
set -eu
cd "$(dirname "$0")"
[ -d vendor/slatedb ] || ./vendor.sh
PROFILE=release; FLAG=--release
if [ "${1:-}" = "--dev" ]; then PROFILE=debug; FLAG=; fi
cargo build -p slatefs-web --target wasm32-unknown-unknown $FLAG
wasm-bindgen --target web --out-dir ../pkg --out-name slatefs \
  target/wasm32-unknown-unknown/$PROFILE/slatefs_web.wasm
ls -la ../pkg/slatefs_bg.wasm
