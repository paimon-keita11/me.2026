#!/usr/bin/env bash
set -euo pipefail

archive=${1:?Usage: package-source.sh /absolute/path/release.tar.gz}
[[ $archive = /* ]] || { echo "Use an absolute output path." >&2; exit 2; }
umask 077
root=$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)
cd "$root"

# Include the workspace versions of deployment files, including uncommitted changes.
git ls-files -z --cached --others --exclude-standard |
  while IFS= read -r -d '' file; do
    case "$file" in
      */.*) case "$file" in api/.dockerignore|web/.dockerignore) ;; *) continue ;; esac ;;
    esac
    case "$file" in
      compose.yaml|compose.public.yaml|api/Dockerfile|api/.dockerignore|api/requirements.txt|api/requirements-adaption.txt|api/alembic.ini|api/app/*|api/migrations/*|web/Dockerfile|web/.dockerignore|web/package.json|web/package-lock.json|web/tsconfig.json|web/next.config.mjs|web/app/*|web/public/*|infra/kong.yaml|infra/containers/*|infrastructure/compose.aws.yaml|infrastructure/scripts/setup-host.sh)
        [[ ! -L $file ]] || { echo "Unexpected symlink: $file" >&2; exit 3; }
        if [[ -f $file ]]; then printf '%s\0' "$file"; fi ;;
    esac
  done | LC_ALL=C sort -zu | tar --no-recursion -czf "$archive" --null -T -
tar -tzf "$archive" | awk '
  /^(compose\.yaml|compose\.public\.yaml|api\/requirements-adaption\.txt|infrastructure\/compose\.aws\.yaml|infrastructure\/scripts\/setup-host\.sh)$/ { found[$0] = 1 }
  END { if (length(found) != 5) exit 1 }
'
