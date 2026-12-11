---
type: Workflow Specification
title: フェーズと作業単位
description: koukemo-aidlc-workflowの本体。AI-DLCの5フェーズを大きな区分とし、各フェーズに足す作業単位を定める。
status: Draft
upstream: awslabs/aidlc-workflows v2.12.0
---

# フェーズと作業単位

## 読み方

- **フェーズ**は上流AI-DLCの5区分（初期化・構想・開始・構築・運用）をそのまま使います。プラグインはフェーズを増やせないためです。
- **作業単位**は本プロジェクトが足す一まとまりの作業で、`K<フェーズ番号>.<連番>`で呼びます。
- 作業単位の実現方法は次の3種類です。
  - **追記**：上流の既存ステージに手順を足す（プラグインの`contributions/`。上流の本文は変えない）。
  - **新ステージ**：`koukemo-`で始まる独自ステージを足す（`stages/`）。
  - **センサー**：成果物を機械的に点検する（`sensors/aidlc-koukemo-*.md`と`tools/`）。
- 「台帳への提案」は、Morivyxの一時領域へ書くChangeSetの提案です。台帳への採択は、そのステージの承認ゲートで人が承認したときだけ行います（[共通の決まり](#共通の決まり)）。
- ステージ名・成果物名は上流`v2.12.0`のものです。上流の版を上げるときは、[ロードマップ](../roadmap.md)の「上流追随」で照合します。

## 全体像

| フェーズ | 上流の主なステージ | 作業単位 | 主に残るMorivyxの記録 |
| --- | --- | --- | --- |
| 0 初期化 | `workspace-detection` `state-init` `workspace-scaffold` | K0.1 台帳の準備 / K0.2 公開範囲の判定（実装は構想の`approval-handoff`） | Context, Actor, Constraint |
| 1 構想 | `intent-capture` `scope-definition` `feasibility` `approval-handoff` | K1.1 目標と意図の分離 / K1.2 成功条件の観測可能化 / K1.3 着手の判断 | Goal, Intent, Criterion, Decision |
| 2 開始 | `requirements-analysis` `domain-design` `contract-design` `units-generation` `delivery-planning` | K2.1 要求と目標の接続 / K2.2 設計判断の捕捉 / K2.3 計画と判断の接続 | Artifact（要求）, Decision, Option, Plan |
| 3 構築 | `functional-design` `code-generation` `build-and-test` `ci-pipeline` | K3.1 実行と成果物の記録 / K3.2 検証の記録 / K3.3 追跡の点検 / K3.4 公開前の点検 | Execution, Artifact, Verification |
| 4 運用 | `observability-setup` `feedback-optimization` `koukemo-learning-review` | K4.1 観測の記録 / K4.2 学びの振り返り | Observation, Learning（次のGoal・Decisionへの提案） |

構想フェーズ（K1.1〜K1.3）の提案は、承認時にまとめて採択します。後のステージの要求は、前のステージの要求を`extends`で取り込みます。そのため、採択前のGoalを`key`で参照でき、最後の要求（K1.3）が構想フェーズのすべての要素を持ちます。K1.1・K1.2の要求は`adoptedWith: approval-handoff`を持ち、単独では採択されません。

提案の依頼は`koukemo/proposals/requests/<intent>/<ステージ>.json`に、intentごとに分けて置きます（`<intent>`はintentの名前）。前のintentの学びの依頼は、`koukemo-ledger seeds`が示す相対パス（`../<前のintent>/koukemo-learning-review.json`）で取り込みます（#71）。採択は`aidlc koukemo-ledger adopt-approved`が行います。AI-DLCの監査記録で、提案の後の最初のゲートの結果が承認だった提案だけを採択し、差し戻された提案は採択しません（[ADR-0005](../adr/0005-adopt-on-audited-approval.md)）。差し戻しの後にステージを直したら、ゲートの前に提案し直します。直したあと提案し直さずに承認したステージは、`needs_reapproval`として知らせます（差し戻し前の提案は差し戻され、承認の後の提案はまだ承認されていないため、どちらも採択しません）。`state-init`（再開時）、`requirements-analysis`・`koukemo-decision-capture`・`code-generation`・`build-and-test`・`observability-setup`・`feedback-optimization`・`koukemo-learning-review`の始めに呼びます。学びの振り返りの提案は、次のintentの構想の提案に取り込まれ、そのゲートの承認で一緒に採択されます（[ADR-0006](../adr/0006-learnings-adopted-with-next-intent.md)）。

フェーズ4の学びは、次の意図（intent）のフェーズ1へ戻る入力になります。これで改善の輪が閉じます。

```text
初期化 ─▶ 構想 ─▶ 開始 ─▶ 構築 ─▶ 運用
  K0        K1      K2      K3      K4
             ▲                       │
             └──── 学び（K4.2）──────┘
```

---

## フェーズ0 初期化

ワークフローを始める前に、記録先と、成果物を公開してよいかを決めます。

### K0.1 台帳の準備

| 項目 | 内容 |
| --- | --- |
| 目的 | このプロジェクトのMorivyx台帳の場所を決め、初回は作成する |
| 実現方法 | 追記：`state-init`。`intent-capture`の始めにも`ensure`を置く（`aidlc engine intent create`で作ったintentは、初期化のステージを手順を実行せずに済ませるため。#68） |
| 入力 | ワークスペース検出の結果 |
| 成果物 | `koukemo-ledger-manifest`（台帳と提案の場所、新規か再利用か、Morivyxのコミット、Schemaの版と検査値、Actor、検証結果） |
| 台帳への記録 | Actor（人、AI）。台帳を作るときに直接書く。Context（対象リポジトリ、信頼境界）はK0.2で提案する |
| 人の判断 | なし。`state-init`は承認ゲートのない自動進行のステージなので、既定の場所（プロジェクト直下の`koukemo/ledger`）を使い、既存の台帳があれば再利用する。場所は後から`--ledger`で変えられる |
| 失敗したとき | 誤りのコードを成果物に残し、人に一言伝えて先へ進む。台帳がなくてもワークフローは止めない |
| 完了の条件 | Morivyxの検証で台帳が読めること |
| 実装 | `aidlc koukemo-ledger ensure`（`state-init`の手順6の前に追記）。テンプレート`memory/templates/koukemo-ledger-manifest.md` |

### K0.2 公開範囲の判定

| 項目 | 内容 |
| --- | --- |
| 目的 | 成果物と台帳を公開する前提か、非公開かを決める |
| 実現方法 | 追記：`approval-handoff`（手順2の前に質問、手順5の前に区分の記録と提案）。初期化フェーズの`workspace-detection`に置く予定だったが、初期化フェーズにはゲートがなく、台帳も`state-init`まで無いため、最初にゲートで判断を採択できる構想の最後に置いた（R5.1） |
| 人の判断 | 公開・非公開の区分と、禁止語句の有無。区分が決まっていれば（`aidlc koukemo-ledger disclosure`が`defined: true`）尋ねない |
| 成果物 | `koukemo-disclosure-boundary`（区分、公開してはならない情報の種類、禁止語句の数、除外とその理由）と、機械が読む`koukemo/disclosure.json`（区分と除外`allow`。公開してよい内容だけ） |
| 禁止語句 | 取引先名や社内の名前は、`koukemo/local/disclosure-terms.txt`に人が自分で書く。この場所は自身の`.gitignore`でGitから外れる。質問の答えや会話には書かない（監査記録に残るため） |
| 台帳への提案 | 構想の提案に、Constraint（キー`B1`。公開なら`severity: blocking`）、Context（キー`X1`、信頼境界）、各Intentからの`constrained_by`。台帳に`B1`が既にあれば足さない |
| 後続への影響 | 「公開」のとき、K3.4のセンサーが働く |

---

## フェーズ1 構想

何を目指すかを、解決方法と分けて書き留めます。

### K1.1 目標と意図の分離

| 項目 | 内容 |
| --- | --- |
| 目的 | 「実現したい観測可能な状態（Goal）」と「それを人がどう解釈しているか（Intent）」を分ける |
| 実現方法 | 追記：`intent-capture` |
| 入力 | `intent-statement` |
| 成果物 | `koukemo-goal-intent-map`（Goalごとに受益者、範囲、時間軸。Intentごとに解釈するGoal、動機、優先、解釈、譲れない条件。各行に上流と同じ出典タグ） |
| 台帳への提案 | Goal, Intent, `interprets`（Intent→Goal）。要求は`koukemo/proposals/requests/<intent>/intent-capture.json` |
| 人の判断 | Goalが「解決方法」になっていないか。`intent-capture`の承認ゲートで確かめてもらう |
| 実装 | 手順6（完了の報告）の前に成果物と提案を作り、手順7（承認の依頼）の前にGoalの一覧と確認の問いを足す。テンプレート`memory/templates/koukemo-goal-intent-map.md` |
| 注意 | 上流の`claim-sources`センサーがこの成果物も調べるので、`## Assumptions & Open Questions`の節と、各行の出典タグが要る。制約はK0.2・K2.1で扱い、ここでは提案しない |

### K1.2 成功条件の観測可能化

| 項目 | 内容 |
| --- | --- |
| 目的 | 各Goalの達成を、何をどう観測して判定するかを決める |
| 実現方法 | 追記：`scope-definition` |
| 成果物 | `koukemo-success-criteria`（Goalごとの判定基準、観測の方法、観測の主体、必要度。観測可能にできなかった点） |
| 台帳への提案 | Criterion, `has_criterion`（Goal→Criterion）。要求は`koukemo/proposals/requests/<intent>/scope-definition.json`で、K1.1の要求を`extends`で取り込む |
| 完了の条件 | すべてのGoalに一つ以上の判定基準がある。要求の`requires`で道具が確かめる（満たさなければ`REQUEST_INCOMPLETE`） |
| 実装 | 手順5（完了の報告）の前に成果物と提案を作り、手順6（承認の依頼）の前にGoalごとの判定基準を示す。テンプレート`memory/templates/koukemo-success-criteria.md` |
| 注意 | Core 0.2のCriterionに観測の主体の属性はないので、`method`の文に含める |

### K1.3 着手の判断

| 項目 | 内容 |
| --- | --- |
| 目的 | 進める・進めないを、退けた案と見直す条件つきで記録する |
| 実現方法 | 追記：`approval-handoff` |
| 成果物 | `koukemo-go-decision`（問い、選んだ案、「やらない」を含む退けた案、根拠、結果、見直す条件） |
| 台帳への提案 | Decision, Option, `considers`・`selects`（Decision→Option）、`addresses`（Decision→Goal）。要求は`koukemo/proposals/requests/<intent>/approval-handoff.json`で、K1.2の要求を`extends`で取り込むため、構想フェーズのすべての要素が1つの提案にまとまる |
| 完了の条件 | Decisionが案を選び、Goalに向いている（`requires`で`selects`と`addresses`を確かめる） |
| 人の判断 | 承認ゲートそのもの。承認時にK1.1〜K1.3の提案をまとめて採択する（採択の仕組みはR2.5） |
| 実装 | 手順5（完了の報告）の前に成果物と提案を作り、手順6（承認の依頼）の前に判断の要約とまとめた提案のパスを示す。テンプレート`memory/templates/koukemo-go-decision.md` |

---

## フェーズ2 開始

要求と設計の判断を、目標へつなげて残します。

### K2.1 要求と目標の接続

| 項目 | 内容 |
| --- | --- |
| 目的 | 各要求がどのGoalに仕えるかを明示する |
| 実現方法 | 追記：`requirements-analysis`（手順1の前に`adopt-approved`で構想のGoalを採択、手順11の前に接続と提案、手順12の前に報告） |
| 成果物 | `koukemo-requirement-goal-links`（要求ごとのGoal、つながらない要求とその理由、要求のないGoal）。上流の`requirements`はそのまま |
| 台帳への提案 | 上位の要求ID（`FR1`・`NFR1`。上流の`traceability.json`の変わらないID）ごとに`core.artifact`（`artifactKind: requirement`、`uri`は`requirements.md#FR1`）と、Goalへの`derived_from`。要求は`koukemo/proposals/requests/<intent>/requirements-analysis.json` |
| 完了の条件 | どのGoalにもつながらない要求が、理由つきで列挙されている。つながらない要求も提案に入れ、K3.3の点検が助言として挙げる |

### K2.2 設計判断の捕捉

| 項目 | 内容 |
| --- | --- |
| 目的 | ドメイン設計・契約設計・単位分割の中で下した判断を、ADRに相当する形で拾い上げる |
| 実現方法 | 新ステージ：`koukemo-decision-capture`（開始フェーズの最後。`units-generation`・`delivery-planning`の後、構築フェーズの前） |
| 位置の理由 | 上流は、プラグインの新しいステージを同じフェーズの既存ステージより前に置けない（新しいステージはフェーズの最後に並ぶ。上流のRFC #1100）。`delivery-planning`に`requires_stage`を足すと、組み込みで落とされる。そのため、計画の後に置き、計画（`bolt-plan`）も入力にする |
| 入力 | `requirements`、`unit-of-work`（必須）。あれば`decisions`（`domain-design`）、`contract-summary`、`bolt-plan`、`koukemo-go-decision`。承認済みのGoalは`aidlc koukemo-ledger list --type core.goal`で引く |
| 成果物 | `koukemo-decision-log`（判断ごとに、問い、選んだ案、退けた案、根拠、影響、見直す条件） |
| 台帳への提案 | Decision, Option, `considers`・`selects`、根拠のArtifact（文書）またはKnowledge（事実）と`supported_by`、承認済みのGoalへの`addresses`。要求は`koukemo/proposals/requests/<intent>/koukemo-decision-capture.json` |
| レビュー | 上流の`aidlc-architecture-reviewer-agent`による助言型レビュー |
| 人の判断 | 記録する判断の取捨。候補ごとに「記録する／しない」を質問ファイルで選んでもらう。小さすぎる判断は候補にしない |
| 完了の条件 | 記録する判断がすべて案を選んでいる（`requires`） |
| 実装 | `stages/inception/koukemo-decision-capture.md`、テンプレート`memory/templates/koukemo-decision-log.md` |

### K2.3 計画と判断の接続

| 項目 | 内容 |
| --- | --- |
| 目的 | 作業の計画（Bolt）が、どのGoalを追い、どの判断に基づくかをつなぐ |
| 実現方法 | 追記：`delivery-planning`（手順6の前に計画の提案、手順7の前に報告）と、K2.2のステージ`koukemo-decision-capture` |
| 位置の理由 | 判断はK2.2で`delivery-planning`の後に記録するので、計画を作る時点ではまだ台帳にない。計画とGoalは`delivery-planning`でつなぎ、判断と計画は`koukemo-decision-capture`で`governs`によってつなぐ |
| 成果物 | 新しい文書は作らない。計画は上流の`bolt-plan`、判断との対応は`koukemo-decision-log`の各判断の「Plans」に書く |
| 台帳への提案 | Boltごとに`core.plan`（`actions`、必要なら`stopConditions`、キー`P1`・`P2`…）とGoalへの`pursues`。判断の捕捉で、判断から計画への`governs`（`delivery-planning/P1`で参照） |
| 完了の条件 | どのGoalも追わない計画を報告で名指しする。K3.3の点検が助言として挙げる |

---

## フェーズ3 構築

何を実行し、何ができ、何で確かめたかを、版を固定して残します。

### K3.1 実行と成果物の記録

| 項目 | 内容 |
| --- | --- |
| 目的 | 単位ごとのコード生成を、誰が（人・AI・ツール）、何を入力に行い、何を生んだかとして残す |
| 実現方法 | 追記：`code-generation`（単位ごと） |
| 成果物 | `koukemo-execution-record`（実行主体、入力、生成した成果物のパスと検査値、変更全体の検査値、コミット） |
| 台帳への提案 | Execution（実行主体は台帳のAIのActor）、単位の変更全体のArtifact（`produces`）、ファイルごとのArtifact（`derived_from`）。中身は写さず、プロジェクトからの相対パスとSHA-256だけを残す |
| 実装 | `aidlc koukemo-ledger record-execution --manifest <source-manifest.json>`。上流が単位ごとに書く`source-manifest.json`のパスから、道具が検査値を計算する（AIに計算させない）。手順6（レビューと完了の報告）の前に追記し、手順4の前（計画の承認の後）に`adopt-approved`を呼ぶ。計画の承認前は、上流のフックがファイルを変えるコマンドを止めるため |
| 単位とゲート | 提案は単位ごと。単位のゲートは同じ単位の提案だけを、ステージ全体のゲートはすべての単位の提案を承認する |
| 記録しないもの | AIの思考過程、会話の全文、ファイルの中身。削除したパスと別のリポジトリのパスは検査値なしで成果物に書く |

### K3.2 検証の記録

| 項目 | 内容 |
| --- | --- |
| 目的 | テストの定義ではなく、「どの版を、どの環境で、どの判定基準に照らし、どう判定したか」を残す |
| 実現方法 | 追記：`build-and-test` |
| 成果物 | `koukemo-verification-record`（判定基準ごとに、確かめた版、環境、根拠、結果。構築で確かめない判定基準とその理由） |
| 台帳への提案 | Verification（`method`に手順と環境、`result`に判定と実測値）、`against`（Verification→Criterion。Core 0.2ではちょうど1つ）、`evaluates`（Verification→K3.1の変更全体のArtifact。なければGoal） |
| 完了の条件 | 採択済みの判定基準すべてに検証があるか、`except`に挙げて理由を書いている。要求の`covers`で道具が確かめる |
| 実装 | 手順1の前に`adopt-approved`、手順11（完了の報告）の前に記録と提案を追記。判定は上流のTarget Verification Matrixに従い、そこで満たしていないものを`Met`にしない。テンプレート`memory/templates/koukemo-verification-record.md` |

### K3.3 追跡の点検

| 項目 | 内容 |
| --- | --- |
| 目的 | 成果物から、計画・判断・目標までたどれるかを機械的に点検する |
| 実現方法 | センサー：`aidlc-koukemo-trace`（`build-and-test`へ`adds.sensors`で結ぶ。`code-generation`の時点では検証がまだないため結ばない）。同じ点検を`aidlc koukemo-ledger trace`でも呼べる |
| 判定 | 検証のない判定基準・成果物（`source-change`）、判定基準のないGoal、Goalへつながらない要求（K2.1）、Goalを追わない計画（K2.3）、対象のない観測（K4.1）を助言として出す。採択済みの要素に、まだ採択していない最新の提案を合わせて調べ、提案中の要素でだけ満たしているものは`satisfied_only_by_proposals`で分ける。台帳がなければ終了コード127（点検しない）。ゲートを止めるかは段階的に決める（初めは助言のみ） |

### K3.4 公開前の点検

| 項目 | 内容 |
| --- | --- |
| 目的 | 公開する前提のプロジェクトで、公開されるファイル（成果物・台帳・コード）に公開してはならない情報が入っていないかを点検する |
| 実現方法 | センサー：`aidlc-koukemo-disclosure`（`code-generation`と`build-and-test`へ`adds.sensors`で結ぶ。助言のみ）。同じ点検を`aidlc koukemo-ledger disclosure-check`でも呼べる |
| 対象 | Gitで公開されるファイル（追跡中と、無視されていない未追跡のもの。1MiBまでのテキスト）。`koukemo/local/`は除く。Gitが使えなければ`.git`・`node_modules`を除いてたどる |
| 判定 | メールアドレス（例示用のドメインと送信専用の宛先を除く）、内部のホスト名とプライベートIP、秘密情報らしい文字列（クラウドのアクセスキー、GitHubのトークン、APIキー、秘密鍵）、禁止語句。K0.2が「非公開」なら`skipped`で合格、区分が未定義なら終了コード127（点検しない） |
| 出力 | 見つけた文字列は伏せる。禁止語句は語句を出さず、番号で示す。センサーの出力は記録に残るため。伏せた形はどの規則にも当たらないので、次の点検で再び見つからない |
| 人の判断 | 誤検出の扱い。`koukemo/disclosure.json`の`allow`に、文字列と理由（必要なら`path`）を書いて除く |

---

## フェーズ4 運用

観測したことを証拠として残し、学びを次の判断への提案にします。

### K4.1 観測の記録

| 項目 | 内容 |
| --- | --- |
| 目的 | 運用で観測した結果を、真理ではなく証拠として残す |
| 実現方法 | 追記：`observability-setup`（手順1の前に`adopt-approved`、手順4の前に観測の計画、手順5の前に報告）と`feedback-optimization`（手順1の前に`adopt-approved`、手順4の前に観測の記録と提案、手順5の前に報告） |
| 対象にしないステージ | `incident-response`。上流では手順書・計画・連絡体制を作るだけで、観測値を出さないため。`koukemo-personal`にも含めない |
| 成果物 | `koukemo-observation-plan`（運用でしか確かめられない判定基準と、それを観測する信号・閾値・見る人）、`koukemo-observation-record`（観測ごとの対象・方法・主体・観測時刻・値と、判定基準ごとの判定） |
| 台帳への提案 | `core.observation`（`method`に主体を含める、`observedAt`は観測した時刻、`value`は読んだ値）と、成果物への`observes`。判定基準を判断する観測は、`core.verification`を通して`against`（判定基準）・`evaluates`（単位の変更かGoal）・`produces`（観測）でつなぐ。Core 0.2に観測から判定基準への直接の関係はなく、観測（証拠）と判定（評価）を分けるため。記録した時刻は提案の時刻として道具が残す |
| 完了の条件 | 観測の計画にある判定基準ごとに、判定（`Unverified`を含む）と根拠の観測がある。対象のない観測はK3.3の点検が助言として挙げる |

### K4.2 学びの振り返り

| 項目 | 内容 |
| --- | --- |
| 目的 | 観測と検証から理解の変化を取り出し、次のGoal・判断・知識への提案にする |
| 実現方法 | 新ステージ：`koukemo-learning-review`（運用フェーズの最後。`feedback-optimization`の後） |
| 入力 | K3.2の検証記録、K4.1の観測記録、上流の`feedback-loop`、K2.2の判断ログ、K1.2の判定基準、上流の学び（learnings）の記録、`koukemo-ledger trace`の結果 |
| 成果物 | `koukemo-learning-review`（学び、根拠、確からしさ、次の意図の種、見直す判断） |
| 台帳への提案 | `core.learning`（`insight`・`confidence`・`recommendedChange`）、根拠への`supported_by`（観測・成果物）と`derived_from`（検証）。人の選択に応じて、判断を今見直すなら新しいDecisionと`supersedes`、後で見直すなら既存の判断・Goalへの`triggers`。要求は`koukemo/proposals/requests/<intent>/koukemo-learning-review.json` |
| 人の判断 | 学びごとに「次の意図の種にする／判断を今見直す／見直す印を付ける／学びとして残す／残さない」を質問ファイルで選ぶ |
| 採択 | 要求に`adoptedWith: approval-handoff`を付ける。次のintentの`intent-capture`が`koukemo-ledger seeds`で採択待ちの学びを見つけて要求を`extends`で取り込み、そのintentの構想の承認で一緒に採択する。前のintentの監査記録は、選んでいるintentからは読めないため（[ADR-0006](../adr/0006-learnings-adopted-with-next-intent.md)、R4.3） |
| 次の意図の種 | 学びの`recommendedChange`に`Seed:`で始めて書く。次の`intent-capture`が質問として示し、人が受け入れた種だけをGoalにして、学びから`triggers`でつなぐ。学びの提案には新しいGoalを入れない |
| 実装 | `stages/operation/koukemo-learning-review.md`、テンプレート`memory/templates/koukemo-learning-review.md` |

上流の学びの仕組み（`stage-protocol-learnings`）は、ワークフローの規則を育てるためのものです。
K4.2は、プロダクトの目標と判断を見直すためのもので、目的が違います。両方を使います。

---

## 共通の決まり

### 提案と採択

1. 各作業単位は、Morivyxの一時領域へChangeSetの**提案**だけを書く。台帳の正本は直接変えない。
2. ステージの承認ゲートで人が承認したとき、そのステージで出た提案をMorivyxで検証し、一つのChangeSetとして採択する。
3. 承認されなかった提案は採択しない。差し戻しで作り直した提案は、前の提案を置き換える。
4. 検証に失敗した提案は、承認ゲートで失敗の内容を示す。ゲートを通すかどうかは人が決める。

### スコープ

- 独自スコープ`koukemo-personal`は、個人開発向けの軽い進め方です（深さはStandard）。次の上流15ステージと、本プロジェクトの新ステージ`koukemo-decision-capture`（開始フェーズの最後）・`koukemo-learning-review`（運用フェーズの最後）を含めます。上流ステージは`contributions/`の`adds.scopes`で所属させます。
  - 初期化：`workspace-scaffold` `workspace-detection` `state-init`
  - 構想：`intent-capture` `scope-definition` `approval-handoff`
  - 開始：`reverse-engineering`（既存のコードがある場合だけ） `requirements-analysis` `units-generation` `delivery-planning` `koukemo-decision-capture`
  - 構築：`functional-design` `code-generation` `build-and-test`
  - 運用：`observability-setup` `feedback-optimization` `koukemo-learning-review`
- 市場調査、チーム編成、モックアップ、NFR・インフラ設計、デプロイ系のステージは含めません。個人開発では必要になることが少なく、作業単位もこれらに依存しないためです。
- 上流の他のスコープ（`feature`、`bugfix`など）で動かすときも、追記とセンサーは対象ステージが走れば働きます。新ステージは`koukemo-personal`にだけ属します。

### 台帳を書く道具

- 提案の書き込み・検証・採択とセンサーの点検は、プラグインの`tools/`に置くTypeScriptの道具から、MorivyxのNode.js中核`@morivyx/kernel`の公開入口を呼んで行う（[ADR-0004](../adr/0004-typescript-ledger-tool.md)）。

### 名前

- プラグイン名は`koukemo`です。上流の規則により、成果物・ステージ・エージェント・スコープは`koukemo-`で始め、センサーの定義ファイルは`aidlc-koukemo-<名前>.md`とします。
- 上流のプラグインは本体を改変できず、追加しかできません。本プロジェクトもその範囲に収めます。

### 未確定の事項

- K3.3の点検をゲートを止める判定にするか。
- 上流の`when:`による条件付き実行が実装されたら、K3.4を`when:`へ移すか。
