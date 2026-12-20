# me.2026 運用用AWSプロファイル

WSLの `me2026-operator` は、対象AWSアカウント、リソースのリージョン `ap-northeast-1`、IAM Identity Center用のSSOセッション `me2026-sso` を使います。Identity Centerのリージョンは `us-east-1` です。

## AWS管理者の設定

1. 対象アカウントの [IAM → Policies](https://console.aws.amazon.com/iam/home#/policies) で **Create policy → JSON** を開き、[EC2ロール用の権限境界](me2026-ssm-permissions-boundary.json) を貼り付けます。名前は **`me2026-hackathon-ssm-boundary`**、パスは既定の `/` とします。同名ポリシーがすでにある場合は、内容と用途を照合してから再利用してください。
2. [IAM Identity Center](https://console.aws.amazon.com/singlesignon/home?region=us-east-1) の **Permission sets → Create permission set → Custom permission set → Inline policy** に、[me2026-deployのインラインポリシー](me2026-deploy-inline-policy.json) 内のサンプルアカウントID `111122223333` を対象アカウントIDにすべて置き換えてから貼り付け、名前を **`me2026-deploy`** にします。この手順で作成する権限境界はTerraformが作成するEC2ロールに設定され、許可セットの「Permissions boundary」欄には設定しません。
3. **AWS accounts** で対象アカウントを選択し、作成済みのIAM Identity Centerユーザー **`me2026-operator`** と、許可セット **`me2026-deploy`** を割り当てます。[AWSアカウントへの割り当て](https://docs.aws.amazon.com/singlesignon/latest/userguide/assignusers.html)

Terraformのスタック名は既定値 `me2026-hackathon` を使用します。同名の `me2026-hackathon-ssm` ロールやプロファイルがすでにある場合は、割り当ての前に管理者が所有者、EC2専用の信頼ポリシー、権限境界、プロファイルに入っているロールを確認します。この名前が別用途で使用されている場合は、転用の前に構成とポリシーを別途レビューします。

### なぜ権限境界が必要か

Terraformは実行用ロールの作成後、`iam:PutRolePolicy` でインラインポリシーを設定します。IAMは、このアクションに渡すポリシー本文を個々の許可アクションまで絞り込めません。そのため、ロールの作成・インラインポリシーの更新は、管理者が先に作った指定の権限境界が付く場合に限定しました。Terraformにも同じ境界ARNを設定してあります。

境界で許可するのは東京リージョンのSSM Agent用の5操作だけで、範囲外は明示的に拒否します。運用者は境界の差し替え・取り外し・ポリシーバージョン変更や、ロールの信頼ポリシーの変更、マネージドポリシーのアタッチを行えません。`iam:PassRole` は `me2026-hackathon-ssm` を `ec2.amazonaws.com` に渡すときだけ許可します。管理者が管理する境界ポリシーはTerraformの削除対象外です。[IAM権限境界](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html) · [PassRoleの制限](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html)

### 権限の内訳とワイルドカードの理由

| 権限 | 用途と制限 |
| --- | --- |
| EC2・SSMの `Describe` | Terraformのplan、作成後の待機、削除後の確認に使用。対象の一覧APIはリソースARNで絞り込めないため `Resource: "*"` とし、API名を列挙して東京リージョンに制限。東京の一覧は他スタックも表示し得る。 |
| `ssm:GetParameter` とAMIの使用 | 東京のCanonical Ubuntu 24.04 amd64 gp3の公開SSMパラメータだけを取得。EC2起動は、東京で所有者を確認済みのCanonical AMI `ami-007f48aa12f9dbe17` のARNに限定。AMI更新時は所有者を再確認し、許可セットとTerraformの `ubuntu_ami_id` の両方を更新する。 |
| VPC・サブネット・IGW・ルート・Security Group | 作成時に `Stack=me2026-hackathon` を要求し、既存リソースは同じ所有タグのものを利用・削除。各IDはAWSが割り当てるため、東京・対象アカウント・リソース種別のARN内でID部分をワイルドカード化。関連付けとルート操作は、関連する既存リソースのARNとタグで制限。 |
| Elastic IP・公開鍵 | EIP割り当てに所有タグを要求し、関連付け・解除・解放はプロジェクトに限定。EIP IDはAWS発行のため可変。SSH公開鍵の作成・削除は `me2026-hackathon-operator` の名前に限定。 |
| EC2起動・終了とEBS | 新規インスタンスは `t3.medium`、所定のインスタンスプロファイル、IMDSv2とホップ上限1、所有タグを条件に起動。サブネット・Security Group・SSH鍵もスコープを検査。EBSは1ボリュームにつき20 GiBの暗号化済みgp3に限定。ENIは東京・対象アカウント内で、既存のENI IDが指定されず、パブリックIPv4の自動割当が明示的にfalseのものだけを起動時に許可。終了操作は所有タグ付きインスタンスが対象。 |
| EC2のタグ | 作成と同時にタグを付ける際、AWSが別途評価する `CreateTags` を許可。新規IDが未確定のため東京・対象アカウントのARN内でワイルドカードにし、`ec2:CreateAction` とリクエストの所有タグを必須化。通常のタグ更新は所有済みリソースの非所有タグだけを許可し、`Stack` の付け替え・削除はできない。 |
| IAMロール・インスタンスプロファイル | ロール、プロファイル、境界はフルARNで指定。Terraformの読取・作成・インラインポリシー更新・削除と、プロファイルへの関連付けに必要な範囲。運用者自身のIAM権限、別名ロール、境界の定義を管理する権限は付与しない。 |
| Session Manager | 東京の `Stack=me2026-hackathon` 付きEC2に限定。配布用の `AWS-StartSSHSession` とホスト鍵確認用の `SSM-SessionManagerRunShell` のみを指定。セッションIDは実行時に付与されるため `session/*` とし、AWSのセッション所有者タグが本人の場合だけデータチャネル・再開・終了を許可。 |
| EC2ロールのSSM Agent | AWS公式の最小例に沿って、リソースARNで個別指定できない登録・チャネル操作に `Resource: "*"` を使用。権限境界では東京と5アクションに制限。 |

Firewallの実際のポート、EBSの終了時削除、CPUクレジットの `standard` はTerraform側で管理します。既存EC2のCPUクレジットの変更権限は削除済みです。IAMには `RunInstances` の起動台数や起動回数の上限、およびアカウントの請求額の上限を設定する条件がありません。適用前のplanでEC2が1台であることを確認し、IAMによる台数の強制と区別します。起動APIを繰り返した場合や1台に複数のボリュームを要求した場合の総額は、このポリシーの1リソース単位の条件では止められません。カスタムKMSキーがEBS暗号化またはSSMセッションに必須のアカウントでは、事前に対象キーの権限を別途確認します。[EC2のアクション・条件キー](https://docs.aws.amazon.com/service-authorization/latest/reference/list_ec2.html) · [SSMセッションの所有者制限](https://docs.aws.amazon.com/systems-manager/latest/userguide/getting-started-restrict-access-quickstart.html)

## 運用担当者本人の操作

WSL Ubuntuで既存のSSOセッション `me2026-sso` を選び、ブラウザーで本人確認します。対象アカウントと許可セット `me2026-deploy` を選びます。

```bash
aws configure sso --profile me2026-operator
aws sso login --profile me2026-operator
aws sts get-caller-identity --profile me2026-operator
account_id=$(aws sts get-caller-identity --profile me2026-operator --query Account --output text)
[[ $account_id =~ ^[0-9]{12}$ ]] || exit 1
aws iam get-policy --profile me2026-operator \
  --policy-arn "arn:aws:iam::${account_id}:policy/me2026-hackathon-ssm-boundary" \
  --query 'Policy.PolicyName' --output text
```

`Account` が対象アカウント、`Arn` が `assumed-role/AWSReservedSSO_me2026-deploy_...` になり、境界ポリシー名が返ることを確認します。旧planには権限境界が無いため、[デプロイ手順](deploy.md)に沿って運用用プロファイルで初回の読み取り専用planを作り直します。公開の適用は別途明示承認後です。

[SSOの設定手順](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html) · [許可セットのサイズ上限](https://docs.aws.amazon.com/singlesignon/latest/userguide/limits.html)

## レビュー時の検証

- インラインポリシーは空白を除いて10,031バイトで、許可セットの10,240バイト上限内。両方のJSONに対するAWS IAM Access Analyzerの標準検査は指摘0件。
- IAM Policy Simulatorで25件の条件評価を実施。境界なしのロール作成・更新、境界の削除・書き換え、別ロールのPassRole、東京外のEIP作成、無関係なEC2へのSSM接続は拒否された。
- 読み取り専用のTerraform planで、17件追加・変更0件・削除0件と、EC2実行用ロールの境界ARNを確認。東京のEBS既定キーは `alias/aws/ebs` だった。
- 許可セットのプロビジョニング、SSOによる実アカウントでの操作、実際のApply・Destroyはこのレビューでは実施していない。シミュレーションは実APIによる複数リソースやサービス依存権限の最終確認とは区別する。

### 登録前の再確認

- 修正版では、暗号化gp3 20 GiBと新規プライベートENIの許可、および容量超過・別種類・非暗号化・既存ENI・パブリックIP割当の拒否など、EBS・ENIの最終シミュレーション9件が成功しました。EC2のCPUクレジット設定変更も拒否されることを確認しました。IAM Access Analyzerの再検査は指摘0件です。
- `BoundedRole` の `iam:PutRolePolicy`、`iam:DeleteRolePolicy`、`iam:DeleteRole` と、別ステートメントの `iam:CreateRole` はすべて `iam:PermissionsBoundary` をサポートしています。指定の境界では許可、境界が無い条件では拒否されることをシミュレーターで確認しました。AWSに登録済みの境界の既定バージョンはリポジトリのJSONと一致しました。[IAMのサービス認可リファレンス](https://docs.aws.amazon.com/service-authorization/latest/reference/list_iam.html)
- Session Managerの所有者条件は、IAM Identity Centerのロールセッションでも使える `${aws:userid}` とAWSが付けるセッション所有者タグの比較です。本人・別利用者のコンテキストで、チャネル・再開・終了の許可と拒否をシミュレーションしました。実ログイン後は、同じプロファイルでSSM接続とSSH転送を確認します。[AWSのセッション所有者の例](https://docs.aws.amazon.com/systems-manager/latest/userguide/getting-started-restrict-access-quickstart.html)
- 現行のTerraform AWSプロバイダーは、初回起動リクエストでCPUクレジット設定を送信し、EIPの削除では関連付け解除後にEIPを解放します。EC2やIAMロールの作成、関連付け、更新、削除の対象アクションは、現行構成とプロバイダーのコードを照合しました。実際のAWS認可における新規ENIとEIPの関連付け・解除の確認は、許可セットの割り当てと別途承認された実運用まで未実施です。
