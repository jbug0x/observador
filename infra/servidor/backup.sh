#!/usr/bin/env bash
# Guarda uma cópia do banco em backups/ e apaga as antigas. Uso: bash backup.sh [dias a manter]
set -euo pipefail
cd "$(dirname "$0")"
umask 077
dias=${1:-14}
[[ $dias =~ ^[0-9]+$ ]] || { echo "Informe os dias em número." >&2; exit 1; }
mkdir -p backups
arquivo="backups/observador-$(date +%Y%m%d-%H%M%S).dump"
trap 'rm -f "$arquivo.parcial"' EXIT
docker compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' < /dev/null > "$arquivo.parcial"
mv "$arquivo.parcial" "$arquivo"
find backups -maxdepth 1 -name 'observador-*.dump' -mtime "+$dias" -delete
echo "Backup salvo em $PWD/$arquivo ($(du -h "$arquivo" | cut -f1))"
