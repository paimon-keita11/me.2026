# DuckDNSで短期公開する

EC2のElastic IPをDuckDNSの無料サブドメインに割り当て、Caddyが公的なTLS証明書を取得します。DNSの更新と削除はブラウザーの管理画面で操作します。TerraformはElastic IPと適用先AWSアカウントを管理し、DuckDNSの資格情報は管理画面内で扱います。

## 登録済みホスト名

審査URLは `https://me-2026.duckdns.org/welcome` です。取得済みの `me-2026` を使います。審査用URLの共有は、Elastic IPへの更新と公的証明書の発行、審査用認証の確認が済んでからです。トークンのコピーや設定ファイルへの保存は不要です。ダッシュボードを共有する場合はトークンが表示されないようにします。

## Elastic IPを割り当てたあと

Terraformの適用は明示承認後に実行します。レビュー済みplanと同じ作業ディレクトリで、Elastic IPとホスト名を確認します。

```bash
terraform output -raw elastic_ip
terraform output -raw public_hostname
```

1. DuckDNSの `me-2026` 行の `current ip` をElastic IPに置き換え、`update ip` を押します。固定IPv4なので定期更新ジョブは不要です。
2. 次のコマンド例の表示されたIPv4がElastic IPと一致するまで待ちます。新規のIPv4専用サブドメインを使います。過去にIPv6を登録したサブドメインを使う場合は、古いAAAAが残っていないことを確認します。

```bash
host=me-2026.duckdns.org
getent ahostsv4 "$host" | awk '{print $1}' | sort -u
# dig を利用できる場合は公開DNSでも照合
dig +short A "$host" @1.1.1.1
dig +short AAAA "$host" @1.1.1.1
```

3. [SSMの接続設定](deploy.md#2-作成とdns承認後)を済ませ、リポジトリのルートで `bash infrastructure/scripts/deploy.sh me2026-demo "$host"` を実行します。Caddyは80/443で自動HTTPSを試みます。Caddyの審査用Basic認証とme.2026のSecure Cookieはそのまま利用します。正しい証明書でHTTPSが開き、Basic認証とアプリ認証が順番に動くことを外部端末で確認します。[Caddyの自動HTTPS](https://caddyserver.com/docs/automatic-https) · [動作確認](verify.md)

## 公開終了後

1. 審査ページなどから公開URLの案内を取り下げ、必要ならSSM接続先で `sudo systemctl stop caddy` を実行します。
2. DuckDNSにサインインし、 `me-2026` 行の `delete domain` で今回のサブドメインだけを削除します。別のDuckDNSドメインやアカウントは操作不要です。
3. `dig +short A "$host" @1.1.1.1` とAAAAの応答を確認し、以前のElastic IPに向くDNSキャッシュが消えることを確認します。続いて [AWS側の削除](destroy.md) を実施し、EIPとEBSが残っていないことを確認します。

[DuckDNSのFAQ](https://www.duckdns.org/faqs.jsp)
