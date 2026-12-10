---
type: Architecture Decision Record
title: "ADR-0006: 学びは次のintentの構想と一緒に採択する"
status: Accepted
date: 2026-12-10
---

# ADR-0006: 学びは次のintentの構想と一緒に採択する

## 文脈

学びの振り返り（K4.2、`koukemo-learning-review`）は、運用フェーズの最後のステージです。このステージの承認ゲートの後には、同じintentのステージがありません。[ADR-0005](0005-adopt-on-audited-approval.md)の`adopt-approved`は、どこかのステージの始めで呼ばれ、監査記録の承認を根拠に採択します。そのため、最後のステージの提案を採択する機会は、次のintentの中にしかありません。

R4.3で、2つのintentを作って確かめました。`aidlc engine audit history`は、選んでいるintentの監査記録だけを読みます（上流v2.12.0の`readActiveAuditShardEvents`）。intentを明示して指定する引数はありません。範囲を固定する仕組み（`withWorkPinned`）も、上流の内部からしか使えません。次のintentからは、前のintentの`GATE_APPROVED`が見えません。そのため、K4.2で想定した「次のintentの`state-init`で採択する」は成り立ちませんでした。

## 決定

- 学びの振り返りの要求に`adoptedWith: "approval-handoff"`を付けます。これで、提案は単独では採択されません。
- 次のintentの`intent-capture`で`aidlc koukemo-ledger seeds`を実行します。採択を待っている学びの提案があれば、その要求`koukemo-learning-review.json`を`extends`で取り込みます。取り込みは、人が種を受け入れたかどうかに関わらず行います。学びを失わないためです。
- 学びは、次のintentの構想の提案（`approval-handoff`）と一緒に、そのintentのゲートの承認で採択します。判断の根拠は、選んでいるintentの監査記録だけです。
- 学びの提案には、新しいGoalを入れません。種は、学びの`recommendedChange`に`Seed:`で始めて書きます。次の`intent-capture`は、種を質問として示します。人が受け入れた種だけを、`[Q<n>]`を出典とするGoalにし、学びからの`triggers`でつなぎます。
- 前のintentの監査記録を直接読むことはしません。監査記録のファイルの書式（分割・写し）は上流の内部の扱いで、変わりうるためです。

## 検討した選択肢

### 前のintentの監査記録のファイルを直接読む

監査記録の書式は文書（`audit-format.md`）にあります。しかし、記録の分割や写しの扱いは上流の内部で決まり、読み手を上流の読み出しに限るように作られています。追随の負担が大きいので選びませんでした。

### 一時的に前のintentを選び直して読む

選んでいるintentは、作業中の会話にも結び付いています。台帳の道具が勝手に切り替えると、ほかの作業を乱すおそれがあります。選びませんでした。

### 学びの提案に種のGoalを入れる

前のintentの承認をそのまま種のGoalにも及ぼせます。しかし、次のintentで人が断った種も、取り込みによってGoalとして採択されてしまいます。さらに、`scope-definition`の`requires`が、そのGoalにまで判定基準を求めます。選びませんでした。

## 結果

- 学びは、前のintentの学びの振り返りと、次のintentの構想の承認の、2回にわたって人の目を通ります。
- 次のintentを始めない限り、学びは提案のまま残ります。必要なら、手で`adopt`できます。
- `scripts/check.sh`の段階4eで、本物の監査記録を使い、2つのintentにまたがる流れを確かめます。前提（次のintentから前のintentのゲートが見えない）も同じ段階で確かめます。上流が変わって前提が崩れたら、そこで失敗します。
