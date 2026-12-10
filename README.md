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

> 現在は**策定段階**です。動くプラグインはまだありません。進め方は[ロードマップ](docs/roadmap.md)を参照してください。

## 文書

| 文書 | 内容 |
| --- | --- |
| [構想](docs/concept.md) | 何のために、何を組み合わせるか |
| [フェーズと作業単位](docs/workflow/phases-and-work-units.md) | ワークフローの本体。フェーズごとの作業単位と成果物 |
| [Morivyxとの対応](docs/workflow/morivyx-mapping.md) | AI-DLCの成果物とMorivyxの概念の対応 |
| [公開のための規則](docs/publication-policy.md) | 公開できる形を保つための持ち込み禁止事項と点検 |
| [ロードマップ](docs/roadmap.md) | このリポジトリ自体をフェーズと作業単位で進める計画 |
| [設計判断（ADR）](docs/adr/) | フォークしない理由、提案のみの書き込み、ライセンスと名前 |

## English summary

koukemo-aidlc-workflow is a personal, work-in-progress **third-party plugin** for
[AI-DLC Workflows](https://github.com/awslabs/aidlc-workflows). It keeps the AI-DLC core
untouched and adds stages and stage contributions that record goals, decisions,
verifications, observations and learnings into a [Morivyx](https://github.com/koukemo/morivyx)
semantic graph. Writes are proposals only; a human approval gate adopts them.
Documentation is in Japanese.

## 上流との関係

- 本プロジェクトは個人による非公式の拡張です。Amazon Web Services（AWS）およびAI-DLCの開発チームとは関係がなく、承認も受けていません。
- 「AI-DLC」「AWS」の名称は、対象を説明するためだけに使っています。
- 対象とする上流の版は`v2.12.0`（2026-12-10時点の最新安定版）です。上流の利用条件は[外部依存の表示](THIRD_PARTY_NOTICES.md)にまとめています。

## ライセンス

このリポジトリの独自の文書とコードは[Apache License 2.0](LICENSE)です。[権利表示](NOTICE)も参照してください。
