#!/bin/sh
# プラグイン koukemo を上流 aidlc の道具で検査する。
#   0. 単体試験  1. validate
#   ハーネスごとに 2. test（使い捨てのプロジェクト）  3. build
#   4. build 出力の組み込みとスコープ所属の照合  4b. 同梱した kernel
#   4c. plugin sync での導入と台帳のコマンド  4d. 承認ゲートと採択  4e. 学びから次の intent へ  4f. 公開前の点検  5. doctor
#   6. 配布用の build の一致
# 使い方: scripts/check.sh
# 環境変数: HARNESSES  検査するハーネス（既定: "claude codex"）
#           AIDLC_EXE  aidlc の実行ファイル本体（既定: ~/.local/share/aidlc/active-executable の指す先）
set -eu

repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
plugin="$repo/plugins/koukemo"
expected="$plugin/tests/expected-koukemo-personal.txt"
fragments="$plugin/tests/expected-fragments.txt"
order="$plugin/tests/expected-order.txt"
harnesses=${HARNESSES:-"claude codex"}
data_home=${XDG_DATA_HOME:-"$HOME/.local/share"}/aidlc

if [ -z "${AIDLC_EXE:-}" ]; then
  [ -f "$data_home/active-executable" ] || { echo "aidlc が見つかりません。docs/development.md の手順で導入してください" >&2; exit 2; }
  AIDLC_EXE=$(cat "$data_home/active-executable")
fi
tools=$(dirname "$AIDLC_EXE")/runtime/claude/.claude/tools
[ -f "$tools/aidlc-plugin-test.ts" ] || { echo "上流の道具が見つかりません: $tools" >&2; exit 2; }
bun_run() { BUN_BE_BUN=1 "$AIDLC_EXE" "$@"; }
bun_exec() { BUN_BE_BUN=1 "$AIDLC_EXE" --no-install "$@"; }

