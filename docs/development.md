---
type: Development Guide
title: 開発環境
description: プラグインの検証に使う上流aidlcの導入手順と確認方法。
---

# 開発環境

## 上流 aidlc の導入

プラグインの検証（`plugin validate`・`plugin test`・`plugin build`）には、上流の`aidlc`を使います。
対象の版は`2.12.0`に固定します（[外部依存の表示](../THIRD_PARTY_NOTICES.md)）。

macOS・Linux・WSLでは、インストーラを直接パイプで実行せず、取得して照合してから実行します。

```sh
mkdir -p /tmp/aidlc-dl && cd /tmp/aidlc-dl
gh release download v2.12.0 -R awslabs/aidlc-workflows -p install.sh -p checksums.txt
grep ' install.sh$' checksums.txt | sha256sum -c -
sh ./install.sh --version 2.12.0 --yes
```

- インストーラは、実行ファイルとランタイムのSHA-256を`checksums.txt`と照合します。
- 導入先は利用者の領域だけです：`~/.local/bin/aidlc`と`~/.local/share/aidlc/`。
- `--profile`を付けない限り、シェルの設定ファイルは変更しません。`~/.local/bin`が`PATH`にない場合は自分で追加します。
- Bun・Node.jsは不要です（`aidlc`に実行環境が含まれます）。

## 導入の確認

```sh
aidlc --version
# aidlc 2.12.0 (runtime 2.12.0)

scratch=$(mktemp -d) && git -C "$scratch" init -q
aidlc config --project-dir "$scratch" --harness claude --yes
(cd "$scratch" && aidlc doctor)
```

`doctor`は`0 problems`になれば導入できています。一時プロジェクトでは、次の警告が出ますが問題ありません。

- フックがまだ実行されていない（Claude Codeをそのフォルダで開いていないため）
- `aidlc/`・`.claude/`などがGitで追跡されていない

## 確認の記録

| 日付 | 環境 | aidlc | 結果 |
| --- | --- | --- | --- |
| 2026-12-10 | Linux x64（Ubuntu） | 2.12.0（runtime 2.12.0） | `doctor`：0 problems、4 warnings（上記の一時プロジェクト由来）、Framework integrity 12件成功 |

## プラグインの骨格と検証

プラグインの本体は`plugins/koukemo/`にあります。骨格は上流の`aidlc-plugin-create.ts`で作りました。

`aidlc`の実行ファイルはBunで作られており、環境変数`BUN_BE_BUN=1`を付けるとBunとして動きます。
上流の道具（`.ts`）は、別にBunを入れずにこれで実行できます。

```sh
AIDLC_HOME=~/.local/share/aidlc/versions/2.12.0
TOOLS=$AIDLC_HOME/runtime/claude/.claude/tools

# 骨格の作成（作成済み。対象が空でないと拒否される）
BUN_BE_BUN=1 $AIDLC_HOME/aidlc $TOOLS/aidlc-plugin-create.ts koukemo plugins/koukemo

# 検証
aidlc engine plugin validate plugins/koukemo
```

`validate`では、`hooks/compose.ts`がないという警告が1件出ます。`plugin build`が自動で補うため、対応は要りません。

## まとめて検査する

`scripts/check.sh`で、上流の道具による検査を一度に行います。CIでも同じスクリプトを使います。

```sh
scripts/check.sh
```

| 段階 | 内容 | 合格の条件 |
| --- | --- | --- |
| 1 | `aidlc-plugin-validate.ts` | エラー0件 |
| 2 | `aidlc-plugin-test.ts`（ハーネスごとの使い捨てのプロジェクト） | `CLEAN`、落とされた追加0件、2回目の組み込みで結果が同じ |
| 3 | `aidlc-plugin-build.ts`（ハーネスごと） | `COMPLETE` |
| 4 | build出力の`hooks/compose.ts`を使い捨てのプロジェクトで実行 | `koukemo-personal`で`EXECUTE`になるステージが`plugins/koukemo/tests/expected-koukemo-personal.txt`と一致 |
| 5 | 組み込み後の`aidlc doctor --offline` | `0 problems` |

- `aidlc`の場所は`~/.local/share/aidlc/active-executable`から求めます。別の場所の`aidlc`を使う場合は`AIDLC_EXE`に実行ファイル本体のパスを渡します。
- 段階2〜5は、Claude Code（`claude`）とCodex CLI（`codex`）の両方で行います。対象を絞る場合は`HARNESSES=claude scripts/check.sh`のように指定します。
- 段階4では、build出力の`hooks/hooks.json`と同じ環境変数（`AIDLC_PROJECT_DIR`・`AIDLC_HARNESS_DIR`・`AIDLC_HARNESS_NAME`）を渡して`compose.ts`を実行します。
- 使い捨てのプロジェクトは一時フォルダに作り、終了時に消します。
- スコープの所属を変えたときは、期待値のファイルも同じ変更で更新します。

