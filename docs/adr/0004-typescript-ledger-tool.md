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

## 追記（2026-12-10、R1.7の確認結果）

### 確かめたこと

aidlc 2.12.0に内蔵のBun（1.4.4。Node.js互換の版は`26.3.0`と報告）で、Morivyx `b471be4`の`@morivyx/kernel`を確かめた。

| 確認 | 結果 |
| --- | --- |
| 導入したkernelで、判断のサンプルを検証・読取 | Node.js 26.15.0と出力が完全に一致 |
| Morivyxのkernel試験のうち、台帳の道具が使う入口の23ファイル | Node.js：362件すべて成功。Bun：239件中223件成功、16件失敗 |
| Bunでの失敗16件の内訳 | すべて`morivyx` CLIを子プロセスで起動する試験。CLIはNode.jsの版を検査しており、Bunが報告する`26.3.0`を要件未満として起動を拒否した（設計どおりの動作）。ライブラリの入口の試験はすべて成功 |
| kernelと`yaml`をBunで1ファイルにまとめる | 約540KB。同じ入力から2回作って同じSHA-256になった |
| まとめたファイルを`node_modules`のない場所からBunで読む | Node.jsでの検証・読取の結果と一致 |

`scripts/check-morivyx-bun.sh`で、上の最後の3点（基準作成・まとめと再現性・隔離した場所での一致）をCIでも毎回確かめる。

### 決めたこと

- **道具からはライブラリの入口だけを使う。** `morivyx` CLIはBunの下では動かないため呼ばない。
- **導入方法：kernelを1ファイルにまとめてプラグインに同梱する。** 組み込み後の道具は利用者のプロジェクトの`.<harness>/tools/`に置かれるため、`npm install`を前提にすると利用者のプロジェクトに`node_modules`が要る。まとめたファイルを`tools/`配下に同梱すれば、利用者側の導入は不要になる。
- **版の固定：Morivyxはコミットの完全なSHAで固定する**（`scripts/morivyx-pin.env`）。`@morivyx/kernel`は同じ`0.1.0`でもタグと`main`で内容が違うため、パッケージ版では固定しない。依存の`yaml`は、そのコミットの`package-lock.json`の版（2.9.1）になる。
- **同梱するときは権利表示を横に置く。** まとめたファイルではコメントの著作権表示が残らないため、MorivyxのLICENSE・NOTICE、`yaml`のLICENSE（ISC）、Unicodeの利用条件をまとめたファイルと同じ場所に置き、`THIRD_PARTY_NOTICES.md`へ追記する。同梱の仕組みはR2.2aで作る。

### 残る注意

- Bunが報告するNode.js互換の版はNode.js本体の版ではない。Morivyxが将来、ライブラリの入口でも版を検査するようになった場合は、この判断を見直す。

## 訂正（2026-12-10、#18）

上の追記の「まとめたファイルを`node_modules`のない場所からBunで読む」確認は、**隔離できていなかった**。

- Morivyxの`yaml-reader.js`は、読み込み時に`createRequire(...).resolve("yaml")`で`yaml`の内部ファイルを実行時に解決する。1ファイルにまとめてもこの解決は残る。
- 確認が通っていたのは、Bunの自動インストールが実行時にnpmから`yaml@2.9.1`を取得していたためだった。自動インストールを止める`--no-install`を付けると`Cannot find package 'yaml'`で失敗する。`bun test`は自動インストールをしないため、R2.2a-2の試験で発覚した。

直した内容：

- `yaml`はまとめずに外部依存とし（`bun build --external yaml`）、Morivyxのロックファイルどおりに入れた`yaml`パッケージ（`package.json`・`LICENSE`・`dist/`）を`tools/koukemo-vendor/node_modules/yaml/`に同梱する。`yaml`の複製は1つになり、Node.jsで導入したときと同じ形になる。
- 確認スクリプトでコードを動かすときは、すべて`--no-install`を付ける。
- `scripts/check-morivyx-bun.sh`は、同梱フォルダだけを写した場所で読み、同梱した`yaml`の版と中身がロックファイルどおりに入れたものと一致することも確かめる。`scripts/check.sh`は、組み込み後の`tools/koukemo-vendor/node_modules/yaml`の有無も確かめる。

「ライブラリの入口はBunで動き、CLIは版の検査で動かない」という結果と、同梱する方針は変わらない。
