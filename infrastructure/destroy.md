# 公開終了とAWSリソース削除

削除はデータを失う操作です。公開終了を確認し、対象AWSアカウント・東京リージョン・Stateの一致を確かめたうえで承認済みの作業として実施します。

1. 掲載したデモURLと審査用資格情報の配布を終了し、必要ならCaddyを停止します。[DuckDNSダッシュボードからme-2026 サブドメインを削除](duckdns.md#公開終了後)します。古いDNSキャッシュが想定される間はCaddyを停止し、第三者へIPが再割り当てされる前に公開DNSの応答を確認します。
2. 保存が承認された架空データがある場合だけ、SSM経由で必要な架空の記録だけをローカルの暗号化領域へ取り出し、復元確認を行います。アプリの環境ファイル、セッション、資格情報は保存対象外です。EC2のルートEBSとそのDockerボリュームは終了時に削除されます。
3. 同じプロファイルとTerraformディレクトリで削除planをレビューします。

```bash
cd "$ME2026_TF_DIR" # 適用したWSL作業ディレクトリを指定
export AWS_PROFILE=me2026-operator
aws sts get-caller-identity
# planで確認した実際のAWSアカウントIDを指定
export TF_VAR_expected_aws_account_id=000000000000
export TF_VAR_operator_public_key="$(cat "$HOME/.ssh/me2026-hackathon.pub")"
terraform state list
terraform plan -destroy -input=false -out=destroy.tfplan
terraform show destroy.tfplan
# 対象がこのデモだけで、削除承認が確認できた場合
terraform apply destroy.tfplan
terraform state list
```

4. StateだけでなくAWS上でも、対象名のEC2、Elastic IP、EBSが残っていないか確認します。終了直後のEC2は `terminated` として一時表示されることがあります。残ったEIPとEBSには課金が続くため、対象タグとIDを確認して処理します。

```bash
stack=me2026-hackathon  # nameを変更した場合は実際の値
aws ec2 describe-instances --region ap-northeast-1 --filters "Name=tag:Stack,Values=$stack" \
  --query 'Reservations[].Instances[].[InstanceId,State.Name]'
aws ec2 describe-addresses --region ap-northeast-1 --filters "Name=tag:Stack,Values=$stack" \
  --query 'Addresses[].AllocationId'
aws ec2 describe-volumes --region ap-northeast-1 --filters "Name=tag:Stack,Values=$stack" \
  --query 'Volumes[].VolumeId'
```

5. 未完了ならStateとplanを保管して原因を調べます。削除完了を確認できたあと、専用のSSH鍵とSSH設定、ローカルの保存plan、共有した資格情報を、運用者の判断で整理します。AWS請求の反映を後日確認します。