## CI

`.github/workflows/check.yml`が、`main`へのpushとPRのたびに`scripts/check.sh`を実行します。

- 上流の`install.sh`は、ワークフローに書いたSHA-256と照合してから、版を固定して実行します。
- 外部のactionはコミットのSHAで固定し、権限は`contents: read`だけにしています。
- 上流の版を上げるときは、`AIDLC_VERSION`と`AIDLC_INSTALLER_SHA256`（新しい版の`checksums.txt`にある`install.sh`の値）を同じ変更で更新します。

## 同梱するMorivyxの中核

台帳の道具が使うMorivyxのkernelは、1ファイルにまとめて`plugins/koukemo/tools/koukemo-vendor/`に同梱しています（[ADR-0004](adr/0004-typescript-ledger-tool.md)、[外部依存の表示](../THIRD_PARTY_NOTICES.md)）。

```sh
# 版を変えるときは scripts/morivyx-pin.env を更新してから
scripts/vendor-morivyx.sh       # 作り直して書き出す
scripts/check-morivyx-bun.sh    # 作り直したものと同梱物の一致、Bunでの読取を確かめる
```

- 依存はMorivyxのロックファイルどおりに入れ（`npm ci`）、`package.json`の`exports`に載っている入口だけを再公開します。入口の一覧は`scripts/lib/morivyx.sh`の`MORIVYX_ENTRANCES`です。
- `yaml`はまとめず、`node_modules/yaml/`にパッケージのまま同梱します。Morivyxの`yaml-reader.js`が実行時に`yaml`の内部ファイルを解決するためです。
- 確認でBunにコードを実行させるときは、必ず`--no-install`を付けます。付けないと、Bunの自動インストールがnpmから足りないパッケージを取得して、同梱漏れを見逃します（[ADR-0004の訂正](adr/0004-typescript-ledger-tool.md)）。
- `scripts/check.sh`は、組み込み後の`.<harness>/tools/koukemo-vendor/`で検査値と権利表示を確かめ、Bunから読めることを確認します。
- `scripts/check-morivyx-bun.sh`は、固定した版から作り直したファイル・同梱したファイル・`vendor.json`の記録の3つが一致すること、同梱フォルダだけを写した場所で自動インストールを止めたBunで読んだ結果がNode.jsでの結果と一致すること、同梱した`yaml`がロックファイルどおりであることを確かめます。Node.js 26.13.0以上とnpmが要ります。CIでは`morivyx-bun`ジョブで実行します。

## 利用者と同じ経路での導入

`scripts/build-dist.sh`は、`dist/claude`・`dist/codex`をbuildし、Claude Code用のローカルのマーケットプレイス`koukemo-local`（`dist/.claude-plugin/marketplace.json`）を書きます。`scripts/check-install.sh`は、使い捨ての`CLAUDE_CONFIG_DIR`で次を順に確かめます。手元の`~/.claude`は変えません。claude CLIが要るので、CIでは動かしません。

1. `claude plugin validate`で、マーケットプレイスとプラグインを検証する。
2. `claude plugin marketplace add`と`claude plugin install`で導入する。
3. 導入一覧だけを根拠に、`aidlc engine plugin sync`で組み込む。
4. `aidlc koukemo-ledger ensure`で台帳を作る。

試行の手順は[試行の手順](workflow/trial.md)にあります。

## 台帳の道具

`plugins/koukemo/tools/koukemo-ledger.ts`は、同梱したMorivyx kernelの公開入口だけを使って、台帳の初期化・提案・採択を行います（[ADR-0002](adr/0002-morivyx-proposals-only.md)・[ADR-0004](adr/0004-typescript-ledger-tool.md)）。

プラグインのコマンド`koukemo-ledger`として登録しているので、導入したプロジェクトでは`aidlc koukemo-ledger`で呼べます。ステージの本文からは`{{INVOKE}} koukemo-ledger`で呼びます。

