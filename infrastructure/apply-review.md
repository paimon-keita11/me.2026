# Terraform apply前の最終レビュー

コードと読み取り専用planに、適用を止める構成上の不備は見つかりませんでした。公開には、対象AWSアカウントと権限、DNSを変更できるホスト名、クレジット適用条件、公開・削除日時の確定が必要です。適用後にSSMと外部HTTPSの動作を確認します。

再確認では、読み取り専用planが17追加・0変更・0削除で、planと公開用Composeの検査が成功しました。保存planとJSONの両方を照合し、設定済みの秘密値は検出されませんでした。Caddyの標準入力によるパスワードのハッシュ化にも成功しました。レビュー時点で使った環境のツール確認結果は、公開前の導入・準備記録と区別します。

## planに含まれる17リソース

| # | Terraformアドレス | 用途 |
| --- | --- | --- |
| 1 | `aws_vpc.demo` | 東京リージョンの専用ネットワーク |
| 2 | `aws_subnet.public` | EC2用パブリックサブネット |
| 3 | `aws_internet_gateway.demo` | VPCとインターネット間の接続 |
| 4 | `aws_route_table.public` | サブネット用ルートテーブル |
| 5 | `aws_route.internet` | IPv4のデフォルトルートをIGWへ向ける |
| 6 | `aws_route_table_association.public` | サブネットへルートテーブルを割り当てる |
| 7 | `aws_security_group.web` | EC2の入出方向を制限 |
| 8 | `aws_vpc_security_group_ingress_rule.web["http"]` | TCP 80のHTTPリダイレクトとACME |
| 9 | `aws_vpc_security_group_ingress_rule.web["https"]` | TCP 443のHTTPS |
| 10 | `aws_vpc_security_group_egress_rule.updates["http"]` | TCP 80のOSパッケージ取得等 |
| 11 | `aws_vpc_security_group_egress_rule.updates["https"]` | TCP 443のSSM、Adaption、レジストリ、ACME |
| 12 | `aws_iam_role.ssm` | EC2のみが引き受けるSSM用のロール |
| 13 | `aws_iam_role_policy.ssm` | SSM登録・チャネル操作の5アクションを付与 |
| 14 | `aws_iam_instance_profile.ssm` | EC2にSSMロールを渡す |
| 15 | `aws_key_pair.operator` | SSMトンネル内のSSH/SCPに使う運用者の公開鍵 |
| 16 | `aws_instance.demo` | Ubuntu 24.04のt3.medium。暗号化gp3 20 GBはこの項目に含まれる |
| 17 | `aws_eip.demo` | DNSのAレコードが指す固定IPv4 |

CanonicalのUbuntu AMI照会はデータソースで、上表の作成件数には含まれません。承認用planには運用者の実公開鍵を使用してください。

## 構成確認

