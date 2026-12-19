#!/usr/bin/env bash
# Publica o Talhio em PRODUÇÃO pelo caminho real: a API roda num container na EC2 (talhio-api, atrás do Caddy em
# api.talhio.com.br) e o painel web fica no S3 + CloudFront (app.talhio.com.br).
#
# NÃO confundir com infra/publicar.sh, que cria ECS Express + RDS (cobrados por hora) e não atualiza api.talhio.com.br.
#
# Uso:  ./infra/publicar-producao.sh api      só a API
#       ./infra/publicar-producao.sh web      só o painel web
#       ./infra/publicar-producao.sh tudo     API e depois web
#       ./infra/publicar-producao.sh voltar   API volta para a imagem anterior (talhio-api:anterior)
#       ./infra/publicar-producao.sh estado   só mostra o que está no ar
#
# Publica o ÚLTIMO COMMIT (git archive HEAD), nunca a pasta de trabalho: o que não está commitado não vai.
# Precisa de: docker ligado, aws cli com o perfil "default" e a chave ~/.ssh/talhio-key.pem.
set -euo pipefail

ALVO="${1:-}"
case "$ALVO" in api | web | tudo | voltar | estado) ;; *) echo "Uso: $0 [api|web|tudo|voltar|estado]"; exit 1 ;; esac

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
REGIAO=sa-east-1
CONTA=167610984472
REPO="${CONTA}.dkr.ecr.${REGIAO}.amazonaws.com/talhio-api"
SERVIDOR=ec2-user@54.94.234.238
CHAVE="$HOME/.ssh/talhio-key.pem"
BUCKET_WEB=talhio-app-167610984472
CLOUDFRONT_WEB=E3BSSL585X0URX
SAUDE=https://api.talhio.com.br/v1/saude
export AWS_PROFILE="${AWS_PROFILE:-default}"

TEMP="$(mktemp -d)"
trap 'rm -rf "$TEMP"' EXIT

no_servidor() { ssh -i "$CHAVE" -o ConnectTimeout=15 "$SERVIDOR" "$@"; }
diga() { printf '\n== %s\n' "$*"; }

estado() {
  diga "No ar agora"
  no_servidor 'docker ps --format "{{.Names}}  {{.Image}}  {{.Status}}" | grep talhio-api; docker images --format "{{.Repository}}:{{.Tag}}  {{.CreatedSince}}" | grep -E "talhio-api:(latest|anterior)" || true'
  curl -sS -m 10 -o /dev/null -w "API: HTTP %{http_code} em %{time_total}s\n" "$SAUDE" || true
  aws s3 ls "s3://${BUCKET_WEB}/index.html" | awk '{print "Web publicado em: " $1 " " $2}'
  echo "Último commit local: $(git -C "$RAIZ" log -1 --format='%h %s')"
}

# Sobe o container da API com a imagem dada e espera ficar saudável. Devolve 1 se não ficou.
subir_api() {
  no_servidor "IMAGEM='$1' bash -s" <<'REMOTO'
set -e
docker rm -f talhio-api >/dev/null 2>&1 || true
docker run -d --name talhio-api --network talhio --restart unless-stopped --memory 1200m --memory-swap 1700m \
  --log-opt max-size=20m --log-opt max-file=3 --env-file ~/talhio-api.env "$IMAGEM" >/dev/null
for i in $(seq 1 45); do
  if curl -fsS -m 3 https://api.talhio.com.br/v1/saude >/dev/null 2>&1; then echo "API saudável depois de $((i * 2)) s"; exit 0; fi
  sleep 2
done
echo "A API NÃO ficou saudável em 90 s. Últimas linhas do log:"; docker logs --tail 30 talhio-api 2>&1
exit 1
REMOTO
}

