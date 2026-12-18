# Talhio na web

O mesmo Talhio do celular, no navegador do computador, com os mesmos ícones, cores e topo verde do aplicativo:
Início, Máquinas (com largura do implemento e manutenção), Mapa, Talhões (lista, grupos, ações em lote, importação,
desenhar e editar com o mouse, arquivados), Relatórios (período livre, só algumas máquinas, todos os cartões, PDF, envio ao grupo e fechamento de
diesel), Escala, Gestão da safra (caderno do talhão, estoque, lançar manejo e compra), Notificações, Pessoas da fazenda e Config. Usa a MESMA API e o MESMO login do aplicativo.

Só no aplicativo: IA, conectar o WhatsApp e a John Deere, o fluxo do plano (até o envio ao monitor), conta nova e
convite. Ainda não portado: filtros e passadas no mapa, caminho da máquina e ao vivo.

## Rodar

```bash
pnpm web          # http://localhost:5190
```

Sem configurar nada, o app de desenvolvimento conversa com a API de PRODUÇÃO (o Vite repassa `/v1`): o que você
mudar ali muda a fazenda de verdade. Para usar a API do seu computador, crie `apps/web/.env` com
`VITE_API_ALVO=http://localhost:3333` e rode `pnpm api` em outro terminal.

## Publicar (S3 + CloudFront, como o site)

1. Registro.br: criar `app` como CNAME para o domínio do CloudFront novo (passo 3).
2. `pnpm --filter @talhio/web build` e `aws s3 sync apps/web/build/client s3://<bucket> --delete`.
3. CloudFront na frente do bucket, com certificado ACM (us-east-1) para `app.talhio.com.br` e:
   - página de erro 403 e 404 respondendo `/index.html` com código 200 (o app é uma página só; sem isso,
     abrir `/talhoes` direto dá erro);
   - política de cabeçalhos de resposta com os mesmos cabeçalhos do `nginx.conf` desta pasta
     (Content-Security-Policy, X-Frame-Options, nosniff, Referrer-Policy).
4. API: acrescentar `https://app.talhio.com.br` em `CORS_ORIGENS` no segredo `talhio/api-env` e rodar
   `./infra/aplicar-segredos.sh`. Sem isso o navegador bloqueia todo pedido e a tela de entrar mostra erro de conexão.
5. Depois de cada publicação: `aws cloudfront create-invalidation --distribution-id <id> --paths "/*"`.

O `Dockerfile` + `nginx.conf` servem para publicar como contêiner, se preferir.

## Regras (as mesmas do aplicativo)

- `app/features/<nome>/{screens,components,hooks,api}` + `<nome>.keys.ts` + `index.ts` (única porta de entrada).
- Tela desenha, hook decide, `api/` busca. Dado do servidor só por TanStack Query, com a chave da fábrica.
- Toda resposta da API passa pelo schema de `@talhio/shared` antes de chegar à tela.
- Só `app/mapa-motor` importa a biblioteca de mapas (`pnpm --filter @talhio/web typecheck` confere).
- Toda tela trata carregando, erro com "Tentar de novo", vazio e sucesso (`shared/components/EstadoTela`).
- O servidor calcula; a web só mostra. Dado ausente aparece como "—", nunca zero.
- Sessão: token de acesso só na memória; o de renovação fica no `localStorage` do navegador (uso único, o
  servidor troca a cada renovação). Por isso a política de segurança (CSP) do passo 3 não é opcional.
