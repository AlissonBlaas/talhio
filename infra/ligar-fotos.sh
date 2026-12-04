#!/usr/bin/env bash
#
# Liga as FOTOS dos registros de campo em produção. Cria, se ainda não existirem:
#   - o bucket S3 talhio-fotos-<conta>, fechado ao público;
#   - o usuário do IAM talhio-fotos, que só pode gravar, ler e apagar objetos DESTE bucket;
#   - uma chave de acesso desse usuário (a EC2 da API não tem papel do IAM, então a API precisa de chave);
# e guarda no segredo talhio/api-env: FOTOS_BUCKET, FOTOS_REGIAO, FOTOS_CHAVE_ID e FOTOS_CHAVE_SEGREDO.
# Nenhum valor secreto é impresso. Pode rodar de novo: o que já existe é aproveitado.
#
# Depois: publique a API nova e rode ./infra/aplicar-segredos.sh para ela receber as variáveis.
#
# Uso:  ./infra/ligar-fotos.sh
# Requer: aws CLI e node. As chaves da AWS são lidas do .env da raiz (precisam poder criar bucket, usuário do IAM
# e mexer no segredo).
#
# ATENÇÃO: escrito a partir da documentação da AWS e NÃO executado por quem o escreveu. Se algo falhar, ele para.

set -euo pipefail
cd "$(dirname "$0")/.."

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
REGIAO="${AWS_REGION:-sa-east-1}"
export AWS_DEFAULT_REGION="$REGIAO" AWS_PAGER=""

SEGREDO="talhio/api-env"
USUARIO="talhio-fotos"
passo() { printf '\n==> %s\n' "$1"; }
falta() { echo "ERRO: $1" >&2; exit 1; }

for programa in aws node; do command -v "$programa" >/dev/null || falta "falta o programa: $programa"; done
CONTA="$(aws sts get-caller-identity --query Account --output text)" || falta "a AWS recusou as credenciais do .env."
BUCKET="talhio-fotos-$CONTA"

passo "Bucket $BUCKET"
if aws s3api head-bucket --bucket "$BUCKET" >/dev/null 2>&1; then
  echo "    já existe"
else
  aws s3api create-bucket --bucket "$BUCKET" --region "$REGIAO" --create-bucket-configuration "LocationConstraint=$REGIAO" >/dev/null
  echo "    criado"
fi
aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-tagging --bucket "$BUCKET" --tagging 'TagSet=[{Key=projeto,Value=talhio}]'
echo "    fechado ao público"

passo "Usuário $USUARIO (só este bucket)"
aws iam get-user --user-name "$USUARIO" >/dev/null 2>&1 || aws iam create-user --user-name "$USUARIO" --tags Key=projeto,Value=talhio >/dev/null
aws iam put-user-policy --user-name "$USUARIO" --policy-name fotos-do-talhio --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":[\"s3:PutObject\",\"s3:GetObject\",\"s3:DeleteObject\"],\"Resource\":\"arn:aws:s3:::$BUCKET/*\"}]}"
echo "    pronto"

umask 077
ATUAL="$(mktemp)"
NOVO="$(mktemp)"
CHAVE="$(mktemp)"
trap 'rm -f "$ATUAL" "$NOVO" "$CHAVE"' EXIT

passo "Segredo $SEGREDO"
aws secretsmanager get-secret-value --secret-id "$SEGREDO" --query SecretString --output text >"$ATUAL"
if node -e 'const o = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); process.exit(o.FOTOS_CHAVE_ID && o.FOTOS_CHAVE_SEGREDO ? 0 : 1)' "$ATUAL"; then
  echo "    já tem a chave das fotos: mantida"
  echo '{}' >"$CHAVE"
else
  # A AWS aceita no máximo duas chaves por usuário: se sobrou alguma de uma tentativa que não chegou ao segredo, pare.
  quantas="$(aws iam list-access-keys --user-name "$USUARIO" --query 'length(AccessKeyMetadata)' --output text)"
  [ "$quantas" = "0" ] || falta "o usuário $USUARIO já tem chave de acesso, mas ela não está no segredo. Apague-a no console (IAM > Usuários > $USUARIO > Credenciais de segurança) e rode de novo."
  aws iam create-access-key --user-name "$USUARIO" --query AccessKey --output json >"$CHAVE"
  echo "    chave de acesso criada"
fi
node -e '
  const fs = require("fs");
  const [atual, chave, novo, bucket, regiao] = process.argv.slice(1);
  const o = JSON.parse(fs.readFileSync(atual, "utf8"));
  const c = JSON.parse(fs.readFileSync(chave, "utf8"));
  o.FOTOS_BUCKET = bucket;
  o.FOTOS_REGIAO = regiao;
  if (c.AccessKeyId) { o.FOTOS_CHAVE_ID = c.AccessKeyId; o.FOTOS_CHAVE_SEGREDO = c.SecretAccessKey; }
  fs.writeFileSync(novo, JSON.stringify(o));
' "$ATUAL" "$CHAVE" "$NOVO" "$BUCKET" "$REGIAO"
aws secretsmanager put-secret-value --secret-id "$SEGREDO" --secret-string "file://$NOVO" >/dev/null
echo "    FOTOS_BUCKET, FOTOS_REGIAO e a chave das fotos estão no segredo"

printf '\nPronto. Falta a API receber as variáveis:\n  1. publique a API nova (a que tem a foto)\n  2. ./infra/aplicar-segredos.sh\nDepois disso o bloco "Foto" aparece no registro de campo.\n'
