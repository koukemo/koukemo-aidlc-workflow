---
type: Roadmap
title: ロードマップ
description: このリポジトリ自体を、フェーズを大きな区分とし作業単位に分けて進める計画。
status: Draft
---

# ロードマップ

ワークフローの作業単位（`K…`）と区別するため、ここでは`R<フェーズ>.<連番>`で呼びます。
各フェーズは、前のフェーズの完了条件を満たしてから始めます。

| フェーズ | 目的 | 完了の条件 |
| --- | --- | --- |
| P0 策定 | 構想、作業単位、公開の規則を決める | 本文書群が揃う |
| P1 骨格 | 検証が通るプラグインの最小形を作る | 上流の`plugin validate`・`plugin test`が通る |
| P2 判断の縦断 | 構想〜開始で、判断が台帳へ採択されるまでを通す | 実例で、承認したDecisionだけが台帳に入る |
| P3 構築の証拠 | 実行・検証・追跡の点検を足す | 実例で、成果物から目標までたどれる |
| P4 運用と学び | 観測と学びで改善の輪を閉じる | 実例で、学びが次のintentの入力になる |
| P5 公開 | 公開の点検を済ませて公開する | リポジトリが公開され、導入手順で第三者が試せる |

## P0 策定（完了）

- [x] R0.1 構想を書く（[構想](concept.md)）
- [x] R0.2 フェーズと作業単位を決める（[フェーズと作業単位](workflow/phases-and-work-units.md)）
- [x] R0.3 Morivyxとの対応を決める（[Morivyxとの対応](workflow/morivyx-mapping.md)）
- [x] R0.4 公開の規則を決める（[公開のための規則](publication-policy.md)）
- [x] R0.5 設計判断を記録する（[ADR](adr/)）

## P1 骨格

- [x] R1.1 上流`v2.12.0`の`aidlc`を、作業用の環境に導入する（[開発環境](development.md)）
- [x] R1.2 `aidlc-plugin-create.ts koukemo plugins/koukemo`で骨格を作る
- [x] R1.3 スコープ`koukemo-personal`の定義と、含める上流ステージを確定する
- [x] R1.4 `plugin validate`・`plugin test`・`plugin build claude`を通す（`scripts/check.sh`）
- [x] R1.5 GitHub Actionsで上の3つを自動で走らせる（`.github/workflows/check.yml`）
- [x] R1.6 Codexでも組み込めるか確認する（`plugin build codex`。`scripts/check.sh`で常に確認）
- [x] R1.7 プラグインの道具（Bun）から`@morivyx/kernel`を読み込めるか確かめ、`@morivyx/kernel`の導入方法と版の固定を決める（[ADR-0004の追記](adr/0004-typescript-ledger-tool.md#追記2026-12-10r17の確認結果)）

## P2 判断の縦断

- [x] R2.1 K0.1 台帳の準備を実装する（`state-init`への追記と`aidlc koukemo-ledger ensure`。[作業単位](workflow/phases-and-work-units.md#k01-台帳の準備)）
- [x] R2.2 台帳を書く道具の形を決める（TypeScriptから`@morivyx/kernel`を呼ぶ。[ADR-0004](adr/0004-typescript-ledger-tool.md)）
- [x] R2.2a-1 固定した版のkernelを1ファイルにまとめて`tools/`へ同梱する仕組みと権利表示を作る（`scripts/vendor-morivyx.sh`）
- [x] R2.2a-2 `tools/koukemo-ledger.ts`で、提案の書き込み・検証・採択を実装する（[開発環境](development.md#台帳の道具)）
- [x] R2.3 K1.1〜K1.3を実装する
  - [x] R2.3a K1.1 目標と意図の分離（`intent-capture`への追記）
  - [x] R2.3b K1.2 成功条件の観測可能化（`scope-definition`への追記。要求の`extends`・`requires`）
  - [x] R2.3c K1.3 着手の判断（`approval-handoff`への追記。構想フェーズの要素を1つの提案にまとめる）
- [x] R2.4 K2.2 設計判断の捕捉ステージを実装する（`koukemo-decision-capture`。上流の制約で開始フェーズの最後に置く）
- [x] R2.5 承認ゲートと採択を結ぶ（承認されなかった提案が台帳に入らないことを試験で確かめる。`adopt-approved`、[ADR-0005](adr/0005-adopt-on-audited-approval.md)）
- [x] R2.6 公開できる小さな自作プロジェクト一つで通しで試し、気づきを記録する
  - [x] R2.6a 試行の準備（ローカルのマーケットプレイス、`scripts/check-install.sh`、[試行の手順](workflow/trial.md)）
  - [x] R2.6b 通しで試し、`docs/trials/`に記録する（[mdtoc](trials/2026-12-10-mdtoc.md)。利用者の指示により各ゲートはAIが判断した。直すべき点は #68〜#74）

## P3 構築の証拠

- [x] R3.1 K3.1 実行と成果物の記録（`record-execution`。単位ごとの提案と、承認済みの提案の付け替え）
- [x] R3.2 K3.2 検証の記録（要求の`covers`、`<ステージ>/<key>`での参照）
- [x] R3.3 K3.3 追跡の点検センサー（初めは助言のみ）
- [x] R3.4 K2.1・K2.3 の接続を足し、追跡の点検で使う

## P4 運用と学び

- [x] R4.1 K4.1 観測の記録
- [x] R4.2 K4.2 学びの振り返りステージ
- [x] R4.3 学びから次のintentを始める流れを実例で試す

## P5 公開

- [x] R5.1 K0.2・K3.4 公開範囲の判定と公開前の点検センサー
- [x] R5.2 [公開のための規則](publication-policy.md)の点検をすべて済ませる（機械でできるものは`scripts/check-publication.sh`で済ませた。秘密情報の検査ツール（gitleaks）での走査と作者本人の最終確認は、R5.4で済ませた）
- [x] R5.3 導入手順と英語の概要を整える
- [x] R5.4 リポジトリを公開する
- [x] R5.5 マーケットプレイス用の情報（`marketplace.json`）を用意する
- [x] R5.6 ホームページの作品一覧に載せる

## 継続して行うこと

- **上流追随**：上流の新しい安定版が出たら、参照しているステージ名・成果物名・プラグイン形式の変更を照合し、`THIRD_PARTY_NOTICES.md`と対象の版を更新する。
- **Morivyx追随**：Morivyxの版が上がったら、使っている概念と入口が変わっていないか確かめる。足りない概念は、まずMorivyx側で判断として起票する。
