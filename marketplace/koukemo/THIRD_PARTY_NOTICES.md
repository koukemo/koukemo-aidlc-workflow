---
type: Third Party Notices
title: 外部依存とライセンスの表示
description: 組み合わせる上流プロジェクトと、その条件の扱いを示す。
---

# 外部依存とライセンスの表示

| 名前 | 使い方 | ライセンス | 同梱 |
| --- | --- | --- | --- |
| [AI-DLC Workflows](https://github.com/awslabs/aidlc-workflows) `v2.12.0` | プラグインの組み込み先。ステージ名・成果物名・プラグイン形式を参照する | `MIT-0` | 配布用のbuildに、上流の`plugin build`が入れる組み込み用フックだけを含む（下記） |
| [Morivyx](https://github.com/koukemo/morivyx) コミット`b471be4`（`scripts/morivyx-pin.env`） | 判断と証拠を記録する台帳。Node.jsの中核`@morivyx/kernel`をTypeScriptから呼び出す | `Apache-2.0` | **する**（下記） |
| [yaml](https://github.com/eemeli/yaml) `2.9.1`（Morivyxの依存） | kernelのYAMLの読み書き | `ISC` | **する**（下記） |
| Unicode 16.0.0の正規化データ（Morivyx kernelに含まれる） | 文字の正規化 | Unicode License V3 | **する**（下記） |

## 同梱しているもの

`plugins/koukemo/tools/koukemo-vendor/morivyx-kernel.js`は、固定した版のMorivyx kernel（Unicodeの正規化データを含む）を、aidlc内蔵のBunで1ファイルにまとめたものです。依存の`yaml`はまとめず、Morivyxのロックファイルどおりのパッケージを`node_modules/yaml/`に同梱します（kernelが実行時に`yaml`の内部ファイルを読むため）（[ADR-0004](docs/adr/0004-typescript-ledger-tool.md)）。まとめると元のコメントの権利表示が残らないため、同じフォルダに次を置きます。

| ファイル | 内容 |
| --- | --- |
| `LICENSE.morivyx`・`NOTICE.morivyx` | MorivyxのApache License 2.0と権利表示 |
| `LICENSE.yaml`・`node_modules/yaml/LICENSE` | `yaml`のISCライセンス |
| `node_modules/yaml/` | `yaml`のパッケージ（`package.json`・`dist/`） |
| `LICENSE.unicode` | Unicode License V3（kernelの`unicode-nfc.js`から抜き出したもの） |
| `morivyx.core@0.2.yaml` | MorivyxのCore Schema 0.2の定義（Apache-2.0。台帳の初期化に使う） |
| `vendor.json` | 由来（リポジトリ、コミット、`yaml`の版、作成に使ったaidlcとBunの版、入口、SHA-256） |

同梱物は`scripts/vendor-morivyx.sh`で作り、CIで固定した版から作り直して一致を確かめます。手で編集しません。

## 配布用のbuildに含むもの

`marketplace/koukemo/`は、Claude Codeのマーケットプレイスから導入するための、build済みのプラグインです（[ADR-0007](docs/adr/0007-ship-built-plugin.md)）。`scripts/build-marketplace.sh`が上流`v2.12.0`の`aidlc-plugin-build.ts`で作ります。CIで作り直して一致を確かめます。手で編集しません。

| ファイル | 由来 |
| --- | --- |
| `hooks/compose.ts` | AI-DLC Workflows `v2.12.0`の組み込み用フック。上流の`plugin build`が、変えずに入れる（`MIT-0`） |
| `hooks/hooks.json`・`.claude-plugin/`・`.aidlc-plugin-projection.json` | 上流の`plugin build`が作る設定 |
| `LICENSE`・`NOTICE`・`THIRD_PARTY_NOTICES.md` | このリポジトリの直下から写す（導入される先にも置くため） |
| そのほか | `plugins/koukemo/`の中身（同梱したMorivyx kernelと`yaml`を含む。上記） |

## 扱いの方針

- AI-DLCは本リポジトリに同梱せず、利用者の環境に導入したものを使います。例外は、配布用のbuildに上流が入れる組み込み用フックだけです。
- AI-DLCの文章やコードを本リポジトリへ写す場合は、`MIT-0`により帰属表示は不要ですが、写した箇所の近くに出典（ファイルのパスと版）を書きます。
- AI-DLCの仕様書PDFなど`assets/`配下の資料は写しません。
- 新しい外部依存を足すときは、この表へ名前・版・ライセンス・同梱の有無を追記します。
