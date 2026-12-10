#!/bin/sh
# プラグイン koukemo を Claude Code・Codex 用に build し、Claude Code 用のローカルのマーケットプレイスを書く。
#   dist/claude/   Claude Code のプラグイン（.claude-plugin/plugin.json）
#   dist/codex/    Codex のプラグイン（.codex-plugin/plugin.json）
#   dist/.claude-plugin/marketplace.json  ローカルのマーケットプレイス「koukemo-local」
# 使い方: scripts/build-dist.sh [出力先（既定: dist）]
# 導入:   claude plugin marketplace add <出力先> && claude plugin install koukemo@koukemo-local
set -eu

repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
plugin="$repo/plugins/koukemo"
out=${1:-"$repo/dist"}
data_home=${XDG_DATA_HOME:-"$HOME/.local/share"}/aidlc
AIDLC_EXE=${AIDLC_EXE:-$(cat "$data_home/active-executable" 2>/dev/null || true)}
[ -n "$AIDLC_EXE" ] || { echo "aidlc が見つかりません。docs/development.md の手順で導入してください" >&2; exit 2; }
tools=$(dirname "$AIDLC_EXE")/runtime/claude/.claude/tools

rm -rf "$out/claude" "$out/codex" "$out/.claude-plugin"
mkdir -p "$out"
for harness in claude codex; do
  BUN_BE_BUN=1 "$AIDLC_EXE" "$tools/aidlc-plugin-build.ts" "$plugin" "$harness" "$out/$harness" >/dev/null
done
# セッション開始の組み込みが上流のフックと競合して失敗するので、再試行させる（#62）
BUN_BE_BUN=1 "$AIDLC_EXE" "$repo/scripts/lib/patch-hooks.ts" "$out/claude"

mkdir -p "$out/.claude-plugin"
BUN_BE_BUN=1 "$AIDLC_EXE" --no-install -e '
  const fs = require("fs");
  const [manifestPath, out] = process.argv.slice(1);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const marketplace = {
    name: "koukemo-local",
    owner: { name: manifest.author.name },
    metadata: { description: "Local build of the koukemo AI-DLC plugin. Unofficial; not affiliated with AWS." },
    plugins: [{ name: manifest.name, source: "./claude", version: manifest.version, description: manifest.description }],
  };
  fs.writeFileSync(`${out}/.claude-plugin/marketplace.json`, JSON.stringify(marketplace, null, 2) + "\n");
' "$plugin/.aidlc-plugin/plugin.json" "$out"

echo "build しました: $out"
echo "Claude Code への導入: claude plugin marketplace add $out && claude plugin install koukemo@koukemo-local"
