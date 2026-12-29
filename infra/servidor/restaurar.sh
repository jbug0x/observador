#!/usr/bin/env bash
# Volta o banco para uma cópia feita pelo backup.sh. Uso: bash restaurar.sh backups/observador-....dump
# A cópia é montada em um banco novo. O atual só sai de uso se ela estiver inteira, e fica
# guardado com o final "_anterior" até a próxima restauração.
set -euo pipefail
cd "$(dirname "$0")"
arquivo=${1:-}
[ -f "$arquivo" ] || { echo "Uso: bash restaurar.sh backups/observador-AAAAMMDD-HHMMSS.dump" >&2; exit 1; }

no_banco() { docker compose exec -T db sh -euc "$1"; }
docker compose up -d --wait db < /dev/null
no_banco 'dropdb --if-exists -U "$POSTGRES_USER" "${POSTGRES_DB}_novo"; createdb -U "$POSTGRES_USER" "${POSTGRES_DB}_novo"' < /dev/null
no_banco 'pg_restore --exit-on-error --single-transaction -U "$POSTGRES_USER" -d "${POSTGRES_DB}_novo"' < "$arquivo"

docker compose stop app worker < /dev/null
no_banco 'dropdb --if-exists -U "$POSTGRES_USER" "${POSTGRES_DB}_anterior"
psql -q -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d template1 \
  -c "alter database \"$POSTGRES_DB\" rename to \"${POSTGRES_DB}_anterior\"" \
  -c "alter database \"${POSTGRES_DB}_novo\" rename to \"$POSTGRES_DB\""' < /dev/null
# A cópia pode ser de uma versão mais antiga.
docker compose run --rm -T ferramentas migrar < /dev/null
docker compose up -d --wait < /dev/null
echo "Banco restaurado de $arquivo. Os agentes não reenviam o que chegou depois dessa cópia."
