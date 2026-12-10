# shellcheck shell=sh
# Morivyx の kernel を固定した版から取得し、aidlc 内蔵の Bun で1ファイルにまとめる共通処理。
# 呼び出し側で set -eu と $repo を設定してから読み込む。

. "$repo/scripts/morivyx-pin.env"

# 同梱する公開入口（@morivyx/kernel の exports のサブパス）と、まとめたファイルでの名前
MORIVYX_ENTRANCES='
. packageReader
./validator validator
./canonical canonical
./changeset changeset
./changeset-apply changesetApply
./proposal-review proposalReview
./approval approval
./approval-assessment approvalAssessment
./decision-creation decisionCreation
./decision-revision decisionRevision
./ledger-store ledgerStore
./package-writer packageWriter
./trace-query traceQuery
./semantic-diff semanticDiff
./yaml-writer yamlWriter
'

resolve_aidlc() {
  data_home=${XDG_DATA_HOME:-"$HOME/.local/share"}/aidlc
  if [ -z "${AIDLC_EXE:-}" ]; then
    [ -f "$data_home/active-executable" ] || { echo "aidlc が見つかりません。docs/development.md の手順で導入してください" >&2; exit 2; }
    AIDLC_EXE=$(cat "$data_home/active-executable")
  fi
}

bun_run() { BUN_BE_BUN=1 "$AIDLC_EXE" "$@"; }
# コードを実行するときは自動インストールを止める（ネットワークからの取得で通ってしまわないように）
bun_exec() { BUN_BE_BUN=1 "$AIDLC_EXE" --no-install "$@"; }

# fetch_morivyx <dir>: 固定したコミットを取得し、ロックファイルどおりに依存を入れる
fetch_morivyx() {
  git init -q "$1"
  git -C "$1" fetch -q --depth 1 "$MORIVYX_REPOSITORY" "$MORIVYX_COMMIT"
  git -C "$1" checkout -q FETCH_HEAD
  (cd "$1" && npm ci --prefix packages/kernel --ignore-scripts --no-audit --no-fund >/dev/null 2>&1)
}

# build_bundle <morivyx-dir> <outfile>: 公開入口だけを再公開する入口を作り、1ファイルにまとめる
build_bundle() {
  kernel="$1/packages/kernel"
  printf '%s\n' "$MORIVYX_ENTRANCES" | bun_exec -e '
    const fs = require("fs");
    const kernel = process.argv[1];
    const exportsMap = JSON.parse(fs.readFileSync(`${kernel}/package.json`, "utf8")).exports;
    const lines = fs.readFileSync(0, "utf8").split("\n").map((l) => l.trim()).filter(Boolean);
    const out = ["// 生成ファイル: scripts/lib/morivyx.sh の build_bundle が作る"];
    for (const line of lines) {
      const [subpath, name] = line.split(/\s+/);
      const target = exportsMap[subpath];
      if (typeof target !== "string") throw new Error(`公開入口にありません: ${subpath}`);
      out.push(`export * as ${name} from ${JSON.stringify(target)};`);
    }
    fs.writeFileSync(`${kernel}/koukemo-entry.mjs`, out.join("\n") + "\n");
  ' "$kernel"
  # yaml はまとめない。Morivyx の yaml-reader が実行時に createRequire で yaml の内部ファイルを
  # 解決するため、yaml はパッケージのまま同梱する（vendor_yaml）
  (cd "$kernel" && bun_run build koukemo-entry.mjs --target=bun --format=esm --external yaml --outfile "$2" >/dev/null)
}

# write_notices <morivyx-dir> <outdir>: まとめたファイルに含まれる権利表示を書き出す
write_notices() {
  cp "$1/LICENSE" "$2/LICENSE.morivyx"
  cp "$1/NOTICE" "$2/NOTICE.morivyx"
  cp "$1/packages/kernel/node_modules/yaml/LICENSE" "$2/LICENSE.yaml"
  awk '/^\/\/ UNICODE LICENSE V3$/ { on = 1 }
       !on { next }
       { last = ($0 ~ /^\/\/ authorization of the copyright holder\.$/); sub(/^\/\/ ?/, ""); print }
       last { exit }' \
    "$1/packages/kernel/src/unicode-nfc.js" > "$2/LICENSE.unicode"
  [ -s "$2/LICENSE.unicode" ] || { echo "Unicode の利用条件を抜き出せませんでした" >&2; exit 1; }
  # 台帳の初期化に使う Core Schema の定義（Morivyx の文書。Apache-2.0）
  cp "$1/docs/schema/morivyx.core@0.2.yaml" "$2/morivyx.core@0.2.yaml"
}

# vendor_yaml <morivyx-dir> <outdir>: ロックファイルどおりに入れた yaml を <outdir>/node_modules/yaml へ写す
vendor_yaml() {
  from="$1/packages/kernel/node_modules/yaml"
  mkdir -p "$2/node_modules/yaml"
  cp "$from/package.json" "$from/LICENSE" "$2/node_modules/yaml/"
  cp -R "$from/dist" "$2/node_modules/yaml/dist"
}

yaml_version() {
  bun_exec -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).version)' \
    "$1/packages/kernel/node_modules/yaml/package.json"
}
