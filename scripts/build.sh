#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
project_dir=$PWD
release_build=false
if [[ ${1:-} == --release ]]; then
    release_build=true
    shift
fi
if (($# == 0)) || [[ $1 == --help ]]; then
    printf 'Verwendung: %s [--release] <windows|linux|macos> [weiteres Ziel …]\n' "$0"
    (($# > 0)) && exit 0
    exit 2
fi

host=$(uname -s)
for platform in "$@"; do
    case "$host:$platform" in
        Linux:windows|Linux:linux|Darwin:macos) ;;
        *)
            printf 'Ziel %s wird auf %s von diesem Skript nicht unterstützt.\n' "$platform" "$host" >&2
            exit 2
            ;;
    esac
done

# Build on a filesystem that supports npm bin symlinks, even for mounted projects.
build_dir=''
trap 'if [[ -n $build_dir ]]; then rm -rf -- "$build_dir"; fi' EXIT
if [[ -n ${CARGO_TARGET_DIR:-} && $CARGO_TARGET_DIR != /* ]]; then
    export CARGO_TARGET_DIR="$project_dir/$CARGO_TARGET_DIR"
fi

for platform in "$@"; do
    if [[ $platform == windows ]]; then
        if $release_build; then
            bash scripts/build-windows.sh --release
        else
            bash scripts/build-windows.sh
        fi
        continue
    fi

    if [[ -z $build_dir ]]; then
        build_dir=$(mktemp -d)
        cp -R Cargo.toml Cargo.lock package.json package-lock.json tsconfig.json vite.config.ts src "$build_dir/"
    fi

    (
        source "$project_dir/scripts/build-number.sh"
        trap finish_build_number EXIT
        trap 'exit 130' INT
        trap 'exit 143' TERM
        if [[ ${GITHUB_ACTIONS:-} != true ]]; then
            start_build_number
        elif $release_build; then
            export VITE_BUILD_NUMBER=''
        fi

        cd -- "$build_dir"
        export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-"$build_dir/target"}"
        npm ci --no-audit --no-fund
        npm test
        npm run build
        cargo test --locked --workspace

        if [[ $platform == macos ]]; then
            rustup target add aarch64-apple-darwin x86_64-apple-darwin
            target=universal-apple-darwin
        else
            target=$(rustc -vV | sed -n 's/^host: //p')
            # linuxdeploy is itself an AppImage and can extract on hosts without FUSE.
            export APPIMAGE_EXTRACT_AND_RUN="${APPIMAGE_EXTRACT_AND_RUN:-1}"
        fi
        npm run tauri build -- --ci --target "$target" -- --locked

        bundle="$CARGO_TARGET_DIR/$target/release/bundle"
        version=$(node -p "require('./src/backend/tauri.conf.json').version")
        shopt -s nullglob
        single_package() {
            local kind=$1
            shift
            if (($# != 1)) || [[ ! -s $1 ]]; then
                printf 'Genau ein %s-Paket für %s erwartet in %s.\n' "$kind" "$platform" "$bundle" >&2
                return 1
            fi
            printf '%s\n' "$1"
        }

        if [[ $platform == macos ]]; then
            dmg=$(single_package DMG "$bundle"/dmg/*_"$version"_*.dmg)
            product=$(node -p "require('./src/backend/tauri.conf.json').productName")
            archive="$build_dir/${product}_${version}_universal.app.tar.gz"
            tar -czf "$archive" -C "$bundle/macos" "$product.app"
            packages=("$dmg" "$archive")
        else
            deb=$(single_package DEB "$bundle"/deb/*_"$version"_*.deb)
            appimage=$(single_package AppImage "$bundle"/appimage/*_"$version"_*.AppImage)
            packages=("$deb" "$appimage")
        fi
        save_build_number
        mkdir -p "$project_dir/bin"
        cp -p "${packages[@]}" "$project_dir/bin/"
    )
done