work=$(mktemp -d "${TMPDIR:-/tmp}/koukemo-check.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM
step() { printf '\n== %s\n' "$1"; }

new_project() {
  mkdir -p "$1"
  git -C "$1" init -q
  "$AIDLC_EXE" config --project-dir "$1" --harness "$2" --yes >/dev/null
}

step "aidlc の版"
"$AIDLC_EXE" version

step "0. 単体試験（自動インストールなし）"
(cd "$repo" && bun_run test --no-install plugins/koukemo/tests)

step "1. validate"
bun_run "$tools/aidlc-plugin-validate.ts" "$plugin"

check_harness() {
  harness=$1
  dir=$work/$harness

  step "2. test（$harness・使い捨てのプロジェクトへの組み込み）"
  new_project "$dir/test-project" "$harness"
  out=$(bun_run "$tools/aidlc-plugin-test.ts" "$plugin" --install "$dir/test-project" --harness "$harness")
  printf '%s\n' "$out" | grep -vE '^(Composed|Changed) files'
  printf '%s\n' "$out" | grep -q '^Plugin test: CLEAN$' || { echo "NG: 組み込み試験が CLEAN ではありません（$harness）" >&2; exit 1; }
  printf '%s\n' "$out" | grep -q '^Drops: 0$' || { echo "NG: 落とされた追加があります（$harness）" >&2; exit 1; }
  printf '%s\n' "$out" | grep -q '^Idempotent second compose: true$' || { echo "NG: 2回目の組み込みで結果が変わりました（$harness）" >&2; exit 1; }

  step "3. build（$harness）"
  bun_run "$tools/aidlc-plugin-build.ts" "$plugin" "$harness" "$dir/build"

  step "4. build 出力の組み込みとスコープ所属の照合（$harness）"
  new_project "$dir/compose-project" "$harness"
  # build 出力の hooks/hooks.json と同じ環境変数で compose.ts を実行する
  (cd "$dir/build" &&
    AIDLC_PROJECT_DIR="$dir/compose-project" AIDLC_HARNESS_DIR=".$harness" AIDLC_HARNESS_NAME="$harness" \
    BUN_BE_BUN=1 "$AIDLC_EXE" "$dir/build/hooks/compose.ts" </dev/null >/dev/null)
  grid="$dir/compose-project/.$harness/tools/data/scope-grid.json"
  bun_exec -e '
    const [grid, expected, harness, orderFile] = process.argv.slice(1);
    const stages = JSON.parse(require("fs").readFileSync(grid, "utf8"))["koukemo-personal"]?.stages;
    if (!stages) { console.error(`NG: scope-grid に koukemo-personal がありません（${harness}）`); process.exit(1); }
    const actual = Object.keys(stages).filter((s) => stages[s] === "EXECUTE").sort();
    const want = require("fs").readFileSync(expected, "utf8").split("\n").filter(Boolean).sort();
    const missing = want.filter((s) => !actual.includes(s));
    const extra = actual.filter((s) => !want.includes(s));
    if (missing.length || extra.length) {
      console.error(`NG: 所属が期待と違います（${harness}）`, { missing, extra });
      process.exit(1);
    }
    console.log(`OK: koukemo-personal の EXECUTE は期待どおり ${actual.length} 件（${harness}）`);
    // 実行順（scope-grid の並び）で、組の左が右より先に来ること
    const order = Object.keys(stages).filter((s) => stages[s] === "EXECUTE");
    const pairs = require("fs").readFileSync(orderFile, "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(" "));
    for (const [before, after] of pairs) {
      if (!(order.indexOf(before) >= 0 && order.indexOf(before) < order.indexOf(after))) {
        console.error(`NG: ${before} が ${after} より先に来ません（${harness}）`, order);
        process.exit(1);
      }
    }
    console.log(`OK: 実行順の制約 ${pairs.length} 件を満たします（${harness}）`);
  ' "$grid" "$expected" "$harness" "$order"

  step "4b. 同梱した Morivyx kernel（$harness・組み込み後）"
  vendor="$dir/compose-project/.$harness/tools/koukemo-vendor"
  # 自動インストールを止め、組み込み後の tools だけで読めることを確かめる
  bun_exec -e '
    const fs = require("fs");
    const { createHash } = require("crypto");
    const [vendor, harness] = process.argv.slice(1);
    const meta = JSON.parse(fs.readFileSync(`${vendor}/vendor.json`, "utf8"));
    const sha = createHash("sha256").update(fs.readFileSync(`${vendor}/morivyx-kernel.js`)).digest("hex");
    if (sha !== meta.bundleSha256) { console.error(`NG: 同梱ファイルの SHA-256 が記録と違います（${harness}）`); process.exit(1); }
    for (const f of ["LICENSE.morivyx", "NOTICE.morivyx", "LICENSE.yaml", "LICENSE.unicode"]) {
      if (!fs.existsSync(`${vendor}/${f}`)) { console.error(`NG: 権利表示 ${f} がありません（${harness}）`); process.exit(1); }
    }
    const kernel = await import(`${vendor}/morivyx-kernel.js`);
    if (!fs.existsSync(`${vendor}/node_modules/yaml/package.json`)) { console.error(`NG: 同梱した yaml がありません（${harness}）`); process.exit(1); }
    const need = { packageReader: "readGraphPackage", validator: "validatePackage" };
    for (const [ns, fn] of Object.entries(need)) {
      if (typeof kernel[ns]?.[fn] !== "function") { console.error(`NG: ${ns}.${fn} を読めません（${harness}）`); process.exit(1); }
    }
    console.log(`OK: 同梱した kernel を組み込み後の tools から読めます（${harness}、${Object.keys(kernel).length} 入口、${sha.slice(0, 12)}）`);
  ' "$vendor" "$harness"

  step "4c. plugin sync で導入したプロジェクトの追記と台帳のコマンド（$harness）"
  # 利用者の導入（plugin sync）と同じ経路で、build 出力をプラグインとして組み込む。
  # 手元の Claude・Codex の設定は読まないよう、存在しない一覧を指す
  sync_dir="$dir/sync-project"
  new_project "$sync_dir" "$harness"
  in_sync() {
    (cd "$sync_dir" &&
      AIDLC_CLAUDE_PLUGIN_REGISTRY="$work/no-registry.json" AIDLC_CODEX_CONFIG="$work/no-config.toml" \
      AIDLC_PLUGIN_ROOT="$dir/build" "$AIDLC_EXE" "$@")
  }
  in_sync engine plugin sync >/dev/null
  stages="$sync_dir/.$harness/aidlc-common/stages"
  count=0
  while IFS='	' read -r stage text; do
    case $stage in ''|'#'*) continue ;; esac
    grep -qF -- "$text" "$stages/$stage.md" || { echo "NG: $stage に「$text」がありません（$harness）" >&2; exit 1; }
    count=$((count + 1))
  done < "$fragments"
  echo "OK: 組み込み後のステージ本文に追記が $count 件あります（$harness）"
  first=$(in_sync koukemo-ledger ensure)
  printf '%s\n' "$first" | grep -q '"created": true' || { echo "NG: aidlc koukemo-ledger ensure が台帳を作りません（$harness）" >&2; printf '%s\n' "$first" >&2; exit 1; }
  [ -f "$sync_dir/koukemo/ledger/koukemo-ledger.json" ] || { echo "NG: 既定の場所に台帳がありません（$harness）" >&2; exit 1; }
  second=$(in_sync koukemo-ledger ensure)
  printf '%s\n' "$second" | grep -q '"created": false' || { echo "NG: 2回目の ensure が台帳を再利用しません（$harness）" >&2; printf '%s\n' "$second" >&2; exit 1; }
  printf '%s\n' "$second" | grep -q '"valid": true' || { echo "NG: 台帳が検証に通りません（$harness）" >&2; printf '%s\n' "$second" >&2; exit 1; }
  echo "OK: aidlc koukemo-ledger ensure で台帳を既定の場所に作成・再利用・検証できます（$harness）"

  step "4d. 承認ゲートと採択（$harness・本物の監査記録）"
  # 監査記録は選ばれた intent に属する。GATE_* は AI-DLC 自身だけが書ける記録なので、
  # 試験のためだけに AIDLC_ALLOW_DIRECT_AUDIT_EVENTS=1 で書く
  in_sync engine intent create --scope feature --label check --arguments 'check adopt-approved' >/dev/null
  gate() { (cd "$sync_dir" && AIDLC_ALLOW_DIRECT_AUDIT_EVENTS=1 "$AIDLC_EXE" engine audit append "$1" --field "Stage=$2" >/dev/null); }
  goal_count() { in_sync koukemo-ledger list --type core.goal | grep -c '"type": "core.goal"' || true; }
  mkdir -p "$sync_dir/koukemo/proposals/requests"
  printf '%s\n' '{"format":"koukemo.ledger-proposal-request/0.1","aidlc":{"stage":"check-stage","workUnit":"check"},"elements":[{"key":"G1","type":"core.goal","attributes":{"statement":"s","beneficiaries":["b"],"scope":"c"}}]}' \
    > "$sync_dir/koukemo/proposals/requests/check-stage.json"
  in_sync koukemo-ledger propose koukemo/proposals/requests/check-stage.json >/dev/null
  in_sync koukemo-ledger adopt-approved | grep -q '"adopted": \[\]' || { echo "NG: ゲートの結果がない提案を採択しました（$harness）" >&2; exit 1; }
  sleep 1; gate GATE_REJECTED check-stage
  in_sync koukemo-ledger adopt-approved | grep -q '"rejected": \[$' || { echo "NG: 差し戻した提案が rejected になりません（$harness）" >&2; exit 1; }
  [ "$(goal_count)" -eq 0 ] || { echo "NG: 差し戻した提案が台帳に入りました（$harness）" >&2; exit 1; }
  sleep 1; in_sync koukemo-ledger propose koukemo/proposals/requests/check-stage.json >/dev/null
  sleep 1; gate GATE_APPROVED check-stage
  in_sync koukemo-ledger adopt-approved | grep -q '"stage": "check-stage"' || { echo "NG: 承認した提案を採択しません（$harness）" >&2; exit 1; }
  [ "$(goal_count)" -eq 1 ] || { echo "NG: 承認した提案が台帳にありません（$harness）" >&2; exit 1; }
  echo "OK: 監査記録の承認だけを根拠に採択し、差し戻した提案は台帳に入りません（$harness）"
  # 配布後のツールから、説明書式とHTMLの生成資材を参照できることを確認する。
  test -f "$sync_dir/.$harness/tools/koukemo-audit-guide.md"
  mkdir -p "$sync_dir/rec"
  in_sync koukemo-ledger audit-index | bun_exec -e '
    const { rootDigest, nodes } = JSON.parse(await Bun.stdin.text());
    const goal = nodes.find(node => node.type === "core.goal");
    if (goal?.review !== "approved") process.exit(1);
    console.log(JSON.stringify({
      format: "koukemo.audit-guide/0.1", graphRoot: rootDigest, cases: [{
        record: goal.id, question: "目標は何か", conclusion: "架空の目標を採択した",
        check: "台帳の記録を開く", value: "採択済みの版を確認できる", routes: [],
      }],
    }));
  ' > "$sync_dir/rec/audit-guide.json"
  in_sync koukemo-ledger audit-report --guide rec/audit-guide.json --output rec/audit-map.html >/dev/null
  grep -qF 'id="map-frame"' "$sync_dir/rec/audit-map.html"
  echo "OK: 組み込み後の台帳から根拠マップを生成できます（$harness）"

  # K3.1：本物の source-manifest.json から実行と成果物を提案し、単位つきのゲートで採択する
  mkdir -p "$sync_dir/src" "$sync_dir/rec"
  printf 'export const x = 1;\n' > "$sync_dir/src/x.ts"
  printf '%s\n' '{"stage":"code-generation","unit":"u1-check","version":1,"writes":[{"path":"src/x.ts"}]}' > "$sync_dir/rec/source-manifest.json"
  recorded=$(in_sync koukemo-ledger record-execution --manifest rec/source-manifest.json --inputs rec/plan.md)
  printf '%s\n' "$recorded" | grep -q '"files": 1' || { echo "NG: record-execution がファイルを数えません（$harness）" >&2; printf '%s\n' "$recorded" >&2; exit 1; }
  # adopt-approved の結果のうち、採択した単位だけを1行ずつ出す
  adopted_units() { in_sync koukemo-ledger adopt-approved | bun_exec -e 'const r = JSON.parse(require("fs").readFileSync(0, "utf8")); for (const a of r.adopted) if (a.unit) console.log(a.unit);'; }
  sleep 1; (cd "$sync_dir" && AIDLC_ALLOW_DIRECT_AUDIT_EVENTS=1 "$AIDLC_EXE" engine audit append GATE_APPROVED --field Stage=code-generation --field Unit=u2-other >/dev/null)
  [ -z "$(adopted_units)" ] || { echo "NG: 別の単位のゲートで採択しました（$harness）" >&2; exit 1; }
  sleep 1; (cd "$sync_dir" && AIDLC_ALLOW_DIRECT_AUDIT_EVENTS=1 "$AIDLC_EXE" engine audit append GATE_APPROVED --field Stage=code-generation --field Unit=u1-check >/dev/null)
  [ "$(adopted_units)" = "u1-check" ] || { echo "NG: 単位のゲートで採択しません（$harness）" >&2; exit 1; }
  in_sync koukemo-ledger list --type core.execution | grep -q '"unit": "u1-check"' || { echo "NG: 実行の記録が台帳にありません（$harness）" >&2; exit 1; }
  echo "OK: source-manifest.json から実行と成果物を提案し、同じ単位のゲートの承認でだけ採択します（$harness）"
  # K3.3：採択した成果物に検証がないことを追跡の点検が指摘する（助言なので終了コードは0）
  traced=$(in_sync koukemo-ledger trace)
  printf '%s\n' "$traced" | grep -q '"pass": false' && printf '%s\n' "$traced" | grep -q 'code-generation:u1-check/A0' || { echo "NG: 追跡の点検が検証のない成果物を挙げません（$harness）" >&2; printf '%s\n' "$traced" >&2; exit 1; }
  echo "OK: 追跡の点検が検証のない成果物を挙げます（$harness）"

  step "4e. 学びから次の intent へ（$harness・本物の監査記録・R4.3）"
  # 前の intent の最後のゲート（学びの振り返り）は、次の intent の監査記録からは見えない。
  # 学びは adoptedWith で待ち、次の intent の構想の提案に extends で取り込まれて、その承認で採択される（ADR-0006）
  req="$sync_dir/koukemo/proposals/requests"
  printf '%s\n' '{"format":"koukemo.ledger-proposal-request/0.1","aidlc":{"stage":"koukemo-learning-review","workUnit":"K4.2"},"adoptedWith":"approval-handoff","elements":[{"key":"L1","type":"core.learning","attributes":{"insight":"visitors asked for booking","confidence":"medium","recommendedChange":"Seed: visitors can book a slot"}},{"relation":"supported_by","source":"L1","target":"code-generation:u1-check/A0"}]}' > "$req/koukemo-learning-review.json"
  sleep 1; in_sync koukemo-ledger propose koukemo/proposals/requests/koukemo-learning-review.json >/dev/null
  sleep 1; gate GATE_APPROVED koukemo-learning-review
  learning_count() { in_sync koukemo-ledger list --type core.learning | grep -c '"type": "core.learning"' || true; }
  in_sync koukemo-ledger adopt-approved | grep -q '"stage": "koukemo-learning-review"' || { echo "NG: 学びの提案が待ちになりません（$harness）" >&2; exit 1; }
  [ "$(learning_count)" -eq 0 ] || { echo "NG: 学びが単独で採択されました（$harness）" >&2; exit 1; }
  in_sync engine intent create --scope feature --label next --arguments 'next intent from learnings' >/dev/null
  # ADR-0006 の前提：選んでいる intent の監査記録には、前の intent のゲートがない（上流が変われば見直す）
  in_sync engine audit history --event GATE_APPROVED --project-dir "$sync_dir" | grep -q 'koukemo-learning-review' \
    && { echo "NG: 次の intent から前の intent のゲートが見えます。ADR-0006 を見直してください（$harness）" >&2; exit 1; }
  seeds=$(in_sync koukemo-ledger seeds)
  printf '%s\n' "$seeds" | grep -q '"pending": true' && printf '%s\n' "$seeds" | grep -q 'Seed: visitors can book a slot' \
    || { echo "NG: 次の intent で学びの種が見えません（$harness）" >&2; printf '%s\n' "$seeds" >&2; exit 1; }
  printf '%s\n' '{"format":"koukemo.ledger-proposal-request/0.1","aidlc":{"stage":"intent-capture","workUnit":"K1.1"},"adoptedWith":"approval-handoff","extends":["koukemo-learning-review.json"],"elements":[{"key":"G1","type":"core.goal","attributes":{"statement":"visitors can book a slot","beneficiaries":["visitors"],"scope":"booking"}},{"key":"I1","type":"core.intent","attributes":{"motivation":"from the learning","priority":"must"}},{"relation":"interprets","source":"I1","target":"G1"},{"relation":"triggers","source":"L1","target":"G1"}]}' > "$req/intent-capture.json"
  printf '%s\n' '{"format":"koukemo.ledger-proposal-request/0.1","aidlc":{"stage":"approval-handoff","workUnit":"K1.3"},"extends":["intent-capture.json"],"elements":[]}' > "$req/approval-handoff.json"
  sleep 1; in_sync koukemo-ledger propose koukemo/proposals/requests/approval-handoff.json >/dev/null
  sleep 1; gate GATE_APPROVED approval-handoff
  adopted=$(in_sync koukemo-ledger adopt-approved)
  printf '%s\n' "$adopted" | bun_exec -e 'const r = JSON.parse(require("fs").readFileSync(0, "utf8")); if (!r.adopted.some((a) => a.stage === "approval-handoff") || !r.superseded.some((a) => a.stage === "koukemo-learning-review")) process.exit(1);' \
    || { echo "NG: 次の intent の承認で学びを採択しません（$harness）" >&2; printf '%s\n' "$adopted" >&2; exit 1; }
  [ "$(learning_count)" -eq 1 ] || { echo "NG: 学びが台帳にありません（$harness）" >&2; exit 1; }
  in_sync koukemo-ledger seeds | grep -q '"pending": false' || { echo "NG: 採択後も学びが待ちのままです（$harness）" >&2; exit 1; }
  echo "OK: 前の intent の学びを、次の intent の構想の承認で一緒に採択します（$harness）"

  step "4f. 公開範囲と公開前の点検（$harness・R5.1）"
  in_sync koukemo-ledger disclosure-check | grep -q '"skipped": true' || { echo "NG: 公開範囲が未定義なのに点検しました（$harness）" >&2; exit 1; }
  in_sync koukemo-ledger disclosure --set public | grep -q '"visibility": "public"' || { echo "NG: 公開範囲を決められません（$harness）" >&2; exit 1; }
  printf 'contact: someone@example.jp\n' > "$sync_dir/contact.md"
  checked=$(in_sync koukemo-ledger disclosure-check)
  printf '%s\n' "$checked" | grep -q 'contact.md:1 メールアドレス: s\*\*\*@example.jp' || { echo "NG: 公開前の点検がメールアドレスを挙げません（$harness）" >&2; printf '%s\n' "$checked" >&2; exit 1; }
  printf '%s\n' "$checked" | grep -q 'someone@' && { echo "NG: 点検の結果が文字列を伏せていません（$harness）" >&2; exit 1; }
  rm "$sync_dir/contact.md"
  echo "OK: 公開のときだけ、公開されるファイルを点検し、見つけた文字列を伏せて挙げます（$harness）"

  step "5. doctor（$harness・組み込み後）"
  doctor=$(cd "$dir/compose-project" && "$AIDLC_EXE" doctor --offline 2>&1 || true)
  printf '%s\n' "$doctor" | tail -3
  printf '%s\n' "$doctor" | grep -q '^0 problems' || { echo "NG: doctor が問題を報告しました（$harness）" >&2; printf '%s\n' "$doctor" >&2; exit 1; }
}

for harness in $harnesses; do
  check_harness "$harness"
done

step "6. 配布用の build（marketplace/koukemo）が plugins/koukemo と一致する"
AIDLC_EXE="$AIDLC_EXE" "$repo/scripts/build-marketplace.sh" --check

printf '\nすべての検査に合格しました\n'
