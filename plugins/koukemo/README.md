# koukemo（AI-DLCプラグイン）

AI-DLCのワークフローから、目標・判断・検証・観測・学びをMorivyxの台帳へ記録するためのプラグインです。
上流の`aidlc-plugin-create.ts`（v2.12.0）で作った骨格から始めています。現在の`stages/`・`scopes/`・`agents/`は雛形の例で、ロードマップに沿って置き換えます。

- 本体の設計：[フェーズと作業単位](../../docs/workflow/phases-and-work-units.md)
- 作り方と検証：[開発環境](../../docs/development.md)

`hooks/compose.ts`は置きません。`plugin build`が上流の組み込み用フックを各ハーネス向けの出力へ入れます。

本プラグインは非公式の拡張で、Amazon Web Services（AWS）およびAI-DLCの開発チームとは関係がありません。
