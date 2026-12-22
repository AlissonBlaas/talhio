#!/usr/bin/env bash
#
# Define uma senha nova para a conta da fazenda de DEMONSTRAÇÃO em produção (a que os revisores da App Store e do
# Google Play usam). Só mexe nessa conta. Rode no Mac do Alisson:
#
#   ./infra/senha-da-demonstracao.sh
#
# A senha é digitada aqui, vira hash neste computador (o mesmo formato de
# apps/api/src/auth/senha.ts) e só o hash vai ao servidor.

set -euo pipefail

EMAIL="talhio.tester@talhio.com"
SERVIDOR=ec2-user@54.94.234.238
CHAVE="$HOME/.ssh/talhio-key.pem"

echo "Conta de demonstração: $EMAIL"
# Num terminal, pergunta ali; sem terminal (rodado pelo Claude no Mac), abre uma janela para a pessoa digitar
# (uma vez só, com o texto à vista, para não errar).
perguntar() {
  if [ -t 0 ] || ! command -v osascript >/dev/null; then
    local resposta
    read -r -s -p "$1: " resposta; echo >&2
    printf '%s' "$resposta"
  else
    osascript -e 'on run argv' -e 'activate' \
      -e 'set r to display dialog (item 1 of argv) default answer "" with title "Talhio" buttons {"Cancelar", "OK"} default button "OK" cancel button "Cancelar" giving up after 270' \
      -e 'if gave up of r then error "tempo esgotado"' -e 'return text returned of r' -e 'end run' "$1"
  fi
}
SENHA="$(perguntar "Senha nova da conta $EMAIL (8 ou mais caracteres)")" || { echo "Ninguém digitou a senha. Nada mudou." >&2; exit 1; }
OUTRA="$SENHA"
if [ -t 0 ] || ! command -v osascript >/dev/null; then OUTRA="$(perguntar "Repita a mesma senha")"; fi
[ "$SENHA" = "$OUTRA" ] || { echo "As duas senhas são diferentes. Nada mudou." >&2; exit 1; }
[ "${#SENHA}" -ge 8 ] || { echo "Use pelo menos 8 caracteres. Nada mudou." >&2; exit 1; }

HASH="$(printf '%s' "$SENHA" | node -e '
  const { randomBytes, scryptSync } = require("node:crypto");
  const senha = require("node:fs").readFileSync(0, "utf8");
  const sal = randomBytes(16);
  process.stdout.write(["scrypt", sal.toString("base64"), scryptSync(senha, sal, 64).toString("base64")].join("$"));')"

SQL="UPDATE usuarios SET senha_hash = '$HASH' WHERE email = '$EMAIL' RETURNING CASE WHEN ativo THEN 'ativa' ELSE 'parada' END;"
RESPOSTA="$(printf '%s\n' "$SQL" | ssh -i "$CHAVE" -o ConnectTimeout=15 "$SERVIDOR" \
  'docker exec -i talhio-pg sh -c "psql -v ON_ERROR_STOP=1 -qtA -U \$POSTGRES_USER \$POSTGRES_DB"')"

case "$RESPOSTA" in
  ativa) echo "Pronto: a senha nova já vale. Entre em https://app.talhio.com.br com $EMAIL." ;;
  parada) echo "Senha trocada, mas a conta ainda espera aprovação: ./infra/aprovar.sh $EMAIL" ;;
  *) echo "A conta $EMAIL não existe no servidor. Nada mudou." >&2; exit 1 ;;
esac
