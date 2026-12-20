# コンテナイメージの脆弱性監査

## 対象と集計方法

対象はローカルで使用する linux/amd64 のFastAPI、Next.js、PostgreSQL、Kongの実行イメージと、Next.jsのビルドステージです。別アーキテクチャやAWS上で作る成果物は、公開するダイジェスト単位で再確認してください。

Trivy 0.77.0を `ghcr.io/aquasecurity/trivy@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36` で固定しました。前後で同じ脆弱性DB（更新時刻 `2026-12-16T07:07:06Z`）を使っています。件数はTrivyの検出行単位です。同一CVEが複数パッケージに付く場合は個別に数えます。到達可能性や悪用可能性の判定は別です。

## 修正前 → 修正後の検出件数

| イメージ | CRITICAL | HIGH | MEDIUM | LOW | UNKNOWN |
| --- | --- | --- | --- | --- | --- |
| FastAPI | 0 → 0 | 60 → 50 | 93 → 61 | 90 → 69 | 20 → 20 |
| Next.js実行 | 1 → 0 | 49 → 53 | 125 → 69 | 99 → 72 | 20 → 20 |
| PostgreSQL | 2 → 1 | 111 → 69 | 180 → 111 | 176 → 150 | 74 → 73 |
| Kong | 0 → 0 | 2 → 0 | 96 → 86 | 6 → 6 | 0 → 0 |
| **実行イメージ合計** | **3 → 1** | **222 → 172** | **494 → 327** | **371 → 297** | **114 → 113** |
| Next.jsビルド専用 | 1 → 0 | 49 → 75 | 125 → 75 | 99 → 72 | 20 → 20 |

Dockerfileの埋め込みルールによる設定監査は、従来のHEALTHCHECK未定義2件から、修正後の失敗0件になりました。Composeは有効な設定を別途検証しました。実行イメージ・ビルドステージの最終ファイルシステムとイメージ設定、監査対象のDockerfile・Composeから、修正後のシークレットは検出されませんでした。修正前に検出された1件は公式PostgreSQLベースのテスト用秘密鍵でした。

Next.jsではBookwormからTrixieへの切り替えにより、実行イメージのHIGHは49件から53件、ビルド専用は75件に増えています。実行イメージからnpm由来のHIGHは除去され、残るHIGHはOSパッケージです。ビルド専用イメージにはnpmとその依存が残ります。

## 対応方針

