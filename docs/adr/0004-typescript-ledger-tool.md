---
type: Architecture Decision Record
title: "ADR-0004: 台帳はTypeScriptの道具からMorivyxのNode.js中核を呼んで書く"
status: Accepted
date: 2026-12-10
---

# ADR-0004: 台帳はTypeScriptの道具からMorivyxのNode.js中核を呼んで書く

## 文脈

作業単位が出す提案を、Morivyxの台帳へ書いて採択する道具が要る（ロードマップR2.2）。
AI-DLCのプラグインは、センサー・doctor・コマンドの実体をTypeScriptの`tools/`として出荷する。
Morivyxには、Node.jsの中核`@morivyx/kernel`（ESM、`changeset`・`proposal-review`・`approval`・`ledger-store`・`decision-creation`・`trace-query`などを`exports`で公開）と、標準機能だけで動くPythonの中核がある。

## 決定

- 台帳を扱う道具はプラグインの`tools/`に置くTypeScriptで作る（仮の名前：`tools/koukemo-ledger.ts`）。
- 道具は`@morivyx/kernel`の公開入口（`exports`に載っているもの）だけを`import`して使う。内部ファイルを直接参照しない。
- センサー（`aidlc-koukemo-trace`、`aidlc-koukemo-disclosure`）とdoctorの点検も同じ道具の関数を使う。

## 検討した選択肢

### MorivyxのPython中核を子プロセスで呼ぶ

却下理由：プラグインの他の道具と言語が分かれ、型の共有と試験が二重になる。利用者にPython 3.14以上の導入も求めることになる。

### TypeScriptからMorivyxのNode.js中核を呼ぶ

採用理由：AI-DLCのプラグインの道具と同じ言語でそろい、上流の試験の仕組みに乗せられる。Morivyxの提案比較・承認照合・ChangeSetの適用を既存の入口で使える。

## 結果と確認事項

- `@morivyx/kernel`は`private`でnpmへ登録されていない。導入はMorivyxの配布アーカイブ（`npm pack`）またはGitHubのタグから行い、版を固定する。
- `@morivyx/kernel`はNode.js `26.13.0`以上を求める。AI-DLCの道具はBunの実行環境（ネイティブ導入では`aidlc`に内蔵）で動くため、Bunから読み込めるかをP1で確かめる（ロードマップR1.7）。読み込めない場合は、TypeScriptの道具からNode.jsの子プロセスとして中核を呼ぶ形に切り替え、その判断を追記する。
- Morivyxは「Node.jsの全機能の独立適合は未完了」としている。使う入口は、Python中核との適合検査がある範囲を優先する。