```sh
aidlc koukemo-ledger ensure                     # 台帳がなければ作り、あれば検証する（K0.1）
aidlc koukemo-ledger propose <要求.json>        # 提案ファイルを書く。台帳は変えない
aidlc koukemo-ledger adopt <提案.json>          # 承認した提案を採択する
aidlc koukemo-ledger status
aidlc koukemo-ledger list --type core.goal         # 台帳の要素（関係を除く）。承認済みのGoalのstable IDを引く
aidlc koukemo-ledger adopt-approved             # ゲートで承認されたステージの提案だけを採択する
aidlc koukemo-ledger discard <提案> --reason <理由>  # 採択しない提案を abandoned/ に移し、理由を <提案>.discard.json に残す
aidlc koukemo-ledger record-execution --manifest <source-manifest.json>   # 単位の実行と成果物を提案する（K3.1）
aidlc koukemo-ledger trace                      # たどれない判定基準・成果物・要求・計画・観測を挙げる（K3.3、助言）
aidlc koukemo-ledger seeds                      # 採択を待っている学び（次のintentの種、R4.3）
aidlc koukemo-ledger disclosure [--set public|private]   # 公開範囲を示す・決める（K0.2）
aidlc koukemo-ledger disclosure-check           # 公開前の点検（K3.4）。public のときだけ点検する
aidlc koukemo-ledger paths                      # 既定の場所
```

既定の場所は、プロジェクト直下の`koukemo/ledger`（台帳）と`koukemo/proposals`（提案）です。プロジェクトは`aidlc`が渡す`AIDLC_PROJECT_DIR`で決まり、ない場合は現在のフォルダです。`--ledger <dir>`・`--proposals <dir>`で変えられます。相対パスは、作業フォルダではなくプロジェクトの直下から解決します。

このリポジトリで直接動かすときは、`aidlc`の中のBunで実行します。

```sh
run() { BUN_BE_BUN=1 "$(cat ~/.local/share/aidlc/active-executable)" --no-install "$@"; }
run plugins/koukemo/tools/koukemo-ledger.ts init --ledger <台帳> --human-name <名前>
```

| 操作 | すること | 台帳 |
| --- | --- | --- |
| `ensure` | 台帳がなければ`init`と同じく作り、あれば作り直さずにMorivyxで検証する。台帳でないものが既にある場所には作らない（`LEDGER_LOCATION_IN_USE`）。台帳の場所・Morivyxのコミット・Schemaの版・Actorを出力する | なければ作る |
| `init` | Core 0.2のSchemaを固定した空の台帳と、人・AIの`core.actor`を作る。`koukemo-ledger.json`にActorのIDを残す | 新しく作る（既存の場所には作らない） |
| `propose` | 要求（`koukemo.ledger-proposal-request/0.1`）の要素と関係から、`proposed`の候補要素とChangeSetを作り、Morivyxの`prepareProposalReview`で検証・意味差分を出す。AI-DLCのintent・ステージ・作業単位は要素の拡張`koukemo.dev/aidlc`に残す | 変えない |
| `adopt` | 提案が検証後に変更されていないか、台帳が提案時から進んでいないかを確かめる。要素を`approved`にし、要素ごとに承認者の`morivyx.approval/0.1`（`operation: approve`、`scope: single-revision`）を記録し、新しい版を一時領域に書き出して検証してから台帳を置き換える | 検証に通ったときだけ置き換える |