- **Next.js実行イメージ**はNode 24を維持し、Debian trixieへの更新と対象OSパッケージの更新を適用しました。サーバー起動には不要なnpm・Corepack・Yarnを取り除き、npmに同梱された `tar` の指摘範囲を実行環境から排除しました。初回の `CVE-2023-45853` は旧bookwormのzlibでも出ましたが、Debianでは対象のminizipをビルドしていないと記載されています。ビルドステージのnpmは12.2.3に更新しています。ビルド環境は公開サービスの稼働コンテナに含めず、依存取得元とロックファイルを管理します。[DebianのCVE情報](https://security-tracker.debian.org/tracker/CVE-2023-45853)
- **FastAPI**は同じPython 3.12系で、glibc・OpenSSL・zstd等の修正版とpip 26.3.1を適用しました。修正版の記載がないOSパッケージは、公開エンドポイントから直接利用するか、非rootで動作しているかを区別して評価します。
- **Kong**は3.9系を維持し、Ubuntu nobleのglibcを2.39-0ubuntu8.13に更新しました。Kongの管理APIは無効とし、公開プロファイルではホストへのKongポート公開を外しています。既存のルーティング、リクエスト制限、ログの回帰を確認しました。
- **PostgreSQL**は16系の更新済み公式イメージを固定し、非rootのpostgresユーザーで起動します。rootから切り替えるための `gosu` と、公式ベース由来の既定テスト証明書の秘密鍵・証明書を最終ファイルシステムから削除しました。ベースの配布済みレイヤーは公開済みの公式イメージ由来です。このテスト鍵はme.2026の認証情報ではありません。Debian trixieの `libxml2` に残る `CVE-2026-6653` は同ディストリビューションの修正版がなく、DebianはMinorと分類しています。DBのポートは公開せず、アプリに一般ユーザーのXMLをDBで解析する経路は確認されませんでした。修正版がトラッキングされ次第、同じ16系で再検証します。[DebianのCVE情報](https://security-tracker.debian.org/tracker/CVE-2026-6653)
- 該当部品と固定済みとされる版はCSVの `fixed_version` に記録しています。空欄は今回のDBで対象パッケージに修正版の記載がないことを示します。

## 公開用Compose

`compose.yaml` に `compose.public.yaml` を重ねます。コンテナプロジェクトとDBボリュームをローカルデモから分離し、24文字以上の専用パスワードを `PUBLIC_POSTGRES_PASSWORD` で供給します。公開HTTPSオリジンは `PUBLIC_WEB_ORIGIN` に指定します。秘密値はビルド引数に含めません。公開用APIは、デモユーザーのあるDBや開発用のモック設定を検出すると起動を拒否します。

公開用ではデモ認証、Swagger、画像生成、AI同士の交流を無効にします。推薦理由と感情判定にはルールベースを使い、人格チャットは既存Adaption Stackを明示指定できます。既定の全体推論上限は0です。実行を許可するときに限って、公開用Stack ID、公開用の認証情報、上限を実行環境へ渡します。Secure Cookieを利用するため、実運用の外部入口にはHTTPSが必要です。

秘密値と公開オリジンを実行環境へ設定した後、有効な設定だけを表示せずに検証できます。

```powershell
docker compose -f compose.yaml -f compose.public.yaml config --quiet
```

ローカルの公開構成確認では、監査済みの同じファイルシステムを持つイメージを使い、空の専用DB、PostgreSQLの非root実行、デモ認証404、ヘルスチェック、ルールベースのプロバイダーと推論上限0を確認しました。AWS側の入口でのTLSやプラットフォームの監査は、公開時に別途確認してください。

## 再実行手順

1. 対象のComposeイメージをビルドし、`docker compose config --images` で名前を確認します。ビルド環境は `docker build --target build -t me2026-audit-web-builder web` で別に保存します。各イメージを `docker image save -o <archive.tar> <image>` で個別に保存し、対象イメージのダイジェストを記録します。
2. 公開第三者のイメージとしてTrivyを上記ダイジェストで取得し、一時フォルダーを `/audit` にマウントします。先に `image --cache-dir /audit/cache --download-db-only` でDBを取得します。監査時は `--network none` を指定し、Dockerソケット、ワークスペース、`.env` をマウントせず、アーカイブと一時フォルダーだけを渡します。
3. 各アーカイブで `image --cache-dir /audit/cache --cache-backend memory --skip-db-update --skip-java-db-update --skip-vex-repo-update --scanners vuln,secret --image-config-scanners secret --format json --input /audit/<archive.tar> --output /audit/<report.json>` を実行します。シークレット候補の生データを共有する場合はマスキング範囲を確認してください。
4. DockerfileとComposeだけを一時ディレクトリに複製し、`config --skip-check-update --format json` と `fs --scanners secret --format json` を実行します。今回のTrivy設定スキャンで認識されたのはDockerfileです。Composeは、通常構成と公開オーバーレイを `docker compose config --quiet` で構文検証し、公開オーバーレイの実際の起動と、環境設定・ポート・アカウントの確認を別に実施します。[Trivyの設定監査](https://trivy.dev/docs/latest/guide/scanner/misconfiguration/)
5. 同じDBで再スキャンし、READMEのAPIとEdge E2E、Kong検証を実行します。New findingsの有無は修正版、対象機能、依存互換性と合わせて判定します。
