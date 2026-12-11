---
type: Mapping
title: Morivyxとの対応
description: AI-DLCの成果物・ゲートと、Morivyxの概念・面の対応。
status: Draft
---

# Morivyxとの対応

Morivyxは、記録を混同してはいけない4つの面に分けます。各作業単位がどの面へ書くかを固定し、「計画した」「実行した」「観測した」「正しいと判断した」を一つの状態に潰さないようにします。

| Morivyxの面 | 問い | 概念 | 書く作業単位 |
| --- | --- | --- | --- |
| Normative | 何を望み、何を選び、何をする予定か | Goal, Intent, Decision, Plan | K1.1, K1.3, K2.2, K2.3 |
| Actual | 実際に何を行い、何が生まれたか | Execution, Artifact | K3.1, K2.1（要求文書の参照） |
| Evidential | 何を、どの方法で観測・評価したか | Verification, Observation | K3.2, K4.1 |
| Epistemic | 何を知っていると主張し、理解がどう変わったか | Knowledge, Learning | K2.2（根拠）, K4.2 |

補助概念：Context・Actor（K0.1）、Constraint（K0.2）、Criterion（K1.2）、Option（K1.3、K2.2）。

## AI-DLCの仕組みとの対応

| AI-DLC | Morivyx | 扱い |
| --- | --- | --- |
| intent（一つのワークフロー） | Context | 一つのintentを一つのContextとして、記録をまとめる単位にする |
| 承認ゲートでの人の承認 | ChangeSetの採択 | 承認と採択を同じ操作にする。採択の由来に承認者とゲートを残す |
| ステージの成果物（Markdown） | Artifact | 成果物はAI-DLC側が正本。Morivyxはパスと検査値と版だけを持つ |
| 学習レビューの根拠マップ（HTML） | 台帳の版・要素・関係を参照 | 人が監査する点を、判断と根拠の関係や原記録への参照と一緒に表示する。図は読み取った台帳の根の検査値を記録する |
| レビューの指摘 | 記録しない | 指摘の結果として変わった判断だけをDecisionの改訂として残す |
| 監査ログ | 記録しない | AI-DLC側に残る。Morivyxへ写さない |
| 上流の学び（learnings） | 記録しない（参照のみ） | ワークフローの規則を育てる仕組みのため。K4.2の入力として読む |
| 差し戻し（loopback） | 提案の置き換え | 採択前の提案は捨てて作り直す。採択後の判断を変えるときは`supersedes`で新しいDecisionにする |

## Morivyxの原則から来る制約

- **記録は問いに答えるものだけ**：作業単位ごとに「どの問いに答えるか」を持ち、答えない記録は提案しない。
- **AIの非公開の思考過程は記録しない**：結論、参照した根拠、入力の版、使ったモデルや規則、検証結果だけを残す。
- **採択済みの判断・観測・検証は壊さない**：変更は新しい記録と`supersedes`で表す。
- **プラグインは提案し、中核が採択する**：本プロジェクトはMorivyxから見て一つのプラグインです。正本を直接書きません。

## 確認が要る点

- （確認済み）MorivyxのCore 0.2には、Goal・Intent・Decision・Plan・Execution・Artifact・Verification・Observation・Knowledge・Learningに加え、Actor・Context・Constraint・Criterion・Option・ExternalSourceの型と、`interprets`・`addresses`・`selects`・`evaluates`などの関係がある。作業単位で使う概念はすべて型として表せる。
- 高水準の作成・更新の入口があるのはDecisionだけで、ほかの型はChangeSetと候補要素を組み立てて提案する（`koukemo-ledger.ts`）。
- 一つのリポジトリで複数のintentを回したとき、台帳を一つにするか、intentごとに分けるか。
