# koukemo（AI-DLCプラグイン）

AI-DLCのワークフローから、目標・判断・検証・観測・学びをMorivyxの台帳へ記録するためのプラグインです。
上流の`aidlc-plugin-create.ts`（v2.12.0）で作った骨格から始めています。

| 場所 | 中身 |
| --- | --- |
| `contributions/` | 上流のステージへの追記（作業単位K0〜K4） |
| `stages/` | 新ステージ`koukemo-decision-capture`（K2.2）・`koukemo-learning-review`（K4.2） |
| `scopes/` | 個人開発向けのスコープ`koukemo-personal` |
| `memory/templates/` | 追記と新ステージの成果物のテンプレート |
| `sensors/`・`tools/` | 追跡の点検（K3.3）と公開前の点検（K3.4）のセンサー、台帳の道具`koukemo-ledger`、公開範囲の道具`koukemo-disclosure.ts` |
| `tests/` | 台帳の道具の試験と、組み込み後の期待値 |

- 本体の設計：[フェーズと作業単位](../../docs/workflow/phases-and-work-units.md)
- 作り方と検証：[開発環境](../../docs/development.md)

`hooks/compose.ts`は置きません。`plugin build`が上流の組み込み用フックを各ハーネス向けの出力へ入れます。

本プラグインは非公式の拡張で、Amazon Web Services（AWS）およびAI-DLCの開発チームとは関係がありません。
