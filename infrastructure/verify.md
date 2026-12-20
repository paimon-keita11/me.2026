# 動作確認と運用

## ローカルでの事前確認

```bash
cd infrastructure/terraform
terraform fmt -check -recursive
terraform validate
terraform show -json review.tfplan | python3 ../scripts/check-config.py plan
cd ../..
for file in infrastructure/scripts/*.sh; do bash -n "$file" || exit; done

PUBLIC_WEB_ORIGIN=https://me-2026.duckdns.org \
PUBLIC_POSTGRES_PASSWORD=synthetic-validation-passphrase \
PUBLIC_ADAPTION_DAILY_REQUEST_LIMIT=0 \
docker compose --env-file infrastructure/.env.production.example \
  -f compose.yaml -f compose.public.yaml -f infrastructure/compose.aws.yaml config --format json \
  | python3 infrastructure/scripts/check-config.py compose
```

合成設定で構成検証します。実際の設定は `config --quiet` を使って確認します。配布物は `package-source.sh` で作成し、`tar -tzf` でファイル名を確認します。APIとブラウザーの回帰テストは [README](../README.md#テスト) を参照してください。

## 公開後

1. me-2026.duckdns.orgのAレコードがElastic IPを引き、外部端末からHTTPがHTTPSへ転送され、公的TLS証明書のホスト名が一致することを確認します。HTTP側にはBasic認証の資格情報を送信しません。
2. 未認証のHTTPSが401となること、審査用認証後にヘルスが200となり、`demo_enabled=false`、`persona_provider=adaption`、`emotion_provider=rules` となることを確認します。`curl --user reviewer` はパスワードを対話入力できます。
3. ブラウザーで新規登録し、セッションCookieのSecure、HttpOnly、SameSite=Laxを確認します。デモ認証、Swagger、探索、交流、推薦、SNSの公開APIが無効であることを確認します。EC2のセキュリティグループには80/443の着信ルールのみがあり、SSHはSSM経由で接続します。
4. 架空の利用者Aで2025年と2026年に異なるプロフィールと思い出を保存し、年度を切り替えます。別ブラウザープロファイルの架空利用者Bには、Aのプロフィール、思い出、会話履歴が自分の画面に表示されないことを確認します。
5. 日次枠が承認済みの場合だけ、架空の思い出について1～2回質問します。回答の根拠から記録が開くこと、別年度の経験が混ざらないこと、再ログイン後も履歴が見えることを確認します。Adaptionの大量呼び出しにはモックテストを使用します。
6. `sudo systemctl status caddy`、`sudo docker system df`、`df -h /` を確認します。ディスクが逼迫し始めた場合は、バックアップと以前のリリースを確認してから不要物を個別に整理します。レート制限と日次枠は保持し、審査終了時はDNSとインフラを削除します。

短期デモのCaddy入口は審査者によるアクセスを前提としています。共有資格情報が流出した場合は枠を0に戻し、審査用パスワードを生成し直してCaddyを再読込します。

## 2026年12月17日の確認結果

- WSL Ubuntu 24.04のTerraform 1.14.0で初期化、fmtチェック、validateに成功。AWS認証情報が利用可能なWindows側でも検証し、東京リージョンのAMIを読み取り、17追加・0変更・0削除のplanと設定検査に成功。planは検証専用の公開鍵を使用。承認後は運用者の公開鍵で再作成する。
- API回帰テスト83件、配布アーカイブから起動したDocker ComposeでPlaywright 7件が成功。Kongのルーティング、429、ログの項目と合成秘密値の非出力も確認。配布アーカイブ57ファイルを検査し、除外対象ファイル、設定済みの秘密値、秘密鍵やAWSアクセスキー形式の混入は検出されなかった。
- 公開用Composeの起動、Alembic、Secure Cookie、デモ認証と対象外APIの停止、推論枠0での429を確認。Caddyはローカルの内部証明書で、審査用認証前の401と認証後のAPI応答200を確認。
- AWS上のインスタンス、Session Manager、公開DNS、公的証明書、外部端末での実APIスモークは適用承認後の確認対象。

## AWS公開環境での確認

- DuckDNS、外部からの公的TLS証明書検証、HTTPからHTTPSへの転送、審査用Basic認証の未認証401と認証済み200を確認。
- Kong経由でヘルス200、レート制限ヘッダー、デモ認証の無効化を確認。FastAPI、PostgreSQL、Kong、Next.jsのコンテナは正常。外部着信は80/443のみ。
- 架空の2ユーザーで登録・再ログイン、Secure・HttpOnly・SameSite=Lax、記録と会話履歴の分離を確認。現行Adaption Inference Stackへの推論1回で、登録した2026年の記録を根拠として引用する回答と一人称を確認。Stack内部のRAG検索ログはこのテストの観測対象外。
- Terraformの状態を追加0・変更0・削除0で同期。終了用の削除Planは17リソースを対象とし、削除の実行は公開終了時に行う。
