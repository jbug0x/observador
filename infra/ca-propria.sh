#!/usr/bin/env bash
# Para quem não tem uma CA interna. Rode em um computador seguro, nunca no servidor do Observador:
# quem tiver o ca.key consegue se passar por sites do domínio informado.
#   bash ca-propria.sh criar exemplo.local     cria ca/ca.key e ca/ca.crt, válida por 10 anos
#   bash ca-propria.sh assinar novo.csr        gera novo.crt, válido por 1 ano
set -euo pipefail
umask 077
# A senha é pedida na tela; em automação, defina SENHA_CA.
saida=(); entrada=()
if [ -n "${SENHA_CA:-}" ]; then export SENHA_CA; saida=(-passout env:SENHA_CA); entrada=(-passin env:SENHA_CA); fi

case "${1:-}" in
criar)
  dominio=${2:-}
  [[ $dominio =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "Uso: bash ca-propria.sh criar exemplo.local" >&2; exit 1; }
  [ ! -e ca/ca.key ] || { echo "Já existe uma CA em ca/." >&2; exit 1; }
  mkdir -p ca
  MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:4096 -sha256 -days 3650 "${saida[@]}" -subj "/CN=Observador CA" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -addext "nameConstraints=critical,permitted;DNS:$dominio" -keyout ca/ca.key -out ca/ca.crt
  echo "CA criada. Guarde ca/ca.key e a senha em lugar seguro. Distribua só o ca/ca.crt."
  ;;
assinar)
  pedido=${2:-}
  [ -f "$pedido" ] || { echo "Uso: bash ca-propria.sh assinar novo.csr" >&2; exit 1; }
  openssl req -in "$pedido" -noout -verify -subject
  nome=$(openssl req -in "$pedido" -noout -subject -nameopt multiline | sed -n 's/^ *commonName *= //p')
  [[ $nome =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "Nome inválido no pedido." >&2; exit 1; }
  # As extensões são definidas aqui, e não copiadas do pedido.
  openssl x509 -req -in "$pedido" -CA ca/ca.crt -CAkey ca/ca.key "${entrada[@]}" -CAcreateserial -sha256 -days 365 \
    -extfile <(printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:%s\n' "$nome") \
    -out "${pedido%.csr}.crt"
  echo "Certificado criado: ${pedido%.csr}.crt"
  ;;
*) sed -n '2,5s/^# \{0,1\}//p' "$0"; exit 1 ;;
esac
