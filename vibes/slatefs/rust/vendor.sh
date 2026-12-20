#!/bin/sh
# Recreates vendor/: the SlateDB crates from crates.io with patches/wasm32.patch
# applied, so they build for wasm32-unknown-unknown (and still build natively).
#
# The patch is small. It
#   - drops tokio's "signal" feature (it pulls in mio, which has no wasm port);
#   - gives DefaultSystemClock a wasm32 variant with a pluggable sleep, and sends
#     one stray tokio::time::sleep through the clock;
#   - uses web-time's Instant in the instrumented object store;
#   - stubs the local-file helpers that have no meaning in a browser;
#   - drops tokio's "test-util" feature from fail-parallel, whose paused clock
#     reads std::time::Instant when a runtime is built.
set -eu
cd "$(dirname "$0")"
SLATEDB=0.18.1
FAIL_PARALLEL=0.6.0
rm -rf vendor
mkdir -p vendor
fetch() { # name version
  curl -fsSL "https://static.crates.io/crates/$1/$1-$2.crate" | tar -xz -C vendor
  mv "vendor/$1-$2" "vendor/$1"
}
for crate in slatedb slatedb-common; do fetch "$crate" "$SLATEDB"; done
fetch fail-parallel "$FAIL_PARALLEL"
patch -s -p0 -d vendor < patches/wasm32.patch
echo "vendor/ is ready: slatedb $SLATEDB, fail-parallel $FAIL_PARALLEL, patched for wasm32"
