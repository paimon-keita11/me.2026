# 外部公開前のセキュリティレビュー

アプリ、Compose、Kong、認可テストと依存関係が対象です。検証はローカルの合成データとプロバイダーのモックで実施しました。AWS側のリソース構成やデプロイ作業は公開準備側の担当範囲です。

## 所見と修正方針

| 重要度 | 所見・影響範囲 | 確認方法 | 対応 |
| --- | --- | --- | --- |
| 高 | Adaptionが有効な場合、利用者単位の上限だけではサービス全体のクレジット消費を抑えられない。公開登録、チャット、推薦理由調整が対象。 | 独立したテストアカウント間で上限が共有され、アカウント削除後もカウンタが残ることをHTTPモックで確認。 | 全体の日次推論回数上限をDBに追加。外部リクエスト前に枠を原子的に予約し、枠切れでは429。ユーザー別上限も併用。 |
| 中 | 書き込み元の判定が明示的な許可リスト以外にHostとの一致を許していた。リバースプロキシ構成下で送信元の信頼境界が曖昧になる。 | ローカルのテストクライアントで、許可済みOriginが成功、未許可Origin・クロスサイト書き込みが403になることを確認。 | Originがある場合はスキーム・ホスト・ポートを含む完全一致を要求。Originを送らないローカルCLIは従来どおり利用できる。 |
| 低 | Swagger/OpenAPIが既定で公開され、APIの一覧を把握できた。業務データへのアクセス許可とは独立した露出。 | 既定構成でSwagger、OpenAPI、ReDocが404、ヘルスチェックが200であることを確認。 | `ENABLE_API_DOCS=true` を指定した環境だけSwagger/OpenAPIを有効化。Kong管理APIは無効。 |
| 中・公開時の確認 | HTTP向けの開発既定値はSecure Cookieなし、デモログインあり。公開設定の誤りはセッションやサービス利用枠に影響する。 | 公開前のステージングでHTTPS経由のSet-Cookie属性と、デモログイン無効化を確認。 | `COOKIE_SECURE=true`、`ENABLE_DEMO=false`、`ENABLE_API_DOCS=false`、公開オリジンだけを `WEB_ALLOWED_ORIGINS` へ設定。公開直後は `ADAPTION_DAILY_REQUEST_LIMIT=0` で推論を停止できる。 |
| 中・公開時の確認 | DBレスKongのローカル/IP制限はプロキシIPを共有する場合や複数レプリカで評価が変わる。認証前のログイン・登録には汎用制限が適用される。 | 本番相当の経路で、クライアントIPの伝達とログイン・登録の制限をステージングで確認。 | 信頼できるプロキシ経路、集約した認証前のレート制限、監視を公開準備で確認。アプリの日次上限は共有PostgreSQLで有効。 |

`ADAPTION_DAILY_REQUEST_LIMIT` の既定値は100リクエスト／UTC日です。チャットと任意の推薦理由調整で共有し、直近60秒あたり20回（`ADAPTION_REQUESTS_PER_MINUTE`）の全体上限も適用します。タイムアウトや失敗も、上流に届いた可能性があるため予約済みとして扱います。回数枠と請求上限は別です。RAGのツール呼び出しは1応答につき最大2回です。新規マイグレーションは独立した上限テーブルを追加します。

## その他の確認範囲

- **認証・認可とIDOR**。認証済みセッションに対する所有者条件をチャットと評価、思い出、アバター、年度プロフィール、SNS、AI交流で確認。公開許可を取り消したデータやブロックされた公開プロフィールを第三者から取得できないことを回帰テストで確認した。セッション識別子はDBにハッシュを保存する。
- **XSS・SQLインジェクション**。ユーザー入力とAI応答の表示はReactのテキスト描画を使い、外部SNS URLはHTTPSの検証を通す。DB操作はSQLAlchemyのバインド値を使い、確認した生SQLは固定の処理だった。公開ステージングでCSPとクリックジャッキング対策を確認する。
- **SSRF**。SNS・プロフィール画像のURLをAPIサーバーが取得する処理は確認されなかった。画像の外部読み込みは閲覧者のブラウザーから行われる。Perfect Corpは固定のAPIホスト、アセットの許可リスト、リダイレクト無効、応答サイズ制限を使用する。外部通信のネットワーク境界とローカルモデルの接続先は公開準備で確認する。
- **プロンプトインジェクション**。RAGの取得結果とユーザー入力はデータとして扱う。チャットのツールはファイル検索のみ、推薦理由調整のツールは無効。推薦理由の自由文はモデルから採用せず、照合済みデータから組み立てる。プロンプトによる抑制はモデルの応答品質を保証しないため、公開環境ではStackに紐づく検索データを架空・承認済みデータに限定する。
- **シークレットとログ**。`.env` がGitの除外対象で、Gitの追跡対象に典型的な秘密鍵・AWSアクセスキー・GitHubトークン形式の一致がないことを確認した。SQLAlchemyのバインド値は抑制し、Uvicornのアクセスログは無効。Kongのテストで合成のパスワード・Cookie・本文等がログに出ないことを確認した。公開先のALB・アプリ監視・プロバイダー側のログは別途確認する。
- **依存関係**。`npm audit --omit=dev` と `pip-audit -r api/requirements.txt`（解決された27パッケージ）は、照会したデータベースで該当なし。Docker Scoutはサインインを要求した。その後、[Trivyコンテナ監査](container-audit.md) で各イメージのOSパッケージとシークレットを確認した。AWS公開構成の監査は公開準備側の確認対象。

[OWASP CSRF Prevention](https://github.com/OWASP/CheatSheetSeries/blob/master/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.md) · [OWASP SSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) · [FastAPIのOpenAPI設定](https://fastapi.tiangolo.com/tutorial/metadata/) · [Adaptionのファイル検索とツール制限](https://docs.adaptionlabs.ai/inference-stacks/key-concepts/)
