# me.2026

**2026年の自分を、未来に残そう。**

思い出と価値観を記録し、2026年の自分を再現した分身AIと話せるWebアプリです。既定ではモック推論を利用し、画面にデモモードと表示します。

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
| [http://localhost:8200/api/v1/docs](http://localhost:8200/api/v1/docs) | Kong経由のSwagger UI |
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
npm run test:e2e
Pop-Location

docker compose restart gateway
py -3.12 infra/test_gateway.py
```

Kongの検証は新規起動または再起動したゲートウェイを対象にします。KongはIP単位、FastAPIは利用者単位で制限します。Next.jsコンテナ経由で同じ送信元IPと認識されるアクセスは、ゲートウェイの枠を共有します。

## AIモデルを接続する

1. Adaptionで用意した学習済みモデルを、自前の推論サーバーまたはアダプターに配置します。
2. 人格と感情に対応する [HTTP契約](docs/api.md#モデルアダプター) を実装します。それぞれのプロバイダーを個別に切り替えられます。
3. `.env` で `PERSONA_PROVIDER=local`、`PERSONA_MODEL_URL`、必要に応じて `PERSONA_MODEL_TOKEN` を設定します。感情も切り替える場合は `EMOTION_PROVIDER`、`EMOTION_MODEL_URL`、`EMOTION_MODEL_TOKEN` を改めます。
4. `docker compose up -d api` でAPIに反映し、ヘルスチェックと架空の記録を使ったトークを確認します。Docker内から到達可能なURLを指定してください。

## 運用前に確認すること

公開運用時はHTTPS、正式な送信元を指定した `WEB_ALLOWED_ORIGINS`、`COOKIE_SECURE=true`、`ENABLE_DEMO=false` を設定し、PostgreSQLの開発用パスワードを変更します。Kongのアクセスログはコンテナ内の `/tmp/me2026-access.log` にあります。公開運用ではアクセス制限、ログの保存期間とローテーション、バックアップ方針を設定してください。モデルの品質と遅延は、提供されたモデルで検証します。

[実装計画](docs/implementation-plan.md) · [進捗と未実施事項](docs/progress.md) · [API仕様](docs/api.md)
