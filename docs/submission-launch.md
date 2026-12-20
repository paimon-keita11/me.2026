# ハッカソン提出とAWS公開準備

提出版は「2026年のあなたを、未来に残す。」を軸に、記録、年度選択、本人との対話、回答の根拠表示を提供する。

## 日程（日本時間）

| 日 | 作業 |
| --- | --- |
| 12月16〜17日 | ローカル回帰試験、既存Stackの品質評価、公開用Composeの事前確認、架空デモデータのリハーサル |
| 12月18日 | AWS接続先と公開ホスト名が確定し、必要な権限・費用の承認が揃った段階で配置、DNS設定、HTTPS証明書取得、公開環境の確認 |
| 12月19日 | 公開目標日。外部端末で一連の導線を確認し、審査URLを確定 |
| 12月20日 | 予備日。修正の再検証、デモ動画と提出物の仕上げ |
| 12月21日 | 提出。公開環境が用意できない場合はローカルデモの動画と評価結果を添える |

12月16日時点の依頼に従い、本作業は公開直前の準備まで。既定のAWSプロファイルで東京リージョンの稼働中・停止中のEC2とLightsailを読み取り確認し、既存対象は見つからなかった。AWSの新規作成・課金と公開デプロイは未実施。公開時は接続先と、DNSを更新できる既存のホスト名が必要。新規作成を選ぶ場合の候補はLightsail Linux 4GB 1台と付属の固定IPv4。AWS公表価格は月額24米ドル。税や転送超過などは実際の条件を別途確認する。[Lightsail料金表](https://docs.aws.amazon.com/ja_jp/lightsail/latest/userguide/amazon-lightsail-bundles.html) · [固定IPv4](https://docs.aws.amazon.com/lightsail/latest/userguide/understanding-static-ip-addresses-in-amazon-lightsail.html)

## 配置手順

1. Linuxホストに Docker Engine、Compose v2.24.4以降、既存のTLS入口またはホストのリバースプロキシを用意する。確認済みのソースを配置する。ローカルのDB、開発用 `.env`、Git情報やテスト成果物は持ち込まない。
2. 実行ホスト上だけに公開用の環境ファイルを作成し、管理者だけが読める権限にする。 `PUBLIC_WEB_ORIGIN=https://公開ホスト名`、ランダムな24文字以上の `PUBLIC_POSTGRES_PASSWORD` および `PUBLIC_ADAPTION_DAILY_REQUEST_LIMIT=0` を設定する。運用時の少量の応答を承認したら、既存キーと `PUBLIC_ADAPTION_MODEL=stack/gemma-4-26b-a4b-it-1` を公開用環境変数で設定し、承認された日次限度に変更する。共有毎分上限20件と自動リトライなしの設定を維持する。
3. 次のコマンドをリポジトリ直下で実行する。別プロジェクト名とDBボリュームで初回マイグレーションを適用する。

   ```sh
   docker compose --env-file /path/to/me2026-public.env -f compose.yaml -f compose.public.yaml config --quiet
   docker compose --env-file /path/to/me2026-public.env -f compose.yaml -f compose.public.yaml up --build -d --wait
   docker compose --env-file /path/to/me2026-public.env -f compose.yaml -f compose.public.yaml exec -T api python -m alembic check
   ```

4. 既存ドメインのDNSを入口へ向け、証明書を設定する。単一ホスト構成ではホスト側のTLS入口から `127.0.0.1:3000` を転送先とする。外向きのWebポートは80/443とし、80はHTTPSにリダイレクトする。SSHは管理経路に制限する。DB、FastAPI、Kongの管理・プロキシポートは直接公開しない。
5. 外部端末で証明書、HTTPからHTTPSへのリダイレクト、Secure・HttpOnlyのログインCookie、登録とログアウト、Kong経由のAPI、デモ認証・Swagger・旧公開機能の停止、別ユーザーとの会話分離を確認する。本番用の日次枠は初期状態で0のため、別途承認された枠で実APIスモークを実施する。リグレッション時は最後に検証済みの構成に戻す。DBは保持し、マイグレーションの巻き戻しは個別に判断する。

## 90秒デモ

1. 架空ユーザー「ことは」で通常の新規登録を行う。公開環境はデモアカウント機能が無効。
2. 2026年の年度プロフィールに価値観「参加者が安心して話せること」、性格「慎重」、一人称「僕」、話し方「丁寧で短く」、目標「読書会を継続する」を保存する。
3. 2026年の思い出に「はじめての読書会」「初回は4人で感想を交換した」を保存する。
4. マイトークで2026年を選び、「読書会はどんな一日でしたか」と聞く。「回答の根拠」から実際の記録を開く。
5. 事前に保存した2025年「小さな展示会を見学した」に切り替え、別の年の自分と話せることを示す。モックで録画した場合は画面と提出資料にモックと明記する。

[実APIとモックの品質評価](persona-quality-evaluation.md)