publicar_api() {
  local sha pasta="$TEMP/api"
  sha="$(git -C "$RAIZ" rev-parse --short HEAD)"
  if [ -n "$(git -C "$RAIZ" status --porcelain -- apps/api packages Dockerfile)" ]; then
    echo "AVISO: há mudanças sem commit em apps/api, packages ou Dockerfile. Elas NÃO vão nesta publicação (vai o commit $sha)."
  fi
  mkdir -p "$pasta"
  diga "Montando a imagem do commit $sha (linux/arm64)"
  git -C "$RAIZ" archive HEAD | tar -x -C "$pasta"
  docker build --platform linux/arm64 -f "$pasta/Dockerfile" -t "${REPO}:${sha}" -t "${REPO}:latest" "$pasta"

  diga "Enviando para o ECR"
  aws ecr get-login-password --region "$REGIAO" | docker login --username AWS --password-stdin "${REPO%%/*}" >/dev/null
  docker push "${REPO}:${sha}"
  docker push "${REPO}:latest"

  diga "Servidor: cópia do banco, guarda a imagem anterior e baixa a nova"
  # A senha do ECR vai na primeira linha da entrada (nunca em argumento) e o roteiro vem logo depois.
  {
    aws ecr get-login-password --region "$REGIAO"
    echo
    cat <<'REMOTO'
set -e
umask 077
docker exec talhio-pg sh -c 'pg_dump -U $POSTGRES_USER $POSTGRES_DB' | gzip > ~/backup-antes-"$SHA"-"$(date +%Y%m%d-%H%M)".sql.gz
ls -t ~/backup-antes-*.sql.gz | tail -n +6 | xargs -r rm -f
ATUAL="$(docker inspect -f '{{.Image}}' talhio-api 2>/dev/null || true)"
[ -n "$ATUAL" ] && docker tag "$ATUAL" talhio-api:anterior
printf '%s' "$SENHA" | docker login --username AWS --password-stdin "${REPO%%/*}" >/dev/null 2>&1
unset SENHA
docker pull -q "${REPO}:latest"
docker logout "${REPO%%/*}" >/dev/null
REMOTO
  } | no_servidor "IFS= read -r SENHA; export SENHA REPO='$REPO' SHA='$sha'; bash -s"

  diga "Trocando o container da API"
  if ! subir_api "${REPO}:latest"; then
    diga "Falhou: voltando para a imagem anterior"
    subir_api talhio-api:anterior || echo "ATENÇÃO: a imagem anterior também não subiu. A API está FORA DO AR."
    exit 1
  fi
  no_servidor 'docker image prune -f >/dev/null; df -h / | tail -1 | awk "{print \"Disco livre no servidor: \" \$4}"'
  echo "API publicada: commit $sha"
}

publicar_web() {
  local sha pasta="$TEMP/web"
  sha="$(git -C "$RAIZ" rev-parse --short HEAD)"
  if [ -n "$(git -C "$RAIZ" status --porcelain -- apps/web packages)" ]; then
    echo "AVISO: há mudanças sem commit em apps/web ou packages. Elas NÃO vão nesta publicação (vai o commit $sha)."
  fi
  mkdir -p "$pasta"
  diga "Montando o painel web do commit $sha"
  git -C "$RAIZ" archive HEAD | tar -x -C "$pasta"
  (cd "$pasta" && pnpm install --frozen-lockfile --prefer-offline >/dev/null && VITE_API_URL=https://api.talhio.com.br/v1 pnpm --filter @talhio/web build)
  [ -f "$pasta/apps/web/build/client/index.html" ] || { echo "O build não gerou index.html. Nada foi enviado."; exit 1; }

  diga "Enviando para o S3 e limpando o CloudFront"
  # Os arquivos com hash no nome primeiro; o index.html por último e sem cache, para ninguém pegar página pela metade.
  aws s3 sync "$pasta/apps/web/build/client/assets" "s3://${BUCKET_WEB}/assets" --cache-control "public,max-age=31536000,immutable" --only-show-errors
  aws s3 sync "$pasta/apps/web/build/client" "s3://${BUCKET_WEB}" --exclude "assets/*" --exclude index.html --cache-control "no-cache" --only-show-errors
  aws s3 cp "$pasta/apps/web/build/client/index.html" "s3://${BUCKET_WEB}/index.html" --cache-control "no-cache" --only-show-errors
  aws cloudfront create-invalidation --distribution-id "$CLOUDFRONT_WEB" --paths "/index.html" "/" --query 'Invalidation.Id' --output text
  echo "Web publicada: commit $sha (https://app.talhio.com.br)"
}

case "$ALVO" in
  estado) estado ;;
  api) publicar_api; estado ;;
  web) publicar_web; estado ;;
  tudo) publicar_api; publicar_web; estado ;;
  voltar)
    diga "Voltando a API para talhio-api:anterior"
    subir_api talhio-api:anterior
    estado
    ;;
esac
