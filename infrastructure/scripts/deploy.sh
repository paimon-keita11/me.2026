#!/usr/bin/env bash
set -euo pipefail

target=${1:?Usage: deploy.sh ssh-config-alias me-2026.duckdns.org}
hostname=${2:?Supply a DNS hostname}
[[ $target =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]] || exit 2
[[ $hostname =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.duckdns\.org$ ]] || {
  echo "Supply a lowercase DuckDNS hostname." >&2; exit 2;
}
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
name="release-${work##*.}.tar.gz"
bash "$(dirname "${BASH_SOURCE[0]}")/package-source.sh" "$work/$name"
ssh "$target" 'umask 077; mkdir -p "$HOME/.me2026-deploy"'
scp "$work/$name" "$target:.me2026-deploy/$name"
ssh -t "$target" "
set -eu
archive=\$HOME/.me2026-deploy/$name
runner=\$(mktemp)
trap 'rm -f -- \"\$runner\" \"\$archive\"' EXIT
tar -xOzf \"\$archive\" infrastructure/scripts/setup-host.sh > \"\$runner\"
sudo bash \"\$runner\" \"\$archive\" '$hostname'
"
