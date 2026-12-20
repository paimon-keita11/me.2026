#!/usr/bin/env bash
set -euo pipefail

archive=${1:?Usage: setup-host.sh release.tar.gz me-2026.duckdns.org}
hostname=${2:?Supply a DNS hostname}
[[ $EUID == 0 ]] || { echo "Run through sudo." >&2; exit 2; }
[[ $hostname =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.duckdns\.org$ ]] || exit 2

base=/opt/me2026
config=/etc/me2026
env_file=$config/production.env
caddy_file=$config/Caddyfile
umask 077
install -d -m 0755 "$base" "$base/releases"
install -d -m 0700 "$config"
exec 9>"$config/deploy.lock"
flock -n 9 || { echo "A deployment is already running." >&2; exit 1; }

# Secret input goes through the encrypted SSH session and is kept off the command line.
if [[ -e $env_file ]]; then
  grep -Fxq "PUBLIC_WEB_ORIGIN=https://$hostname" "$env_file" || {
    echo "Host name differs from the existing deployment." >&2; exit 1;
  }
fi

export DEBIAN_FRONTEND=noninteractive
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  . /etc/os-release
  [[ $ID == ubuntu && $VERSION_CODENAME == noble ]] || { echo "Ubuntu 24.04 is required." >&2; exit 1; }
  apt-get -o Acquire::Retries=3 update
  apt-get -o DPkg::Lock::Timeout=120 install -y --no-install-recommends ca-certificates curl
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL --retry 3 https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod 0644 /etc/apt/keyrings/docker.asc
  cat > /etc/apt/sources.list.d/docker.sources <<APT
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: noble
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
APT
  chmod 0644 /etc/apt/sources.list.d/docker.sources
  apt-get -o Acquire::Retries=3 update
  apt-get -o DPkg::Lock::Timeout=120 install -y --no-install-recommends docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
if ! command -v caddy >/dev/null; then
  apt-get -o Acquire::Retries=3 update
  apt-get -o DPkg::Lock::Timeout=120 install -y --no-install-recommends caddy
fi
systemctl enable --now docker

if [[ ! -s $caddy_file ]]; then
  read -r -s -p 'Reviewer password (16–72 characters): ' reviewer </dev/tty
  printf '\n'
  if (( ${#reviewer} < 16 )) || (( $(printf '%s' "$reviewer" | wc -c) > 72 )); then
    echo 'Use at least 16 characters and at most 72 bytes.' >&2; exit 2
  fi
  hash=$(printf '%s\n' "$reviewer" | caddy hash-password)
  unset reviewer
  [[ $hash =~ ^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$ ]] || {
    echo "Caddy did not return a bcrypt hash." >&2; exit 1;
  }
  directive=basic_auth
  if [[ $(caddy version) =~ ^v?2\.[0-7]\. ]]; then directive=basicauth; fi
  cat > "$caddy_file.tmp" <<CADDY
https://$hostname {
    $directive {
        reviewer $hash
    }
    header Strict-Transport-Security "max-age=86400"
    reverse_proxy 127.0.0.1:3000 {
        header_up -Authorization
    }
}
CADDY
  caddy validate --config "$caddy_file.tmp" --adapter caddyfile
  mv -f -- "$caddy_file.tmp" "$caddy_file"
fi

if [[ ! -e $env_file ]]; then
  read -r -p 'Adaption requests per day [0, maximum 100]: ' daily </dev/tty
  daily=${daily:-0}
  [[ $daily =~ ^([0-9]|[1-9][0-9]|100)$ ]] || exit 2
  key=
  if (( daily > 0 )); then
    read -r -s -p 'Existing Adaption API key: ' key </dev/tty
    printf '\n'
    [[ $key =~ ^[A-Za-z0-9._+/=-]+$ ]] || {
      echo "The API key contains unsupported characters." >&2; exit 2;
    }
  fi
  cat > "$env_file.tmp" <<ENV
PUBLIC_WEB_ORIGIN=https://$hostname
PUBLIC_POSTGRES_PASSWORD=$(openssl rand -hex 24)
PUBLIC_ADAPTION_API_KEY='$key'
PUBLIC_ADAPTION_MODEL=stack/gemma-4-26b-a4b-it-1
PUBLIC_ADAPTION_DAILY_REQUEST_LIMIT=$daily
WEB_PORT=3000
ENV
  unset key
  mv -f -- "$env_file.tmp" "$env_file"
fi

release=$(mktemp -d "$base/releases/release.XXXXXXXX")
(umask 022; tar --no-same-owner --no-same-permissions -xzf "$archive" -C "$release")
cd "$release"
compose=(env -i PATH="$PATH" HOME=/root docker compose --project-name me2026-public
  --env-file "$env_file" -f compose.yaml -f compose.public.yaml -f infrastructure/compose.aws.yaml)
"${compose[@]}" config --quiet
"${compose[@]}" up --build -d --wait --wait-timeout 120
"${compose[@]}" exec -T api python -m alembic check
curl -fsS --max-time 8 http://127.0.0.1:3000/api/v1/health >/dev/null

install -o root -g caddy -m 0640 "$caddy_file" /etc/caddy/Caddyfile
systemctl enable --now caddy
systemctl reload caddy
ln -sfnT "$release" "$base/current"
printf 'Host ready: https://%s/welcome\n' "$hostname"
