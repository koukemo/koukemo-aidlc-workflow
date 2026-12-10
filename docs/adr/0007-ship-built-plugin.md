---
type: Architecture Decision Record
title: "ADR-0007: build済みのプラグインをリポジトリに含めて配布する"
status: Accepted
date: 2026-12-10
---

# ADR-0007: build済みのプラグインをリポジトリに含めて配布する

## 文脈

AI-DLCのプラグインは、そのままではClaude Codeに導入できません。上流の`aidlc-plugin-build.ts`がハーネスごとにbuildし、次のものを加えて、はじめて導入できる形になります。

- Claude Codeのプラグインの設定（`.claude-plugin/`）
- セッションの開始時に組み込みを行うフック（`hooks/`）

これまでは、利用者がこのリポジトリを取得して`scripts/build-dist.sh`でbuildし、ローカルのマーケットプレイスから導入していました。導入の前に、上流の道具を使ったbuildが必要でした。

上流のbuildは、出力の中に自前の`marketplace.json`（`source: "."`）を書きます。build出力をそのまま配布する前提で作られています。buildは決定的で、同じ入力から2回buildすると、出力は完全に一致しました（R5.5で確認）。

## 決定

- Claude Code用のbuild出力を`marketplace/koukemo/`としてリポジトリに含めます。直下の`.claude-plugin/marketplace.json`（マーケットプレイス名`koukemo-aidlc-workflow`）から参照します。利用者は、`claude plugin marketplace add koukemo/koukemo-aidlc-workflow`と`claude plugin install koukemo@koukemo-aidlc-workflow`だけで導入できます。
- `marketplace/koukemo/`は`scripts/build-marketplace.sh`だけで作り、手で編集しません。`plugins/koukemo/`を変えたら、同じ変更で作り直します。
- `scripts/check.sh`の段階6で、CIが作り直し、含めたものと一致するか、直下のマーケットプレイスの版がプラグインの版と同じかを確かめます。
- 上流のbuildは決まったフォルダしか写しません。導入される先にもライセンスと権利表示があるように、`LICENSE`・`NOTICE`・`THIRD_PARTY_NOTICES.md`を写します。
- build出力には、上流の組み込み用フック`hooks/compose.ts`（`MIT-0`）が入ります。外部依存の表示に、配布用のbuildに含むものとして記します。
- Codex用のbuild出力は含めません。Codexへの導入の経路をまだ確かめていないためです。

## 検討した選択肢

### 利用者が手元でbuildする（これまでのまま）

導入の手順が長くなります。利用者が上流の道具の使い方を知っている必要もあります。マーケットプレイスへの登録（R5.5）の目的に合わないので、選びませんでした。手元で変えたものを試す経路としては残します。

### build出力を別のブランチに置き、CIが書き込む

mainに生成物が入りません。しかし、CIにリポジトリへの書き込みの権限が要ります。マーケットプレイスからブランチを指す書き方への依存も増えます。生成物を含める同梱物の扱い（Morivyx kernel、[ADR-0004](0004-typescript-ledger-tool.md)）と同じく、作り直して一致を確かめる方式にそろえました。

## 結果

- `plugins/koukemo/`を変える変更は、`marketplace/koukemo/`の作り直しも含みます。忘れるとCIが失敗します。
- 上流の版を上げると、build出力（特に`hooks/compose.ts`）が変わります。上流追随の変更で、同時に作り直します。
- 公開の点検（`scripts/check-publication.sh`）は、`marketplace/koukemo/`も走査します。
