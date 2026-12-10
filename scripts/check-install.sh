#!/bin/sh
# 利用者と同じ経路での導入を確かめる（手元用。claude CLI が要るので CI では動かさない）。
#   1. scripts/build-dist.sh で build し、ローカルのマーケットプレイスを書いて claude plugin validate で確かめる
#   2. 使い捨ての CLAUDE_CONFIG_DIR で claude plugin marketplace add / install
#   3. 新しいプロジェクトで aidlc engine plugin sync（Claude Code の導入一覧だけを根拠にする）
#   4. 組み込み後の state-init の追記と aidlc koukemo-ledger ensure
#   5. リポジトリ直下のマーケットプレイス（marketplace/koukemo、ADR-0007）からも、別の使い捨ての設定で 2〜4 を行う
# 手元の ~/.claude は変えない。
set -eu

repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
data_home=${XDG_DATA_HOME:-"$HOME/.local/share"}/aidlc
AIDLC_EXE=${AIDLC_EXE:-$(cat "$data_home/active-executable" 2>/dev/null || true)}
[ -n "$AIDLC_EXE" ] || { echo "aidlc が見つかりません" >&2; exit 2; }
command -v claude >/dev/null || { echo "claude CLI が見つかりません" >&2; exit 2; }

work=$(mktemp -d "${TMPDIR:-/tmp}/koukemo-install.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM
CLAUDE_CONFIG_DIR="$work/claude-config"
export CLAUDE_CONFIG_DIR
mkdir -p "$CLAUDE_CONFIG_DIR"

AIDLC_EXE="$AIDLC_EXE" "$repo/scripts/build-dist.sh" "$work/dist" >/dev/null
claude plugin validate "$work/dist" >/dev/null || { echo "NG: マーケットプレイスが検証に通りません" >&2; exit 1; }
claude plugin validate "$work/dist/claude" >/dev/null || { echo "NG: プラグインが検証に通りません" >&2; exit 1; }
echo "OK: マーケットプレイスとプラグインが claude plugin validate に通ります"
claude plugin marketplace add "$work/dist" >/dev/null
claude plugin install koukemo@koukemo-local >/dev/null
echo "OK: 使い捨ての設定に koukemo@koukemo-local を導入しました"

project="$work/project"
mkdir -p "$project"
git -C "$project" init -q
"$AIDLC_EXE" config --project-dir "$project" --harness claude --yes >/dev/null
(cd "$project" && env -u CLAUDE_PLUGIN_ROOT AIDLC_HARNESS_DIR=.claude AIDLC_HARNESS_NAME=claude "$AIDLC_EXE" engine plugin sync >/dev/null)
(cd "$project" && "$AIDLC_EXE" engine plugin list) | grep -q '^koukemo .* current$' || { echo "NG: plugin sync が koukemo を組み込みません" >&2; exit 1; }
grep -q 'aidlc koukemo-ledger ensure' "$project/.claude/aidlc-common/stages/initialization/state-init.md" || { echo "NG: state-init に追記がありません" >&2; exit 1; }
echo "OK: Claude Code の導入一覧から plugin sync で組み込めます"
(cd "$project" && "$AIDLC_EXE" koukemo-ledger ensure) | grep -q '"valid": true' || { echo "NG: 導入した道具で台帳を作れません" >&2; exit 1; }
echo "OK: 導入したプラグインのコマンドで台帳を作成・検証できます"

# リポジトリ直下のマーケットプレイスから導入する（公開後の利用者と同じ経路。ここでは手元のフォルダを登録する）
CLAUDE_CONFIG_DIR="$work/claude-config-repo"
export CLAUDE_CONFIG_DIR
mkdir -p "$CLAUDE_CONFIG_DIR"
claude plugin validate "$repo" >/dev/null || { echo "NG: リポジトリのマーケットプレイスが検証に通りません" >&2; exit 1; }
claude plugin marketplace add "$repo" >/dev/null
claude plugin install koukemo@koukemo-aidlc-workflow >/dev/null
project="$work/project-repo"
mkdir -p "$project"
git -C "$project" init -q
"$AIDLC_EXE" config --project-dir "$project" --harness claude --yes >/dev/null
(cd "$project" && env -u CLAUDE_PLUGIN_ROOT AIDLC_HARNESS_DIR=.claude AIDLC_HARNESS_NAME=claude "$AIDLC_EXE" engine plugin sync >/dev/null)
(cd "$project" && "$AIDLC_EXE" engine plugin list) | grep -q '^koukemo .* current$' || { echo "NG: リポジトリのマーケットプレイスから組み込めません" >&2; exit 1; }
(cd "$project" && "$AIDLC_EXE" koukemo-ledger ensure) | grep -q '"valid": true' || { echo "NG: リポジトリのマーケットプレイスから導入した道具で台帳を作れません" >&2; exit 1; }
echo "OK: リポジトリのマーケットプレイス（koukemo@koukemo-aidlc-workflow）から導入し、台帳を作成・検証できます"
