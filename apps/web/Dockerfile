# Imagem do Talhio na web: só os arquivos prontos, servidos pelo nginx sem privilégio de administrador.
# Antes de construir, gere o app:   pnpm --filter @talhio/web build
# Depois, a partir de apps/web:     docker build -t talhio-web .
FROM nginxinc/nginx-unprivileged:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY build/client /usr/share/nginx/html
EXPOSE 8080
