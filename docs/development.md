---
type: Development Guide
title: 開発環境
description: プラグインの検証に使う上流aidlcの導入手順と確認方法。
---

# 開発環境

## 上流 aidlc の導入

プラグインの検証（`plugin validate`・`plugin test`・`plugin build`）には、上流の`aidlc`を使います。
対象の版は`2.12.0`に固定します（[外部依存の表示](../THIRD_PARTY_NOTICES.md)）。

macOS・Linux・WSLでは、インストーラを直接パイプで実行せず、取得して照合してから実行します。

```sh
mkdir -p /tmp/aidlc-dl && cd /tmp/aidlc-dl
gh release download v2.12.0 -R awslabs/aidlc-workflows -p install.sh -p checksums.txt
grep ' install.sh$' checksums.txt | sha256sum -c -
sh ./install.sh --version 2.12.0 --yes
```

- インストーラは、実行ファイルとランタイムのSHA-256を`checksums.txt`と照合します。
- 導入先は利用者の領域だけです：`~/.local/bin/aidlc`と`~/.local/share/aidlc/`。
- `--profile`を付けない限り、シェルの設定ファイルは変更しません。`~/.local/bin`が`PATH`にない場合は自分で追加します。
- Bun・Node.jsは不要です（`aidlc`に実行環境が含まれます）。

## 導入の確認

```sh
aidlc --version
# aidlc 2.12.0 (runtime 2.12.0)

scratch=$(mktemp -d) && git -C "$scratch" init -q
aidlc config --project-dir "$scratch" --harness claude --yes
(cd "$scratch" && aidlc doctor)
```

`doctor`は`0 problems`になれば導入できています。一時プロジェクトでは、次の警告が出ますが問題ありません。

- フックがまだ実行されていない（Claude Codeをそのフォルダで開いていないため）
- `aidlc/`・`.claude/`などがGitで追跡されていない

## 確認の記録

| 日付 | 環境 | aidlc | 結果 |
| --- | --- | --- | --- |
| 2026-12-10 | Linux x64（Ubuntu） | 2.12.0（runtime 2.12.0） | `doctor`：0 problems、4 warnings（上記の一時プロジェクト由来）、Framework integrity 12件成功 |

## プラグインの骨格と検証

プラグインの本体は`plugins/koukemo/`にあります。骨格は上流の`aidlc-plugin-create.ts`で作りました。

`aidlc`の実行ファイルはBunで作られており、環境変数`BUN_BE_BUN=1`を付けるとBunとして動きます。
上流の道具（`.ts`）は、別にBunを入れずにこれで実行できます。

```sh
AIDLC_HOME=~/.local/share/aidlc/versions/2.12.0
TOOLS=$AIDLC_HOME/runtime/claude/.claude/tools

# 骨格の作成（作成済み。対象が空でないと拒否される）
BUN_BE_BUN=1 $AIDLC_HOME/aidlc $TOOLS/aidlc-plugin-create.ts koukemo plugins/koukemo

# 検証
aidlc engine plugin validate plugins/koukemo
```

`validate`では、`hooks/compose.ts`がないという警告が1件出ます。`plugin build`が自動で補うため、対応は要りません。
