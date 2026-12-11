---
type: Project Overview
title: koukemo-aidlc-workflow
description: AI-DLCのワークフローへ、Morivyxによる判断と証拠の記録を追加するプラグインの設計と実装。
---

# koukemo-aidlc-workflow

AI-DLC（AI-Driven Development Life Cycle）のワークフローに、[Morivyx](https://github.com/koukemo/morivyx)で
「何を目指し、何を選び、何で確かめ、何を学んだか」を記録する仕組みを足すための個人プロジェクトです。

- AI-DLCの本体には手を入れず、上流が用意している**プラグイン機構**（ステージの追加と、既存ステージへの追記のみ）で作ります。
- Morivyxは**提案だけを書き**、人がAI-DLCの承認ゲートで認めたものだけを台帳へ採択します。
- 業務の設定や資料を持ち込まず、公開できる形だけで組み立てます。

> 現在は**試行段階**で、公開しています。作業単位K0〜K4はすべて実装し、上流`v2.12.0`の道具と本物の監査記録で検査しています。実際のプロジェクトでの通しの試行と、公開の準備を進めています（[ロードマップ](docs/roadmap.md)）。

## できること

- 構想で、目標（Goal）と解決方法を分け、判定基準と「やるかどうか」の判断を記録します。
- 開始で、要求・計画を目標へつなぎ、設計判断を案と根拠ごとに記録します。
- 構築で、実行と成果物を版ごとに記録し、判定基準に対する検証を残します。たどれない判定基準や成果物はセンサーが知らせます。
- 運用で、観測を証拠として残し、学びを次のintentの種にします。
- 公開するプロジェクトでは、公開前に個人情報・秘密情報・内部の名前が入っていないかを点検します。

## Morivyxをプロジェクトに組み込む

対象はAI-DLC Workflowsの `aidlc v2.12.0` と、Gitで管理しているプロジェクトです。プラグインにはMorivyxの中核が同梱されています。上流の導入と検査値の照合は、[導入と使い方](docs/install.md)を参照してください。

```sh
claude plugin marketplace add koukemo/koukemo-aidlc-workflow
cd <対象のプロジェクト>
claude plugin install koukemo@koukemo-aidlc-workflow --scope project
aidlc config
```

Claude Codeを起動すると、セッション開始時にAI-DLCへプラグインが組み込まれます。`aidlc engine plugin list` で `koukemo` が `current` と表示されることを確認し、`/aidlc` から `koukemo-personal` で進めます。初期化ステージが `koukemo/ledger` に台帳を用意します。組み込み済みのプロジェクトで台帳を手動で準備する場合は、`aidlc koukemo-ledger ensure` を実行します。

人がステージを承認した提案は、後続の `adopt-approved` で台帳へ採択されます。`aidlc koukemo-ledger status` で台帳の版と検査値を確認できます。

## Morivyxを使う場合と使わない場合

| 確認したいこと | Morivyxなし（標準のAI-DLC） | Morivyxあり（このプラグイン） |
| --- | --- | --- |
| 何を選び、なぜ選んだか | ステージの成果物と承認履歴を読み合わせる | 採択した判断から、比較した案と根拠の資料をたどる |
| 何を実際に確かめたか | 判定基準とテスト結果を成果物ごとに照合する | 判定基準から検証結果をたどり、`trace` でつながっていない箇所を確認する |
| 後から判断を見直す | 関連する成果物を探し、当時の記述を確認する | 学習レビューの根拠マップで、監査する点と該当する記録を同じ画面から確認する |

### 根拠マップを開く

学習レビューでは、何を決めたか、監査でどこを見るか、Morivyxのどのつながりで確かめられるかを記録します。生成されたHTMLでは、判断を選び、根拠・異論・別案の枝から原記録に進めます。図は拡大縮小と移動ができます。

手動で作成する場合は、`aidlc koukemo-ledger audit-index` の版と関係を使って説明を用意し、`aidlc koukemo-ledger audit-report --guide <説明.json> --output <根拠マップ.html>` を実行します。説明の書式と各項目は[根拠マップの説明書式](plugins/koukemo/tools/koukemo-audit-guide.md)を参照してください。

## 文書

| 文書 | 内容 |
| --- | --- |
| [導入と使い方](docs/install.md) | 導入の手順、始め方、記録されるもの、コマンド |
| [構想](docs/concept.md) | 何のために、何を組み合わせるか |
| [フェーズと作業単位](docs/workflow/phases-and-work-units.md) | ワークフローの本体。フェーズごとの作業単位と成果物 |
| [Morivyxとの対応](docs/workflow/morivyx-mapping.md) | AI-DLCの成果物とMorivyxの概念の対応 |
| [開発環境](docs/development.md) | 検査の方法と、台帳の道具の仕組み |
| [公開のための規則](docs/publication-policy.md) | 公開できる形を保つための持ち込み禁止事項と点検 |
| [ロードマップ](docs/roadmap.md) | このリポジトリ自体をフェーズと作業単位で進める計画 |
| [設計判断（ADR）](docs/adr/) | フォークしない理由、提案のみの書き込み、承認と採択の結び付けなど |

## English

koukemo-aidlc-workflow is a personal, **unofficial third-party plugin** for
[AI-DLC Workflows](https://github.com/awslabs/aidlc-workflows) `v2.12.0`. It leaves the AI-DLC
core untouched and, through the upstream plugin mechanism only (new stages and contributions
to existing stages), records **goals, decisions, verifications, observations and learnings**
into a [Morivyx](https://github.com/koukemo/morivyx) ledger kept inside your project
(`koukemo/ledger`).

- **Proposals only.** Stages write proposals to `koukemo/proposals/`. A proposal enters the
  ledger only after a person approves the stage at its AI-DLC approval gate; the approval is
  read from the AI-DLC audit trail. Rejected proposals are never adopted.
- **What it records.** Goals kept apart from solutions, success criteria and the go decision
  (ideation); requirement and plan links and design decisions with their options and evidence
  (inception); executions, artifacts and verifications against the criteria (construction);
  observations as evidence and learnings that seed the next intent (operation).
- **Checks.** An advisory trace sensor reports criteria without a verification and other
  untraceable elements. For projects marked public, a pre-publication sensor reports e-mail
  addresses, internal host names, secret-looking strings and your own forbidden terms, masked.
- **Scope.** The `koukemo-personal` scope is a light path for personal projects; the
  contributions also apply when core stages run under other scopes.

### Quick start

```sh
# 1. Install the upstream aidlc v2.12.0 after checking its checksum
gh release download v2.12.0 -R awslabs/aidlc-workflows -p install.sh -p checksums.txt
grep ' install.sh$' checksums.txt | sha256sum -c -
sh ./install.sh --version 2.12.0 --yes

# 2. Add this repository as a Claude Code marketplace and install the plugin into your project
claude plugin marketplace add koukemo/koukemo-aidlc-workflow
cd <your-project>
claude plugin install koukemo@koukemo-aidlc-workflow --scope project
aidlc config
```

Then run `/aidlc` in Claude Code, describe what to build, and choose the `koukemo-personal`
scope. Useful commands: `aidlc koukemo-ledger status`, `list --type core.goal`, `trace`,
`seeds`, `disclosure-check`. A Codex build is produced as well, but its install path has not
been verified yet.

The documentation is in Japanese. The project is not affiliated with, endorsed by, or
sponsored by Amazon Web Services, Inc. or its affiliates.

## 上流との関係

- 本プロジェクトは個人による非公式の拡張です。Amazon Web Services（AWS）およびAI-DLCの開発チームとは関係がなく、承認も受けていません。
- 「AI-DLC」「AWS」の名称は、対象を説明するためだけに使っています。
- 対象とする上流の版は`v2.12.0`（2026-12-10時点の最新安定版）です。上流の利用条件は[外部依存の表示](THIRD_PARTY_NOTICES.md)にまとめています。

## ライセンス

このリポジトリの独自の文書とコードは[Apache License 2.0](LICENSE)です。[権利表示](NOTICE)も参照してください。
