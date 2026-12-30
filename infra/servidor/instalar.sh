#!/usr/bin/env bash
# Instala ou atualiza o Observador nesta pasta. Uso: bash instalar.sh [endereço]
set -euo pipefail
cd "$(dirname "$0")"
umask 077

versao=$(tr -d '[:space:]' < VERSAO)
if [ ! -f .env ]; then
  endereco=${1:-}
  if ! [[ $endereco =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]]; then
    echo "Uso na primeira instalação: bash instalar.sh observador.exemplo.local" >&2
    exit 1
  fi
  senha=$(openssl rand -hex 24)
  sed -e "s/^ENDERECO=.*/ENDERECO=$endereco/" -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$senha/" .env.example > .env
  echo "Arquivo .env criado com uma senha nova para o banco."
fi
if [ ! -f certificados/servidor.crt ] || [ ! -f certificados/servidor.key ]; then
  echo "Falta o certificado. Rode primeiro: bash certificado.sh pedido" >&2
  exit 1
fi

if [ ! -f certificados/ca.crt ]; then
  echo "Falta o certificado da CA em certificados/ca.crt." >&2
  exit 1
fi
# Público: o app o lê com outro usuário para falar com o AD.
chmod 644 certificados/ca.crt

echo "Carregando as imagens..."
docker load -q -i imagens.tar

# Atualização: guarda uma cópia do banco antes de mexer nele.
if [ -n "$(docker compose ps -q db 2>/dev/null)" ]; then bash backup.sh; fi

sed -i "s/^VERSAO=.*/VERSAO=$versao/" .env
docker compose up -d --wait db
docker compose run --rm -T ferramentas migrar < /dev/null
docker compose up -d --wait --remove-orphans
echo "Observador $versao no ar em https://$(sed -n 's/^ENDERECO=//p' .env)"
