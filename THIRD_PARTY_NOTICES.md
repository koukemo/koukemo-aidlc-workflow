---
type: Third Party Notices
title: 外部依存とライセンスの表示
description: 組み合わせる上流プロジェクトと、その条件の扱いを示す。
---

# 外部依存とライセンスの表示

| 名前 | 使い方 | ライセンス | 同梱 |
| --- | --- | --- | --- |
| [AI-DLC Workflows](https://github.com/awslabs/aidlc-workflows) `v2.12.0` | プラグインの組み込み先。ステージ名・成果物名・プラグイン形式を参照する | `MIT-0` | しない |
| [Morivyx](https://github.com/koukemo/morivyx) コミット`b471be4`（`scripts/morivyx-pin.env`） | 判断と証拠を記録する台帳。Node.jsの中核`@morivyx/kernel`をTypeScriptから呼び出す | `Apache-2.0` | しない |

## 扱いの方針

- どちらも本リポジトリには同梱せず、利用者の環境に導入したものを使います。
- AI-DLCの文章やコードを本リポジトリへ写す場合は、`MIT-0`により帰属表示は不要ですが、写した箇所の近くに出典（ファイルのパスと版）を書きます。
- AI-DLCの仕様書PDFなど`assets/`配下の資料は写しません。
- 新しい外部依存を足すときは、この表へ名前・版・ライセンス・同梱の有無を追記します。
