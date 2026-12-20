# me.2026でのAdaption活用実績

現行アプリの呼び出し先、リポジトリの検証記録、利用者から共有された学習状況に基づく整理です。

| 機能 | アプリでの状態 | 検証・実験の記録 |
| --- | --- | --- |
| Invent | 未接続 | アプリからデータセットを生成する実装はない。使用ジョブや出力の記録は確認できていない。 |
| Adapt | 未接続 | RAGで `enhanced_prompt`、`enhanced_completion` を参照する構成は記録済み。個別のAdapt実行条件・結果は手元の記録から確定できない。 |
| Measure | 未接続 | アプリ側のAPI・ブラウザー検証は実施済み。AdaptionのMeasureによる結果や評価値を示す証跡は未確認。 |
| Augmentation | 未接続 | データ拡張は学習前の実験工程。今回確認した資料では、対象データセットの実行有無・増加件数を確定できない。 |
| AutoScientist | 学習中・未接続 | `jp_career_matching_instruct` は追加学習中と共有されている。先行するLoRAの実験は現行の推論経路と区別して扱う。学習完了と実モデルの接続は未確認。 |
| Inference Stack | 実装済み・人格チャットで過去に実接続を検証 | 既存StackでEdgeからKong、FastAPIを経由した人格チャットを確認した記録がある。推薦理由調整は接続コードとHTTPモックによる検証まで。学習中モデルへの切り替えは未実施。 |
| RAG | 実装済み・人格チャットで過去に検証 | `file_search` で `jp_persona_2026_roleplay` の会話例を参照する。確定した本人の事実は認可済みのプロフィール・思い出を使う。推薦理由調整ではツールを無効にし、公開プロフィールの照合結果だけを送る。 |
| Self-Improvement | 実行時に無効 | 人格チャット・推薦理由調整ともに `self_improvement=false` を明示。学習と本番推論を自動で接続する実装はない。 |

実接続の根拠は [既存の進捗記録](progress.md#adaption-stack連携)、キャリアモデルの評価予定は [モデル比較手順](career-matching-evaluation.md)。機能の定義は [Invent](https://docs.adaptionlabs.ai/adaptive-data/invent-a-dataset/)、[Adaptive Data](https://docs.adaptionlabs.ai/adaptive-data/overview/)、[AutoScientist](https://docs.adaptionlabs.ai/runbooks/train-with-autoscientist/)、[Inference Stack](https://docs.adaptionlabs.ai/inference-stacks/key-concepts/) を参照。
