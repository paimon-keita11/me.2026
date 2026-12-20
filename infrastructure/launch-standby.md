# AWS公開直前の待機と復旧

この手順は東京リージョンの `me2026-hackathon` 向けです。公開開始の明示承認までは、AWSの参照とTerraform Planのレビューで待機します。以前に保存したレビュー用Planは、公開当日のApplyに使いません。

## 公開当日までの確認

- IAM Identity Center（米国東部、バージニア北部）の **Settings → Authentication → Multi-factor authentication** で組織の要求頻度を確認します。**Users → me2026-operator → MFA devices** で運用者の登録を確認します。[AWSのMFA設定手順](https://docs.aws.amazon.com/singlesignon/latest/userguide/mfa-getting-started.html)
- ルートのMFAとアクセスキー有無は IAM の `GetAccountSummary` で確認できます。キーの残存が確認された場合は、利用元を特定し、SSOなどへの移行後にアカウント所有者が **Security credentials → Access keys** で対処します。Terraformでは運用者SSOを使います。[AWSのルートユーザー運用指針](https://docs.aws.amazon.com/IAM/latest/UserGuide/root-user-best-practices.html)
- AWS Billingの **Credits** で残高・対象サービス・期限、**Bills → Savings** で反映見込みを再確認します。7日間の基準費用は[構成と費用](README.md#7日間の概算)を参照し、DNS切り替えや後片付けを含めて期限前に完了できる終了日時を決めます。[AWSのクレジット確認手順](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/credits-view-balance.html)

## SSO再認証と新しいPlan

WSL Ubuntuのリポジトリ直下で実行します。端末に表示されたURLを開き、`me2026-operator` で認証します。以下のアカウントIDは前回のSSOレビューで別途確認した対象アカウントIDに置き換えます。ブラウザーで認証を終えるまでAWS CLIは待機します。

```bash
(
  set -euo pipefail
  umask 077
  expected_account_id='<確認済みの12桁のAWSアカウントID>'
  [[ $expected_account_id =~ ^[0-9]{12}$ ]]
  export TF_VAR_expected_aws_account_id="$expected_account_id"
  TF_VAR_operator_public_key=$(cat "$HOME/.ssh/me2026-hackathon.pub")
  export TF_VAR_operator_public_key
  repo=$PWD

  operator() {
    env -i HOME="$HOME" USER="$USER" PATH=/usr/local/bin:/usr/bin:/bin \
      AWS_CONFIG_FILE="$HOME/.aws/config" AWS_SHARED_CREDENTIALS_FILE=/dev/null \
      AWS_PROFILE=me2026-operator AWS_REGION=ap-northeast-1 AWS_DEFAULT_REGION=ap-northeast-1 \
      AWS_EC2_METADATA_DISABLED=true AWS_IGNORE_CONFIGURED_ENDPOINT_URLS=true AWS_PAGER= \
      TF_CLI_CONFIG_FILE=/dev/null TF_IN_AUTOMATION=1 \
      TF_VAR_expected_aws_account_id="$TF_VAR_expected_aws_account_id" \
      TF_VAR_ubuntu_ami_id=ami-007f48aa12f9dbe17 \
      TF_VAR_operator_public_key="$TF_VAR_operator_public_key" "$@"
  }

  operator aws sso login --profile me2026-operator --use-device-code --no-browser
  caller=$(operator aws sts get-caller-identity --query Arn --output text)
  case "$caller" in
    arn:aws:sts::"$expected_account_id":assumed-role/AWSReservedSSO_me2026-deploy_*/me2026-operator)
      printf '確認済み: %s\n' "$caller" ;;
    *) printf '想定外のAWS認証主体: %s\n' "$caller" >&2; exit 1 ;;
  esac

  install -d -m 0700 "$HOME/.local/state"
  ME2026_TF_DIR=$(mktemp -d "$HOME/.local/state/me2026-operator.XXXXXXXX")
  install -m 0600 "$repo"/infrastructure/terraform/*.tf \
    "$repo"/infrastructure/terraform/.terraform.lock.hcl "$ME2026_TF_DIR/"
  printf 'Terraform作業ディレクトリ: %s\n' "$ME2026_TF_DIR"
  cd "$ME2026_TF_DIR"
  operator terraform init -input=false -lockfile=readonly
  operator terraform fmt -check -recursive
  operator terraform validate
  operator terraform plan -input=false -out=review.tfplan
  operator terraform show -json review.tfplan |
    python3 "$repo/infrastructure/scripts/check-config.py" plan
  operator terraform show -no-color review.tfplan >review-plan.txt
)
```

初回公開用は、対象のタグ・名前で既存リソースが無いことと、**17追加・変更0・削除0**、`me-2026.duckdns.org`、セキュリティ設定、料金をレビューします。作業ディレクトリを記録し、承認後は同じアカウントとロールを確認して、そのディレクトリのレビュー済みPlanを[デプロイ手順](deploy.md)で使用します。Apply・Destroyのシェルでも、この例の `operator` と同様に静的認証情報を除外し、実行直前にSTSでロールを再確認します。初回Applyが始まった時点から、復旧・削除にはこのディレクトリとStateを使います。PlanとStateはWSLの所有者専用ディレクトリに保管します。

## Apply途中の権限エラー

1. Applyを中断した時点のエラーから、拒否されたAWSアクション、リソース、時刻、リクエストIDを記録します。並行した再実行を止め、元の作業ディレクトリで `terraform state list` と `terraform show` を確認します。Stateがある場合は `umask 077` の下で `terraform state pull > "state-before-recovery-$(date -u +%Y%m%dT%H%M%SZ).json"` を実行し、成功時のバックアップをWSL内に保持します。`errored.tfstate` が出た場合も保全し、書き戻す前に元のStateとAWS上の実体を照合します。
2. SSO再認証のうえ、STSで運用者ロールを再確認します。失効と権限不足を切り分け、担当管理者が必要に応じて、そのアクションのリソース条件・タグ・リージョン、`iam:PassRole`、権限境界、SCP、コンソール側の許可セット反映を調べます。権限の変更が必要なら対象を絞り、別途承認を受けます。
3. StateとAWSのタグ・実IDを照合します。再開する場合は元の作業ディレクトリで新規Planを生成し、作成済み分を踏まえて差分をレビューします。残り件数が変わるため、初回17件専用のチェッカーは復旧Planに適用しません。続行は新しい差分の承認後です。[TerraformのApply失敗時の動作](https://developer.hashicorp.com/terraform/cli/commands/apply)

## 部分作成の取り消しと公開終了

- 中止時は元のStateから `terraform plan -destroy` を作り、削除対象をレビューして、削除承認後に適用します。AWS上に作成済みでStateに無いリソースは、実ID・タグ・関連付けと所有を照合します。対応するTerraformリソースがある場合は、承認のうえ元のStateへインポートしてから削除Planを再生成します。個別削除が必要な場合は、依存関係と個別の対象IDを確認して別途承認を取ります。
- 公開が始まっていた場合は、審査用URLの配布を終了し、Caddy停止・DuckDNSの対象サブドメイン削除を済ませます。保全が承認されたデータがある場合はEBS削除前に退避します。コマンドと順序は[公開終了と削除](destroy.md)に従います。
- 削除後はStateとAWSの両方を確認します。事前に控えたIDでも照合し、稼働・停止中EC2、Elastic IP、EBS、追加で作成したスナップショットやバックアップの残存を確認します。課金項目以外ではVPCとその依存リソース（サブネット、ルートテーブル、IGW、セキュリティグループ、ENI）、EC2キーペア、IAMロール・インスタンスプロファイルを確認します。事前に管理者が登録した権限境界とSSO設定はTerraformの管理対象外です。請求への反映は後日Billingでも確認します。

StateのIDに加えて、次の読み取り専用コマンドでも照合できます。前節と同様に認証情報を分離した `me2026-operator` の環境で実行します。タグの無いリソースは事前に記録したIDで個別に照合します。権限エラーやタイムアウトは確認未完了として扱います。

```bash
stack=me2026-hackathon
for kind in vpcs subnets internet-gateways route-tables security-groups network-interfaces; do
  aws ec2 "describe-$kind" --region ap-northeast-1 --filters "Name=tag:Stack,Values=$stack"
done
aws ec2 describe-key-pairs --region ap-northeast-1 --filters "Name=key-name,Values=$stack-operator"
aws iam get-role --role-name "$stack-ssm"
aws iam get-instance-profile --instance-profile-name "$stack-ssm"
```

ネットワークとキーペアの検索結果は空、削除済みロールとインスタンスプロファイルの取得は `NoSuchEntity` が想定です。スナップショットやAWS Backupを別途作成していた場合は、参照権限を持つ管理者が元ボリュームIDなどで照合します。
