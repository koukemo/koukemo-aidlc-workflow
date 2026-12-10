#!/bin/sh
# Morivyx の Node.js 中核（@morivyx/kernel）を、aidlc 内蔵の Bun から使えるかを確かめる（ADR-0004）。
#   1. 固定した版の Morivyx を取得し、配布アーカイブを作る
#   2. Node.js で判断のサンプルを作り、読取と検証の結果を基準として得る
#   3. aidlc 内蔵の Bun で 1 ファイルにまとめ、同じ入力から同じファイルになるかを確かめる
#   4. node_modules のない場所から、まとめたファイルを Bun で読み、基準と一致するかを確かめる
# 必要なもの: git, Node.js 26.13.0 以上, npm, aidlc（docs/development.md）
set -eu

repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
. "$repo/scripts/morivyx-pin.env"
data_home=${XDG_DATA_HOME:-"$HOME/.local/share"}/aidlc
if [ -z "${AIDLC_EXE:-}" ]; then
  [ -f "$data_home/active-executable" ] || { echo "aidlc が見つかりません" >&2; exit 2; }
  AIDLC_EXE=$(cat "$data_home/active-executable")
fi
bun_run() { BUN_BE_BUN=1 "$AIDLC_EXE" "$@"; }

work=$(mktemp -d "${TMPDIR:-/tmp}/koukemo-morivyx.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM
step() { printf '\n== %s\n' "$1"; }

step "版"
printf 'node %s / bun %s（Node.js 互換 %s）\n' "$(node --version)" \
  "$(bun_run -e 'process.stdout.write(process.versions.bun)')" \
  "$(bun_run -e 'process.stdout.write(process.versions.node)')"

step "1. Morivyx $MORIVYX_COMMIT の取得と配布アーカイブ"
git init -q "$work/morivyx"
git -C "$work/morivyx" fetch -q --depth 1 "$MORIVYX_REPOSITORY" "$MORIVYX_COMMIT"
git -C "$work/morivyx" checkout -q FETCH_HEAD
(cd "$work/morivyx" &&
  npm ci --prefix packages/kernel --ignore-scripts --no-audit --no-fund >/dev/null &&
  mkdir "$work/dist" &&
  npm pack ./packages/kernel --ignore-scripts --pack-destination "$work/dist" >/dev/null 2>&1)
archive=$(ls "$work"/dist/*.tgz)
sha256sum "$archive" | sed "s|$work/dist/||"

step "2. Node.js での基準"
(cd "$work/morivyx" &&
  node examples/getting-started/prepare.mjs "$work/data" >/dev/null &&
  node packages/kernel/src/cli.js create-decision "$work/data/base" "$work/data/decision.yaml" "$work/data/after" >/dev/null)
mkdir "$work/app"
printf '{ "name": "koukemo-morivyx-check", "private": true, "type": "module" }\n' > "$work/app/package.json"
(cd "$work/app" && npm install "$archive" --ignore-scripts --no-audit --no-fund >/dev/null)
cat > "$work/app/entry.mjs" <<'JS'
export { readGraphPackage } from "@morivyx/kernel";
export { validatePackage } from "@morivyx/kernel/validator";
export * as changeset from "@morivyx/kernel/changeset";
export * as changesetApply from "@morivyx/kernel/changeset-apply";
export * as proposalReview from "@morivyx/kernel/proposal-review";
export * as approval from "@morivyx/kernel/approval";
export * as decisionCreation from "@morivyx/kernel/decision-creation";
export * as traceQuery from "@morivyx/kernel/trace-query";
JS
read_script='
const [moduleUrl, directory] = process.argv.slice(2);
const { readGraphPackage, validatePackage } = await import(moduleUrl);
const validation = await validatePackage(directory);
const contents = await readGraphPackage(directory);
console.log(JSON.stringify({
  valid: validation.valid,
  graphRevision: contents.revision.id,
  rootDigest: contents.calculatedRootDigest,
  schemaLockDigest: contents.calculatedSchemaLockDigest,
  elements: contents.elements.map(({ id, type, lifecycle, attributes }) => ({ id, type, lifecycle, attributes })),
}));
'
printf '%s' "$read_script" > "$work/app/read.mjs"
(cd "$work/app" && node read.mjs "$work/app/entry.mjs" "$work/data/after") > "$work/node.json"
head -c 200 "$work/node.json"; echo

step "3. Bun でのまとめと再現性"
(cd "$work/app" &&
  bun_run build entry.mjs --target=bun --format=esm --outfile "$work/bundle/a.js" >/dev/null &&
  bun_run build entry.mjs --target=bun --format=esm --outfile "$work/bundle/b.js" >/dev/null)
a=$(sha256sum "$work/bundle/a.js" | cut -d' ' -f1)
b=$(sha256sum "$work/bundle/b.js" | cut -d' ' -f1)
printf 'bundle sha256: %s\n' "$a"
[ "$a" = "$b" ] || { echo "NG: 同じ入力から異なるファイルができました" >&2; exit 1; }

step "4. node_modules のない場所から Bun で読取"
mkdir "$work/isolated"
cp "$work/bundle/a.js" "$work/isolated/morivyx-kernel.js"
printf '%s' "$read_script" > "$work/isolated/read.mjs"
(cd "$work/isolated" && bun_run read.mjs "$work/isolated/morivyx-kernel.js" "$work/data/after") > "$work/bun.json"
if cmp -s "$work/node.json" "$work/bun.json"; then
  echo "OK: Node.js（導入した kernel）と Bun（まとめたファイル）の結果が一致"
else
  echo "NG: 結果が一致しません" >&2
  diff "$work/node.json" "$work/bun.json" >&2 || true
  exit 1
fi

printf '\nすべての確認に合格しました\n'
