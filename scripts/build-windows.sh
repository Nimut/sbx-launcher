#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
project_dir=$PWD
target=x86_64-pc-windows-msvc
release_build=false
if [[ ${1:-} == --release ]]; then
    release_build=true
    shift
fi
if (($#)); then
    printf 'Verwendung: %s [--release]\n' "$0" >&2
    exit 2
fi
if [[ -n ${CARGO_TARGET_DIR:-} && $CARGO_TARGET_DIR != /* ]]; then
    export CARGO_TARGET_DIR="$project_dir/$CARGO_TARGET_DIR"
fi

# Debian ships some LLVM tools under versioned paths.
if command -v clang >/dev/null 2>&1; then
    export PATH="$PATH:$(dirname -- "$(readlink -f "$(command -v clang)")")"
fi

for tool in node npm cargo rustup cargo-xwin clang-cl lld-link llvm-rc llvm-lib makensis flock; do
    if ! command -v "$tool" >/dev/null 2>&1; then
        printf 'Fehlendes Build-Werkzeug: %s\n' "$tool" >&2
        exit 1
    fi
done

state_dir="$project_dir/.sbx-build"
mkdir -p "$state_dir"
exec 9>"$state_dir/lock"
flock 9

counter_file="$state_dir/number"
next_number=0
export VITE_BUILD_NUMBER=''
if ! $release_build; then
    previous_number=0
    if [[ -f $counter_file ]]; then
        previous_number=$(<"$counter_file")
    fi
    if [[ ! $previous_number =~ ^(0|[1-9][0-9]{0,14})$ ]]; then
        printf 'Ungültige Buildnummer in %s\n' "$counter_file" >&2
        exit 1
    fi
    next_number=$((previous_number+1))
    export VITE_BUILD_NUMBER="$next_number"
fi

# npm needs symlinks, which some Windows mounts cannot create.
build_dir=$(mktemp -d)
keep_build=false
trap 'if ! $keep_build; then rm -rf -- "$build_dir"; fi' EXIT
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

# Persist the number after compilation, even if a running launcher blocks copying.
counter_update=$(mktemp "$state_dir/number.XXXXXX")
printf '%s\n' "$next_number" > "$counter_update"
mv -fT -- "$counter_update" "$counter_file"

# Keep both compiled artifacts available for retry if the mounted destination is locked.
artifacts="$build_dir/artifacts"
mkdir -p "$artifacts"
install -m 755 "$release_dir/sbx-launcher.exe" "$installer" "$artifacts/"
mkdir -p "$project_dir/bin"
for artifact in sbx-launcher.exe "${installer##*/}"; do
    staged=$(mktemp "$project_dir/bin/.sbx-update.XXXXXX")
    install -m 755 "$artifacts/$artifact" "$staged"
    if ! mv -fT -- "$staged" "$project_dir/bin/$artifact"; then
        unlink "$staged"
        keep_build=true
        printf 'Datei konnte nicht ersetzt werden: %s\nBuild-Dateien liegen zur Wiederholung des Kopiervorgangs unter %s\n' "$project_dir/bin/$artifact" "$artifacts" >&2
        exit 1
    fi
done
