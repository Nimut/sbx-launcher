#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
project_dir=$PWD
target=x86_64-pc-windows-msvc
if [[ -n ${CARGO_TARGET_DIR:-} && $CARGO_TARGET_DIR != /* ]]; then
    export CARGO_TARGET_DIR="$project_dir/$CARGO_TARGET_DIR"
fi

# Debian ships some LLVM tools under versioned paths.
if command -v clang >/dev/null 2>&1; then
    export PATH="$PATH:$(dirname -- "$(readlink -f "$(command -v clang)")")"
fi

for tool in node npm cargo rustup cargo-xwin clang-cl lld-link llvm-rc llvm-lib makensis; do
    if ! command -v "$tool" >/dev/null 2>&1; then
        printf 'Fehlendes Build-Werkzeug: %s\n' "$tool" >&2
        exit 1
    fi
done

# npm needs symlinks, which some Windows mounts cannot create.
build_dir=$(mktemp -d)
trap 'rm -rf -- "$build_dir"' EXIT
cp -R Cargo.toml Cargo.lock package.json package-lock.json tsconfig.json vite.config.ts src "$build_dir/"
cd -- "$build_dir"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-"$build_dir/target"}"

rustup target add "$target"
npm ci --no-audit --no-fund
npm test
npm run build
cargo test --locked --workspace

XWIN_ARCH=x86_64 npm run tauri build -- --ci --runner cargo-xwin --target "$target" --bundles nsis -- --locked

release_dir="$CARGO_TARGET_DIR/$target/release"
product=$(node -p "require('./src/backend/tauri.conf.json').productName")
version=$(node -p "require('./src/backend/tauri.conf.json').version")
installer="$release_dir/bundle/nsis/${product}_${version}_x64-setup.exe"
test -s "$release_dir/sbx-launcher.exe"
test -s "$installer"
mkdir -p "$project_dir/bin"
install -m 755 "$release_dir/sbx-launcher.exe" "$installer" "$project_dir/bin/"
