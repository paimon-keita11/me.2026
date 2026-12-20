# me.2026 ハッカソン向けAWS

公開ホスト名は取得済みの `me-2026.duckdns.org` です。既存の `compose.yaml` と `compose.public.yaml` に `compose.aws.yaml` を重ねます。年度別プロフィールと思い出、本人との対話、根拠の表示を既存のAdaption Stack、Kong、PostgreSQLで提供します。審査向けの閲覧認証をHTTPS入口に置き、その内側でme.2026の利用者単位の認証を使います。

## 構成

```mermaid
flowchart LR
  Review[審査者のブラウザー]
  Operator[運用者のWSL Ubuntu]
  SSM[AWS Systems Manager]
  DNS[DuckDNSのAレコード]
  AI[既存Adaption StackとRAG]
  Review -. DNS参照 .-> DNS
  Operator -->|AWS CLI と SSH over SSM| SSM
  subgraph Tokyo[ap-northeast-1]
    subgraph VPC[VPC 10.26.0.0/16]
      IGW[Internet Gateway]
      Route[Public Route Table]
      subgraph Public[Public Subnet]
        EIP[Elastic IP]
        SG[Security Group TCP 80と443]
        subgraph Host[Ubuntu 24.04 EC2 t3.medium]
          Caddy[Caddy HTTPSと審査用認証]
          Web[Next.js 127.0.0.1:3000]
          Kong[Kong]
          Api[FastAPI]
          Postgres[(PostgreSQL)]
          Agent[SSM Agent と最小権限のRole]
          EBS[(暗号化 gp3 20 GB)]
          Caddy --> Web --> Kong --> Api --> Postgres --> EBS
        end
        EIP --> SG --> Caddy
      end
      Route --- IGW
      IGW --> EIP
    end
  end
  DNS -. Aレコード .-> EIP
  Review -->|HTTPS| IGW
  Agent -->|アウトバウンド HTTPS| SSM
  Api -->|HTTPS| AI
```

- セキュリティグループの外部着信はTCP 80/443。CaddyがHTTPをHTTPSへ転送します。22、3000、5432、Kongのプロキシと管理ポートはインターネットに開けません。SSHとSCPはSSMトンネルで使用します。EC2はIMDSv2必須で応答ホップ上限1です。
- EC2ロールは、AWSが例示するSession Manager用5権限だけのインラインポリシーです。操作者は別のAWS認証で、対象EC2へのSession Manager権限を付与します。[AWSの最小権限例](https://docs.aws.amazon.com/systems-manager/latest/userguide/getting-started-create-iam-instance-profile.html)
- アプリ用の秘密値はホストの `/etc/me2026/production.env`（rootのみ、0600）に実行時に生成・入力します。Terraformには転送用SSH公開鍵だけを渡します。SSH秘密鍵はWSLホームに保管します。Dockerやrootにアクセスできる操作者は秘密値を参照できるため、権限を運用者に限定します。
- `t3.medium` のCPUクレジット設定は `standard`。短時間にビルドやアクセスが集中すると遅くなり得ます。NAT Gateway、ALB、RDS、DNSゾーン、カスタムKMS鍵の作成は構成に含めていません。

## 7日間の概算

東京、オンデマンドのLinux、168時間連続稼働、米ドル、税抜です。

| 項目 | 計算 | 7日 |
| --- | --- | ---: |
| EC2 t3.medium | 0.0544 × 168時間 | 9.14 USD |
| 暗号化gp3 20 GB | 0.096 × 20 × 7/30 | 0.45 USD |
| パブリックIPv4 1個 | 0.005 × 168時間 | 0.84 USD |
| 基本料金合計 | | **約10.43 USD** |

この概算には通信枠超過、独自ドメイン、バックアップやAdaption利用分を含みません。DNSはDuckDNSの無料サブドメインを使います。公開終了はEC2作成から7日以内かつ、使用するAWSクレジットの失効前とします。削除に必要な時間を見込んで終了日時を設定します。Elastic IPはインスタンス停止中も課金対象です。 [EC2料金](https://aws.amazon.com/ec2/pricing/on-demand/) · [東京のt3.medium単価](https://instances.usage.ai/aws/ec2/region/ap-northeast-1/) · [EBS単価](https://pages.awscloud.com/rs/112-TZM-766/images/AWS-Black-Belt_2024_Amazon-Elastic-Block-Store-Basic_1209_v1.pdf#page=28) · [IPv4料金](https://aws.amazon.com/vpc/pricing/)

## 手順

- [DuckDNSの登録・IP設定・削除](duckdns.md)
- [運用用AWS CLIプロファイル](operator-profile.md)
- [公開直前の待機・復旧手順](launch-standby.md)
- [デプロイ](deploy.md)
- [動作確認と運用](verify.md)
- [公開終了と削除](destroy.md)
