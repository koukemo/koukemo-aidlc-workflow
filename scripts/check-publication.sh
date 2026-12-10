#!/bin/sh
# 公開のための規則（docs/publication-policy.md）の「公開前の点検」のうち、機械で確かめられるものを行う。
#   1. 現状のファイルと、履歴全体（差分とコミットメッセージ）を、公開前の点検（K3.4）の規則で走査する
#      禁止語句は koukemo/local/disclosure-terms.txt（Git から外れる）に置けば使う
#   2. 履歴全体のコミットの作者・コミッターが noreply アドレスである
#   3. 外部依存の表示が同梱物の記録と一致している
#   4. README・NOTICE に非公式の表示がある
# 使い方: scripts/check-publication.sh [--github]
#   --github  Issue・PR の本文とコメントも走査する（gh の認証が要る。CI では使わない）
# 環境変数: AIDLC_EXE  aidlc の実行ファイル本体（既定: ~/.local/share/aidlc/active-executable の指す先）
set -eu

repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
data_home=${XDG_DATA_HOME:-"$HOME/.local/share"}/aidlc
if [ -z "${AIDLC_EXE:-}" ]; then
  [ -f "$data_home/active-executable" ] || { echo "aidlc が見つかりません。docs/development.md の手順で導入してください" >&2; exit 2; }
  AIDLC_EXE=$(cat "$data_home/active-executable")
fi
github=false
[ "${1:-}" = "--github" ] && github=true

work=$(mktemp -d "${TMPDIR:-/tmp}/koukemo-publication.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM
failed=0
ng() { echo "NG: $*" >&2; failed=1; }

# 浅い取得では履歴を点検できない
[ "$(git -C "$repo" rev-parse --is-shallow-repository)" = "false" ] || { echo "履歴が浅い取得です。fetch-depth: 0 で取得してください" >&2; exit 2; }

echo "== 1. 現状のファイルと履歴全体の走査（公開前の点検の規則）"
git -C "$repo" log -p --all --format=fuller > "$work/history.patch"
includes="$work/history.patch"
if $github; then
  (cd "$repo" && gh issue list --state all --limit 1000 --json number,title,body,comments && gh pr list --state all --limit 1000 --json number,title,body,comments) > "$work/github.json"
  includes="$includes $work/github.json"
fi
for include in $includes; do
  result=$(cd "$repo" && AIDLC_PROJECT_DIR="$repo" BUN_BE_BUN=1 "$AIDLC_EXE" --no-install plugins/koukemo/tools/koukemo-ledger.ts disclosure-check --include "$include")
  printf '%s\n' "$result" | BUN_BE_BUN=1 "$AIDLC_EXE" --no-install -e '
    const r = JSON.parse(require("fs").readFileSync(0, "utf8"));
    const label = process.argv[1].split("/").pop();
    console.log(`${label}: ファイル ${r.scanned_files} 件を走査、除外 ${r.allowed} 件、禁止語句 ${r.terms_count} 件`);
    for (const f of r.findings) console.log(`  ${f.replace(process.argv[2] + "/", "")}`);
    process.exit(r.skipped ? 2 : r.pass ? 0 : 1);' "$include" "$work" || ng "公開前の点検で見つかりました（$(basename "$include")）"
done

echo "== 2. コミットの作者・コミッター"
others=$(git -C "$repo" log --all --format='%ae%n%ce' | sort -u | grep -v '@users\.noreply\.github\.com$' | grep -v '^noreply@github\.com$' || true)
if [ -n "$others" ]; then
  ng "noreply でないアドレスのコミットがあります（$(printf '%s\n' "$others" | wc -l) 件）"
else
  echo "OK: すべて noreply アドレスです（$(git -C "$repo" log --all --format=%H | wc -l) コミット）"
fi

echo "== 3. 外部依存の表示"
vendor="$repo/plugins/koukemo/tools/koukemo-vendor/vendor.json"
notices="$repo/THIRD_PARTY_NOTICES.md"
commit=$(sed -n 's/.*"morivyxCommit": "\([0-9a-f]\{7\}\).*/\1/p' "$vendor")
yaml=$(sed -n 's/.*"yamlVersion": "\([^"]*\)".*/\1/p' "$vendor")
aidlc=$(sed -n 's/^  AIDLC_VERSION: "\([^"]*\)".*/\1/p' "$repo/.github/workflows/check.yml")
before=$failed
grep -q "コミット\`$commit\`" "$notices" || ng "THIRD_PARTY_NOTICES.md の Morivyx のコミットが同梱物（$commit）と違います"
grep -q "\`$yaml\`" "$notices" || ng "THIRD_PARTY_NOTICES.md の yaml の版が同梱物（$yaml）と違います"
grep -q "\`v$aidlc\`" "$notices" || ng "THIRD_PARTY_NOTICES.md の AI-DLC の版が CI（$aidlc）と違います"
[ "$failed" -eq "$before" ] && echo "OK: Morivyx $commit・yaml $yaml・AI-DLC v$aidlc"

echo "== 4. 非公式の表示"
before=$failed
grep -q "not affiliated with" "$repo/NOTICE" || ng "NOTICE に非公式の表示がありません"
grep -q "非公式" "$repo/README.md" || ng "README.md に非公式の表示がありません"
grep -q "非公式" "$repo/plugins/koukemo/README.md" || ng "プラグインの README に非公式の表示がありません"
grep -q "Unofficial" "$repo/plugins/koukemo/.aidlc-plugin/plugin.json" || ng "plugin.json の説明に非公式の表示がありません"
[ "$failed" -eq "$before" ] && echo "OK: NOTICE・README・プラグインの README・plugin.json"

if [ "$failed" -ne 0 ]; then
  echo "公開前の点検に合格しませんでした" >&2
  exit 1
fi
printf '\n機械で確かめられる公開前の点検に合格しました（作者本人の最終確認は別に行う）\n'