- 要求の要素は`key`で互いを参照できます。関係（`relation`）の`source`・`target`には`key`か既存のstable IDを書きます。述語は`interprets`と`core.interprets`のどちらで書いてもかまいません。
- `extends`（要求ファイルからの相対パスの配列）で、先に書いた要求を取り込めます。取り込んだ要素は先に並び、元の要求のAI-DLCの文脈を保ちます。この要求からも、それらの`key`を参照できます。循環は誤りになります。
- `adoptedWith`（ステージ名）があれば、その提案は単独では採択しません。指定したステージの提案に取り込まれて、一緒に採択されます。
- `adopt-approved`は、AI-DLCの監査記録（`aidlc engine audit history`）で、提案の後の最初のゲートの結果が承認だった提案だけを採択します。採択した提案は`adopted/`、差し戻された提案は`rejected/`、置き換えられた提案は`superseded/`に移します。ただし、置き換えられる前にゲートで差し戻されていた提案は、差し戻した事実を残すため`rejected/`に移します（結果の`supersededBy`に新しい提案を示す）。最新の提案は「ステージと単位」の組ごとに決め、単位のあるゲートは同じ単位の提案だけを承認します。台帳が提案の後に進んでいても、要素がすべて新規作成なら、基にする版を付け替えて採択します（[ADR-0005](adr/0005-adopt-on-audited-approval.md)）。手での`adopt`は付け替えません。差し戻しの後に承認されたのに、差し戻しの後の提案が無いステージと、承認の後に出された提案は、`needs_reapproval`（`approved_without_proposal`・`proposed_after_approval`）として報告します。
- `covers`（`{ "type", "relation", "except"? }`の配列）は、台帳の採択済みの要素も含めた完了の条件です。`type`の要素がすべてこの要求の`relation`の行き先になっていなければ、`REQUEST_INCOMPLETE`で止まります。`except`に挙げたものは除きます。
- 採択済みの要素は、stable IDのほか`<ステージ>[:<単位>]/<key>`（例：`scope-definition/C1`、`code-generation:u1/A0`）でも参照できます。提案のときの`key`は、要素の拡張`koukemo.dev/aidlc`に残しています。当たる要素が複数あれば`REQUEST_INVALID`になるので、stable IDで書きます。
- `requires`（`{ "type", "relation" }`の配列）は完了の条件です。取り込んだものを含め、`type`の要素がすべて`relation`の起点になっていなければ、`REQUEST_INCOMPLETE`で止まります。
- 追記の本文に載せた要求の例（`koukemo.ledger-proposal-request/0.1`を含む`json`のコードブロック）は、単体試験がすべて取り出し、本文どおり`requests/<ステージ>.json`に置いて、提案・採択できることを確かめます。構想フェーズより後のステージの例は、構想の提案と単位`u1`の実行の記録を採択した台帳に対して試します。
- `trace`は、採択済みの要素と、まだ採択していない最新の提案（`adoptedWith`のものを除く）を合わせて、検証（`against`）のない判定基準、検証（`evaluates`）のない`source-change`の成果物、判定基準のないGoal、Goalへの`derived_from`のない要求（`artifactKind: requirement`）、Goalへの`pursues`のない計画、`observes`のない観測を挙げます。台帳に既にある要素は、提案の側から数えません。センサー`aidlc-koukemo-trace`（`build-and-test`のゲートで助言）も同じ点検を使い、台帳がなければ終了コード127で点検を見送ります。
- `seeds`は、採択を待っている学びの振り返りの提案と、その学び（`recommendedChange`が`Seed:`で始まるものが次の意図の種）を示します。次のintentの`intent-capture`は、要求`koukemo-learning-review.json`を`extends`で取り込みます（[ADR-0006](adr/0006-learnings-adopted-with-next-intent.md)）。
- `disclosure`・`disclosure-check`は`plugins/koukemo/tools/koukemo-disclosure.ts`にあります。区分と除外は`koukemo/disclosure.json`、禁止語句は`koukemo/local/disclosure-terms.txt`（Gitから外れる）に置きます。試験は`plugins/koukemo/tests/disclosure.test.ts`、段階4fで導入したプロジェクトでも確かめます。
- `scripts/check-publication.sh`は、公開のための規則の点検のうち機械でできるものを行います（[公開のための規則](publication-policy.md)）。CIでは履歴全体を取得して動かします。
- `marketplace/koukemo`は配布用のbuildです（[ADR-0007](adr/0007-ship-built-plugin.md)）。`plugins/koukemo`を変えたら、同じ変更で`scripts/build-marketplace.sh`を実行して作り直します。`scripts/check.sh`の段階6が、作り直したものと一致するかを確かめます。`scripts/check-install.sh`は、リポジトリのマーケットプレイスからの導入も確かめます。
- 段階4eでは、2つのintentを作り、前のintentの学びが次のintentの構想の承認で採択されることを、本物の監査記録で確かめます。
- 段階4dでは、本物の監査記録に試験のためだけに`GATE_REJECTED`・`GATE_APPROVED`を書き、差し戻した提案が台帳に入らず、承認した提案だけが入ることを確かめます。
- `koukemo-personal`の実行順の制約（左が右より先）は`plugins/koukemo/tests/expected-order.txt`に書き、段階4で照合します。
- 組み込み後のステージ本文に入っているべき文言は`plugins/koukemo/tests/expected-fragments.txt`に書き、`scripts/check.sh`の段階4cで照合します。
- 失敗したときは、台帳を変えず、一時領域も残しません。主な失敗：`PROPOSAL_INVALID`（Schemaに合わない）、`PROPOSAL_STALE`（提案後に台帳が進んだ）、`PROPOSAL_TAMPERED`（提案ファイルが検証後に変更された）。
- 試験は`plugins/koukemo/tests/ledger.test.ts`です。`scripts/check.sh`の段階0で、自動インストールなしで実行します。段階4cでは、`aidlc engine plugin sync`で導入したプロジェクトで、`state-init`への追記を確かめ、`aidlc koukemo-ledger ensure`で既定の場所に台帳を作成・再利用できることを確かめます。手元のClaude Code・Codexのプラグイン設定は読みません（存在しない一覧を`AIDLC_CLAUDE_PLUGIN_REGISTRY`・`AIDLC_CODEX_CONFIG`に渡し、build出力を`AIDLC_PLUGIN_ROOT`で渡します）。
