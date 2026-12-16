#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
if (($# != 1)) || [[ $1 == --help ]]; then
    printf 'Verwendung: %s <patch|minor|major|MAJOR.MINOR.PATCH>\n' "$0"
    [[ ${1:-} == --help ]] && exit 0
    exit 2
fi

require_clean_tree() {
    local status
    status=$(git status --porcelain --untracked-files=normal)
    if [[ -n $status ]]; then
        printf 'Bitte zuerst alle lokalen Änderungen committen oder stashen.\n%s\n' "$status" >&2
        exit 1
    fi
}

require_clean_tree
head=$(git rev-parse HEAD)
files=(package.json package-lock.json src/backend/tauri.conf.json src/backend/Cargo.toml Cargo.lock)
git ls-files --error-unmatch -- "${files[@]}" >/dev/null
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT

# Prepare copies first so validation and test failures leave the checkout untouched.
version=$(node --input-type=module - "$1" "$tmp" "${files[@]}" <<'NODE'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [request, tmp, ...files] = process.argv.slice(2);
const read = file => readFileSync(file, 'utf8');
const current = JSON.parse(read('package.json')).version;
function fail(message) {
    console.error(message);
    process.exit(1);
}
function parse(version) {
    if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
        fail(`Ungültige Version: ${version}`);
    }
    return version.split('.').map(BigInt);
}
const previous = parse(current);
const level = ['major', 'minor', 'patch'].indexOf(request);
const next = level < 0 ? parse(request) :
    previous.map((n, i) => i < level ? n : i === level ? n + 1n : 0n);
const changed = next.findIndex((n, i) => n !== previous[i]);
if (changed < 0 || next[changed] < previous[changed]) fail(`Version muss größer als ${current} sein.`);
const version = next.join('.');

for (const file of files) {
    const source = read(file);
    // Match only the launcher entries, preserving formatting and dependency versions.
    const pattern = file.endsWith('.json')
        ? /("version"\s*:\s*")([^"]+)"/
        : /(\bname\s*=\s*"sbx-launcher"\s+version\s*=\s*")([^"]+)"/;
    function update(text) {
        const match = pattern.exec(text);
        if (match?.[2] !== current) fail(`${file}: Projektversion ${current} erwartet.`);
        return text.replace(pattern, (_, prefix) => `${prefix}${version}"`);
    }
    let result = update(source);
    if (file === 'package-lock.json') {
        result = result.replace(/("packages"\s*:\s*\{\s*""\s*:\s*\{)([^}]+)/,
            (_, prefix, root) => prefix + update(root));
        if (JSON.parse(result).packages[''].version !== version) fail('Ungültiges npm-Lockfile.');
    }
    if (file.endsWith('.json') && JSON.parse(result).version !== version) {
        fail(`${file}: Projektversion konnte nicht aktualisiert werden.`);
    }
    const dest = join(tmp, file);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, result);
}
console.log(version);
NODE
)

if git rev-parse --verify --quiet "refs/tags/v$version" >/dev/null; then
    printf 'Tag v%s existiert bereits.\n' "$version" >&2
    exit 1
fi

npm run test:all
cargo test --locked --workspace
require_clean_tree
if [[ $(git rev-parse HEAD) != "$head" ]]; then
    printf 'HEAD hat sich während der Tests geändert. Bitte erneut starten.\n' >&2
    exit 1
fi
for file in "${files[@]}"; do
    cp -- "$tmp/$file" "$file"
done
git add -- "${files[@]}"
printf '[RELEASE] Release SBX Launcher v%s\n' "$version"
