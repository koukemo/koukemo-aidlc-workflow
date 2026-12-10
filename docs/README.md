---
type: Documentation Index
title: 文書の入口
description: koukemo-aidlc-workflowの文書一覧。
---

# 文書の入口

## 使う

- [導入と使い方](install.md)

## 構想と本体

- [構想](concept.md)
- [フェーズと作業単位](workflow/phases-and-work-units.md)
- [Morivyxとの対応](workflow/morivyx-mapping.md)
- [試行の手順](workflow/trial.md)（記録は[trials/](trials/TEMPLATE.md)）

## 進め方と規則

- [ロードマップ](roadmap.md)
- [開発環境](development.md)
- [公開のための規則](publication-policy.md)
- [貢献の方法](../CONTRIBUTING.md)

## 設計判断

- [ADR-0001: フォークせずプラグインとして作る](adr/0001-plugin-over-fork.md)
- [ADR-0002: 台帳へは提案だけを書き、承認ゲートで採択する](adr/0002-morivyx-proposals-only.md)
- [ADR-0003: ライセンスと名前](adr/0003-license-and-naming.md)
- [ADR-0004: 台帳はTypeScriptの道具からMorivyxのNode.js中核を呼んで書く](adr/0004-typescript-ledger-tool.md)
- [ADR-0005: 監査記録の承認を根拠に採択する](adr/0005-adopt-on-audited-approval.md)
- [ADR-0006: 学びは次のintentの構想と一緒に採択する](adr/0006-learnings-adopted-with-next-intent.md)
- [ADR-0007: build済みのプラグインをリポジトリに含めて配布する](adr/0007-ship-built-plugin.md)
