---
type: Guide
title: 導入と使い方
description: プラグインkoukemoを導入し、AI-DLCのワークフローで判断と証拠をMorivyxの台帳へ記録する手順。
---

# 導入と使い方

koukemoは、AI-DLC Workflowsのプラグインです。ワークフローの各ステージに追記し、目標・判断・検証・観測・学びを、プロジェクトの中のMorivyxの台帳（`koukemo/ledger`）へ記録します。台帳へは提案だけを書き、AI-DLCの承認ゲートで人が承認したものだけを採択します。

本プラグインは非公式の拡張で、Amazon Web Services（AWS）およびAI-DLCの開発チームとは関係がありません。

## 前提

| もの | 版・条件 |
| --- | --- |
| [AI-DLC Workflows](https://github.com/awslabs/aidlc-workflows)の`aidlc` | `v2.12.0`（このプラグインが対象とする版） |
| Git | 対象のプロジェクトがGitのリポジトリであること |
| Claude Code | `claude` CLI。プラグインの導入に使う |

台帳の道具は、`aidlc`に内蔵されたBunで動きます。Node.jsや追加のパッケージは要りません。Morivyxの中核は、プラグインに同梱しています（[外部依存の表示](../THIRD_PARTY_NOTICES.md)）。

内蔵のBunは、台帳の道具を動かすためのものです。作るプロジェクトのテストや実行には使わないでください。プロジェクトでBunを使うなら単体のBunを導入し、使わないならNode.jsなどで組みます。`BUN_BE_BUN=1 aidlc ...`を呼ぶスクリプト（例：`scripts/bun`）は、上流のフック（runtime-integrity）が「`aidlc`を包むスクリプト」として書き込みを止めます。AIが書いたファイルから任意の`aidlc`コマンドを動かせてしまうためで、意図された防御です。

## 1. 上流のaidlcを導入する

公開されている検査値と照合してから、版を固定して導入します。

```sh
gh release download v2.12.0 -R awslabs/aidlc-workflows -p install.sh -p checksums.txt
grep ' install.sh$' checksums.txt | sha256sum -c -
sh ./install.sh --version 2.12.0 --yes
aidlc version
```

## 2. Claude Codeに導入する

このリポジトリは、build済みのプラグイン（`marketplace/koukemo`）を含むマーケットプレイスです。登録し、対象のプロジェクトのフォルダで導入します。リポジトリを公開するまでは、下の「手元でbuildしたものを使う場合」の手順を使います。

```sh
claude plugin marketplace add koukemo/koukemo-aidlc-workflow
cd <対象のプロジェクト>
claude plugin install koukemo@koukemo-aidlc-workflow --scope project
aidlc config
```

### 手元でbuildしたものを使う場合

このリポジトリを変えて試すときは、`dist/`にbuildし、ローカルのマーケットプレイス`koukemo-local`から導入します。`scripts/check-install.sh`を使うと、使い捨ての設定で、導入から台帳の作成までを先に確かめられます。手元の`~/.claude`は変えません。

```sh
git clone https://github.com/koukemo/koukemo-aidlc-workflow.git
cd koukemo-aidlc-workflow
scripts/build-dist.sh
claude plugin marketplace add "$PWD/dist"
cd <対象のプロジェクト>
claude plugin install koukemo@koukemo-local --scope project
```

Claude Codeを起動すると、セッションの開始時にプラグインのフックが`aidlc engine plugin sync`を実行し、ステージへの追記を組み込みます。`aidlc engine plugin list`で`koukemo`が`current`になり、`.claude/scopes/koukemo-personal.md`があれば導入できています。スコープのファイルが無いときは、`AIDLC_HARNESS_DIR=.claude AIDLC_HARNESS_NAME=claude aidlc engine plugin sync`を実行してください（セッション開始時の組み込みは、上流のフックと競合すると失敗することがあり、フックは3回まで試し直します）。

Codex向けのbuild出力（`dist/codex`）も作られますが、Codexへの導入の経路はまだ確かめていません。

## 3. ワークフローを始める

Claude Codeで`/aidlc`を実行し、作りたいものを書きます。スコープは`koukemo-personal`を選びます。提案されなければ、`koukemo-personal`で進めるよう伝えます。

`koukemo-personal`は、個人開発向けの軽い進め方です。次のステージを通ります。

| フェーズ | ステージ（太字は本プラグインのステージ） | 記録されるもの |
| --- | --- | --- |
| 初期化 | `workspace-scaffold` `workspace-detection` `state-init` | 台帳の準備 |
| 構想 | `intent-capture` `scope-definition` `approval-handoff` | 目標と意図、判定基準、やるかどうかの判断、公開範囲 |
| 開始 | `reverse-engineering` `requirements-analysis` `units-generation` `delivery-planning` **`koukemo-decision-capture`** | 要求と目標の接続、計画、設計判断 |
| 構築 | `functional-design` `code-generation` `build-and-test` | 実行と成果物、判定基準に対する検証 |
| 運用 | `observability-setup` `feedback-optimization` **`koukemo-learning-review`** | 観測、学び |

上流の他のスコープ（`feature`など）で動かしても、追記は対象のステージが走れば働きます。

### 承認と採択

各ステージは、台帳への提案を`koukemo/proposals/`に書くだけで、台帳は変えません。人がゲートで承認すると、次に`adopt-approved`が走ったとき（後のステージの始めなど）に、AI-DLCの監査記録の承認を根拠に採択されます。差し戻した提案は採択されません（[ADR-0005](adr/0005-adopt-on-audited-approval.md)）。

運用の最後の学びは、次のintentの構想と一緒に採択されます。次のintentの始めに、前の学びが「次の意図の種」として示されます（[ADR-0006](adr/0006-learnings-adopted-with-next-intent.md)）。

### 公開範囲

構想の最後（`approval-handoff`）で、初回だけ、プロジェクトを公開するかを尋ねられます。

- **区分**：答えは`koukemo/disclosure.json`に残ります。
- **公開の場合**：構築のゲートで、センサーが公開されるファイルを点検します。点検の対象は、メールアドレス、内部のホスト名、秘密情報らしい文字列、禁止語句です。
- **禁止語句**：取引先名などは、`koukemo/local/disclosure-terms.txt`に自分で書きます。この場所はGitから外れます。会話には書きません。

## 使えるコマンド

対象のプロジェクトで、次のように呼べます。

```sh
aidlc koukemo-ledger status                    # 台帳の状態
aidlc koukemo-ledger list --type core.goal     # 採択済みの要素（型で絞れる）
aidlc koukemo-ledger adopt-approved            # 承認されたステージの提案を採択する
aidlc koukemo-ledger discard <提案> --reason <理由>   # 採択しない提案を abandoned/ に移して理由を残す
aidlc koukemo-ledger trace                     # たどれない判定基準・成果物・要求・計画・観測を挙げる
aidlc koukemo-ledger seeds                     # 採択を待っている学び（次の意図の種）
aidlc koukemo-ledger disclosure                # 公開範囲
aidlc koukemo-ledger disclosure-check          # 公開前の点検
```

すべてのコマンドと仕組みは[開発環境](development.md)にあります。

## 外す

```sh
claude plugin uninstall koukemo@koukemo-aidlc-workflow
claude plugin marketplace remove koukemo-aidlc-workflow
```

台帳（`koukemo/ledger`）と提案（`koukemo/proposals`）は、プロジェクトに残ります。不要なら、プロジェクトの判断で消します。
