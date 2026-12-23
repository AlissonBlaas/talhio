#!/usr/bin/env bash
#
# Liga o CONVITE POR E-MAIL em produção: guarda a chave do Resend no segredo talhio/api-env (RESEND_API_KEY).
# A chave é digitada aqui e nunca é impressa.
#
# Antes, em https://resend.com: verifique o domínio talhio.com.br (Domains > Add domain; os registros vão no DNS do
# Registro.br) e crie uma chave só de envio (API Keys > Create > Sending access).
# Depois: publique a API nova (./infra/publicar-producao.sh api) e rode ./infra/aplicar-segredos.sh.
#
# Uso:  ./infra/ligar-email.sh
# Requer: aws CLI e node. Usa a credencial padrão da AWS deste computador, como o
# aplicar-segredos.sh (a do .env da raiz não tem acesso a este segredo).

set -euo pipefail
cd "$(dirname "$0")/.."

export AWS_DEFAULT_REGION="${AWS_REGION:-sa-east-1}" AWS_PAGER=""
SEGREDO="talhio/api-env"
# Confere o acesso ANTES de pedir a chave: o Resend só a mostra uma vez.
aws secretsmanager describe-secret --secret-id "$SEGREDO" >/dev/null || { echo "A credencial da AWS em uso não tem acesso a $SEGREDO. Nada mudou." >&2; exit 1; }

# Num terminal, pergunta ali; sem terminal (rodado pelo Claude no Mac), abre uma janela para a pessoa colar.
if [ -t 0 ] || ! command -v osascript >/dev/null; then
  read -r -s -p "Chave do Resend (começa com re_): " CHAVE; echo
else
  CHAVE="$(osascript -e 'activate' -e 'set r to display dialog "Cole a chave do Resend (começa com re_)" default answer "" with hidden answer with title "Talhio" buttons {"Cancelar", "OK"} default button "OK" cancel button "Cancelar" giving up after 270' -e 'if gave up of r then error "tempo esgotado"' -e 'return text returned of r')" ||
    { echo "Ninguém colou a chave. Nada mudou." >&2; exit 1; }
fi
# Copiar do navegador costuma trazer espaço ou quebra de linha junto.
CHAVE="$(printf '%s' "$CHAVE" | tr -d '[:space:]')"
[[ "$CHAVE" =~ ^re_[A-Za-z0-9_]{8,}$ ]] || { echo "Isso não parece uma chave do Resend. Nada mudou." >&2; exit 1; }

umask 077
ATUAL="$(mktemp)"
NOVO="$(mktemp)"
trap 'rm -f "$ATUAL" "$NOVO"' EXIT
aws secretsmanager get-secret-value --secret-id "$SEGREDO" --query SecretString --output text >"$ATUAL"
printf '%s' "$CHAVE" | node -e '
  const fs = require("fs");
  const [atual, novo] = process.argv.slice(1);
  const o = JSON.parse(fs.readFileSync(atual, "utf8"));
  o.RESEND_API_KEY = fs.readFileSync(0, "utf8");
  fs.writeFileSync(novo, JSON.stringify(o));
' "$ATUAL" "$NOVO"
aws secretsmanager put-secret-value --secret-id "$SEGREDO" --secret-string "file://$NOVO" >/dev/null
echo "Pronto: a chave está no segredo. Falta publicar a API nova e rodar ./infra/aplicar-segredos.sh."
