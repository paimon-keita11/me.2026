# WSL Ubuntuからのデプロイ

`apply` はAWSリソースを作成します。手順の「作成」以降は明示承認を得てから実行します。公開ホスト名は `me-2026.duckdns.org` です。[登録・IP更新・削除の手順](duckdns.md)

## 1. レビューと事前準備

WSL UbuntuにTerraform 1.8以上、AWS CLI v2、Session Manager plugin、Git、OpenSSH、Python 3を用意します。AWSアカウントと認証プロファイルを確認し、IAMロール作成と対象ロールへの `iam:PassRole` を含め、承認済みインフラ操作に必要な権限を使用します。デプロイだけを担当する人には、対象EC2と必要なセッション文書への `ssm:StartSession` などを限定して付与します。[運用用プロファイルの準備](operator-profile.md) · [SSHの権限例](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-getting-started-enable-ssh-connections.html)

作業ツリーのルートから実行します。ハッカソン専用鍵がまだ無い場合だけ、既存ファイルが無いパスへ `ssh-keygen -t ed25519 -f ~/.ssh/me2026-hackathon -C me2026-hackathon` で生成します。明示承認後の適用には、対象アカウントの限定権限付きプロファイルを使用します。

```bash
export AWS_REGION=ap-northeast-1 AWS_PAGER=
export AWS_PROFILE=me2026-operator
aws sts get-caller-identity
# 確認済みの対象AWSアカウントIDを指定
export TF_VAR_expected_aws_account_id=000000000000
export TF_VAR_ubuntu_ami_id=ami-007f48aa12f9dbe17
# 初回生成済みの運用者鍵を使う
export TF_VAR_operator_public_key="$(cat "$HOME/.ssh/me2026-hackathon.pub")"
repo=$PWD
umask 077
install -d -m 0700 "$HOME/.local/state"
ME2026_TF_DIR=$(mktemp -d "$HOME/.local/state/me2026-hackathon.XXXXXXXX")
install -m 0600 "$repo"/infrastructure/terraform/*.tf "$repo"/infrastructure/terraform/.terraform.lock.hcl "$ME2026_TF_DIR/"
printf '%s\n' "$ME2026_TF_DIR"
cd "$ME2026_TF_DIR"
terraform init
terraform fmt -check -recursive
terraform validate
umask 077
terraform plan -input=false -out=review.tfplan
terraform show -json review.tfplan | python3 "$repo/infrastructure/scripts/check-config.py" plan
```

初回は17リソースの作成が想定です。準備済みplanがある場合は、そのWSLディレクトリをレビュー・適用・削除に使います。認証プロファイルを変更した場合は、対象アカウントが一致することを確かめ、適用用プロファイルでplanを再確認します。planファイルとStateはGit管理外です。同じWSL環境・作業ディレクトリを削除完了まで保持し、Stateを保護します。Terraformで指定していない公開鍵以外の秘密値を変数、State、User Dataに追加しないでください。公開用の許可セットを使う場合は、許可済みのCanonical AMIを `ubuntu_ami_id` に指定します。公開後の再plan時は `terraform output -raw ami_id` で得たIDを `ubuntu_ami_id` に固定し、AMI更新によるEC2置換を防ぎます。

## 2. 作成とDNS（承認後）

```bash
aws sts get-caller-identity --profile me2026-operator
terraform apply review.tfplan
instance_id=$(terraform output -raw instance_id)
terraform output -raw elastic_ip
public_hostname=$(terraform output -raw public_hostname)
aws ssm describe-instance-information --filters "Key=InstanceIds,Values=$instance_id" \
  --query 'InstanceInformationList[0].PingStatus' --output text
```

