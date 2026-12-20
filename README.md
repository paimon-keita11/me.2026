# me.2026

**2026年のあなたを、未来に残す。**

経験・価値観・性格・目標・話し方を記録し、年度を選んで当時の自分と話せるWebアプリです。回答が参照した記録を会話画面で確認できます。ローカル開発の既定はモック推論です。

```mermaid
flowchart LR
  Browser[ブラウザー] --> Edge[Caddy / HTTPS・審査用認証]
  Edge --> Web[Next.js]
  Web --> Kong[Kong OSS]
  Kong --> API[FastAPI]
  API --> DB[(PostgreSQL)]
  API --> AI[Adaption Stack / RAGチャット]
  API --> Image[Perfect Corp / 同意を得た人物アバター]
```

上はAWS公開版の構成です。ローカルではブラウザーからNext.jsへ直接接続します。

## 審査用デモ

[公開アプリ](https://me-2026.duckdns.org/welcome) · [実演手順と3分の発表構成](docs/demo.md) · [AWSでの検証結果](infrastructure/verify.md)

1. **記録する**。年度を選び、経験・価値観・性格・話し方を保存します。
2. **当時の自分と話す**。「マイトーク」で年度を選ぶと、その年の記録をもとにAdaption Stackが応答します。
3. **回答の根拠を見る**。チャットの「回答の根拠」から参照された思い出を開けます。年度プロフィールでは別の年度との比較もできます。

公開デモの入口には審査用認証があります。ログイン情報は別経路で共有します。

## ローカル起動

Docker Desktopを起動し、Docker Compose v2を使います。プロジェクトのルートで実行してください。

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose config --quiet
docker compose up --build -d --wait
```

| URL | 用途 |
| --- | --- |
| [http://localhost:3000](http://localhost:3000) | ダッシュボード |
| [http://localhost:3000/welcome](http://localhost:3000/welcome) | ランディングページ |
| [http://localhost:8200/api/v1/docs](http://localhost:8200/api/v1/docs) | ローカルで `ENABLE_API_DOCS=true` にした場合のSwagger UI |
| [http://localhost:8200/api/v1/health](http://localhost:8200/api/v1/health) | API稼働確認 |

「ログイン」からケイ、ミナ、ソラ、ユウ、アオイを選べます。デモログインのたびに専用の作業用アカウントを作ります。同じブラウザーでログイン状態のまま再読み込みすれば記録は維持されます。継続利用には新規登録を使用してください。[デモ手順](docs/demo.md)

`docker compose down` で停止します。PostgreSQLの名前付きボリュームに記録が残ります。

## ディレクトリ

| ディレクトリ | 内容 |
| --- | --- |
| `web/app/` | Next.js、UI、APIクライアント |
| `web/e2e/` | Playwrightによるブラウザーテスト |
| `api/app/` | FastAPI、認証、SQLAlchemy、推論プロバイダー |
| `api/migrations/` | Alembic |
| `api/tests/` | API・モデル契約の自動テスト |
| `infra/` | Kongの宣言的設定、429・ログ検証 |
| `docs/` | 要件、計画、進捗、API、デモ |
| `.github/workflows/` | APIとCompose構成のCI |

## テスト

Compose稼働中に、Node.js 24とPython 3.12を使って実行します。

```powershell
Push-Location api
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt pytest
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic check
Pop-Location

Push-Location web
npm ci
npm run build
npx playwright install chromium
npm run test:e2e -- --grep-invert '@onboarding'
Pop-Location

docker compose restart gateway
docker compose up -d --wait --wait-timeout 60
Push-Location web
npm run test:e2e -- --grep '@onboarding'
Pop-Location

docker compose restart gateway
docker compose up -d --wait --wait-timeout 60
py -3.12 infra/test_gateway.py
```

Kongの検証は新規起動または再起動したゲートウェイを対象にします。KongはIP単位、FastAPIは利用者単位で制限します。Next.jsコンテナ経由で同じ送信元IPと認識されるアクセスは、ゲートウェイの枠を共有します。

## Adaption Stackで人格チャットを使う

AdaptionのInference Stack `stack/gemma-4-26b-a4b-it-1` を使います。ベースは `gemma-4-26b-a4b-it` です。RAGはStackに登録した `jp_persona_2026_roleplay` の `enhanced_prompt` と `enhanced_completion` を、架空の話し方・回答形式の例として検索します。本人の経験や価値観にはPostgreSQLの認可済みデータを使います。この経路はAutoScientistのLoRAをロードしません。

1. Git対象外のルートの `.env` にある既存の `ADAPTION_API_KEY` を使い、`ADAPTION_MODEL=stack/gemma-4-26b-a4b-it-1` と `PERSONA_PROVIDER=adaption` を設定します。キーはFastAPIコンテナだけに渡します。
2. `docker compose up --build -d --wait` で反映します。
3. [ダッシュボード](http://localhost:3000) の「マイトーク」を開くと、チャットに「Adaption Stack（RAG）」と表示されます。架空のデモ記録で応答と参照した思い出を確認できます。

有効化したチャットでは、認可済みの人格情報・選択された思い出・質問・直近最大6メッセージをAdaptionに送ります。自分の分身と話す場合は、対象年度の保存済みプロフィールから経験、価値観、関心、スキル、目標、性格、一人称、話し方を参照します。会話履歴はPostgreSQLに保存し、Adaptionに応答の保存を要求しません。ツールはStackのデータセットを参照する `file_search` に限定し、MemoryとSelf-improvementをリクエスト側でも無効にします。応答取得に失敗した場合はエラーを返します。モックでチャットを動かすには `PERSONA_PROVIDER=mock` に戻してください。[Responses API](https://docs.adaptionlabs.ai/api/python/resources/responses/methods/create) · [Stackのファイル検索](https://docs.adaptionlabs.ai/inference-stacks/key-concepts/#file-search)

### Stackを単体で確認する

```powershell
Push-Location api
python -m pip install -r requirements-adaption.txt
python -m scripts.check_adaption --env-file ../.env --check-model
python -m scripts.check_adaption --env-file ../.env --live
Pop-Location
```

`--check-model` は利用可能モデルの照会です。`--live` は架空の設定で推論を1回実行し、回答と検索件数・取得行数を表示します。利用枠を消費する可能性があります。検索結果が0件なら、Stackに対象データセットが紐づき、指定の列で検索インデックスが利用可能か確認してください。環境変数が設定ファイルより優先されます。

ローカルHTTPプロバイダーを使う場合は `PERSONA_PROVIDER=local`、`PERSONA_MODEL_URL`、必要に応じて `PERSONA_MODEL_TOKEN` を設定します。感情分析のHTTP契約は [API仕様](docs/api.md#モデルアダプター) を参照してください。

## 新規登録から分身を作る

「ログイン」から「新規登録」を選ぶと、年度プロフィールが開きます。話したい年度のプロフィールを保存すると、その年のマイトークを利用できます。2026年用のインタビューは年度プロフィールから開けます。

ホームで対象年度を切り替え、年度プロフィールと思い出を記録します。「マイトーク」で会話の年度を選び、「回答の根拠」を開くと、参照した思い出やプロフィールの経験を確認できます。「別の年度と比較」では登録内容の変化を振り返れます。既存の2026年の会話は同年度の履歴として引き継ぎます。

## Perfect Corpで人物アバターを作る

マイページの「人物アバター」で対象年度、写真、スタイルを選び、プレビューして送信への同意を確認します。写真はJPEGまたはPNGで2 MB以下、縦横とも64〜4096ピクセルです。元写真はme.2026に保存しません。既定の `AVATAR_PROVIDER=mock` ではサンプル画像を保存します。

生成済み画像はホームの「プロフィールの準備状況」の上に表示されます。AWSデモでの新規生成は、事前に承認した共通枠の範囲で1ユーザーにつき1日1回までです。提出時点では共通枠を使い切っているため、実生成とホーム表示は提出動画で確認できます。同じ写真・スタイルの通常送信は保存結果を再利用します。生成し直す場合は再生成のチェックを選びます。2027年以降のアバターは対象年度のプロフィールを先に保存してください。年度プロフィールの削除後も、保存済み画像はマイページで対象年度を選んで管理できます。

実画像生成は承認後、Git対象外の `.env` に `AVATAR_PROVIDER=perfect_corp` と `PERFECT_CORP_API_KEY` を設定して有効にします。V2ではAPIキーをそのままBearer認証に使用します。初回は `PERFECT_CORP_LIVE_LIMIT=1` とし、確認後は0へ戻してください。枠はこのDBで開始したタスク数で、通信が途中で失敗した場合も重複課金防止のため消費済みとして扱います。画像削除はme.2026に保存したコピーに適用されます。 [V2認証](https://docs.perfectcorp.com/develop/quick_start_guide) · [アバター単一画像APIと公表ユニット](https://docs.perfectcorp.com/reference/ai_avatar_generator#unit-consumption) · [外部サービスの保存・取り扱い条件](https://www.perfectcorp.com/perfectbeauty/youcam/privacy-policy-api)

## 提出版の機能範囲

提出版の中心は年度プロフィール・思い出・本人との対話・回答の根拠表示です。人物アバターは任意の補助機能として利用できます。動物診断、探索、交流、マッチング、SNSは提出デモの対象外です。

## 運用前に確認すること

公開運用時はHTTPS、正式な送信元を指定した `WEB_ALLOWED_ORIGINS`、`COOKIE_SECURE=true`、`ENABLE_DEMO=false` を設定し、PostgreSQLの開発用パスワードを変更します。Kongのアクセスログはコンテナ内の `/tmp/me2026-access.log` にあります。公開運用ではアクセス制限、ログの保存期間とローテーション、バックアップ方針を設定してください。モデルの品質と遅延は、提供されたモデルで検証します。

[実装計画](docs/implementation-plan.md) · [進捗](docs/progress.md) · [API仕様](docs/api.md) · [公開前レビュー](docs/security-review.md) · [コンテナ監査と公開用Compose](docs/container-audit.md) · [ハッカソンデモ・公開手順](docs/submission-launch.md) · [人格再現の評価結果](docs/persona-quality-evaluation.md) · [Adaption活用実績](docs/adaption-usage.md)
