#!/usr/bin/env bash
# Cuida do certificado HTTPS. A chave privada nasce e fica neste servidor.
#   bash certificado.sh pedido [endereço]          cria a chave e o pedido (CSR)
#   bash certificado.sh instalar <certificado> <ca> confere e instala o que a CA devolveu
#   bash certificado.sh situacao                    mostra o certificado em uso
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p certificados

falhar() { echo "$1" >&2; exit 1; }
# Aceita PEM ou DER, os dois formatos que o Windows exporta.
para_pem() { openssl x509 -in "$1" -out "$2" 2>/dev/null || openssl x509 -inform DER -in "$1" -out "$2" 2>/dev/null || falhar "$1 não é um certificado."; }

case "${1:-}" in
pedido)
  endereco=${2:-$(sed -n 's/^ENDERECO=//p' .env 2>/dev/null || true)}
  [[ $endereco =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || falhar "Uso: bash certificado.sh pedido observador.exemplo.local"
  [ ! -f certificados/novo.key ] || falhar "Já há um pedido em andamento. Para recomeçar, apague certificados/novo.key."
  openssl req -new -newkey rsa:2048 -sha256 -nodes -subj "/CN=$endereco" -addext "subjectAltName=DNS:$endereco" \
    -keyout certificados/novo.key -out certificados/novo.csr 2>/dev/null
  echo "Pedido criado: $PWD/certificados/novo.csr"
  echo "Leve só esse arquivo à CA. O novo.key não sai daqui."
  ;;
instalar)
  [ $# -eq 3 ] || falhar "Uso: bash certificado.sh instalar <certificado> <certificado da CA>"
  [ -f certificados/novo.key ] || falhar "Não há pedido em andamento. Rode antes: bash certificado.sh pedido"
  temporaria=$(mktemp -d)
  trap 'rm -rf "$temporaria"' EXIT
  para_pem "$2" "$temporaria/crt"
  para_pem "$3" "$temporaria/ca"
  nome=$(openssl req -in certificados/novo.csr -noout -subject -nameopt multiline | sed -n 's/^ *commonName *= //p')
  [ "$(openssl x509 -in "$temporaria/crt" -noout -pubkey)" = "$(openssl pkey -in certificados/novo.key -pubout)" ] ||
    falhar "O certificado não corresponde à chave deste pedido."
  openssl verify -CAfile "$temporaria/ca" -purpose sslserver -verify_hostname "$nome" "$temporaria/crt" ||
    falhar "O certificado não vale para $nome com essa CA."
  cp "$temporaria/crt" certificados/servidor.crt
  cp "$temporaria/ca" certificados/ca.crt
  # É público, e o app o lê com outro usuário para falar com o AD.
  chmod 644 certificados/ca.crt
  mv certificados/novo.key certificados/servidor.key
  rm certificados/novo.csr
  if [ -f .env ] && [ -n "$(docker compose ps -q caddy 2>/dev/null)" ]; then docker compose restart caddy; fi
  echo "Certificado de $nome instalado. $(openssl x509 -in certificados/servidor.crt -noout -enddate | sed 's/notAfter=/Vence em: /')"
  ;;
situacao)
  openssl x509 -in certificados/servidor.crt -noout -subject -issuer -enddate
  openssl x509 -in certificados/servidor.crt -noout -checkend $((30 * 86400)) > /dev/null || falhar "Vence em menos de 30 dias: faça um novo pedido."
  ;;
*) sed -n '2,5s/^# \{0,1\}//p' "$0"; exit 1 ;;
esac
