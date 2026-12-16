#!/usr/bin/env bash
set -euo pipefail

# Exercise real Git operations in a disposable repository, without running app builds.
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/project/scripts" "$tmp/project/src/backend"
cp prepare-release.sh "$tmp/project/scripts/"
printf '#!/bin/sh\nexit "${TEST_STATUS:-0}"\n' > "$tmp/bin/npm"
cp "$tmp/bin/npm" "$tmp/bin/cargo"
chmod +x "$tmp/bin/npm" "$tmp/bin/cargo"
export PATH="$tmp/bin:$PATH"

cd "$tmp/project"
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
git init -q
git config user.name "Release Test"
git config user.email "release@example.invalid"
printf '{"version":"1.2.3"}\n' > package.json
cp package.json src/backend/tauri.conf.json
cat > package-lock.json <<'JSON'
{"version":"1.2.3","packages":{"":{"version":"1.2.3"},"node_modules/other":{"version":"1.2.3"}}}
JSON
printf '[package]\nname = "sbx-launcher"\nversion = "1.2.3"\n' > src/backend/Cargo.toml
cat > Cargo.lock <<'TOML'
[[package]]
name = "other"
version = "1.2.3"

[[package]]
name = "sbx-launcher"
version = "1.2.3"
TOML
git add .
git commit -qm base
head=$(git rev-parse HEAD)

for example in patch:1.2.4 minor:1.3.0 major:2.0.0 1.10.0:1.10.0; do
    version=${example#*:}
    message="[RELEASE] Release SBX Launcher v$version"
    output=$(bash scripts/prepare-release.sh "${example%:*}")
    [[ $output == "$message" && -z $(git stash list) ]]
    [[ $(git rev-parse HEAD) == "$head" && -z $(git tag) ]]
    git diff --exit-code
    [[ $(git diff --cached --name-only | wc -l) -eq 5 ]]
    [[ $(grep -Foh "\"$version\"" package*.json src/backend/* Cargo.lock | wc -l) -eq 6 ]]
    grep -q '"node_modules/other":{"version":"1.2.3"}' package-lock.json
    grep -A1 'name = "other"' Cargo.lock | grep -q 'version = "1.2.3"'
    git restore --source=HEAD --staged --worktree .
done

reject() {
    if bash scripts/prepare-release.sh "$@" 2>/dev/null; then
        printf 'Unexpected success: %s\n' "$*" >&2
        exit 1
    fi
    [[ -z $(git stash list) ]]
}
reject 1.02.4
reject 1.2.3
reject 1.2.2
TEST_STATUS=1 reject patch
git tag v1.2.4
reject patch
[[ -z $(git status --porcelain) ]]
echo extra > other
git add other
reject minor
[[ $(git diff --cached --name-only) == other ]]
git diff --exit-code

printf '{"version":"1.0.0"}\n' > src/backend/tauri.conf.json
git commit -qam 'Inconsistent versions'
reject major
[[ -z $(git status --porcelain) ]]