SSMが `Online` になるまで待ちます。[DuckDNSダッシュボードで対象行の現在IPをElastic IPに更新](duckdns.md#elastic-ipを割り当てたあと)し、公開DNSから同じIPv4が引けることを確認します。Caddyが80/443で証明書を取得します。[Caddyの自動HTTPS](https://caddyserver.com/docs/automatic-https)

初回のSSHホスト鍵は、SSMの通常セッションで表示した指紋と照合します。

```bash
aws ssm start-session --target "$instance_id"
# EC2上で確認してから exit
sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

WSLの `~/.ssh/config` に次のエントリを追加し、`HostName` を出力されたEC2 IDに置き換えます。

```sshconfig
Host me2026-demo
    HostName i-0123456789abcdef0
    User ubuntu
    IdentityFile ~/.ssh/me2026-hackathon
    IdentitiesOnly yes
    ProxyCommand aws --profile me2026-operator --region ap-northeast-1 ssm start-session --target %h --document-name AWS-StartSSHSession --parameters portNumber=%p
```

`ssh me2026-demo` の初回接続で指紋を照合してから保存します。SSM未登録の場合はEIP、443送信、インスタンスプロファイル、SSM Agentを確認します。アカウントのSession Manager設定で追加のKMS権限を必須としている場合は、運用者と該当キーだけに絞った構成を別途確認します。

## 3. 配布と起動

リポジトリのルートに戻り、次を実行します。

```bash
bash infrastructure/scripts/deploy.sh me2026-demo "$public_hostname"
# public_hostname は me-2026.duckdns.org
```

配布スクリプトは実行に必要なソースの作業ツリー版をアーカイブにし、SSM経由で転送します。`.env`、Gitメタデータ、DB、Terraform、テスト成果物は配布対象外です。初回だけ審査用のBasic認証パスワードとAdaption日次枠を対話入力し、枠が正なら既存APIキーを非表示で入力します。審査用ユーザー名は `reviewer` です。パスワードは別経路で審査者に共有します。日次枠は0～100で、既定は0です。AWS費用と外部推論枠は別に扱います。実APIを使う審査を確定してから必要最小限の枠を設定します。

セットアップはDocker Engine、Compose、Caddyをインストールし、PostgreSQLのパスワードを生成します。既存の公開用Composeを起動して、AlembicとHTTPヘルスを確認します。以後の同一ホスト名の再配布は秘密値とDBを再利用します。`/opt/me2026/current` は成功時に更新されます。

キーや上限の変更は、EC2上で `sudoedit /etc/me2026/production.env` を使い、同じ配布コマンドで反映します。枠を止めるには `PUBLIC_ADAPTION_DAILY_REQUEST_LIMIT=0` に戻して反映します。公開側では1ユーザーあたり1日15件、アカウント共有の毎分20件を適用します。AWS以外から同じAdaptionアカウントを利用する場合は、その分も考慮して運用します。

### 写真からのアバター生成

実生成を承認した場合は、EC2上の `/etc/me2026/production.env` に `PUBLIC_AVATAR_PROVIDER=perfect_corp`、`PUBLIC_PERFECT_CORP_LIVE_LIMIT` に承認済みの合計回数、`PUBLIC_PERFECT_CORP_API_KEY` に既存のキーを設定して再配布します。公開版のユーザー単位の上限は1日1回です。合計枠はDBに残る累積の生成開始回数で、利用者が画像を削除した場合にも戻りません。新規生成を停止する場合は `PUBLIC_AVATAR_PROVIDER=disabled` と `PUBLIC_PERFECT_CORP_LIVE_LIMIT=0` を設定して再配布します。保存済みの画像は、引き続き本人が取得・削除できます。

### 再配布の確認

再配布前に `readlink -f /opt/me2026/current` のパスを記録します。復旧時は以前のリリースディレクトリで、同じ `me2026-public` プロジェクトを起動します。DBは共有されるため、後方互換性のあるマイグレーションを確認してから操作します。

```bash
cd /opt/me2026/releases/previous-release
sudo docker compose --project-name me2026-public --env-file /etc/me2026/production.env \
  -f compose.yaml -f compose.public.yaml -f infrastructure/compose.aws.yaml up -d --build --wait
```

[HTTPSと審査導線の確認](verify.md)へ進みます。
