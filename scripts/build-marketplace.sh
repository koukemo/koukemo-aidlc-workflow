#!/bin/sh
# 配布用の Claude Code プラグインを marketplace/koukemo に build する（ADR-0007）。
# 直下の .claude-plugin/marketplace.json がこれを参照するので、
#   claude plugin marketplace add koukemo/koukemo-aidlc-workflow
#   claude plugin install koukemo@koukemo-aidlc-workflow
# で導入できる。上流の build は決定的なので、--check は作り直して含めたものと一致するかを確かめる。
# 使い方: scripts/build-marketplace.sh [--check]
set -eu

repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
plugin="$repo/plugins/koukemo"
out="$repo/marketplace/koukemo"
data_home=${XDG_DATA_HOME:-"$HOME/.local/share"}/aidlc
AIDLC_EXE=${AIDLC_EXE:-$(cat "$data_home/active-executable" 2>/dev/null || true)}
[ -n "$AIDLC_EXE" ] || { echo "aidlc が見つかりません。docs/development.md の手順で導入してください" >&2; exit 2; }
tools=$(dirname "$AIDLC_EXE")/runtime/claude/.claude/tools
# 上流の build は決まったフォルダしか写さないので、導入される先にもライセンスと権利表示を置く。
# hooks.json には再試行を足す（scripts/lib/patch-hooks.ts）
build() {
  BUN_BE_BUN=1 "$AIDLC_EXE" "$tools/aidlc-plugin-build.ts" "$plugin" claude "$1" >/dev/null
  # セッション開始の組み込みが上流のフックと競合して失敗するので、再試行させる（#62）
  BUN_BE_BUN=1 "$AIDLC_EXE" "$repo/scripts/lib/patch-hooks.ts" "$1"
  cp "$repo/LICENSE" "$repo/NOTICE" "$repo/THIRD_PARTY_NOTICES.md" "$1/"
}

if [ "${1:-}" = "--check" ]; then
  work=$(mktemp -d "${TMPDIR:-/tmp}/koukemo-marketplace.XXXXXX")
  trap 'rm -rf "$work"' EXIT INT TERM
  build "$work/koukemo"
  if ! diff -r "$work/koukemo" "$out" >/dev/null 2>&1; then
    echo "NG: marketplace/koukemo が plugins/koukemo の build と違います。scripts/build-marketplace.sh で作り直してください" >&2
    diff -rq "$work/koukemo" "$out" >&2 || true
    exit 1
  fi
  # 作業ツリーにあっても Git が無視していれば配布されない（.gitignore の例外漏れ）。追跡しているものだけで比べる
  (cd "$work/koukemo" && find . -type f | sed 's#^\./##' | sort) > "$work/built.txt"
  git -C "$repo" ls-files marketplace/koukemo | sed 's#^marketplace/koukemo/##' | sort > "$work/tracked.txt"
  if ! diff "$work/built.txt" "$work/tracked.txt" >/dev/null; then
    echo "NG: marketplace/koukemo に Git で追跡していないファイルがあります（.gitignore を確かめてください）" >&2
    diff "$work/built.txt" "$work/tracked.txt" | head -20 >&2 || true
    exit 1
  fi
  # 直下のマーケットプレイスの版とプラグインの版が一致する
  version=$(sed -n 's/^  "version": "\([^"]*\)".*/\1/p' "$plugin/.aidlc-plugin/plugin.json")
  grep -q "\"version\": \"$version\"" "$repo/.claude-plugin/marketplace.json" || { echo "NG: .claude-plugin/marketplace.json の版が $version ではありません" >&2; exit 1; }
  echo "OK: marketplace/koukemo は plugins/koukemo の build と一致します（版 $version）"
  exit 0
fi

rm -rf "$out"
mkdir -p "$(dirname "$out")"
build "$out"
echo "build しました: $out"
