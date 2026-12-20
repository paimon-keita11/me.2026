# API仕様

基底パスは `/api/v1`。WebはNext.jsの同一オリジンリライトを経由します。`ENABLE_API_DOCS=true` を指定すると、Kongのローカルポートを通してOpenAPIは `/api/v1/openapi.json`、Swagger UIは `/api/v1/docs` にあります。認証後の権限判定にはHttpOnly、SameSite=LaxのセッションCookieを使います。

| メソッド | パス | 機能 |
| --- | --- | --- |
| GET | `/health` | 稼働状況とプロバイダー名 |
| POST | `/auth/register` / `/auth/login` / `/auth/demo` / `/auth/logout` | セッション |
| GET / PUT / DELETE | `/users/me` | プロフィール・削除 |
| GET | `/personas` | 公開分身一覧 |
| GET | `/personas/interview/{quickまたはfull}` | 質問と下書き |
| PUT | `/personas/interview` | 下書き保存 |
| POST | `/personas/create` | 人格情報の保存 |
| PUT | `/personas/publication` | 公開モード・項目・思い出の選択 |
| GET / POST | `/memories` | 一覧（`q`, `month`）・作成 |
| PUT / DELETE | `/memories/{id}` | 編集・削除 |
| GET / DELETE | `/chats` | 本人の履歴・削除。クエリ `year` で年度を指定。既定2026 |
| POST | `/chats/send` | 送信と返信。`message` と `year` をJSONで送る。既定2026 |
| PUT | `/chats/messages/{id}/feedback` | `rating` に `up` または `down` |
| GET | `/encounters` | 交流履歴 |
| POST | `/encounters/start` | `target`、`theme`、再試行用 `request_key` |
| POST | `/encounters/{id}/step` / `/encounters/{id}/stop` | 1発言を進める・停止 |
| GET | `/reports/year` | 月別活動、感情分布・月別の推移、タイトル由来の言葉、目標 |

失敗時は `detail`、入力エラー時は `issues` も返します。認証なしは401、権限拒否は403または404、競合は409、上限は429、人格モデル取得失敗は503。交流は参加者の公開情報を再確認しながらクライアントが1発言ずつ進めます。1アカウントの同時進行は1件までです。

### 人物アバター

- `GET /avatars/templates` はスタイル一覧と利用中のプロバイダーを返します。
- `POST /avatars` は `template`、Base64の `photo`、`consent: true`、省略時2026年の `year` を受け取り、対象年度の生成ジョブを返します。2027年以降は対象年度のプロフィールを先に保存してください。同じ年度・写真・スタイルの通常送信は同じジョブを返します。生成し直すときは `regeneration_key` にUUIDを指定し、同一操作を再送するときは同じUUIDを使用します。
- `GET /avatars/years` で削除されていない自分のジョブがある年度を取得し、`GET /avatars?year=2026` で一覧を絞り込めます。ジョブ一覧・詳細・画像の取得と削除は所有者だけが利用できます。
- 画像作成ルートだけに大きいペイロード枠を設定し、生成回数はKongとAPIで制限します。

### 年度プロフィールと開発用の旧API

- `GET /community/me` は登録年度、`GET /community/me/{year}`、`PUT /community/me/{year}`、`DELETE /community/me/{year}` は所有者のスナップショットの取得・保存・削除に対応。話し方は `personality`、`pronoun`、`tone` で設定します。
- `/community/social` はSNSリンクの一覧と登録、`/community/social/{id}` は編集と削除。第三者には明示公開されたリンクのみ返す。
- `GET /community/profiles/{id}` は公開プロフィール。公開が許可された対象年度の人物アバターは `GET /community/profiles/{id}/avatar` から取得。
- 旧診断APIは廃止し、保存済みの診断はDBに保持します。旧クライアントのプロフィール保存リクエストに含まれる `show_animal` は互換性のため受け流し、APIからは返しません。
- `GET /community/recommendations?year=2026` は公開・参加済みの推薦候補を最大10件返す。サーバー側で価値観25・関心20・目標15・スキル15・経験10・希望するつながり15の重みで評価します。希望するつながりは相手のスキルとの一致も含めます。内部スコアはレスポンス対象外です。
- `POST /community/recommendations/{id}/reason` は照合済みの公開情報だけを用いて理由の重点を調整。自分・非参加・ブロック・非表示を候補から除外する。
- `GET /community/relationships` と `PUT /community/relationships/{user_id}` は `hide`、`block`、`clear` を管理する。

モデル接続点、オフラインテスト、学習完了後の比較手順は [キャリアマッチングのモデル比較手順](career-matching-evaluation.md) を参照してください。

### Adaption推論の利用制限

人格チャットと推薦理由調整の外部推論は、共有PostgreSQLで直近60秒の全体上限を適用します。`ADAPTION_REQUESTS_PER_MINUTE` の既定値は20で、日次上限と利用者別上限も適用します。Adaptionから429が返ると、両方の推論を指定時刻まで停止します。上流の `Retry-After` は秒数とHTTP日付を扱い、取得できない場合は60秒待ちます。アプリはHTTP 429と秒数の `Retry-After` を返し、画面に待ち時間を表示します。SDKの自動再試行は0回です。ランキング一覧はアプリ内計算のため、レート制限中も取得できます。

上限は同じPostgreSQLを共有するアプリの全ユーザー・全ワーカーが対象です。同一Adaptionアカウントを使う別DBのアプリや管理スクリプトは、そのアカウントの総利用枠を別途配分してください。

#公開用構成では探索、交流、公開プロフィール、推薦、SNS・関係管理の各エンドポイントを無効にします。本人の会話は対象年度のプロフィールと思い出を参照します。未来の年度はプロフィールを保存でき、チャットは対象年度になってから利用できます。

## Kong

| 経路 | IP制限 |
| --- | --- |
| POST `/api/v1/chats/send` | 10回/分 |
| POST `/api/v1/encounters/start` | 3回/分 |
| POST `/api/v1/personas/create` | 5回/時 |
| その他 | 120回/分 |

DB-less、パスを維持するルーティング、64 KBのリクエスト制限。File Logに残す項目は開始時刻、メソッド、ルート名、ステータス、応答時間、内部で発行した要求IDです。FastAPIの操作別ユーザー上限は上表と同じで、日次上限はチャット送信、交流開始、分身作成の合計40操作です。日次集計はUTCです。[Kong File Logの仕様](https://developer.konghq.com/plugins/file-log/) · [Kong Rate Limitingの仕様](https://developer.konghq.com/plugins/rate-limiting/)

### モデルアダプター

トークンを指定するとBearer認証を使います。人格エンドポイントのPOST例。

```json
{
  "system": "分身AIの会話ルール",
  "persona": {"name":"ケイ","pronoun":"僕","tone":"穏やかで率直"},
  "memories": [{"id":"記録UUID","title":"写真展","body":"初めて写真展を開いた。"}],
  "history": [],
  "message": "2026年に挑戦したことは？",
  "emotion": "中立"
}
```

```json
{"reply":"初めて写真展を開いたことを覚えているよ。","memory_ids":["記録UUID"]}
```

感情エンドポイントは `{"text":"うれしかった"}` を受け取り、`{"emotion":"喜び"}` を返します。人格モデルが失敗したチャットは履歴を部分保存しません。感情モデルが失敗したチャットは感情なしで続行します。
