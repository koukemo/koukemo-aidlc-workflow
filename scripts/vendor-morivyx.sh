#!/bin/sh
# 固定した版の Morivyx kernel を1ファイルにまとめ、権利表示と由来の記録とともに
# plugins/koukemo/tools/koukemo-vendor/ へ書き出す（ADR-0004）。
# 版を変えるときは scripts/morivyx-pin.env を更新してから実行する。
# 必要なもの: git, Node.js 26.13.0 以上, npm, aidlc
set -eu
repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
. "$repo/scripts/lib/morivyx.sh"
resolve_aidlc

out="$repo/plugins/koukemo/tools/koukemo-vendor"
work=$(mktemp -d "${TMPDIR:-/tmp}/koukemo-vendor.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM

fetch_morivyx "$work/morivyx"
build_bundle "$work/morivyx" "$work/morivyx-kernel.js"

rm -rf "$out"
mkdir -p "$out"
cp "$work/morivyx-kernel.js" "$out/morivyx-kernel.js"
write_notices "$work/morivyx" "$out"
vendor_yaml "$work/morivyx" "$out"
sha=$(sha256sum "$out/morivyx-kernel.js" | cut -d' ' -f1)
entrances=$(printf '%s\n' "$MORIVYX_ENTRANCES" | awk 'NF { printf "%s\"%s\"", (n++ ? ", " : ""), $1 }')
cat > "$out/vendor.json" <<JSON
{
  "morivyxRepository": "$MORIVYX_REPOSITORY",
  "morivyxCommit": "$MORIVYX_COMMIT",
  "yamlVersion": "$(yaml_version "$work/morivyx")",
  "builtWith": "aidlc $("$AIDLC_EXE" version | awk '{print $2}') (bun $(bun_exec -e 'process.stdout.write(process.versions.bun)'))",
  "entrances": [$entrances],
  "bundleSha256": "$sha",
  "external": { "yaml": "node_modules/yaml" },
  "coreSchema": "morivyx.core@0.2.yaml",
  "coreSchemaSha256": "$(sha256sum "$out/morivyx.core@0.2.yaml" | cut -d' ' -f1)"
}
JSON
echo "書き出しました: $out"
cat "$out/vendor.json"
