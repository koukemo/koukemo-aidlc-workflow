#!/bin/sh
# 同梱した Morivyx kernel（plugins/koukemo/tools/koukemo-vendor）を確かめる（ADR-0004）。
#   1. 固定した版の Morivyx を取得する（ロックファイルどおりに依存を入れる）
#   2. Node.js で判断のサンプルを作り、kernel の読取と検証の結果を基準とする
#   3. 固定した版から作り直したファイルが、同梱したファイルと一致するかを確かめる
#   4. node_modules のない場所から、同梱したファイルを Bun で読み、基準と一致するかを確かめる
# 必要なもの: git, Node.js 26.13.0 以上, npm, aidlc（docs/development.md）
set -eu
repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
. "$repo/scripts/lib/morivyx.sh"
resolve_aidlc
vendor="$repo/plugins/koukemo/tools/koukemo-vendor"

work=$(mktemp -d "${TMPDIR:-/tmp}/koukemo-morivyx.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM
step() { printf '\n== %s\n' "$1"; }

step "版"
printf 'node %s / bun %s（Node.js 互換 %s）\n' "$(node --version)" \
  "$(bun_run -e 'process.stdout.write(process.versions.bun)')" \
  "$(bun_run -e 'process.stdout.write(process.versions.node)')"

step "1. Morivyx $MORIVYX_COMMIT の取得"
fetch_morivyx "$work/morivyx"
printf 'yaml %s\n' "$(yaml_version "$work/morivyx")"

step "2. Node.js での基準"
(cd "$work/morivyx" &&
  node examples/getting-started/prepare.mjs "$work/data" >/dev/null &&
  node packages/kernel/src/cli.js create-decision "$work/data/base" "$work/data/decision.yaml" "$work/data/after" >/dev/null)
cat > "$work/read.mjs" <<'JS'
const [kind, location, directory] = process.argv.slice(2);
let readGraphPackage, validatePackage;
if (kind === "source") {
  ({ readGraphPackage } = await import(`${location}/src/package-reader.js`));
  ({ validatePackage } = await import(`${location}/src/validator.js`));
} else {
  const kernel = await import(location);
  ({ readGraphPackage } = kernel.packageReader);
  ({ validatePackage } = kernel.validator);
}
const validation = await validatePackage(directory);
const contents = await readGraphPackage(directory);
console.log(JSON.stringify({
  valid: validation.valid,
  graphRevision: contents.revision.id,
  rootDigest: contents.calculatedRootDigest,
  schemaLockDigest: contents.calculatedSchemaLockDigest,
  elements: contents.elements.map(({ id, type, lifecycle, attributes }) => ({ id, type, lifecycle, attributes })),
}));
JS
node "$work/read.mjs" source "$work/morivyx/packages/kernel" "$work/data/after" > "$work/node.json"
head -c 160 "$work/node.json"; echo

step "3. 作り直したファイルと同梱したファイルの照合"
build_bundle "$work/morivyx" "$work/rebuilt.js"
rebuilt=$(sha256sum "$work/rebuilt.js" | cut -d' ' -f1)
vendored=$(sha256sum "$vendor/morivyx-kernel.js" | cut -d' ' -f1)
recorded=$(bun_run -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).bundleSha256)' "$vendor/vendor.json")
printf '作り直し %s\n同梱     %s\n記録     %s\n' "$rebuilt" "$vendored" "$recorded"
[ "$rebuilt" = "$vendored" ] && [ "$vendored" = "$recorded" ] ||
  { echo "NG: 一致しません。scripts/vendor-morivyx.sh で作り直してください" >&2; exit 1; }

step "4. node_modules のない場所から Bun で読取"
mkdir "$work/isolated"
cp "$vendor/morivyx-kernel.js" "$work/isolated/morivyx-kernel.js"
cp "$work/read.mjs" "$work/isolated/read.mjs"
(cd "$work/isolated" && bun_run read.mjs bundle "$work/isolated/morivyx-kernel.js" "$work/data/after") > "$work/bun.json"
if cmp -s "$work/node.json" "$work/bun.json"; then
  echo "OK: Node.js（kernel のソース）と Bun（同梱したファイル）の結果が一致"
else
  echo "NG: 結果が一致しません" >&2
  diff "$work/node.json" "$work/bun.json" >&2 || true
  exit 1
fi

printf '\nすべての確認に合格しました\n'