- **IAM**。EC2は `ssm:UpdateInstanceInformation` と、SSMメッセージの `CreateControlChannel`、`CreateDataChannel`、`OpenControlChannel`、`OpenDataChannel` のみ。AWSの最小例と一致します。ロールの信頼先はEC2です。操作者側では実際のAWSアカウントと権限を確認し、Session Managerの接続権限を対象EC2と利用するセッション文書に絞ります。組織側のKMS必須設定などがある場合は実接続を確認します。[AWSの最小権限例](https://docs.aws.amazon.com/systems-manager/latest/userguide/getting-started-create-iam-instance-profile.html)
- **メタデータと公開ポート**。`http_tokens=required`、応答ホップ上限1、メタデータ経由のタグを無効化。外部着信は80・443、Next.jsの3000はホストのループバックのみです。PostgreSQLとKongのポートはホストに公開せず、Kong Admin APIは無効です。SSHとSCPはSSM経由です。
- **秘密情報**。Terraformは公開鍵などの非秘密入力と公開AMIパラメータを使用します。User Dataは空です。StateとplanはGit管理外に置き、WSLのアクセス制限された領域で保管します。EC2上の初回セットアップがPostgreSQLパスワードを生成し、Adaptionキーは必要な場合だけ非表示で入力します。いずれもroot専用の `/etc/me2026/production.env` に保存します。実環境でComposeの展開済み設定やコンテナ環境をログへ貼らないでください。
- **二段階の認証**。審査用Basic認証はCaddyで検査し、`Authorization` を上流へ転送しません。アプリは各ユーザーを別に認証し、Secure・HttpOnly・SameSite=LaxのCookieでセッションを管理します。審査権限と利用者データの所有権は独立します。アプリのログアウト後もブラウザーが審査用資格情報を保持する場合があるため、審査端末を共用する際は別ブラウザープロファイルを使います。
- **推論とコスト**。Adaptionは公開時に日次枠を対話設定します。既定0、ユーザーごとに15回/日、アプリ全体で20回/分。EC2のCPUクレジットは `standard` で、枯渇時はベースラインに戻ります。AWSの7日間の基本料はインスタンス9.14 USD、gp3 0.45 USD、IPv4 0.84 USDで約10.43 USD（税抜）。通信超過、ドメイン費用、バックアップ、Adaptionは別です。[Standardモード](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/burstable-performance-instances-standard-mode.html) · [料金と構成図](README.md)
- **削除**。`aws_eip.demo` をTerraformが解放し、ルートEBSは `delete_on_termination=true` でEC2終了時に削除されます。作成前のデモ用タグの検索ではEC2、EIP、EBSは各0件でした。削除前にIDを控え、削除後にStateとAWSの両方でEC2・EIP・EBSを確認します。別途作成したスナップショット・AWS Backupや組織の自動バックアップ、登録ドメインは個別に確認します。インスタンスの停止中もEIPとEBSは課金対象です。[EBSの終了時削除](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/preserving-volumes-on-termination.html) · [IPv4料金](https://aws.amazon.com/vpc/pricing/) · [削除手順](destroy.md)

## 運用者が準備するもの

1. **AWSの対象アカウントとWSL環境**。WSL内でAWS CLI v2、Terraform、Session Manager pluginを利用できるようにし、適切なAWSプロファイルを用意します。作成・削除・対象インスタンスロールへの `iam:PassRole` と、SSM接続に必要な承認を確認します。作成前と削除前に `aws sts get-caller-identity` で対象を照合します。
2. **公開ホスト名とDNS編集権限**。短期公開は取得済みの `me-2026.duckdns.org` を使用します。[DuckDNSの無料サブドメイン](duckdns.md)の管理画面で作成後にAをElastic IPへ設定し、同名の古いAAAA・CNAMEや、証明書発行を妨げるCAA設定を確認します。[CaddyのDNSとHTTPS要件](https://caddyserver.com/docs/troubleshooting)
3. **鍵と審査用資格情報**。専用Ed25519鍵を作り、Terraformに渡すのは `.pub` のみ。審査用パスワードは16文字以上・72バイト以内で用意し、HTTPS URLと別の経路で必要な人に共有します。既存Adaptionキーは、実推論の利用枠が承認された場合だけEC2で入力します。
4. **請求と公開終了**。BillingのCreditsで残高、失効日、対象製品を確認し、初回起動から7日程度で削除する日時と担当を決めます。AWS Budgetsを利用する場合は通知の遅れを見込み、通知とは別に削除予定を管理します。[クレジットの適用](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/useconsolidatedbilling-credits.html) · [予算通知の注意点](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html)

## 実行順

1. WSLで専用鍵を作成し、AWS認証を照合。Terraformを初期化して、実公開鍵でplanを保存し、17追加・0変更・0削除と設定検査を確認。
2. 明示承認後、レビュー済みplanをapplyし、出力されたEC2 IDとEIPを記録。SSMが `Online` になったら、通常のSSMセッションでSSHホスト鍵指紋を照合する。
3. 専用ホスト名のAレコードをEIPへ向ける。WSLのSSH設定にSSMプロキシを設定し、`bash infrastructure/scripts/deploy.sh me2026-demo 実ホスト名` を実行。
4. 外部端末でHTTPリダイレクト、公的証明書、審査認証、アプリログイン、二人の架空アカウントの分離を確認。承認された枠でだけ実APIスモークを実行。
5. 公開終了時はデモURLを停止。必要に応じてCaddyを停止し、DNSを削除した後、削除planをレビューして適用し、課金対象が残っていないことを確認。

[コマンド付きデプロイ手順](deploy.md) · [公開後の確認](verify.md) · [AWS削除と残存確認](destroy.md)
