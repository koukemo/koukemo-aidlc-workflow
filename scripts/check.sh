#!/bin/sh
# プラグイン koukemo を上流 aidlc の道具で検査する。
#   1. validate  2. test（使い捨てのプロジェクト）  3. build（claude）
#   4. build 出力の組み込みとスコープ所属の照合  5. doctor
# 使い方: scripts/check.sh
# 環境変数: AIDLC_EXE  aidlc の実行ファイル本体（既定: ~/.local/share/aidlc/active-executable の指す先）
set -eu

repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
plugin="$repo/plugins/koukemo"
expected="$plugin/tests/expected-koukemo-personal.txt"
data_home=${XDG_DATA_HOME:-"$HOME/.local/share"}/aidlc

if [ -z "${AIDLC_EXE:-}" ]; then
  [ -f "$data_home/active-executable" ] || { echo "aidlc が見つかりません。docs/development.md の手順で導入してください" >&2; exit 2; }
  AIDLC_EXE=$(cat "$data_home/active-executable")
fi
tools=$(dirname "$AIDLC_EXE")/runtime/claude/.claude/tools
[ -f "$tools/aidlc-plugin-test.ts" ] || { echo "上流の道具が見つかりません: $tools" >&2; exit 2; }
bun_run() { BUN_BE_BUN=1 "$AIDLC_EXE" "$@"; }

work=$(mktemp -d "${TMPDIR:-/tmp}/koukemo-check.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM
step() { printf '\n== %s\n' "$1"; }

new_project() {
  mkdir -p "$1"
  git -C "$1" init -q
  "$AIDLC_EXE" config --project-dir "$1" --harness claude --yes >/dev/null
}

step "aidlc の版"
"$AIDLC_EXE" version

step "1. validate"
bun_run "$tools/aidlc-plugin-validate.ts" "$plugin"

step "2. test（使い捨てのプロジェクトへの組み込み）"
new_project "$work/test-project"
out=$(bun_run "$tools/aidlc-plugin-test.ts" "$plugin" --install "$work/test-project" --harness claude)
printf '%s\n' "$out"
printf '%s\n' "$out" | grep -q '^Plugin test: CLEAN$' || { echo "NG: 組み込み試験が CLEAN ではありません" >&2; exit 1; }
printf '%s\n' "$out" | grep -q '^Drops: 0$' || { echo "NG: 落とされた追加があります" >&2; exit 1; }
printf '%s\n' "$out" | grep -q '^Idempotent second compose: true$' || { echo "NG: 2回目の組み込みで結果が変わりました" >&2; exit 1; }

step "3. build（claude）"
bun_run "$tools/aidlc-plugin-build.ts" "$plugin" claude "$work/build-claude"

step "4. build 出力の組み込みとスコープ所属の照合"
new_project "$work/compose-project"
(cd "$work/compose-project" &&
  CLAUDE_PROJECT_DIR="$work/compose-project" CLAUDE_PLUGIN_ROOT="$work/build-claude" \
  BUN_BE_BUN=1 "$AIDLC_EXE" "$work/build-claude/hooks/compose.ts" </dev/null >/dev/null)
grid="$work/compose-project/.claude/tools/data/scope-grid.json"
bun_run -e '
  const [grid, expected] = process.argv.slice(1);
  const stages = JSON.parse(require("fs").readFileSync(grid, "utf8"))["koukemo-personal"]?.stages;
  if (!stages) { console.error("NG: scope-grid に koukemo-personal がありません"); process.exit(1); }
  const actual = Object.keys(stages).filter((s) => stages[s] === "EXECUTE").sort();
  const want = require("fs").readFileSync(expected, "utf8").split("\n").filter(Boolean).sort();
  const missing = want.filter((s) => !actual.includes(s));
  const extra = actual.filter((s) => !want.includes(s));
  if (missing.length || extra.length) {
    console.error("NG: 所属が期待と違います", { missing, extra });
    process.exit(1);
  }
  console.log(`OK: koukemo-personal の EXECUTE は期待どおり ${actual.length} 件`);
' "$grid" "$expected"

step "5. doctor（組み込み後）"
doctor=$(cd "$work/compose-project" && "$AIDLC_EXE" doctor --offline 2>&1 || true)
printf '%s\n' "$doctor" | tail -3
printf '%s\n' "$doctor" | grep -q '^0 problems' || { echo "NG: doctor が問題を報告しました" >&2; printf '%s\n' "$doctor" >&2; exit 1; }

printf '\nすべての検査に合格しました\n'
