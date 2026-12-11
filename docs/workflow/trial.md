# 試行の手順

ロードマップのR2.6では、公開できる小さな自作プロジェクト一つで、koukemoを通しで試し、気づきを記録します。各ゲートの承認は人が行います。AIが代わりに承認すると、承認と採択の結び付き（[ADR-0005](../adr/0005-adopt-on-audited-approval.md)）を試せないためです。

## 対象のプロジェクトを選ぶ

- 自分で作った、小さなプロジェクトにします。数時間で構想から構築まで通せる大きさが目安です。
- 試行の記録は公開します。業務の情報、個人情報、秘密情報、非公開のリポジトリへの参照を含まないものにします（[公開のための規則](../publication-policy.md)）。
- 新しく作るものでも、既存のものへの機能追加でもかまいません。既存のコードがあると、`reverse-engineering`も通ります。

## 準備

1. 上流の`aidlc`を導入します（[開発環境](../development.md)）。作るプロジェクトでBunを使うなら、単体のBunも導入します（`aidlc`に内蔵のBunはプロジェクトのテストに使えません。[導入](../install.md)）。
2. このリポジトリでプラグインをbuildし、Claude Codeに導入します。

   ```sh
   scripts/check-install.sh     # 使い捨ての設定で、導入の経路を先に確かめる（手元の ~/.claude は変えない）
   scripts/build-dist.sh        # dist/ に build し、ローカルのマーケットプレイスを書く
   claude plugin marketplace add "$PWD/dist"
   claude plugin install koukemo@koukemo-local --scope project   # 対象のプロジェクトのフォルダで実行する
   ```

   `--scope project`は、対象のプロジェクトの`.claude/settings.json`に有効化を書きます。試行の後は`claude plugin uninstall koukemo@koukemo-local`と`claude plugin marketplace remove koukemo-local`で外せます。

3. 対象のプロジェクトで`aidlc config`を実行し、Claude Codeを起動します。セッションの開始時に、プラグインのフックが`aidlc engine plugin sync`を実行して組み込みます。`aidlc engine plugin list`で`koukemo`が`current`になり、`.claude/scopes/koukemo-personal.md`があることを確かめます。`current`でもスコープのファイルが無いことがあります（[#62](https://github.com/koukemo/koukemo-aidlc-workflow/issues/62)）。そのときは`AIDLC_HARNESS_DIR=.claude AIDLC_HARNESS_NAME=claude aidlc engine plugin sync`を実行します。

## 進め方

Claude Codeで`/aidlc`を実行し、何を作るかを書きます。スコープは`koukemo-personal`を選びます（提案されなければ、`koukemo-personal`で進めるよう伝えます）。

ゲートごとに、次を確かめてから承認するか差し戻します。

| ステージ | 作業単位 | 確かめること |
| --- | --- | --- |
| `state-init` | K0.1 | `koukemo/ledger`ができ、`koukemo-ledger-manifest`に検証の結果がある |
| `intent-capture` | K1.1 | `koukemo-goal-intent-map`のGoalが解決方法になっていない。提案ファイルのパスが示される |
| `scope-definition` | K1.2 | すべてのGoalに、ほかの人でも判定できる基準がある |
| `approval-handoff` | K1.3・K0.2 | 退けた案に「やらない」がある。まとめた提案のパスが示される。初回は公開・非公開を尋ねられ、禁止語句を会話に書かないよう案内される |
| `koukemo-decision-capture` | K2.2 | 冒頭の`adopt-approved`で構想の提案が採択される。記録する判断を選ばされる。小さすぎる判断が候補にない |
| `requirements-analysis` | K2.1 | 冒頭の`adopt-approved`で構想のGoalが入る。`koukemo-requirement-goal-links`で、つながらない要求に理由がある |
| `delivery-planning` | K2.3 | Boltごとの計画と、それが追うGoalが示される |
| `code-generation` | K3.1 | 単位ごとに実行と成果物の提案が出る |
| `build-and-test` | K3.2・K3.3 | すべての判定基準に検証か、検証しない理由がある。追跡の点検の助言が出る |
| `observability-setup`・`feedback-optimization` | K4.1 | 運用でしか確かめられない判定基準に、観測の計画と記録がある。観測と判定が分かれている |
| `koukemo-learning-review` | K4.2 | 学びごとに行き先を選ばされる。次の意図の種と見直す判断が示される |
| 次のintentの`intent-capture` | K4.2→K1.1 | 前の学びの種が質問として示される。構想の承認の後、学びが台帳に入る（`aidlc koukemo-ledger list --type core.learning`） |

途中で、次のコマンドで台帳を確かめられます。

```sh
aidlc koukemo-ledger status
aidlc koukemo-ledger list --type core.goal
aidlc koukemo-ledger adopt-approved    # 承認済みのステージの提案だけを採択する
```

一度は差し戻しも試します。差し戻した提案が`koukemo/proposals/rejected/`に移り、台帳に入らないことを確かめます。

## 気づきを記録する

試行のたびに、`docs/trials/<YYYY-MM-DD>-<プロジェクト名>.md`を[書式](../trials/TEMPLATE.md)に沿って書きます。直すべき点はIssueにし、記録からIssueへリンクします。
