"""Check deployment inputs without emitting any values that could contain credentials."""
import json
import sys


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def check_plan(plan):
    resources = [item for item in plan["resource_changes"] if item["mode"] == "managed"]
    values = [item["change"]["after"] for item in resources]
    expected = {
        "aws_vpc": 1, "aws_subnet": 1, "aws_internet_gateway": 1,
        "aws_route": 1, "aws_route_table": 1, "aws_route_table_association": 1,
        "aws_security_group": 1, "aws_vpc_security_group_ingress_rule": 2,
        "aws_vpc_security_group_egress_rule": 2, "aws_iam_role": 1, "aws_iam_role_policy": 1,
        "aws_iam_instance_profile": 1, "aws_key_pair": 1, "aws_instance": 1, "aws_eip": 1,
    }
    counts = {kind: sum(item["type"] == kind for item in resources) for kind in {r["type"] for r in resources}}
    require(counts == expected, "Unexpected resources in the Terraform plan.")
    require(all(item["change"]["actions"] == ["create"] for item in resources),
            "Expected an initial plan with only create actions.")
    by_type = {kind: [v for r, v in zip(resources, values) if r["type"] == kind] for kind in expected}
    for direction in ("ingress", "egress"):
        rules = by_type[f"aws_vpc_security_group_{direction}_rule"]
        require({(r["from_port"], r["to_port"], r["ip_protocol"], r["cidr_ipv4"]) for r in rules}
                == {(80, 80, "tcp", "0.0.0.0/0"), (443, 443, "tcp", "0.0.0.0/0")},
                f"Unexpected {direction} rules.")
    instance, = by_type["aws_instance"]
    metadata, = instance["metadata_options"]
    disk, = instance["root_block_device"]
    require(metadata["http_tokens"] == "required" and metadata["http_put_response_hop_limit"] == 1,
            "IMDSv2 settings are missing.")
    require(not instance["associate_public_ip_address"] and not instance.get("user_data")
            and not instance.get("user_data_base64"), "Unexpected public IP or User Data.")
    require(disk["encrypted"] and disk["delete_on_termination"] and disk["volume_size"] == 20
            and disk["volume_type"] == "gp3", "Unexpected root volume configuration.")
    require(instance["credit_specification"][0]["cpu_credits"] == "standard", "Use standard CPU credits.")
    role, = by_type["aws_iam_role"]
    boundary = role.get("permissions_boundary") or ""
    account = (plan.get("variables", {}).get("expected_aws_account_id") or {}).get("value")
    require(boundary.endswith(":policy/me2026-hackathon-ssm-boundary") and
            (not account or boundary == f"arn:aws:iam::{account}:policy/me2026-hackathon-ssm-boundary"),
            "Expected the administrator-managed SSM permissions boundary.")
    policy = json.loads(by_type["aws_iam_role_policy"][0]["policy"])
    require(len(policy["Statement"]) == 1 and set(policy["Statement"][0]["Action"]) == {
        "ssm:UpdateInstanceInformation", "ssmmessages:CreateControlChannel",
        "ssmmessages:CreateDataChannel", "ssmmessages:OpenControlChannel", "ssmmessages:OpenDataChannel",
    }, "Unexpected instance role permissions.")


def check_compose(config):
    services = config["services"]
    require(set(services) == {"db", "api", "gateway", "web"}, "Unexpected Compose services.")
    ports = services["web"].get("ports", [])
    require(len(ports) == 1 and ports[0]["host_ip"] == "127.0.0.1" and int(ports[0]["published"]) == 3000
            and int(ports[0]["target"]) == 3000 and ports[0]["protocol"] == "tcp",
            "Next.js must only bind to loopback.")
    for name in ("db", "api", "gateway"):
        require(not services[name].get("ports"), f"Unexpected host port on {name}.")
    require(all(service.get("network_mode") != "host" and not service.get("privileged")
                for service in services.values()), "Unexpected container privileges.")
    require(services["gateway"]["environment"]["KONG_ADMIN_LISTEN"] == "off",
            "Kong Admin API is enabled.")
    api = services["api"]["environment"]
    expected = {
        "DEPLOYMENT_PROFILE": "public", "ENABLE_DEMO": "false", "ENABLE_API_DOCS": "false",
        "COOKIE_SECURE": "true", "PERSONA_PROVIDER": "adaption", "AVATAR_DAILY_LIMIT": "1",
        "COMMUNITY_AI_PROVIDER": "rules", "EMOTION_PROVIDER": "rules",
        "ADAPTION_REQUESTS_PER_MINUTE": "20", "DAILY_AI_REQUEST_LIMIT": "15",
    }
    require(all(api.get(key) == value for key, value in expected.items()), "Invalid public API defaults.")
    avatar = api["AVATAR_PROVIDER"]
    avatar_limit = int(api["PERFECT_CORP_LIVE_LIMIT"])
    require(
        (avatar == "disabled" and avatar_limit == 0) or
        (avatar == "perfect_corp" and 1 <= avatar_limit <= 100 and api["PERFECT_CORP_API_KEY"].strip()),
        "Invalid public avatar provider or generation allowance.",
    )
    require(0 <= int(api["ADAPTION_DAILY_REQUEST_LIMIT"]) <= 100, "Unsafe daily inference allowance.")
    require(api["WEB_ALLOWED_ORIGINS"].startswith("https://"), "Expected an HTTPS origin.")
    require(services["db"]["environment"]["POSTGRES_PASSWORD"] == api["POSTGRES_PASSWORD"]
            and len(api["POSTGRES_PASSWORD"]) >= 24 and api["POSTGRES_PASSWORD"] != "local-development-only",
            "Invalid production database password.")


if __name__ == "__main__":
    checks = {"plan": check_plan, "compose": check_compose}
    if len(sys.argv) != 2 or sys.argv[1] not in checks:
        raise SystemExit("Usage: check-config.py plan|compose < config.json")
    checks[sys.argv[1]](json.load(sys.stdin))
    print(f"{sys.argv[1]} security checks passed.")
