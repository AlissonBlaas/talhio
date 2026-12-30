# Talhio

Monorepo do app de gestão de máquinas agrícolas: o admin planeja no app, o trator recebe o plano,
o operador só confirma, e o relatório chega pronto.

- `apps/mobile` — React Native + Expo (Expo Router, rotas em `src/app`). App do admin e do agrônomo.
- `apps/api` — NestJS (ESM, Vitest). Prefixo `/v1`, porta 3333.
- `apps/site` — site público (landing) em React Router 8 em modo framework, o sucessor do Remix.
  Gerado como HTML estático no build (`ssr: false` + `prerender`), sem servidor Node. `pnpm site`
  abre em http://localhost:5180. Texto em `app/conteudo.ts`; endereço e contato em `.env`
  (`VITE_URL_DO_SITE`, `VITE_CONTATO_WHATSAPP`, `VITE_CONTATO_EMAIL`; ver `.env.example`). Sem o
  endereço, não publica canonical, og:image nem sitemap. SEO: metas, Open Graph, JSON-LD
  (SoftwareApplication e FAQPage), `/sitemap.xml` e `/robots.txt`. Só afirma o que o app já faz.
  Visual do site (refeito em 10/11, a pedido do Alisson, para não parecer gerado por IA): conceito da
  "passada" (linha cheia = feito, tracejada = falta; o símbolo, os passos e o relatório usam isso).
  Verde lavoura `#15321F` (fundos escuros) e verde médio `#2E6A39` (seção da equipe), milho `#E7B31F`
  (destaque/feito), folha `#3F7A2C`, algodão `#F1F2EC`, papel `#FBFAF4`. Fontes Outfit (títulos e números) e Nunito Sans (texto), as mesmas do app, hospedadas no próprio site com
  `@fontsource` (importe sem `.css`, ex.: `@fontsource/outfit/700`). Formas sempre arredondadas (botões em pílula, relatório em papel de cantos redondos, balões de conversa, o celular imita a tela Início do app). CSS em `app/site.css`; variáveis de contexto
  `--fg`, `--fg-suave`, `--linha`, `--destaque`. Sem cartões, ícones repetidos, rótulos em caixa-alta
  nem palavra destacada no título; a peça central é o relatório em papel na abertura. As fontes condensadas (Big Shoulders e Source Serif) foram trocadas porque o Alisson não gostou. Posicionamento (decisão do Alisson): "o agrônomo cuida
  do que importa, o relatório se monta sozinho" (vende o tempo e a atenção do agrônomo). Ordem das
  seções: tempo do agrônomo, relatórios, IA, planejamento (com tempo real), equipe (WhatsApp), John
  Deere, perguntas, contato. Sem selo
  de "em testes" na abertura. A John Deere já tem
  Work Planner e está lançando o assistente de IA "JD" no Operations Center (previsto para a América
  Latina até o fim de 2026): não prometer no site nada que só ela entrega. Vídeos de fundo da abertura: todo `.mp4` em `public/video` entra (lista montada no build pelo
  `vite.config.ts`); com vários, tocam em sequência; sem nenhum, fundo animado de fileiras.
  `react` e `react-dom` ficam na MESMA versão do app (hoisted): não deixar duas versões no monorepo.
- `packages/shared` — contrato da API: schemas Zod e tipos usados nas duas pontas.
- `packages/deere` — porta para a John Deere: interface `ProvedorMaquinas`, `FakeProvedor` e `DeereProvedor`.

## Comandos

```bash
pnpm install
pnpm build            # compila packages/* (necessário antes de rodar os apps)
pnpm api              # API em http://localhost:3333/v1 (dados falsos por padrão)
pnpm ios              # compila o app nativo e abre no simulador iOS (porta 8082)
pnpm android          # o mesmo para o emulador Android
pnpm mobile           # só o servidor do Expo, quando o app já está instalado no simulador
pnpm typecheck && pnpm test
```

Depois de mudar `packages/*`, rode `pnpm build` (ou `pnpm dev`, que deixa em watch).
No app, instale bibliotecas com `npx expo install <pacote>` dentro de `apps/mobile`.

O app usa código nativo (mapa MapLibre), então **não roda no Expo Go**: é um development build.
`pnpm ios` e `pnpm android` já compilam os pacotes antes de subir. Depois de instalar uma biblioteca
com código nativo, rode `pnpm ios` de novo para recompilar.

## Regras de arquitetura (valem para todo código novo)

Geral
- Organizar por funcionalidade, não por tipo técnico.
- `apps/*` importam de `packages/*`, nunca o contrário. `mobile` e `api` não importam um do outro.
- Todo tipo ou schema do contrato da API vive em `packages/shared`.
- Só `packages/deere` e `apps/api/src/integracoes/deere` conhecem a John Deere. O app nunca importa `packages/deere`.
- O backend calcula os números; a IA só escreve o texto.
- A IA nunca estima nem pede desculpas (12/11, pedido do Alisson: "os dados nunca podem vir errados"): tudo que ela diz sai dos DADOS ou de `consultar_relatorio`. `porMaquina` do relatório traz área, horas, litros, consumo por ha e por hora e minutos parados de cada máquina (nulo = sem leitura, não zero). Dado ausente: uma frase curta dizendo que não tem; resposta anterior que não bate com os dados: "Corrigindo:" e o número certo.

App (`apps/mobile/src`)
- Vertical slice: `features/<nome>/{screens,components,hooks,api}`, `<nome>.keys.ts` e `index.ts`.
- `index.ts` é a única porta de entrada da feature. Uma feature só usa outra pelo que o `index.ts`
  dela exporta (hooks e componentes públicos), nunca por arquivos internos.
- Código só sobe para `shared/` quando aparece em três features.
- Arquivos de rota em `src/app` são finos: só reexportam a tela da feature.
- Tela desenha, hook decide, `api/` busca. Tela não tem `fetch`, `useQuery` direto nem regra de negócio.
- Dado do servidor sempre via TanStack Query, dentro de hooks da feature, com chave da fábrica
  `<nome>.keys.ts`. Mutação invalida as chaves que afeta. Nunca guardar dado do servidor em `useState`.
- Sem prop drilling: passe o id e deixe o componente chamar o hook; composição antes de contexto;
  uma prop não atravessa componente que não a usa.
- Sem prop hell: até cerca de 7 props; `variant` em vez de booleanos; `children` e componentes compostos;
  objeto de domínio inteiro (`<MaquinaCard maquina={m} />`).
- Toda tela trata carregando, erro com "tentar de novo", vazio e sucesso (`shared/components/estado-tela`).
- Cores e espaços vêm de `shared/theme`. Área de toque de 44 px ou mais.

Backend (`apps/api/src`)
- Um módulo por feature: `<nome>.controller.ts`, `<nome>.service.ts`, `<nome>.module.ts`, `dto/`, `entities/`.
- Controller fino, regra no service, SQL no repository. Controller nunca devolve entidade.
- Injeção sempre com `@Inject(...)` explícito. Nunca `new Service()`.
- Módulo exporta só o necessário. Sem `forwardRef()`. `AppModule` só importa módulos.
- Projeto ESM: imports relativos terminam em `.js`. Testes em Vitest (`vi.fn()`).
- Toda consulta filtra pela fazenda da sessão. Envio ao trator é idempotente.
- Erros de negócio têm `codigo` estável (ex.: `MAQUINA_NAO_ENCONTRADA`).

## Estado atual

- Feito: base do monorepo; contrato de máquinas, talhões e painel; provedor falso com a fazenda
  de demonstração; API com `/saude`, `/maquinas`, `/talhoes` e `/painel`; base visual do protótipo
  (`shared/theme/tokens.ts`, `Icone`, `BarraDeAbas`); telas Início
  e Máquinas; mapa em tela cheia com MapLibre (`features/mapa`): satélite, talhões, máquinas,
  seleção por toque e painel de detalhes.
- Editor de talhão (`features/talhoes`, rota `/novo-talhao`): toque adiciona canto, arrastar ajusta,
  área calculada com `areaHaDoPoligono` de `@talhio/shared` (o mesmo cálculo no app e no backend),
  `POST /v1/talhoes` valida e salva.
- Editor de linha AB (`features/linhas`, rota `/linha-ab?talhaoId=`): toque marca A e B, ou usa uma
  linha padrão da fazenda, ou a borda mais comprida; passadas calculadas com `gerarPassadas` de
  `@talhio/shared`; `GET/POST /v1/linhas` salva e envia ao provedor (`enviarLinha`). A largura das
  passadas vem das máquinas (ver o tópico de 19/11 sobre `useLarguraDasPassadas`).
- Mapa: ao selecionar um talhão aparecem as linhas do trator (`useLinhasDoTalhao` de `features/linhas` + `CamadaPassadas` do motor de mapa): linha AB do talhão ou, na falta, a padrão da fazenda; passadas feitas na cor
  da operação e as que faltam em branco. `Talhao.percentualFeito` vem do provedor. Provisório: as
  passadas feitas são estimadas pelo percentual, na ordem; com a John Deere real vêm da área
  trabalhada (Field Operations).
- Detalhe da máquina (`features/maquinas`, rota `/maquina/[id]`): aberto pelo cartão da lista e pelo
  "Ver máquina" do mapa. Mostra aviso, mini mapa com as linhas do talhão, horas, área e rendimento do
  dia, velocidade, motor, combustível, horímetro, modelo e série. `GET /v1/maquinas/:id`; medições
  vêm de `provedor.medicoes` (no real: Machine Measurements).
- Motor de mapa (`apps/mobile/src/mapa-motor`, importado como `@/mapa-motor`): módulo isolado e
  ÚNICO lugar do app que importa `@maplibre/*`. Fora dele, importe só de `@/mapa-motor` (nunca um
  arquivo interno). O `pnpm typecheck` do app falha se essa regra for quebrada
  (`scripts/verificar-mapa.mjs`). O módulo não conhece features nem regras de negócio: recebe
  GeoJSON, ids e cores do tema.
  - `MapaBase`: mapa + câmera. Props: `limites`/`margem` (ou `centro`/`zoom`), `interativo`,
    `aoTocar`. Comandos por `ref` (`MapaControle`): `aproximar`, `irPara`, `enquadrar`, `projetar`.
    A câmera nunca é movida por estado do React.
  - Camadas: `CamadaTalhoes`, `CamadaMaquinas`, `CamadaPassadas`, `CamadaContornos`,
    `CamadaDesenhoTalhao`, `CamadaLinhaAB`, `CamadaPonto`.
  - Regras de desempenho: (1) nada de componente React por máquina; máquinas são UMA fonte GeoJSON
    com UMA camada. (2) Toda camada é `memo`: passe o MESMO objeto GeoJSON enquanto o dado não
    mudar (monte com `useMemo`, ou `select` do React Query como em `usePontosDasMaquinas`).
    (3) Manipuladores de toque podem ser recriados à vontade: o motor os estabiliza
    (`useEventoEstavel`). (4) Seleção é expressão de pintura pelo id, nunca propriedade dentro do
    GeoJSON. (5) Não ouvir eventos de movimento da câmera para guardar em estado.
- Fazenda real por arquivo: `lerPastaGen4` (`packages/deere/src/gen4.ts`) lê a pasta de configuração
  do monitor John Deere Geração 4 (talhões, contornos e linhas curvas). Se existir
  `dados-fazenda/Gen4` na raiz (fora do Git; ou `DEERE_PASTA_GEN4`), a API usa esses talhões e
  linhas no lugar da demonstração; máquinas e andamento seguem simulados. Linha tem `tipo`
  `reta` (passadas calculadas) ou `curva` (passadas prontas em `passadas`).
- Publicação: destino é a AWS em São Paulo (decisão do Alisson). `Dockerfile` na raiz gera a imagem
  da API (compila, depois `pnpm deploy --prod --legacy` para levar só as dependências de produção;
  roda como usuário sem privilégio; traz os certificados do RDS). Passo a passo em
  `docs/PUBLICAR-AWS.md`. `infra/publicar.sh [tudo|api|site]` faz tudo com um comando (ECS Express
  Mode, um serviço por parte: `talhio-api` e `talhio-site`, mais o RDS), lendo as chaves da AWS do
  `.env` da raiz. O roteiro NÃO foi executado: o ambiente do Claude não alcança a AWS; quem roda é o
  Alisson, no terminal dele. O site vai como contêiner nginx (`apps/site/Dockerfile`).
  A fazenda importada pelo app fica no banco (tabela `fazendas_importadas`, uma por organização) e é
  devolvida ao provedor quando a API sobe (`ImportacoesService.onModuleInit`); não grava mais em pasta.
- Importação pelo app (`features/importacao`, rota `/importar`): escolhe um `.zip` da pasta Gen4 (ou
  os arquivos soltos) com `File.pickFileAsync` do `expo-file-system`, envia em base64 para
  `POST /v1/importacoes/gen4`. A API abre o zip (`fflate`), lê com `lerArquivosGen4`, entrega ao
  provedor (`importarFazenda`) e guarda a fazenda no banco.
  Cada importação substitui a anterior. GS3 2630 (binário) ainda não é lido: erro `FORMATO_GS3`.
- Login e segurança da API (`apps/api/src/auth`, `configurar-app.ts`):
  - Toda rota exige token por padrão (guarda global `AuthGuard`). Rota aberta só com `@Publico()`
    (hoje: `/saude`, `/auth/entrar|renovar|sair|cadastrar` e `/deere/callback`). Rota nova já nasce protegida.
  - A organização vem do token: use `@OrgAtual()` no controller. Nunca aceite `orgId` vindo do
    corpo ou da URL.
  - Token de acesso JWT HS256 de 15 min + token de renovação de 30 dias, uso único (rotaciona a cada
    renovação), guardado no servidor só como SHA-256. Senha com scrypt.
  - Força bruta: 5 logins/min por IP (`@Throttle`) + bloqueio do e-mail por 15 min após 5 erros
    (`BloqueioService`). Limite geral: 600 req/min por IP. Mesma mensagem para e-mail inexistente e
    senha errada.
  - `helmet`, corpo JSON de 100 kB (30 MB só em `/v1/importacoes`), CORS fechado (abre só com
    `CORS_ORIGENS`), ids de URL validados (`IdSchema`), zip limitado a 20 MB por arquivo.
  - Segredos em `apps/api/.env` (fora do Git; modelo em `.env.example`). Com `NODE_ENV=production`
    a API não sobe sem `JWT_SECRET`, `ADMIN_EMAIL` e `ADMIN_SENHA`. Em desenvolvimento usa
    `admin@talhio.local` / `talhio-dev-123` e avisa no console.
  - Papéis: `admin` (pode tudo) e `leitura` (só consulta). Rota que muda dados leva `@SoAdmin()`.
  - Provisório: só existe o administrador vindo do `.env` (recriado a cada subida); sem cadastro de
    usuários, troca nem recuperação de senha. O app ainda não esconde botões de quem é `leitura`.
- Banco (`apps/api/src/banco`): Drizzle ORM. Com `DATABASE_URL` usa Postgres de verdade; sem ela,
  Postgres embutido (PGlite) gravado em `apps/api/.dados/banco` (fora do Git), sem instalar nada.
  Testes usam o embutido em memória (`criarBancoDeTeste`). Tabelas em `schema.ts`: organizacoes,
  usuarios, sessoes, talhoes, linhas, conversas, mensagens (todas de dados com `org_id`). Mudou o schema: rode
  `pnpm --filter @talhio/api banco:gerar` e versione a pasta `apps/api/drizzle`; a API aplica as
  migrações ao subir. Só repositories injetam `BANCO`, e toda consulta filtra por `orgId`.
  Contorno é `jsonb` por enquanto (PostGIS quando precisar de consulta espacial no banco). Talhões
  e linhas vindos da John Deere ou importados não ficam no banco: vêm do provedor.
- Login no app (`features/auth`, `shared/lib/sessao.ts`): tokens no cofre do aparelho
  (`expo-secure-store`); `apiClient` manda o token, renova uma vez no 401 (renovação única
  compartilhada) e desloga se a renovação falhar; rotas protegidas com `Stack.Protected`; ao sair
  limpa o cache do React Query. App publicado só aceita API em `https://`.
- Relatório (`features/relatorios`, aba Relatórios; `GET /v1/relatorios/dia|semana|mes?data=AAAA-MM-DD`):
  dia (comparado com o anterior), 7 dias terminando em `data` (contra os 7 antes) ou mês inteiro
  (contra o mês anterior); sem `data` vale o período corrente. No app: Hoje/Semana/Mês, setas ‹ ›
  que andam um dia, 7 dias ou um mês (`datas.ts`), "Ir para hoje". Toda conta fica em
  `RelatoriosService` (`periodos.ts` calcula os intervalos); o texto do resumo sai de
  `relatorios/resumo.ts`, um modelo fixo que só descreve os números já calculados. Dados por dia vêm
  de `provedor.atividadeNoDia`. Fuso fixo em America/Sao_Paulo. "Enviar no WhatsApp" abre o WhatsApp
  com o texto. **PDF**: `GET /v1/relatorios/:periodo/pdf?data=` (pdfkit, `relatorio-pdf.ts`, fontes de
  `@fontsource`) traz marca Talhio + nome da fazenda, 8 indicadores (área, horas, combustível usado, tempo parado, L/ha, L/h, área dentro/fora dos talhões; `indicadores.litros` e `porDia[].litros`, nulos = sem leitura, mostrados como "—"), gráficos por dia (área, parado, combustível), hectares por máquina e por operação, tabela "Detalhe por máquina" com total, tabela "Dia a dia" e resumo; o app baixa com o token (`apiClient.baixar`), grava em cache (`expo-file-system`) e abre o
  compartilhar (`expo-sharing`, carregado sob demanda: exige rebuild do app nativo). Logo por fazenda
  (upload) ainda não existe.
- Relatório só de algumas máquinas (12/11, pedido do granjeiro): `?maquinas=id1,id2` em `GET /v1/relatorios/:periodo`, no `/pdf` e no `/envio` (`FiltroDeMaquinasSchema`); `RelatoriosService.montar(..., maquinaIds)` refaz totais, comparação, gráficos e resumo só com elas; `Relatorio.soMaquinas` (nulo = fazenda inteira) aparece no cabeçalho do PDF e nos textos ("Só: ..."); nenhuma máquina encontrada dá 404 `MAQUINA_NAO_ENCONTRADA`. No app, `SeletorMaquinas` na tela Relatórios: UMA linha ("Máquinas · Todas") que abre uma folha com lista rolável, busca (8+ máquinas), ativas primeiro (trabalhando, motor ligado ou com horas hoje) com ponto verde, atalho "Marcar as ativas hoje" e botão "Ver relatório"; nada de fileira de chips (o Alisson achou horroroso com muitas máquinas). Aplicar uma escolha de máquinas SEMPRE refaz o relatório: `refazerPara(ids)` do `useRelatorio` (`resetQueries` na chave nova) + esqueleto (`RelatorioEsqueleto`, com `Pulsar` de `animacoes`) + blocos remontados; trocar só de dia ou período continua mostrando o anterior esmaecido; vale para a tela, o PDF e o envio ao grupo. O relatório do Início segue com todas.
- A IA lê os relatórios pela ferramenta `consultar_relatorio` (`periodo`, `data?`), ligada à
  organização em `ferramentasDa(orgId)`; o retrato da fazenda traz só hoje e os últimos 7 dias.
- IA e relatórios de outras épocas (15/11, pedido do Alisson): três ferramentas em `ferramentasDa(orgId)`, definidas em
  `modelo-ia.ts` (`ferramentasOferecidas`; erro numa consulta volta ao modelo como `{ erro }`, não derruba a resposta):
  `consultar_relatorio` (`periodo`, `data?`, `maquinas?` = ids), `consultar_historico_mensal` (`meses` 1 a 24; litros e
  horas de motor por mês e por máquina, somados em `ConsumoDeereRepository.porMes` a partir de `combustivel_importado`;
  `AssistenteService.historicoMensal`) e `consultar_analise_da_maquina` (`maquina`, `de`, `ate?`, até 30 dias;
  `MaquinasService.analise`). Passado: `ConsumoDeereService` na primeira rodada busca sozinho os últimos 12 meses do
  Machine Measurements das máquinas que ainda não têm esse histórico (`PASSADO_QUE_FALTA`; `MEDICOES_PREENCHER_DESDE`
  continua valendo se definida); pedaço antigo recusado pela Deere não tira os dias recentes. Em `atividadeNoDia`, dia
  passado sem horas da Deere (ela só cobre 62 dias) nem caminho guardado usa as horas de motor e o tempo ocioso da
  mesma leitura dos litros, para o relatório de meses antigos não vir zerado. Área de dias anteriores ao Talhio
  acompanhar a fazenda continua sem fonte (só Field Operations).
- Área de meses antigos pelas operações de campo (16/11, pedido do Alisson: "pega pelo mês, do dia 1 ao fim do mês, pelo
  backend"): `DeereProvedor.areaDasOperacoes(orgId, de, ate)` devolve área e horas por máquina e dia (a mesma conta de
  `estimarDia`, mas esperando a Deere); `AreaOperacoesService` grava mês a mês na tabela `area_das_operacoes`
  (migração 0022; `AreaOperacoesRepository.trocarPeriodo` troca o mês inteiro): 4 min depois de subir cobre 13 meses
  (mês antigo já guardado não é relido) e a cada 6 h relê o mês atual e o anterior. `atividadeNoDia` de dia passado
  sem área usa o que está guardado (`config.areas`). Só existe área de operação DOCUMENTADA no Operations Center
  (plantio, aplicação, colheita); trator sem documentação não tem. O corte de 120 dias de `atividade_deere` e os 14
  dias do export ponto a ponto continuam como estavam. NÃO conferido contra a Deere real.
- IA inventou números do ano (16/11, o Alisson: "a IA não tem que ficar se corrigindo, tem que pegar os dados corretos"):
  `consultar_historico_mensal` agora devolve, por mês, os números do MESMO relatório mensal da aba Relatórios
  (`RelatoriosService.montar('mes')`: área, área fora dos talhões, horas, litros, L/h, L/ha, parado, cada máquina), o
  detalhe do motor por estado (`motorPorEstado`, nulo sem leitura) e o `total` do período somado no servidor. As
  instruções mandam consultar ANTES de escrever, proíbem número que não veio dos DADOS ou de consulta da própria
  resposta (resposta anterior da conversa não é fonte; célula sem dado vira "—") e reduzem o "Corrigindo:" a uma frase.
- Conferência dos números da IA (16/11, o Alisson: "ela nunca pode inventar NENHUM dado", "não pode acontecer" número
  certo no lugar errado, e "tem que ser rápido"): `assistente/conferencia.ts`, `conferirResposta(resposta, fontes)`.
  Lê o retrato e o resultado de cada consulta COMO OBJETOS e guarda, de cada número, a medida (pelo nome do campo:
  `areaHa`, `litros`, `consumoLPorHora`, `paradoMin`...; ou pela `unidade` do item da análise), de quem é (o objeto
  com `nome`/`maquinaNome`/`maquina` que o contém) e de que período (`inicio`/`fim`, `mes`, `dia`, `de`/`ate`;
  `anterior` é do período anterior). Cada número da resposta precisa de uma folha com o mesmo valor (aceita
  arredondamento e duração "68h58"), da mesma MEDIDA, da máquina/talhão que a frase, a linha da tabela, o título ou a
  pergunta cita (número de máquina sem o nome dela é recusado; número da fazenda numa frase com máquina exige "a
  fazenda"/"total") e do PERÍODO citado (mês pelo nome, data, hoje, ontem, semana; número de um dia não vale como o do
  mês). Não conferidos: inteiro até 31 sem unidade, ano, contagem de tempo, código colado em letra. Nas regras e no
  texto do usuário basta o número existir. `comVariacoes` põe `diferenca` e `variacaoPct` em
  todo par `{ valor, anterior }`. Fluxo: `PortaDeLinhas` (em `assistente.service.ts`) solta cada LINHA assim que ela
  confere, enquanto o modelo ainda escreve; a primeira que não confere fecha a porta, o modelo responde de novo uma
  vez (recebendo a lista com o motivo) e o texto final substitui o da tela; se repetir, vai `RESPOSTA_BARRADA` e a
  falha fica no log. `consultar_analise_da_maquina` devolve `{ maquina: <nome>, de, ate, medicoes: [...] }` para a
  conferência saber de quem é. Limites: o que a frase não diz (período ou máquina omitidos em tudo, inclusive na
  pergunta) não tem como ser conferido; e texto sem número (ex.: "a que mais parou foi X") não é conferido.
- IA mais solta, com conta feita no servidor (16/11, pedido do Alisson): ferramenta `calcular` (`assistente/calculo.ts`,
  só números, + - * / e parênteses; nada é executado como código). Cada operando tem que existir nos dados, numa conta
  anterior ou no que a pessoa escreveu (`existeNasFontes`), salvo contagens até 31 e os fatores 60, 100, 365, 1000 e
  3600 (`ehConstante`); o resultado entra na conferência como folha `calculado` (vale em qualquer frase, mas com a
  medida da `unidade` informada). As instruções agora mandam FAZER a conta quando ajuda e deixam interpretar ("pelo que
  vejo"), sem afirmar causa nem número de referência de fora. Conta de cabeça continua barrada.
- Áudio como no WhatsApp (16/11): `useGravacaoDeVoz` (substitui `useDitado`) + `CampoDePergunta`. Sem texto, o botão é o
  microfone: segura para falar (relógio, "Deslize para cancelar", o texto entendido aparece em cima), solta e a pergunta
  é ENVIADA na hora; arrastar 90 px para a esquerda cancela; toque curto só mostra a dica. Com texto digitado o botão
  vira enviar. Continua sendo reconhecimento de fala no aparelho (`expo-speech-recognition`, `continuous: true`): o
  áudio não vai ao servidor e não existe balão de áudio para ouvir de novo. Gesto com `PanResponder`, sem biblioteca nova.
- Onboarding em 4 passos (16/11): `OnboardingScreen` com John Deere (obrigatório), talhões (`PassoImportar`, de
  `features/importacao`), WhatsApp (`PassoWhatsapp`) e largura dos implementos (`PassoLarguras`, de `features/maquinas`).
  Cada passo opcional mostra `SePular` (o que se perde) ANTES dos botões; feito, vira confirmação e o botão é
  "Continuar"; sem fazer, "Pular por enquanto". Quem já tem a Deere ligada começa no passo 2. A Config ganhou "Rever os
  primeiros passos" (só administrador). `PortaDoOnboarding` continua levando só quem ainda não conectou a Deere.
- Limpar notificações (16/11): `POST /v1/notificacoes/limpar` grava `notificacoes_lidas.limpo_ate` (migração 0023) e a
  lista do usuário passa a trazer só o que chegou depois. É por USUÁRIO e não apaga nada: os outros continuam vendo e o
  motor de alertas segue enxergando os abertos. No app, botão "Limpar" no topo da tela (com confirmação), `useLimparNotificacoes`.
- Mapa mais claro (16/11, pedido do Alisson): `CamadaMaquinas` separa os estados por tamanho, cor e ordem de desenho
  (trabalhando = maior, verde `folha`, com auréola `maquinas-trabalhando`; parada = média amarela; sem sinal = ponto
  cinza pequeno sem desenho) e aceita `esconderSemSinal` (filtro SEMPRE como expressão: o MapLibre nativo recusa `true`).
  `MapaScreen` tem a contagem por estado no topo (tocar enquadra; "sem sinal" esconde/mostra). Trator com sinal fora da
  tela: `MaquinasForaDaTela` desenha um aviso na borda, do lado dele, e tocar leva até a máquina
  (`useMaquinasForaDaTela` + `foraDaTela.ts`, conta pura). Usa `MapaBase.aoParar`, que avisa só quando a câmera PARA:
  é a única exceção à regra de não ouvir a câmera, e nunca acompanha o movimento. Envio manual pelo Xcode usa
  `ios.buildNumber` do `app.json` (subir na mão a cada envio; o EAS conta à parte).
- Horas que fecham e IA que não recusa (16/11, depois da reunião com o Mário: 5,8 h de motor contra 1,9 + 0,4 pelo
  caminho, e a IA respondendo "não vou mostrá-la"): `Maquina.usoHoje.semPosicaoH` = motor ligado sem posição lida
  (`horasPorEstado` só conta intervalo de até 5 min entre posições). `MaquinasService.montar` fecha a conta:
  `horasHoje` nunca é menor que trabalhando + ocioso + transporte, e a sobra é `semPosicaoH`; `atividadeNoDia` de hoje
  usa o caminho em memória como piso das horas (o relatório acompanha). App mostra "Ligado sem posição". Na IA:
  `RESPOSTA_BARRADA` NÃO existe mais. Se a segunda resposta também falha, `soOQueConfere` deixa só as linhas que
  conferem; se não sobra nada, vai `SO_O_CONFIRMADO` + o resumo de hoje montado pelo servidor. A conferência ganhou
  `contexto` (últimas 4 falas: pergunta de continuação herda a máquina e o período da conversa, só para DE QUEM/DE
  QUANDO), `ditoPelaPessoa` (número que a pessoa escreveu nas 2 últimas perguntas pode ser repetido) e o apelido
  "trator 24"/"máquina 24" para o nome que termina nesse número (se for único).
- KML e KMZ na importação (16/11, o Alisson: "tem que ser suportado"; o Mário vai importar os talhões de soja assim):
  `lerKml` (`packages/deere/src/kml.ts`, puro) transforma cada `Placemark` com `Polygon` em talhão (anel de fora; ponto,
  linha e buraco são ignorados; id estável `kml-...`). A mesma rota `POST /v1/importacoes/gen4` aceita `.kml` e `.kmz`
  (zip com .kml): sem `MasterData.xml` e com KML, vai para `importarKml`, que SOMA ao que já foi importado em vez de
  substituir (talhão de mesmo nome troca o contorno e mantém o id; linhas ficam). KML sem polígono: `SEM_TALHOES`.
  A pasta Gen4 continua substituindo tudo. Quando `semPosicaoH` passa de 1 h, a IA e o app dizem que vale conferir
  com o operador.
- Escala por turno (16/11, o Alisson: "não deveria ser por turno?" e "mostrar que ele está operando, parado ou inativo"):
  a tabela `escalas` é única por org + dia + máquina + TURNO (migração 0024). A mesma máquina pode ter um operador de
  manhã, outro à tarde e outro à noite; "dia todo" é uma linha só e não convive com turno separado (gravar um tira o
  outro, em `EscalaRepository.definir`, numa transação). `DefinirEscalaSchema.substitui` = turno que a linha tinha
  antes de ser editada (a antiga sai); `DELETE /v1/escala/maquinas/:id?turno=` tira só aquele turno. `GET /v1/escala`
  devolve uma linha por máquina e turno, na ordem dia todo, manhã, tarde, noite, cada uma com `maquinaStatus` e
  `maquinaTipo`; sem nada gravado, repete TODOS os turnos de ontem como sugestão. `Maquina.operador` = quem está no
  turno de agora (`turnoDaHora`: manhã 5h–12h, tarde 12h–18h, noite no resto) ou no dia todo; sem isso, o primeiro
  turno do dia. No app, `MaquinaNaEscala` (substitui `LinhaDaEscala`): cartão por máquina com o selo Operando /
  Parada / Inativa, uma linha por turno e "Adicionar turno"; quem está operando vem primeiro (`porMaquina`). O texto do
  WhatsApp lista os turnos de cada máquina. App novo com API antiga mostra tudo como "Inativa" (o campo não vem).
- Máquinas empilhadas no mapa (16/11, pedido do Alisson: "o ícone do trator com um 2 embaixo, eu clico e escolho"): a
  fonte de `CamadaMaquinas` agrupa (`cluster`, raio 24, até o zoom 20) e o grupo é UM marcador de trator na cor do
  estado mais importante (verde se alguma trabalha, amarelo se alguma está parada, cinza) com o selo da quantidade
  pendurado embaixo (`imagens/grupo-2..9.png` e `grupo-mais.png`: o estilo não tem letras, o número é desenho).
  `clusterProperties` SÓ funcionou na forma `[[ '+', ['accumulated'], ['get', x] ], mapa]`; a forma curta deixa o
  grupo sem as somas. Tocar no grupo chama `aoTocarGrupo(ids)`: os ids são as N máquinas mais perto do centro do grupo
  (conta em JS; `getClusterLeaves` não respondeu no iOS). `EscolherMaquina` (`features/mapa`) lista e leva à escolhida.
  Esconder as sem sinal agora filtra os PONTOS (senão contariam no grupo).
- IA responde sobre o aplicativo, com botões (16/11, pedido do Alisson: "pode responder sobre o app também, com
  botões para deeplink"): as instruções ganharam o guia COMO O APLICATIVO FUNCIONA (o que cada tela faz e quem pode;
  manter em dia quando uma tela mudar) e o retrato ganhou `escalaDeHoje`. Depois da linha `SUGESTOES:`, o modelo pode
  escrever `ATALHOS: escala | maquina: <nome>`; `separarSugestoes` devolve os identificadores e `resolverAtalhos`
  (`assistente/atalhos.ts`) troca por rótulo e rota de uma LISTA FIXA (escala, relatorios, mapa, maquinas, novo-plano,
  importar, config, notificacoes, primeiros-passos, e a tela de uma máquina pelo nome). O modelo nunca escreve a rota.
  `Resposta.atalhos` e `Mensagem.atalhos` (coluna `mensagens.atalhos`, migração 0025: voltam ao reabrir a conversa);
  no app, `Balao` desenha os botões e navega. `CortaSugestoes` corta na primeira das duas marcas.
- Linha AB em talhão que a John Deere não conhece (16/11, erro "A John Deere não encontrou esse dado" ao criar talhão
  no app): `LinhasService.criar` salva a linha e TENTA enviar; se a Deere recusa, a linha continua valendo e a
  resposta traz `envio: 'so-no-talhio'` (senão `'enviada'`). Antes o erro subia com a linha já gravada.
- Talhão do app também na John Deere (16/11, o Alisson: "o novo plano é o que iria ao monitor"): `NovoTalhaoSchema.
  enviarParaDeere`. `TalhoesService.criar` salva e, se pedido, chama `provedor.enviarTalhao` (cria o talhão e o contorno
  na organização principal; mesmo nome é reaproveitado) e grava `talhoes.deere_id` (migração 0026). A resposta traz
  `envioDeere`: enviado | recusado | nao-pedido; recusado NÃO desfaz o talhão. `listar` esconde a cópia que volta da
  Deere (fica o id do Talhio, que linhas e planos conhecem). `TalhoesService.idNaDeere` diz para onde vai a linha AB:
  talhão do app sem cópia = não envia (`so-no-talhio`). No app, `NovoTalhaoScreen` PERGUNTA antes de salvar ("Criar
  também na John Deere?"), só com a Deere conectada: é escrita na conta do cliente e o Talhio não apaga de lá.
  NÃO conferido contra a Deere real (formato de `fields`/`boundaries` e permissão de escrita).
- Menos trabalho na escala e menos dado no mapa (16/11, o Alisson: "é muita mão, às vezes tem muitos tratores" e "o mapa
  está começando a ficar poluído"): a sugestão da escala vem da ÚLTIMA vez que a máquina foi escalada, até 30 dias
  atrás (`EscalaRepository.ultimaAntes`), não só de ontem; na tela, "Confirmar escala sugerida" fica no TOPO e as
  máquinas inativas sem operador ficam recolhidas ("N máquinas inativas sem operador · Mostrar"). Trocar operador
  gravado, mudar turno ou tirar turno deixa um aviso pronto para o grupo (`textoDaTroca`, cartão "Avisar a equipe da
  mudança?"; montar a escala pela primeira vez não gera aviso). No mapa, o painel da máquina ficou curto (talhão,
  horas, área e uma linha com velocidade/motor/sinal; o resto está em "Ver máquina") e saíram o título "Mapa da
  fazenda" e o botão "Importar" (a importação continua no Início).
- Cadastro com aprovação (16/11, decisão do Alisson: "aprovação simples"): coluna `usuarios.ativo` (migração 0027;
  quem já existia fica ativo). Com `CADASTRO_COM_APROVACAO` (sem valor = ligado em produção, desligado em dev e nos
  testes), `POST /auth/cadastrar` cria a fazenda e o administrador PARADOS e devolve `{ aguardandoAprovacao: true }`
  em vez da sessão; `entrar` com a senha certa dá 403 `CONTA_AGUARDANDO_APROVACAO` (senha errada continua com a
  mensagem de sempre). Aprovar: `GET /auth/pedidos` e `POST /auth/pedidos/aprovar {email}`, abertas ao login mas só
  com o cabeçalho `x-chave-de-aprovacao` = `APROVACAO_CHAVE` (24+ caracteres, no `talhio/api-env`; sem a variável ou
  com a chave errada respondem 404). `./infra/aprovar.sh` lista e `./infra/aprovar.sh <e-mail>` libera (pede a chave
  sem mostrar). No app, `CadastroScreen` troca o formulário pelo aviso "Vamos entrar em contato". O Talhio NÃO manda
  e-mail: quem aprova avisa a pessoa. Não há aviso automático de cadastro novo (só o log `[Cadastro]` e a lista).
- Enviar é só pelo WhatsApp da fazenda (16/11, pedido do Alisson: "se não tiver conectado, desativa o botão e diz
  conecte o WhatsApp"): `useEnviarAoGrupo` NÃO abre mais o WhatsApp do aparelho. Devolve `paraOGrupo`, `falta`
  ("Conecte o WhatsApp", "Escolha o grupo do WhatsApp", "WhatsApp indisponível", "Só o administrador envia"; nulo =
  pode) e `rotulo()`; `enviar` sem grupo devolve false. Os botões (relatório do Início, Relatórios, escala, aviso de
  troca) ficam desligados com o texto do que falta e `ConectarWhatsapp` (de `features/whatsapp`) mostra embaixo o
  link para a Config. Na escala do plano o botão vira "Salvar escala" (grava sem enviar) com o aviso. A IA ganhou o
  passo a passo de conectar o WhatsApp e a John Deere no guia do aplicativo. `shared/lib/whatsapp.ts` ficou sem uso.
- Desenhar talhão com detalhe (17/11, o Alisson: "os botões estão gigantescos" e "se eu me aproximar dá Map data not
  yet available"): a foto de satélite tem `maxzoom` 17 no estilo (`EXPO_PUBLIC_SATELITE_ZOOM_MAXIMO` muda) e a câmera
  vai até 21: acima do 17 o mapa AMPLIA a foto em vez de pedir à Esri um nível que ela não tem no campo. Cantos do
  desenho menores (raio 6; selecionado 8; a área de toque é medida na tela, `RAIO_TOQUE`). `useDesenhoTalhao` expõe
  `meios` e `inserirNoMeio(depoisDe)`: cada lado tem um ponto branco no meio; tocar nele cria um canto ali, já
  selecionado, e o toque seguinte o leva ao lugar (é como se acompanha uma curva). Área abaixo de 10 ha aparece com
  duas casas. Máscara de telefone em `mascaraDeTelefone` (`packages/shared`), usada no WhatsApp. `BaileysWhatsapp`
  grava as credenciais em fila (`gravacoes`) e espera a fila antes de reabrir o socket (corrida no pareamento).
- Resposta da IA organizada (15/11): as instruções mandam começar pela frase com o número em **negrito** e, quando há
  várias partes, tabela (até 4 colunas), título `## ` e tópicos `- `; só essa marcação é permitida. No app,
  `features/assistente/formatar.ts` (`lerBlocos`, puro, aguenta resposta pela metade) e `components/TextoFormatado.tsx`
  desenham; o balão com tabela ocupa a largura da conversa. Fala do usuário continua texto simples.
- Início do app: depois do mapa/ações, vem o relatório de hoje em papel (3 números, barras por
  máquina, resumo, "Enviar no WhatsApp" e "Ver semana"), "Pergunte à IA" (campo em pílula com
  microfone que abre o assistente) e "Escala de hoje" com "Completar". Layout "Rolando" do desenho.
- Conta nova e John Deere: `POST /v1/auth/cadastrar` (aberto, 5/min por IP; `CADASTRO_ABERTO=0` fecha) cria a
  organização e o administrador numa transação e abre a sessão; e-mail repetido dá 409 `EMAIL_EM_USO`.
  Ligação com a Deere em `apps/api/src/integracoes/deere` (`ConexaoDeereService`): `GET /deere/conexao`
  (estado: desconectado, escolher-organizacao, liberar-acesso, pronto; modo `demonstracao` com o provedor
  falso), `POST /deere/conexao/iniciar` (devolve o endereço de login, `state` assinado por HMAC, 10 min),
  `GET /deere/callback` (ABERTO de propósito; não conclui, só repassa ao app; ver "Segurança das rotas abertas"), `GET /deere/organizacoes`, `POST /deere/organizacao`,
  `POST /deere/conexao/conferir`, `DELETE /deere/conexao`. Tokens cifrados com AES-256-GCM
  (`DEERE_CRIPTO_CHAVE`) na tabela `conexoes_deere`; renovação automática, uma por vez por fazenda
  (`obterToken`, usado pelo `DeereProvedor`). Endpoints de login vêm do `DEERE_WELL_KNOWN` (valor padrão
  NÃO verificado, confirmar com as chaves reais). Escopos em `DEERE_ESCOPOS` (inclui `ag3`/`org2`: o Talhio
  escreve talhões, contornos, linhas e operadores). `DeereProvedor` (`packages/deere`: `deere-cliente.ts` com
  paginação, nova tentativa em 429/503 e `DeereErro`; `deere-mapeadores.ts` puro): PRONTOS `listarMaquinas`
  (Equipment API em `equipmentapi.deere.com/isg/equipment?organizationIds=`, `DEERE_EQUIPAMENTOS_URL`; o id da máquina é o `principalId`), `ultimaPosicao` (breadcrumbs?lastKnown=true, com locationHistory de reserva, + deviceStateReports), `listarTalhoes` (Fields + Boundaries),
  `medicoes` (engineHours + fuelLevel do breadcrumb),
  `atividadeNoDia`/`atividadeDoDia`/`resumoDaFazenda` (Field Operations + measurementTypes: área, horas,
  operador, andamento por talhão), `sincronizar` (export ponto a ponto SHAPEFILE/Point/OneHertz em /isg: pede,
  confere, baixa o zip, `exportacao.ts` lê o .dbf e calcula horas, área, combustível e parado por máquina e dia;
  guarda em `atividade_deere`/`exportacoes_deere`; `SincronizacaoDeereService` roda ao subir, a cada 2 min e (na hora) quando a Deere chama `POST /deere/webhook` e
  logo após conectar, para o app já abrir com tudo pronto; `atividadeNoDia` lê do banco e, sem export lido,
  cai numa ESTIMATIVA pelas operações), `listarLinhas` (só ABLine),
  `enviarLinha` (POST guidanceLines, só linha AB reta em talhão), `importarFazenda` (POST fields + boundaries +
  guidanceLines; talhão com o mesmo nome é reaproveitado). AINDA `pendente`: `enviarPlano` (Work Plans, sem
  aprovação). Webhook: `POST /deere/webhook` (público, só dispara a leitura; a assinatura `operationsExport` em `eventSubscriptions` é criada por `POST /deere/aviso`, só a pedido do administrador (botão em Config), e nunca duplica: confere a lista antes). Leitura conferida com a documentação em 11/11: contornos por `embed=boundaries`, lista da organização e links `activeBoundary`/`boundaries` do talhão; linhas com `embed=shapes` (reta e curvas); posição = mais recente entre breadcrumb e locationHistory; máquina da operação casada também pelo chassi (`vin`); horas de hoje por `hoursOfOperation`. Várias organizações Deere podem ficar em uso juntas (`organizacaoIds`; máquinas e talhões são somados; `GET /deere/diagnostico` testa cada uma). App atualiza a cada 15 s. Login: credenciais no corpo do form (não Basic). As formas
  das respostas seguem a documentação e NÃO foram conferidas no sandbox (testes em `deere-provedor.spec.ts`
  usam exemplos escritos à mão: trocar por respostas reais). Dúvida aberta: `machineId` das operações de campo = `principalId`? `DeereErro` vira resposta com `codigo`
  (`DeereErroFilter`). App: `features/conexao` (`PassoConexao`, sem props,
  serve ao onboarding e à Config), `features/onboarding` (rota `/onboarding`; `PortaDoOnboarding` nas abas
  leva o administrador se o servidor usa a Deere e a fazenda não conectou; "Fazer depois" vale até fechar o
  app), `features/config` (aba Config: conta, John Deere, sair) e `CadastroScreen` (`/cadastro`, link "Criar
  conta" no login).
- O mapa não tem mais a imagem de demonstração sobreposta; a câmera reenquadra quando os talhões
  mudam (dentro do `MapaBase`).
- Escala automática (11/11): máquina sem escala gravada no dia aparece como sugestão que REPETE a do dia anterior (operador, tarefa, talhão, turno; talhão apagado fica de fora) e, sem ela, o operador que a máquina informa. `POST /v1/escala/confirmar?dia=` (`@SoAdmin`) grava todas as sugestões com operador sem marcar como enviadas; no app, o botão "Confirmar escala sugerida". Decisão do Alisson: sem API oficial do WhatsApp (Meta); o envio segue abrindo o WhatsApp com o texto pronto.
- Escala do dia (`features/escala`, aba Escala; `GET /v1/escala`, `POST|DELETE /v1/escala/maquinas/:id`,
  `POST /v1/escala/envio`): uma linha por máquina com operador, tarefa, talhão e turno. Sem escala
  gravada, a linha mostra o operador que a máquina informa como sugestão ("A confirmar"). O mesmo
  operador não entra em duas máquinas no mesmo turno (409 `OPERADOR_JA_ESCALADO`). O operador
  escalado passa a valer em `Maquina.operador` (cartões, painel, assistente). "Enviar" abre o
  WhatsApp com a escala em texto (`shared/lib/whatsapp.ts`) e grava o envio; mudar a escala zera o
  envio. Tabela `escalas` (única por org + dia + máquina). Falta: áudio por operador e envio
  individual (precisa do telefone de cada um e da API do WhatsApp), escala de outros dias.
- Planejar (`features/planos`, rota `/planejar?talhaoId=`, aberta pelo "Planejar e enviar" do mapa;
  `GET|POST /v1/planos`): operação, dados (cultura, variedade, sementes/ha, espaçamento, produto e
  dose, data, recado), máquinas que servem para a operação (trator para plantio e adubação,
  pulverizador, colheitadeira; as online já vêm marcadas; sem telemetria não dá para marcar) e outros
  talhões. Plantio exige cultura, variedade e taxa (regra em `NovoPlanoSchema`). O plano é SALVO
  (tabela `planos`), não enviado: cada máquina volta com `envio: 'aguardando-liberacao'` até a John
  Deere liberar o Work Plans. Plano que começa hoje grava tarefa e talhão na escala das máquinas que
  já têm operador. Falta: enviar de verdade, linha AB e largura do implemento dentro do plano,
  listar/editar/apagar planos, data além de 7 dias.
- O plano começa em `/novo-plano` (`NovoPlanoScreen`, `features/planos`), aberto pelo "Novo plano" do
  mapa e pelo "Enviar plano" do Início: os talhões que já existem aparecem no mapa para tocar, ou
  cria-se um novo (`/novo-talhao`, que segue para a linha e o plano). Talhão com linha vai direto
  para `/planejar`; sem linha, passa antes por `/linha-ab`. O mapa não tem mais o botão "Novo talhão".
- Fluxo "2 · Preparar e enviar ao trator" do protótipo, ponta a ponta: novo talhão -> linha AB
- 17/11 Novo talhão: o canto selecionado é ARRASTADO sem o mapa andar. `useArrastarCanto` põe uma área de toque invisível (64 pt) sobre o canto; fora dela o mapa arrasta e aproxima normalmente. A conversão tela -> mapa é medida com o mapa parado (`MapaControle.desprojetar`, três pontos) e o arrasto faz a conta local. "Arredondar canto" (`talhoes/arredondar.ts`) troca o canto por uma curva de pontos reais: o contorno salvo é o que aparece.
- 17/11 Landing refeita (o Alisson achou a anterior feia e mandou o guia `talhio-branding-completo`, conceito 05, e um modelo): abertura em TELA CHEIA com os vídeos de fundo, a marca grande no meio e a assinatura "PLANEJE / OPERE / RELATÓRIOS" (caixa-alta espaçada é da marca; vale também nos rótulos acima dos títulos); o resto em off-white, verde na identidade e amarelo só em detalhes. Seções: tudo em um só lugar (celular), DIRETO NO MONITOR (mensagem central pedida por ele: o agrônomo planeja e escala, o operador recebe no monitor, sem treinamento), relatórios, escala/IA, para quem, John Deere, perguntas, contato. Sem depoimento inventado. ATENÇÃO: o envio do PLANO ao monitor ainda não existe (Work Plans restrito); a seção John Deere diz "Em teste". Isto substitui o posicionamento e a ordem de seções descritos no topo deste arquivo.
  (`/linha-ab`; ao concluir vai para `/planejar`, ou volta ao plano se veio dele com `origem=plano`)
  -> plano (`/planejar`) -> escala do plano (`/escala-do-plano?planoId=`, `EscalaDoPlanoScreen` em
  `features/planos`: operador e turno de cada máquina do plano no dia em que ele começa, prévia da
  mensagem, envio pelo WhatsApp) -> ao vivo (`/ao-vivo?talhaoId=`, `features/aovivo`: mapa do talhão
  com passadas e máquinas, % feito, hectares, velocidade, previsão de término pelo ritmo do dia e
  eventos; atualiza a cada 30 s com `useTalhoes({ aoVivo: true })`).
  A escala aceita qualquer dia: todas as rotas de `/v1/escala` levam `?dia=AAAA-MM-DD` (sem ele,
  hoje); `POST /v1/escala/envio` aceita `{ maquinaIds }` para marcar só as máquinas de um plano.
  `GET /v1/planos/:id`. Diferenças do protótipo, de propósito: mensagem de texto em vez de áudio,
  sem cópia para o encarregado, "plano salvo" em vez de "enviado às máquinas", e os eventos do ao
  vivo só mostram o que sabemos (plano salvo, parada, estado atual), sem "recebido no monitor".
- `MapaDoTalhao` (`features/talhoes`): mapa parado de um talhão, usado na escala e no plano.
  `Opcoes` (`shared/components`): fileira de opções de toque, escolha única ou múltipla.
- Assistente de IA (`features/assistente`, aba IA; `POST /v1/assistente/mensagens`): chat por texto
  e por voz. O servidor monta um retrato da fazenda com os números já calculados (painel, máquinas,
  talhões, relatórios do dia e da semana; sem contornos, coordenadas nem número de série) e manda
  ao modelo junto com a conversa (`assistente/instrucoes.ts`). O modelo só escreve; não calcula
  nem executa ações. Fornecedor atrás do token `MODELO_IA` (`IaAnthropic`, SDK oficial); chave em
  `ANTHROPIC_API_KEY` no `.env` do servidor, nunca no app; sem chave, responde 503
  `IA_NAO_CONFIGURADA`. Limite de 15 perguntas/min por IP. Histórico no banco (tabelas `conversas`
  e `mensagens`), sempre filtrado por organização E usuário: a conversa é de quem perguntou. O
  app manda só a pergunta nova e o `conversaId`; o servidor lê o histórico do banco (últimas 20
  mensagens vão ao modelo) e grava pergunta e resposta juntas, só quando a IA responde.
  `GET/DELETE /v1/assistente/conversas[/:id]` lista, abre e apaga.
  Paginação: `GET conversas?pular=N` devolve 20 por vez (`proximo` nulo no fim); `GET conversas/:id`
  devolve só as 30 mensagens mais recentes e `primeiraOrdem`; `?antes=<primeiraOrdem>` busca o trecho
  anterior. No app, o chat é uma `FlatList` invertida (só desenha o que está na tela e busca as
  anteriores ao subir) e o histórico usa `useInfiniteQuery`. O servidor nunca lê a conversa inteira.
  Voz: `expo-speech-recognition` transforma fala em texto no próprio aparelho (pt-BR) e preenche o
  campo para a pessoa conferir antes de enviar; o áudio não passa pelo nosso servidor. O módulo é
  carregado sob demanda (`useDitado`), então um app compilado sem ele continua abrindo.
- Animações (`shared/components/animacoes.tsx`, com `react-native-reanimated`): `Surgir` (entrada,
  com `ordem` para sequência), `BarraAnimada`, `PontosPensando`, `AnelPulsante`. Rodam fora da
  thread do JavaScript e respeitam "Reduzir movimento" do aparelho. Use esses componentes em vez
  de animar na mão; nada de animação em cima do mapa.
- Canal ao vivo (`apps/api/src/ao-vivo`, WebSocket em `/v1/ao-vivo`, pacote `ws`; contrato em `packages/shared/src/aovivo.ts`):
  o app abre UM socket enquanto há login (`shared/lib/canalAoVivo.ts`: reconexão com espera crescente, renova o token se o
  servidor recusa, fecha em segundo plano). O token vai no PRIMEIRO quadro (`auth`), nunca na URL; sem ele em 5 s o servidor
  fecha (4401). O servidor, a cada 5 s e só para fazendas com gente conectada, lê `MaquinasService.listar` e empurra
  `maquinas` se mudou; o app joga no cache do React Query (`useMaquinasAoVivo`). Com o canal aberto a consulta normal cai
  para 60 s (`intervaloDeAtualizacao`); sem ele, 15 s. Chat em streaming pelo mesmo canal: quadro `chat` -> `chat.trecho`
  (aos poucos, sem as sugestões: `CortaSugestoes`) -> `chat.fim`/`chat.erro`; uma pergunta por vez por conexão e 15/min por
  pessoa; sem canal o app usa o `POST /assistente/mensagens` de sempre. Atrás do balanceador, o idle timeout precisa ser > 25 s
  (a batida de ping é de 25 s) e o balanceador precisa aceitar WebSocket (ALB aceita).
- Desempenho (auditoria de 11/11): relatório e lista de máquinas NÃO esperam a Deere. Atividade vem do banco (uma consulta por
  fazenda, 120 dias, 15 s em memória, `AtividadeDeereRepository`); a estimativa por operações espera no máximo 400 ms e termina
  em segundo plano; operações por talhão servem a última lista boa enquanto atualizam (60 s). `ClienteDeere` tem fila de 6
  chamadas simultâneas, prazo de 20 s e junta leituras idênticas. `RelatoriosService.montar` junta pedidos iguais por 10 s.
  Respostas em gzip. Caches do `DeereProvedor` entregam a ÚLTIMA resposta boa enquanto atualizam por trás (`guardado`, rastro,
  operações): só a primeira consulta de todas espera a Deere, e `aquecer(orgId)` a faz ao subir o servidor e a cada rodada
  (`esquecer(orgId)` limpa ao trocar de organização). No app, Início e mapa não esperam tudo: cada bloco aparece quando o dado
  dele chega (o mapa abre com talhões OU máquinas, o que vier primeiro).
- Fazenda importada de arquivo com a Deere ligada: `DeereProvedor.importarFazenda` guarda os talhões e as linhas SÓ no Talhio (memória + tabela `fazendas_importadas`, devolvidos ao subir) e os soma aos da Deere em `listarTalhoes`/`listarLinhas`; nada é gravado na conta. Motivo (11/11): nas organizações da Granja Mangueira a API só devolve contorno de talhões de teste; os reais vêm sem desenho. Gravar na Deere é `enviarFazendaParaDeere`, que nada chama sozinho.
- Trajeto e uso do dia (11/11): `GET /v1/maquinas/rastros` devolve, por máquina que deu sinal hoje, o caminho em trechos e as paradas (2 min ou mais); no mapa, `CamadaRastros` (a ponta da linha segue a posição ao vivo). O `DeereProvedor` guarda o caminho do dia em memória (`rastroDeHoje`, só busca o pedaço novo a cada 20 s, e cada posição nova entra na hora) e dele saem: `usoDeHoje` (horas trabalhando/ocioso/transporte pela velocidade, litros pela ISO 15143-3 se liberada), paradas, tempo por talhão (`Maquina.usoHoje.porTalhao`, conta em `tempoPorTalhao` do `MaquinasService`) e hectares estimados (`areaDoCaminho`: metros dentro do talhão x largura da passada tirada das linhas do talhão, ou 12 m; teto na área do talhão). Carga do motor, rotação e AutoTrac NÃO existem em API pública da Deere.
- Busca do passado (11/11): tabela `uso_diario` (um fechamento por máquina e dia: horas por estado, paradas, tempo por talhão, hectares). `DeereProvedor.recuperarPassado` roda no fim de cada rodada da sincronização, lê o caminho dos dias ainda não fechados (45 dias, do mais recente ao mais antigo, 8 leituras por rodada, dia em 4 janelas de 6 h) e grava; dia sem motor ligado fecha zerado sem consultar. `atividadeNoDia` de dia passado usa esse fechamento quando a Deere não informa área. Importar talhões apaga os fechamentos para refazer. Horas de motor ligado de qualquer dia vêm de `ligadoPorDia` (uma leitura de 62 dias por máquina).
- Log (11/11): `[Deere]` uma linha por chamada à John Deere, `[AoVivo]` o que vai ao app, `[Pedido]` cada pedido; `LOG_DEERE=0`/`LOG_PEDIDOS=0` desligam. Lições do primeiro log real: `deviceStateReports` e `engineHours` sem filtro devolvem o histórico inteiro de 10 em 10 (usar `startDate`/`lastKnown` e uma página só); a lista de equipamentos traz plataformas de colheitadeira (filtrar `categories=Machine`); talhão de teste com 0 ha derrubava a lista inteira no app (agora cada item é validado sozinho).
- Largura do implemento e hectares por operação (11/11): `POST /v1/maquinas/:id/largura` (`@SoAdmin`, `{ larguraM: 0,5 a 60 | null }`) grava em `larguras_de_implemento`; `Maquina.larguraImplementoM`. Com largura informada, os hectares da máquina usam ela dentro e fora do talhão (`areasDoCaminho(..., larguraDaMaquina)`); sem ela, a largura das linhas do talhão. Mudar a largura chama `provedor.larguraMudou` (apaga os fechamentos de `uso_diario` para refazer). No app: `LarguraDoImplemento` na tela da máquina. `Relatorio.porOperacao`: a área de cada máquina em cada dia vai para a operação do plano mais recente já começado que inclui a máquina (`PlanosRepository.operacoes`); operação nula = máquina sem plano; o resumo ganha a frase "Pelos planos: ...". É o que temos de "hectares plantados" enquanto a Deere não informa a operação. Tanques conhecidos em `TANQUE_L` (8270R, 6150J, S550, S760, 620G).
- Litros pela queda do tanque (corrigido em 12/11, depois de o granjeiro ver 85 e 129 L/h num 8270R que gasta 24 no monitor): `litrosPelaQuedaDoTanque` NÃO soma cada descida do nível (a boia balança no campo e isso virava consumo, uns 4x a mais). Agora: mediana do nível a cada 5 min (alisada com as janelas coladas), corte só em subida de 10% ou mais (abastecimento) e, em cada trecho, nível do começo menos o do fim; resultado acima de 90 L/h entre a primeira e a última leitura vira nulo ("—"), nunca número. A migração 0014 apaga os fechamentos de `uso_diario` que tinham litros, para a busca do passado refazer com a conta nova. MAS essa estimativa NÃO entra mais no relatório (decisão do Alisson em 12/11: "se o monitor mostra 24 L/h é isso, não perto disso; não podemos errar"): fica desligada, só volta com `COMBUSTIVEL_PELO_TANQUE=1`.
- Trava de plausibilidade (12/11, o relatório mostrou 226 e 105 L/h): em `RelatoriosService`, `leituraPossivel` zera o combustível de uma máquina e dia quando litros/horas passa de 90 L/h (`LIMITE_L_POR_HORA`) ou quando há litros sem hora de motor; vira "—" em tudo (totais, L/h, L/ha, gráficos, PDF, texto). Vale para qualquer fonte de combustível.
- Diagnóstico no log (12/11): o 401/403 da Deere guarda o texto que ela mandou (`DeereErro.detalhe`, só log; a documentação diz que o 403 traz a licença e os escopos que faltam) e aparece na linha `combustível acumulado (ISO 15143-3)`; cada export baixado registra `export da operação <id>: ...` (`resumoDoExport`: colunas, unidades do .json e, para combustível/motor/carga, mín, máx, soma e se só cresce), porque a coluna `FUEL` do export nunca foi conferida com um arquivo real. Estado do pedido ao portal em 12/11: conexões das organizações 599909 e 459752 OK (permissão 2001 Equipment Access Level 1); falta confirmar que o aplicativo tem a API ISO 15143-3 liberada (o `partneraemp.deere.com` respondeu 403, `partnerapi.deere.com/aemp` 404, `aemp.deere.com` sem resposta).
- Estimativa pelo tanque com rótulo (12/11, o Alisson pediu para usar o nível do tanque enquanto a Deere não libera o ISO): com `COMBUSTIVEL_PELO_TANQUE=1`, litro que vem da queda do tanque sai MARCADO (`AtividadeDiariaExterna.combustivelEstimado`, `Relatorio.combustivelEstimado`, `porMaquina[].litrosEstimados`); PDF mostra "(estimado)" nos indicadores, `*` na tabela e nota de rodapé; texto do grupo diz "estimado pelo tanque: cerca de"; cartão do app "(estimado)"; a IA é instruída a dizer que é estimado. Número do motor (export ou ISO) sempre vence e não leva marca. Dia passado fechado com a estimativa desligada continua sem litros.
- Combustível do relatório = só o que o MOTOR informa (12/11): (1) litros do export ponto a ponto (`atividade_deere`, coluna FUEL do monitor); (2) sem export, combustível ACUMULADO da ISO 15143-3 (`/Fleet`, o número do monitor): `DeereProvedor.frota` relê a cada 30 min (também em `aquecer`, sem ninguém no app) e guarda a última leitura do dia por número de série em `combustivel_acumulado` (`CombustivelAcumuladoRepository`, `ArmazemDeCombustivel`); litros do dia = última leitura do dia menos a última do dia ANTERIOR (`litrosDoDia`), para hoje e para dias passados. Sem as duas leituras (primeiro dia depois do deploy, servidor fora do ar, Deere sem liberar o acumulado: log "combustível acumulado (ISO 15143-3): não veio"), o combustível fica nulo e o relatório mostra "—". Nunca completar com estimativa. Limite conhecido: a Deere guarda a resposta da frota por até 1 h, então trabalho perto da meia-noite pode cair no dia seguinte. A documentação da Deere (conferida em 12/11) lista "Cumulative Fuel Used" no `/Fleet` (escopo `eq1`; só máquinas com telemetria "active"; nem toda máquina informa), mas só publica o endereço do sandbox (`sandboxaemp.deere.com`): sem `DEERE_AEMP_URL`, `frota` testa `partnerapi.deere.com/aemp`, `aemp.deere.com` e `partneraemp.deere.com` e o log diz qual respondeu, quantas máquinas vieram e quantas têm combustível; se a resposta traz o link `connections`, o log mostra o endereço para o dono da fazenda liberar a organização ao aplicativo (sem isso a Deere dá 403/lista vazia).
- Segurança das rotas abertas (revisão de 11/11): (1) `POST /deere/webhook` é aberta, então o aviso tem teto: uma rodada a cada 30 s e uma limpeza do mapa a cada 5 min (`SincronizacaoDeereService.avisado`), senão um estranho esvaziaria o que está guardado de todas as fazendas. (2) Conexão com a John Deere em 3 passos: `iniciar` (admin) -> `GET /deere/callback` (aberta, NÃO conclui: só repassa `codigo` e `estado` ao app em `talhio://deere`) -> `POST /deere/conexao/concluir` (admin; só conclui se o `state` foi gerado pela MESMA fazenda da sessão, senão 403 `DEERE_PEDIDO_DE_OUTRA_FAZENDA`). Nunca voltar a trocar o código na rota aberta: um link de conexão de uma fazenda ligaria a conta Deere de outra pessoa a ela. (3) Trava de login por e-mail + endereço (5 erros) e por e-mail no total (50), 15 min (`BloqueioService`); depende de `ATRAS_DE_PROXY=1` atrás do balanceador para enxergar o endereço real. Bloqueios, limites e a fazenda importada ficam na memória de UMA cópia da API: com mais de uma cópia, levar para o banco.
- WhatsApp da fazenda (12/11, pedido do Alisson, mesmo modelo do fechou-backend; sem API oficial da Meta): `apps/api/src/whatsapp`. `GET /v1/whatsapp` (estado: indisponivel, desconectado, aguardando-codigo, reconectando, conectado), `POST /v1/whatsapp/codigo {telefone}` (@SoAdmin, 5/min) devolve o código de 8 caracteres que a pessoa digita no WhatsApp (Aparelhos conectados > Conectar com número de telefone), `POST /v1/whatsapp/teste` (manda mensagem ao próprio número conectado), `DELETE /v1/whatsapp` (sai do aparelho e apaga tudo). Só `baileys-whatsapp.ts` conhece o Baileys (rc14, o mesmo da Fechai); o resto usa `PROVEDOR_WHATSAPP`/`WhatsappService.enviarTexto(orgId, telefone, texto)`. Uma conexão por fazenda NESTE processo (por isso uma cópia da API só); credenciais e chaves de sessão no REDIS, cifradas (`armazem-whatsapp.ts`: `wa:creds:<org>` e hash `wa:keys:<org>:<tipo>`, HMGET/HSET em lote, SCAN para apagar; AES-256-GCM com `WHATSAPP_CRIPTO_CHAVE`, `shared/cripto.ts`); no Postgres fica só `conexoes_whatsapp` (uma linha pequena por fazenda: pareado, número, quando conectou), porque as chaves mudam o tempo todo e crescem (decisão do Alisson: banco não pode inchar); religa sozinha ao subir e depois de queda (espera crescente); `connectionReplaced` NÃO apaga credenciais (deploy com duas cópias não pode desconectar a fazenda); `loggedOut` apaga. Mensagens saem em fila com pausa de 1,5–3,5 s (rajada derruba o número). Ligar em produção: `WHATSAPP_PROVEDOR=baileys`, `WHATSAPP_CRIPTO_CHAVE` e `REDIS_URL` no `talhio/api-env` (sem `REDIS_URL` em dev as credenciais ficam na memória e somem ao reiniciar); sem isso, dev usa provedor falso e produção responde `indisponivel`. Risco assumido: Baileys não é oficial e o WhatsApp pode banir o número; usar um número dedicado da fazenda. Grupo das notificações (12/11, pedido do Alisson: a pessoa escolhe o grupo): `GET /v1/whatsapp/grupos` (grupos do número conectado), `POST /v1/whatsapp/grupo {grupoId}` (só aceita grupo que está na lista do WhatsApp conectado; guarda id e nome em `conexoes_whatsapp.grupo_id/grupo_nome`), `DELETE /v1/whatsapp/grupo`; `EstadoWhatsapp.grupo`; o teste vai ao grupo (sem grupo, ao próprio número). Outros módulos mandam com `WhatsappService.notificarGrupo(orgId, texto)` (erros `WHATSAPP_NAO_CONECTADO`, `WHATSAPP_SEM_GRUPO`, `WHATSAPP_ENVIO_FALHOU`). App: `features/whatsapp` (`PassoWhatsapp` na Config: número > código para digitar > escolher grupo > conectado com teste/trocar/desconectar; `AlertaWhatsapp` faixa verde em cima do mapa no Início, só para administrador, enquanto falta conectar, digitar o código ou escolher o grupo). Botões que disparam no grupo (12/11): `POST /v1/relatorios/:periodo/envio?data=` (@SoAdmin; `RelatoriosEnvioService` manda o PDF com o resumo de legenda, texto em `relatorios/texto-whatsapp.ts`) e `POST /v1/whatsapp/mensagem {texto}` (@SoAdmin, até 4000 caracteres; a escala do dia e a escala do plano mandam o mesmo texto que a tela mostra); os dois devolvem `{ grupoNome }`. No app, `useEnviarAoGrupo` (`features/whatsapp`) serve aos quatro botões (relatório do Início, tela Relatórios, Escala, escala do plano): com WhatsApp conectado + grupo + administrador dispara no grupo; senão abre o WhatsApp do aparelho com o texto, como antes; a escala só é marcada como enviada se a mensagem saiu. Falta: os automáticos (máquina parada, talhão concluído, combustível baixo, resumo em horário fixo) com chave na Config, e telefone de cada operador.
- Escopo: só John Deere por enquanto. Work Plans é API restrita (ver `docs/JOHN-DEERE-API.md`);
  seguimos sem o envio do plano até a John Deere liberar.
- A tela Início usa o mapa real (`MapaResumo` de `features/mapa`), parado e sem rótulos.
- Rotas: abas em `src/app/(abas)`; telas em tela cheia (ex.: `mapa`) ficam em `src/app` e empilham
  por cima das abas.
- Mapa: talhões e máquinas são fontes GeoJSON com camadas (`CamadaTalhoes` e `CamadaMaquinas` do motor de mapa). Para atualizar
  posições, troque o dado da fonte; não crie um componente por máquina.
- Provisório: "em qual talhão" calculado em
  TypeScript (`shared/geo.ts`) em vez de PostGIS; fazenda fictícia, com uma imagem de
  demonstração sobreposta ao satélite real (`fazendaDemo`, duplicado no app e em `packages/deere`);
  tiles de satélite da Esri
  só para desenvolvimento (ver `mapa-motor/estilo.ts`); aba Escala pronta (abaixo).
- Falta: linha curva e de pivô, editar e apagar talhão e linha, checar contorno que cruza a si mesmo ou
  sobrepõe outro talhão, banco (Postgres + PostGIS), login, OAuth e
  `DeereProvedor` real, planejamento e envio, escala, ao vivo, relatórios, assistente de IA,
  regra de ESLint para bloquear import de arquivos internos de outra feature.
- Editar e apagar talhão (17/11, pedido do Alisson: "deletar talhões de teste" e "editar para reenviar à John Deere"): só o talhão DESENHADO NO APP (tabela `talhoes`; a lista marca com `Talhao.doApp` e `naDeere`). O que vem da John Deere ou de arquivo responde 409 `TALHAO_DE_FORA`: é alterado na origem. `PUT /v1/talhoes/:id` (`EditarTalhaoSchema`: nome, cultura, contorno, `enviarParaDeere`) mantém o id (linhas, planos e escala continuam valendo) e recalcula a área; com `enviarParaDeere`, talhão que já tem cópia lá chama `provedor.atualizarTalhao` (PUT do nome se mudou + contorno novo como ativo) e o que não tem chama `enviarTalhao`; a Deere recusar NÃO desfaz a edição (`envioDeere: 'recusado'`). `DELETE /v1/talhoes/:id?naDeere=1` apaga o talhão e as linhas AB dele (numa transação, em `TalhoesRepository.apagar`) e devolve `{ naDeere: arquivado | recusado | mantido | nao-tinha }`: na John Deere o Talhio só ARQUIVA (`provedor.arquivarTalhao`, PUT com `archived: true`; o pedido de acesso não inclui Delete e arquivar tem volta), só se pedido e só talhão que ele mesmo criou lá. Sem arquivar, a cópia volta a aparecer no mapa como talhão da Deere. No app: mapa > tocar no talhão > "Editar ou apagar este talhão" abre `/novo-talhao?id=` (`NovoTalhaoScreen` em modo edição: começa pelo contorno atual, pergunta antes de escrever na John Deere, `useMudarTalhao`). `atualizarTalhao` e `arquivarTalhao` NÃO foram conferidos contra a Deere real.
- Falhas da máquina em português (17/11, pedido do Alisson: "os push do trator estão vindo em inglês da John Deere"): a descrição do código de diagnóstico vem da Deere em inglês (`definition.description`). `TradutorDeFalhas` (`notificacoes/tradutor-de-falhas.service.ts`) traduz com o modelo de IA do servidor e guarda cada texto UMA vez na tabela `traducoes` (migração 0028; dicionário global, sem `org_id` de propósito: é texto genérico do código). A tradução nunca segura o aviso: sem IA, com erro (pausa de 10 min) ou com tradução suspeita (vazia, comprida demais ou com algum NÚMERO diferente do original), sai o texto original. `notificacoes.texto_original` guarda o inglês quando `texto` já é a tradução; `MotorDeAlertasService.traduzirAntigas` traduz, 10 por rodada e até 30 dias atrás, as falhas que já estavam na aba em inglês (sem novo push). O modelo de IA saiu do `AssistenteModule` para o `IaModule` (`assistente/ia.module.ts`), usado pelos dois. Os outros avisos (parada, sem sinal, combustível) já eram escritos pelo Talhio em português. NÃO rodado contra o modelo real.
- Diesel em marcha lenta, custo e rendimento no relatório (19/11, pedido do Alisson: usar os dados para ajudar o produtor, não só responder; os números ficam no RELATÓRIO, a IA só comenta): `Relatorio.indicadores` ganhou `marchaLenta` (`litrosOciosos`, `horasOciosas`, `parteDoConsumoPct`, `litrosOciososAnterior`), `rendimento` (ha por hora de máquina, `{ valor, anterior }`) e `custo` (`diesel`, `porHectare`, `marchaLenta`, em reais), mais `precoDoDiesel`; cada item de `porMaquina` ganhou `litrosOciosos`, `horasOciosas`, `parteOciosaPct`, `rendimento` e `custoPorHectare`; `porOperacao` ganhou `litros`, `consumoLPorHa` e `custoPorHectare` (nulos se algum dia de máquina da operação ficou sem leitura). A marcha lenta vem de `combustivel_importado` (colunas por estado da Machine Measurements), somada por `ConsumoDeereRepository.marchaLenta(orgId, de, ate)`; a fatia é sobre o diesel DETALHADO POR ESTADO nos mesmos dias, não sobre o total do relatório, e os textos dizem isso. Preço do diesel: tabela `ajustes_da_fazenda` (migração 0029), `GET /v1/ajustes` e `PUT /v1/ajustes { precoDoDiesel }` (`@SoAdmin`, 1 a 30 reais), módulo `ajustes`; no app, `features/ajustes` (`PrecoDoDiesel`, na Config, seção Relatórios). Sem preço ou sem leitura tudo fica NULO, nunca zero. `RelatoriosService` recebe `ConsumoDeereRepository` e `AjustesRepository` como `@Optional()` (testes antigos montam sem eles). Saídas: `CartaoDiesel` na tela Relatórios, seção e linha de custo no PDF, linhas no texto do WhatsApp e frase no resumo só quando a marcha lenta passa de 15% e 20 L. Nomes de campo: `custoPorHectare` e não `custoPorHa`, porque a conferência da IA lê `...Ha` como hectares. De fora, de propósito: custo por TALHÃO (o diesel é por máquina e dia; dividir seria estimativa) e rendimento "esperado" (exigiria supor velocidade).
- Relatório por operador (19/11, lote 2 do mesmo pedido; só o Talhio tem a escala): `Relatorio.porOperador` soma, para quem estava ESCALADO na máquina, os dias de máquina com trabalho (dias, máquinas, área, horas, litros, L/ha, L/h, parado, rendimento, marcha lenta). Só entra o dia em que a máquina teve UM operador (dia todo, ou turnos com a mesma pessoa; nome com maiúsculas diferentes é a mesma pessoa): o dado da máquina é do dia inteiro e dividir entre duas pessoas seria estimativa. `foraDosOperadores` conta os dias que ficaram de fora (`diasSemEscala`, `diasDivididos`). Fontes: `EscalaRepository.noPeriodo` e `ConsumoDeereRepository.marchaLentaPorDia`; `EscalaRepository` entra no `RelatoriosService` como `@Optional()`. Saídas: `CartaoOperadores` na tela Relatórios e tabela "Por operador" no PDF, as duas com o aviso de que máquinas e serviços diferentes mudam o resultado; NÃO entra no resumo escrito nem no texto do WhatsApp (é para conversar, não para dar nota em público). FALTA comparar TURNOS: o fechamento do dia (`uso_diario`) não separa por turno; precisa guardar horas e área por turno ao fechar o dia. No PDF, "Combustível por dia" agora confere se cabe na página antes de desenhar.
- Manutenção por horímetro, falhas que se repetem e turnos (19/11, do pedido "vou querer tudo isso"): tabela `manutencoes` (migração 0030; intervalo em horas e horímetro da última, por máquina), `POST /v1/maquinas/:id/manutencao` (`@SoAdmin`, `ManutencaoDaMaquinaSchema`; `intervaloH: null` desliga) e `Maquina.manutencao { intervaloH, feitaComH, proximaComH, faltamH }` (nulo sem intervalo ou sem horímetro). O motor de alertas avisa UMA vez quando faltam 25 h ou menos (`avisarManutencao`); o aviso reusa o tipo `falha-maquina` com chave `manutencao:<id>` porque app antigo valida o `tipo` com enum fechado: NUNCA criar tipo novo de notificação. `GET /v1/notificacoes/falhas/:maquinaId` agrupa as falhas dos últimos 30 dias pelo texto original (quantas vezes, primeira e última). No app, `ManutencaoDaMaquina` e `FalhasDaMaquina` na tela da máquina. Turnos: `usoPorTurno` (`packages/deere`) separa o caminho do dia em manhã/tarde/noite e grava em `uso_diario.por_turno` (migração 0031); `Relatorio.porTurno` soma os dias que têm isso (os fechados antes disso são relidos pela busca do passado, ver o tópico seguinte), com `rendimento` por hora trabalhando e `parteOciosaPct`; `CartaoTurnos` no app e tabela "Por turno" no PDF. A soma dos turnos pode ser menor que o total do relatório.
- Geometria, planos e destaques (19/11, o resto do "vou querer tudo isso"). (1) `melhorDirecao(contorno, larguraM)` (`packages/shared/linhas.ts`): direção reta com menos passadas, de grau em grau com `gerarPassadas`; no editor de linha AB vira um botão e uma dica "N a menos" (só o contorno, não vê declive). (2) `ordemComMenosDeslocamento` (mesmo arquivo): ordem de visita em LINHA RETA saindo do primeiro ponto (exata até 9, aproximada acima); com 3+ talhões no plano o `PlanejarScreen` mostra e `talhaoIds` é salvo nessa ordem (o principal continua primeiro). (3) Cobertura: `coberturaDoCaminho` (`packages/deere/cobertura.ts`) rasteriza o caminho em ritmo de serviço x largura numa grade de 3 m por talhão (trecho só entre pontos com até 30 s; repasse = mesma célula coberta de novo depois de 60 s); SEM largura (da máquina ou das linhas do talhão) o talhão fica de fora, nunca usa os 12 m padrão. Guardada por máquina, dia e talhão na tabela `cobertura_diaria` (migração 0032, bitmap em base64; fora de `uso_diario` porque é grande), gravada junto com o fechamento do dia; hoje sai do caminho em memória (`DeereProvedor.coberturaNoPeriodo`). `somarCoberturas` faz a UNIÃO dos dias. `Relatorio.coberturaDosTalhoes` (cobertaHa/Pct, semPassadaHa, repassadaHa/Pct). O Talhio não sabe se o implemento estava baixado: os textos dizem "sem passada" e "repassado", nunca "faltou plantar". (4) Dias fechados antes de existirem turnos e cobertura (`ArmazemDeUso.incompletos`: têm pontos e `por_turno` nulo) são relidos pela busca do passado, dentro dos 45 dias; se a Deere devolve menos de 90% dos pontos de antes, o fechamento antigo fica e só é marcado com `porTurno: []` para não ser relido. (5) `Relatorio.andamentoDosPlanos`: planos começados nos últimos 90 dias (`PlanosRepository.comecadosEntre`), com planejadaHa (área dos talhões), feitaHa (cobertura das máquinas DO plano nos talhões dele desde o início; passada vai para o plano mais novo que inclui máquina e talhão; nulo = sem cobertura, não zero), ritmoDiarioHa (média por dia trabalhado) e previsaoDeTermino (só no período que inclui hoje; supõe trabalho todo dia). (6) `Relatorio.destaques`: até 3 frases de `relatorios/destaques.ts`, regra e texto FIXOS no servidor (marcha lenta, repasse, turno, rendimento e L/ha contra o período anterior, plano), sem chamada ao modelo; a marcha lenta que vira destaque sai do resumo. No app: `Destaques`, `CartaoPlanos`, `CartaoCobertura`; no PDF "Para olhar primeiro", "Planejado e realizado", "Cobertura dos talhões"; no texto do grupo "Para olhar". Comparação de operadores continua fora dos destaques e do grupo. Custo por talhão e rendimento "esperado" ficaram de fora (seriam estimativa). NADA conferido com dados reais.
- Onboarding em 5 passos (19/11, pedido do Alisson: "no onboarding temos que colocar todos os dados necessários para ter um bom relatório"): entrou o passo 4, preço do diesel (`PrecoDoDiesel` + `useAjustes`, de `features/ajustes`), antes da largura dos implementos, que virou o 5 e continua por último porque a lista de máquinas é comprida. Dado novo que o relatório precisar para sair completo entra como passo aqui, com o `SePular` dizendo o que se perde.
- Preço do diesel refaz o relatório na hora (19/11, o Alisson: "ao alterar o valor do diesel tem que invalidar a query do relatório" e "o botão de enviar no WhatsApp só ativa depois que tiver o dado"): o app já invalidava `['relatorios']`; quem segurava o preço antigo era o servidor (`RelatoriosService.montar` guarda pedidos iguais por 10 s). Agora `AjustesRepository.versao(orgId)` (contador em memória, sobe a cada `gravar`) entra na chave dessa guarda. No app, `useRelatorio` expõe `buscando` (`isFetching`): enquanto há pedido no ar, "Enviar ao grupo" e "Baixar PDF" ficam desligados com "Atualizando o relatório…" (tela Relatórios e relatório do Início), para ninguém mandar número que está para mudar. O contador é de UMA cópia da API.
- Largura das passadas da linha AB (19/11, o Alisson: "então nossas linhas AB estão erradas, não tem como definir o espaçamento"): a linha enviada ao trator é só A e B; quem espaça no campo é o monitor, com o implemento dele. Errada era a PRÉVIA do app, que usava 12 m fixos (`LARGURA_IMPLEMENTO_M`, que não existe mais). Agora o número vem de UM lugar só, a largura do implemento informada na máquina: `useLarguraDasPassadas` (`features/linhas`) junta as larguras iguais, começa pela de quem está trabalhando e deixa "Trocar" entre elas; `useDesenhoLinha(talhao, larguraM)` e `melhorDirecao` usam essa largura; sem nenhuma informada valem 12 m e a tela avisa que é padrão. `useLinhasDoTalhao(talhao, larguraM?)`: a tela da máquina passa a largura dela; mapa, ao vivo e plano (que não são de uma máquina só) seguem com 12 m. A linha salva NÃO guarda largura. `features/linhas` importa `useMaquinas` e `features/maquinas` importa `useLinhasDoTalhao`: ciclo só entre índices, usado dentro de funções.
- Tirar o operador da escala de verdade (19/11, o Alisson: "eu quero poder remover o operador da escala"): antes, tirar apagava a linha e a SUGESTÃO (a última escala da máquina) trazia a pessoa de volta na hora, e a sugestão em si nem tinha botão de tirar. Agora a tabela `escalas_sem_operador` (migração 0033; org + dia + máquina) anota que a máquina ficou sem operador DE PROPÓSITO: `EscalaRepository.tirar` grava quando não sobra turno da máquina no dia, `definir` apaga. Em `EscalaService.deHoje`: máquina anotada no dia vem com `operador: null`, sem sugestão (e "Confirmar escala sugerida" não a preenche); nos dias seguintes o costume não é repetido se o operador foi tirado DEPOIS da última escala gravada (vale só o operador que a própria máquina informa). Escalar alguém de novo desfaz tudo. No app, o botão do `EditorDaEscala` aparece também na sugestão ("Deixar esta máquina sem operador").
- Envio do plano à John Deere, Work Plans (21/11; a John Deere liberou a API em 21/11, depois do ticket 4684063; o aplicativo ainda é SANDBOX). `DeereProvedor.enviarPlano(orgId, plano, erid)`: `POST /organizations/{org}/workPlans` com talhão (`location.fieldUri`), `workType`/`operations` (plantio `dtiSeeding`; pulverização e adubação `dtiApplication`; colheita `dtiHarvest`), `year`, máquinas (`workPlanAssignments[].equipmentMachineUri` com o id do EQUIPAMENTO da Equipment API, não o `principalId`: `equipamentoDe`), linha de guia (só se existir UMA linha com o mesmo nome no talhão de lá), `workOrder` e `instructions` (255 caracteres cada). Produto, variedade e taxa NÃO vão estruturados (a API exige o id deles no cadastro de produtos da fazenda, que não lemos; o acesso aprovado não inclui chemicals/varieties/fertilizers): vão por extenso em `instructions` (`instrucoesDoPlano`). 400/403 com máquina ou linha: tenta de novo só com talhão e operação e devolve `aviso`; 409 (mesmo `erid`) = já enviado. `situacaoDoPlano` lê `workStatus` (PLANNED, IN_PROGRESS, COMPLETED; 404 = apagado lá). Escopos `work1` e `work2` no `DEERE_ESCOPOS` (quem conectou antes precisa RECONECTAR para dar a permissão; a conta precisa de Trabalho nível 2 na organização). API: `POST /v1/planos/:id/envio` (`@SoAdmin`), um plano no Work Planner por talhão, tabela `planos_envios` (migração 0034; o `erid` é gravado ANTES do envio e reusado, por isso repetir não duplica); talhão só do Talhio = `sem-talhao-na-deere`; recusa de um talhão não impede os outros; o motivo técnico da Deere fica só no log (`[Deere] ... motivo da recusa`). `Plano.envioDeere` (por talhão: estado, situacao, aviso); `maquinas[].envio` mantém os três valores antigos (app antigo valida com lista fechada): aguardando-liberacao = não enviado, na-fila = no Work Planner, recebido = em execução ou concluído. `buscar` relê a situação; `listar` usa a guardada. App: `EnvioAoMonitor` (dentro do cartão do plano, em `PlanoSalvo` e na escala do plano) + `useEnviarPlano` (pergunta antes; só admin com a Deere pronta). Apagar plano de lá: só pelo "Apagar este plano", ver o tópico seguinte. NÃO conferido com a John Deere real: formato aceito, id da máquina, e se a ida ao monitor é automática ou precisa de "transferir" no Work Planner. Monitores GS3 2630 não recebem plano.
- Em volta do envio do plano (21/11, o Alisson: "falta isso aqui então"). (1) Criar na John Deere um talhão que só existe no Talhio: `POST /v1/talhoes/:id/deere` (`@SoAdmin`, `TalhoesService.criarNaDeere`), para talhão do app sem cópia e para talhão DE ARQUIVO (KML, pasta do monitor; `TalhaoExterno.deArquivo`, `Talhao.deArquivo`). A cópia do talhão de arquivo fica na tabela `talhoes_de_arquivo_na_deere` (migração 0035); `TalhoesRepository.naDeere` junta as duas fontes. `enviarTalhao` reaproveita talhão de lá com o mesmo nome e, se ele está SEM contorno (os talhões reais da Granja Mangueira estão assim), grava o contorno do Talhio nele. Quando o de lá ganha contorno, o provedor passa a entregar só ele (mesmo nome): `TalhoesService.listar` o devolve com o id do Talhio, que linhas, planos e escala conhecem. `idNaDeere` de talhão de arquivo sem cópia é nulo (antes devolvia o próprio id e o envio dava 404). App: `CriarNaDeere` (`features/talhoes`) no painel do talhão no mapa, pergunta antes. (2) Lista de planos: rota `/planos` (`PlanosScreen`, `usePlanos`), aberta por "Novo plano" > "Planos feitos"; tocar abre a escala do plano. (3) Apagar plano: `DELETE /v1/planos/:id?naDeere=1` (`@SoAdmin`); do Work Planner só sai o que o Talhio criou (o `erid` guardado) e ainda está PLANNED (`DeereProvedor.apagarPlano`); em execução ou concluído fica; resposta `{ naDeere: apagado | parcial | mantido | nao-tinha }`. App: "Apagar este plano" na escala do plano (`useApagarPlano`). Plano NÃO é editado: apaga e cria outro (o editar fica para depois de o formato do envio ser conferido com a John Deere real). Teste de token do login deixou de falhar por acaso (trocava os dois últimos caracteres da assinatura, que às vezes não mudavam nada).
- Diesel e rendimento em dois cartões (21/11, o Alisson: "estão muito confusos"): `CartaoDiesel` agora desenha "Custo e rendimento" (três números lado a lado: diesel em reais, por hectare, ha por hora) e, separado, "Diesel com a máquina parada" (UMA frase com litros, reais, horas e a porcentagem; depois "Quem mais gastou assim", até 5 máquinas, só os litros). Saíram o "% dela" por máquina e a expressão "marcha lenta" da tela; a ressalva de que a porcentagem vale só para os dias com consumo separado por estado virou nota de rodapé. Regra para cartão novo de relatório: uma ideia por cartão, número com unidade embaixo, sem dois percentuais de bases diferentes lado a lado.
- Custo em destaque e PDF mais claro (21/11, o Alisson: "o custo tem que aparecer em negrito e o rendimento na descrição" e "vamos melhorar o nosso relatório PDF também"): nas caixas de "Custo e rendimento" o número grande é o custo em reais e a medida (litros, L por hectare) vai embaixo; sem preço do diesel, a caixa mostra só a medida. No PDF: "Custo e rendimento" virou uma fileira de caixas logo depois dos indicadores (custo do diesel, custo por hectare, máquina parada, rendimento), a seção "Diesel em marcha lenta" virou "Diesel com a máquina parada" (uma frase + barras só com litros) e a linha solta de custo saiu. `titulo(texto, precisa = 110)` garante espaço para o que vem junto: título não fica mais sozinho no pé da página. Ao entregar ao Mac, cada reenvio do MESMO arquivo precisa de pasta nova em outputs (reusar o caminho deixou o arquivo antigo, de novo).
- Comparação nas caixas de custo e rendimento, e relatório mais rápido (21/11): cada caixa de "Custo e rendimento", no app e no PDF, tem a linha "+X% vs ontem / 7 dias antes / mês anterior" (`comparacao` e `referenciaDe` em `features/relatorios/textos.ts`; no PDF, `contraAntes`); o custo usa a variação dos LITROS (o preço é um só). O Alisson pediu para tirar achando que pesava no carregamento e voltou atrás ao saber que não custa nada (os números do período anterior já vêm no relatório). O que pesava era o servidor: `RelatoriosService.calcular` lia `atividadeNoDia` de todas as máquinas e dias DUAS vezes (a segunda só para o "dia a dia", que agora soma o que já foi lido), e lia turnos e cobertura um depois do outro (agora a cobertura começa junto). `usoPorTurnoNoDia` de hoje guarda a conta por máquina (`turnosDeHoje`, refaz a cada 30 pontos novos). Cada relatório registra `[Relatorio] semana até 2026-11-21: 1240 ms (máquinas 80, atividade, diesel e escala 700, turnos 60, cobertura e planos 350, dia a dia 0)`: otimizar mais só com essa linha do log de produção em mãos.
- Plano com mais dado (22/11, pedido do Alisson: "dá para enviar mais coisa"): `enviarPlano` manda em `operationInputs` a
  cultura (`CROP`, `/cropTypes/SOYBEANS|CORN_WET`; só soja e milho, tabela `CULTURA_NA_DEERE`, plantio e colheita) e, no
  plantio com taxa, a variedade em "escolher depois" (`VARIETY` + `EMBED_ALL`, `inputUri` nulo) com `fixedRate` em
  `seeds1ha-1`. Recusa em etapas: 400 tenta sem esses dados mantendo máquina e linha; de novo (ou 403) só talhão e
  operação; `PlanoEnviado.comInsumos` e o aviso dizem o que ficou de fora. As instruções continuam levando tudo por
  extenso e ganharam o operador GRAVADO na escala do dia do plano (`operadoresDoPlano`; sugestão não entra). Botão
  "Salvar plano" com ícone `confere` (salvar não envia). NÃO conferido contra a Deere real: nomes das culturas, taxa sem
  variedade, `inputUri` nulo. Pedidos à Deere em 22/11: Operators Read (`GET operators`) e Produtos (varieties,
  chemicals, fertilizers, cropTypes); com eles entram `operatorUri` e variedade/produto/dose de verdade.
- Plano com produto e operador de verdade (22/11, a Deere liberou Products Read/Write e Operators Read): `enviarPlano`
  procura pelo NOME, no cadastro da fazenda (`DeereProvedor.noCadastro`, 2 min guardado, só LÊ), a variedade
  (`varieties` -> `VARIETY` + `USER_DEFINED` + taxa), o produto (pulverização: `chemicals`, depois `tankMixes`, dose em
  `l1ha-1`; adubação: `fertilizers`, depois `dryBlends`, dose em `kg1ha-1`) e o operador de cada máquina (`operators`
  -> `operatorUri`; `PlanoExterno.operadores` = o do dia todo ou do primeiro turno da escala do dia do plano). Só entra
  nome com UM par (igual sem acento/caixa, ou um só que comece por ele; arquivado não conta). Sem par ou lista que não
  abre: vai por extenso e o aviso do envio diz qual. Recusa 400 tira todos esses dados de uma vez (máquina e linha
  ficam). NADA é criado no cadastro da fazenda (a escrita de Produtos está liberada, mas criar exige confirmação no
  app e o formato do POST não foi conferido). NÃO conferido contra a Deere real: forma das listas (`name`, `id`/`erid`,
  `links.self`), nome do operador (`name` ou `firstName`/`lastName`). `/cropTypes` não veio na lista liberada.
- IA envia o relatório ao WhatsApp (23/11, pedido do granjeiro: "envie o relatório de hoje do trator 24", ou perguntar
  do dia e depois "envia isso no WhatsApp"): ferramenta `enviar_relatorio_ao_grupo` (`periodo`, `data?`, `maquinas?`),
  a ÚNICA ação da IA. `AssistenteService.envioDa` chama `RelatoriosEnvioService.enviarAoGrupo` (o mesmo PDF + resumo do
  botão; o texto escrito pela IA nunca vai ao grupo). Travas no servidor: só `papel: 'admin'` (`Dono.papel`, vindo do
  token pelo `@PapelAtual()` e pelo canal ao vivo); a PERGUNTA desta vez tem que pedir o envio (`PEDE_ENVIO`: enviar,
  mandar, compartilhar, encaminhar, disparar); o mesmo relatório sai uma vez por resposta (a segunda rodada da
  conferência não reenvia); dia futuro vale hoje. Erro do WhatsApp (não conectado, sem grupo) volta ao modelo com a
  mensagem das telas + "Nada foi enviado". `RelatoriosModule` exporta `RelatoriosEnvioService`; no `AssistenteService`
  ele é `@Optional()`. NÃO testado com o modelo de verdade (só com IA de teste).
- Campo da IA colado no teclado (23/11, o Alisson no iPhone: "fica um espaço muito grande entre o input e o teclado"):
  o rodapé do `AssistenteScreen` reservava a altura da barra de abas mesmo com o teclado aberto. `useTecladoAberto`
  (`features/assistente/hooks`) tira essa reserva enquanto o teclado está na tela. A dica "Segure o microfone..." deixou
  de aparecer em vermelho (`voz.avisoEhDica`) e some sozinha em 4 s; aviso de erro continua vermelho e fica.
- Talhão vai e sai da John Deere sem perguntar (23/11, decisão do Alisson: "pode confundir o usuário; ele cria o talhão e
  vai para lá do mesmo jeito, e deletar também"): com a Deere conectada, `NovoTalhaoScreen` salva sempre com
  `enviarParaDeere: true` (criar, editar e atualizar; sem os alertas "Criar também na John Deere?") e apagar tem UMA
  confirmação, que já arquiva a cópia que o Talhio criou lá (`naDeere: true`; continua sendo arquivar, nunca apagar, e
  só o que o Talhio criou). Recusa da Deere continua avisando "Salvo só no Talhio"/"Apagado só do Talhio". O botão
  `CriarNaDeere` do mapa ficou para o talhão de arquivo e para o que a Deere recusou, e tocar nele já cria (sem alerta).
  Isto ABRE EXCEÇÃO à regra de confirmar toda escrita na conta do cliente, só para talhões; plano continua com o botão
  "Enviar ao monitor". Importação de arquivo: ver o envio em lote, abaixo.
- Talhões de arquivo para a John Deere em lote (23/11, o Alisson: os talhões da Mangueira NÃO estão na conta dela, só
  no arquivo): `POST /v1/talhoes/deere` (@SoAdmin, 202) começa a criar lá, UM POR VEZ e por trás, todo talhão que só
  existe no Talhio (`TalhoesService.criarOsQueFaltamNaDeere`, reaproveitando `criarNaDeere`; um recusado não para os
  outros; não roda dois por fazenda; o estado fica na memória desta cópia da API) e `GET /v1/talhoes/deere` devolve
  `EnvioDosTalhoes` (`faltam`, `emAndamento`, `criados`, `recusados`). No app, `EnviarTalhoesParaDeere`
  (`features/talhoes`, usado na tela Importar): depois de cada importação o envio começa SOZINHO (`aoImportar` = o
  resultado) e também UMA VEZ a cada abertura do app, pelo Início (`AO_ABRIR_O_APP`: o Alisson achou confuso ter
  talhão "fora da John Deere"); mostra "N de M" consultando a cada 3 s e, no fim, quantos entraram e quantos a Deere recusou, com
  "Tentar de novo"; sem importação nova, é um botão "Enviar N talhões para a John Deere". Risco assumido: nome de
  talhão no arquivo diferente do nome na conta cria talhão repetido lá (o de mesmo nome é reaproveitado e só ganha o
  contorno). NÃO conferido contra a Deere real.
- Apagar talhão de verdade e aviso antes de criar (23/11, o Alisson: "para não ficar criando de testes" e "um modal
  antes de aprovar a criação dizendo que ele será enviado para a conta John Deere"): `DeereProvedor.arquivarTalhao`
  (o nome ficou) agora tenta `DELETE fields/{id}` e só ARQUIVA se a Deere recusar com 4xx (404 = já não existe, conta
  como feito; 401 e 5xx sobem o erro). Continua valendo só para a cópia que o Talhio criou. `TalhaoApagado.naDeere`
  segue devolvendo `arquivado` para os dois casos (app antigo valida com lista fechada). `NovoTalhaoScreen`: ao CRIAR
  com a Deere conectada aparece UM alerta ("também será criado na conta John Deere da fazenda", Cancelar / Criar
  talhão), sem a opção "só no Talhio"; editar segue direto. Isso repõe o aviso antes de escrever na conta do cliente.
  O envio automático dos que ficaram para trás (Início e importação) continua sem alerta. NÃO conferido contra a
  Deere real (se o DELETE de talhão com operação documentada é recusado, e com que código).
- Talhão é APAGADO na John Deere, nunca arquivado (23/11, o Alisson: "a gente não quer arquivar, a gente quer apagar"):
  `DeereProvedor.arquivarTalhao` (o nome ficou) faz só `DELETE fields/{id}`; 404 conta como feito; qualquer outra
  recusa sobe o erro e o app avisa que a cópia continua no Operations Center. Saiu o recuo para arquivar do item
  acima. Conferido com a documentação de Fields (204, `ag3`; ela não cita condição para apagar nem diz o que acontece
  com contorno e operações do talhão). NÃO testado na conta real.
- Apagar qualquer talhão (23/11, o Alisson: "o que já existe também pode ser deletado; se o cara importa e quer
  deletar, ele pode"): `TalhoesService.apagar` deixou de recusar o que não é do app (`apagarDeFora`). Talhão de ARQUIVO:
  sai da fazenda importada (`ImportacoesRepository`, que entrou nos providers do `TalhoesModule`; `@Optional()` no
  service) com as linhas dele, a ligação em `talhoes_de_arquivo_na_deere` é apagada e a cópia que o Talhio criou na
  John Deere é apagada junto. Talhão que veio da JOHN DEERE: `DELETE` na conta da fazenda, só com `?naDeere=1` (sem ele
  continua 409 `TALHAO_DE_FORA`); depois a lista é relida e, se o talhão continua lá (recusa, outra organização da
  conta), responde 502 `TALHAO_NAO_APAGADO` em vez de dizer que apagou. EDITAR o que não é do app continua recusado.
  No app, `ApagarTalhao` (`features/talhoes`) no painel do talhão no mapa, só para administrador, com a confirmação
  dizendo de onde ele sai. É a escrita mais séria do app: apaga da conta do cliente um talhão que ele já tinha, sem
  volta, e a documentação não diz o que acontece com as operações registradas nele. NÃO testado na conta real.
- Arquivar no mapa, apagar só pela tela de arquivados (23/11, decisão do Alisson: "o modal vai para arquivados, e lá em
  arquivados ele consegue deletar"). Tabela `talhoes_arquivados` (migração 0036: id, nome, área, `origem` app | arquivo
  | deere, `deere_id`). `POST /v1/talhoes/:id/arquivar` (@SoAdmin; qualquer origem): anota, e `TalhoesService.listar`
  passa a esconder o talhão (`todos()` é a lista sem esse filtro, para uso interno); o que existe na John Deere (a
  cópia, ou ele mesmo) é arquivado lá (`provedor.arquivarTalhao(org, id, true)`, PUT `archived`); recusa de lá não
  desfaz. `GET /v1/talhoes/arquivados`. `POST /v1/talhoes/:id/restaurar`: desarquiva lá e tira a anotação; talhão de
  origem `deere` só volta se ela desarquivar (502 `TALHAO_NAO_RESTAURADO`). `DELETE /v1/talhoes/:id?naDeere=1` continua
  sendo o apagar de vez e agora também limpa a anotação e apaga talhão da Deere que já está arquivado (ela não o
  devolve mais na lista). No provedor os nomes ficaram certos: `apagarTalhao` = DELETE, `arquivarTalhao(org, id,
  arquivado)` = PUT. Resposta de arquivar e restaurar: `ArquivamentoDoTalhao { naDeere: feito | recusado | nao-tinha }`.
  App: `ArquivarTalhao` no painel do talhão no mapa (todos os tipos) e "Arquivar talhão" na edição; saiu todo botão
  de apagar dessas telas. Tela `/talhoes-arquivados` (`TalhoesArquivadosScreen`, aberta pela Config): Restaurar e
  "Apagar de vez" (só admin). Linhas AB, planos e escalas do talhão arquivado NÃO são mexidos; plano antigo mostra o
  talhão arquivado como ausente (a lista de talhões não o traz). NÃO testado na conta real (PUT de arquivar e
  desarquivar, e DELETE de talhão arquivado).
- Editar talhão na John Deere voltou a funcionar (23/11, log real da organização 599909: `POST .../fields/{id}/boundaries
  -> 400 "Boundary name must be unique within the field."`): `atualizarTalhao` criava a cada edição um contorno novo
  com o nome do talhão, que é o nome do contorno que já estava lá. Agora troca o contorno ATIVO no lugar (`PUT
  fields/{id}/boundaries/{contorno}`, rota liberada, mantendo o nome dele); se a John Deere recusa o PUT (4xx) ou o
  contorno vem sem identificador, cria um novo com nome único (`<talhão> AAAA-MM-DD HH:MM`); talhão sem contorno recebe
  o primeiro. O PUT do talhão (`fields/{id}`) só muda nome, arquivado e fazenda/cliente, conferido na documentação: o
  desenho é sempre pela API de contornos. O PUT do contorno NÃO foi testado na conta real.
- O que já foi feito fica no mapa, e o rastro não some mais (24/11, a Mangueira no primeiro dia de uso: "o trator 24 já
  tinha desenhado as linhas, sumiram ao abrir", "de um dia para o outro se perde todas as linhas", "a gente não deveria
  mostrar no mapa o que já foi plantado?"). (1) O aviso da John Deere de talhão/contorno/linha mudados chamava
  `esquecer`, que apaga TUDO da fazenda, inclusive o caminho de hoje das máquinas (só existe em memória); com o Talhio
  criando e editando talhões lá, isso passou a acontecer a cada talhão. Agora o aviso e o diagnóstico chamam
  `DeereProvedor.mapaMudou(orgId)`: só talhões, campos, larguras, andamento e as contas de hoje (hectares, cobertura,
  turnos) são refeitos; o caminho fica. `esquecer` continua sendo para troca de organização. `importarFazenda` também
  refaz as contas de hoje na hora. (2) Passadas FEITAS pelo caminho real: `GET /v1/talhoes/:id/cobertura`
  (`TalhoesService.cobertura`, `CoberturaDoTalhaoSchema`) devolve a UNIÃO dos mapas de cobertura do talhão nos últimos
  45 dias (`unirCoberturas`, `packages/deere/cobertura.ts`; dias guardados em `cobertura_diaria` + hoje do caminho em
  memória; procura pelo id do talhão e pelo da cópia na John Deere; 30 s guardado). No app, `useCoberturaDoTalhao`
  (`features/talhoes`) e `separarPorCobertura` (`features/linhas/feitas.ts`, pura): cada passada é andada de célula em
  célula e cortada em trechos feitos e pendentes; `useLinhasDoTalhao` usa isso em todo lugar que desenha passadas
  (`LinhasDoTalhao.feitasPor: 'caminho'`). Sem cobertura (talhão sem largura de implemento da máquina nem das linhas,
  ou API antiga) vale o jeito antigo, pelo percentual da operação (`'andamento'`). É "a máquina passou aqui em ritmo de
  serviço", não "plantou": o Talhio não sabe se o implemento estava baixado, nem separa uma operação da outra dentro
  dos 45 dias (plantio e pulverização pintam igual). NÃO testado com dado real.
- Relatório de período livre (24/11, pedido do Alisson: "vamos adicionar um período para geração do relatório", para a
  colheita inteira): `Periodo` ganhou `intervalo`. `GET /v1/relatorios/intervalo?de=AAAA-MM-DD&data=AAAA-MM-DD` (e
  `/pdf`, `/envio`): do dia `de` ao dia `data`, os dois inclusive, até `DIAS_MAXIMOS_DO_INTERVALO` (184); compara com a
  mesma quantidade de dias logo antes (`intervalosDo(..., de)`). Erros 400: `PERIODO_SEM_INICIO`, `PERIODO_INVERTIDO`,
  `PERIODO_LONGO_DEMAIS`. `RelatoriosService.montar(orgId, periodo, data, agora, maquinaIds, de)`. Textos: "Relatório do
  período", "período anterior"; PDF `relatorio-talhio-periodo-<de>-a-<ate>.pdf`. A IA consulta e envia com
  `periodo: 'intervalo'` + `de`. No app, a quarta opção "Período" da aba Relatórios abre `CalendarioDePeriodo` (feito à
  mão, sem biblioteca nativa: toca o primeiro dia e depois o último; começa nos últimos 30 dias); as setas andam o
  tamanho do período. O período livre anda pelo app como UMA data, "de~até" (`pontasDoIntervalo`, `consultaDaData` em
  `packages/shared`; `intervalo()` em `features/relatorios/datas.ts`), para não mudar a assinatura de hooks, PDF e
  envio. App antigo valida `periodo` com a lista de três, mas só recebe `intervalo` quem pede. Período longo relê muitos
  dias de máquina (o dobro, com a comparação): se ficar lento, olhar a linha `[Relatorio] intervalo até ...` do log.
- Filtros do mapa e passadas por operação (24/11, pedido do Alisson: "ao invés da tag dos tratores, um botão Filtros que
  vira uma página", "super otimizado" e "se os tratores estão em tempo real, as linhas têm que estar também"). No topo do
  mapa saíram as contagens por estado e entrou UM botão "Filtros" (mostra "Filtros · N" com N coisas escondidas), que abre
  `/filtros-do-mapa` (`FiltrosDoMapaScreen`, `features/mapa`). Estado em `features/mapa/filtros.ts` (`useFiltrosDoMapa`,
  `useSyncExternalStore`, vale enquanto o app está aberto): passadas feitas de plantio, pulverização e colheita, passadas
  que faltam, máquinas por estado (saem dos PONTOS; a selecionada fica) e caminho de hoje. A página também explica o
  limite dos 45 dias da John Deere. `CoberturaDoTalhao.porOperacao` (mapa de cada operação na mesma grade): a operação
  sai do TIPO da máquina que passou (`OPERACAO_DA_CATEGORIA`: trator = plantio, com adubação junto; pulverizador;
  colheitadeira); plano ainda não entra nisso. `useLinhasDoTalhao(talhao, larguraM, mostrar)` pinta cada operação ligada
  na cor dela (`partesFeitas`; `juntar` une os mapas para saber o que falta) e NÃO calcula operação desligada. Só o
  talhão SELECIONADO tem passadas no mapa, então ligar tudo não pesa. Tempo real: o app pede a cobertura a cada 15 s
  (resposta igual = mesmo objeto, nada é refeito); no servidor os dias passados do talhão ficam 10 min guardados
  (`TalhoesService.diasPassados`) e hoje sai do caminho em memória, refeito a cada 10 pontos novos (era 30). Janela do
  mapa: 184 dias (`DIAS_DA_COBERTURA`), lendo do banco só os mapas do talhão (`coberturas(..., talhaoIds)`).
  `UsoDiarioRepository.limpar` (importar talhões, mudar largura) agora apaga só os últimos 45 dias: o que é mais antigo
  não dá para refazer (a John Deere não devolve o caminho) e apagado sumiria para sempre; fica com o talhão e a largura
  da época. NÃO testado no aparelho nem com dado real.
- Mapa que se lê de longe (24/11, o Alisson: "faça todos os 5" das dicas de UX). (1) No topo, ao lado de "Filtros", a
  pílula "N trabalhando" voltou (tocar enquadra essas máquinas; some se o filtro as esconde). (2) e (3) No painel do
  talhão, legenda por operação com a cor da linha, a porcentagem do talhão e uma barra (`LinhasDoTalhao.feitoPorOperacao`;
  operação escondida pelo filtro aparece apagada, "oculto"). (4) Os filtros continuam valendo só enquanto o app está
  aberto. (5) Fazenda inteira: `GET /v1/talhoes/andamento` (`TalhoesService.andamento`, `AndamentoDosTalhoesSchema`)
  devolve a porcentagem coberta de cada talhão por operação, sem os mapas. Para não pesar: os dias passados são lidos do
  banco UM talhão por vez e de cada um fica só a união por operação (`bases`, 10 min por fazenda); a cada pedido entra só
  o caminho de hoje; a resposta vale 30 s. No app, `useAndamentoDosTalhoes` (60 s) e `useMapaDaFazenda` põem em cada
  talhão `feita` (a operação mais recente entre as ligadas no filtro) e `feito` (% de 5 em 5); `CamadaTalhoes` pinta na
  cor da operação (`cores.talhaoColheita` é novo), com `fill-opacity` de 0,2 a 1 pelo `feito`, e a etiqueta vira
  "T12 · 82%". O talhão selecionado fica quase sem cor para as passadas aparecerem. NÃO testado no aparelho.
- Talhões trabalhados no relatório, com a figura de cada um (24/11, o Alisson: "foram trabalhados alguns talhões mas não
  mostra ali, deveria mostrar o talhão e a imagem dele"). `Relatorio.talhoesTrabalhados`: cada talhão em que as máquinas
  do relatório andaram 3 min ou mais no período, com `horas` (andando dentro), `paradoMin`, `maquinas`, `cobertaHa`/
  `cobertaPct` (NULOS sem cobertura: falta largura do implemento ou linhas no talhão; antes esses talhões simplesmente
  não apareciam), `contorno` (até 80 pontos) e `miniatura` (a cobertura do PERÍODO reduzida a até 64 células no lado,
  `miniaturaDaCobertura`). O tempo vem de `provedor.tempoPorTalhaoNoDia` (hoje: caminho em memória, refeito a cada 30
  pontos; passado: `uso_diario.porTalhao`). Até 40 talhões, por horas. No app: `CartaoTalhoes` + `DesenhoDoTalhao`
  (SVG com `react-native-svg`: contorno, recorte e faixas verdes; nada de mapa por talhão), 5 primeiros e "Ver todos".
  No PDF: seção "Talhões trabalhados" em duas colunas (`desenharTalhao`, pdfkit com `clip`). Para a IA o relatório vai
  sem `contorno` e `miniatura` (`semDesenhos` em `assistente.service.ts`). A demonstração (`FakeProvedor`) não tem
  `tempoPorTalhaoNoDia`: lá a seção não aparece. NÃO testado com dado real.
- Linhas antigas no mapa mesmo sem linha AB e sem largura (26/11, o Alisson: "nos talhões aparece a área, mas as linhas
  antigas, do rastro do trator, não estão aparecendo"). Três causas: passada só era desenhada em talhão COM linha AB;
  talhão novo ou editado não fazia os dias passados serem relidos; e sem largura de implemento não havia cobertura
  nenhuma. Agora: (1) `coberturaDoCaminho` sem largura devolve o RASTRO (risco de 2 células por onde a máquina andou em
  ritmo de serviço), marcado com `larguraM: 0` e `repassadas: 0`; `temArea(c)` (`packages/deere/cobertura.ts`) separa.
  Rastro NUNCA vira hectare nem porcentagem: `coberturaNoPeriodo(orgId, de, ate, talhaoIds?, comRastro = false)` só o
  devolve a quem pede (mapa do talhão e miniatura do relatório); relatório, andamento e planos seguem só com área.
  (2) `CoberturaDoTalhao` ganhou `medido`, `miniatura { celM, colunas, linhas }` e, por operação, `medido` e `desenho`
  (a união de tudo, rastro incluído, reduzida a até 160 células no lado); `mapa` e `cobertaPct` continuam só do que tem
  largura (mapa vazio e 0 quando `medido` é falso: olhar `medido`, não o zero). No app, `areaFeita`
  (`features/linhas/feitas.ts`) transforma o `desenho` em retângulos GeoJSON e `CamadaAreaFeita` (motor de mapa) pinta
  no talhão selecionado, na cor da operação, com ou sem linha AB; as passadas só são cortadas quando `medido`.
  (3) `ArmazemDeUso.refazer(orgId)` (`UsoDiarioRepository`): marca os últimos 45 dias com caminho para a busca do
  passado reler (`por_turno = null`), sem apagar nada; chamado ao importar talhões, mudar largura e em `mapaMudou`
  (talhão criado ou editado). Substitui o `limpar` nesses casos: o fechamento antigo fica valendo até o novo chegar.
  A releitura anda 8 leituras por rodada: talhão novo leva alguns minutos a horas para ganhar o passado, e só dos
  últimos 45 dias (a John Deere não devolve caminho mais antigo). NÃO testado no aparelho nem com dado real.
- Histórico do caminho da máquina e horas do monitor (26/11, o Alisson, olhando o "Histórico de Localização" do Operations
  Center: "por que a gente não pega esses dados se eles já têm?"). O Talhio já LIA esse caminho todo dia (Breadcrumbs),
  calculava horas, área e cobertura e jogava a linha fora. Agora guarda: `simplificarCaminho` (`packages/deere/caminho.ts`:
  trechos partidos onde há mais de 5 min sem posição, Douglas-Peucker de 3 m; quatro números por ponto: segundos desde
  1970, lng, lat, km/h) grava na tabela `caminho_diario` (migração 0038; org + máquina + dia, `trechos` jsonb, `pontos`)
  junto com o fechamento do dia (`UsoDoDiaGuardado.caminho`; lista vazia = dia lido sem caminho; releitura menor que a
  guardada não troca a linha). `UsoDiarioRepository.incompletos` passou a incluir os dias dos últimos 45 com caminho e
  SEM linha guardada: depois do deploy, a busca do passado relê tudo que a John Deere ainda devolve (8 leituras por
  rodada; leva de minutos a horas). `guardar` sem `cobertura` no pedido não apaga mais a cobertura guardada.
  `DeereProvedor.caminhoNoPeriodo` (dias guardados + hoje do caminho em memória) e `GET /v1/maquinas/:id/caminho?de=&ate=`
  (`CaminhoDaMaquinaSchema`, até `DIAS_MAXIMOS_DO_CAMINHO` = 62 dias; sem datas, 7 dias). No app: tela da máquina >
  "Ver por onde andou" abre `/caminho-da-maquina?id=` (`CaminhoDaMaquinaScreen`, `features/maquinas`): mapa com os
  talhões e uma linha por dia (`CamadaRastros`, o `id` da linha é o dia), período pelo `CalendarioDePeriodo` (agora
  exportado por `features/relatorios`, com `textos` para outro uso); tocar numa linha mostra dia, hora e velocidade
  daquele lugar (`pontoMaisPerto`, `features/maquinas/caminho.ts`: interpola entre as pontas da reta; o alcance do toque
  é medido na tela) e destaca o dia inteiro. A migração 0037 marca os últimos 45 dias para reler (rastro nos talhões).
  HORAS: em `atividadeNoDia` de dia passado, quando existe a leitura do monitor (`combustivel_importado`, Machine
  Measurements: trabalhando + marcha lenta + transporte), as horas e o tempo parado saem DELA; antes valia o maior entre
  ela, a chave ligada (Hours of Operation) e o caminho, arredondado a 0,1 h por dia. Conferido com a IA da John Deere no
  trator 24, outubro de 2026: combustível 9.658 L contra 9.657,67 L (bateu); horas 411,5 contra 408,91 (era a chave
  ligada; a correção ainda não foi conferida em produção). A IA diz "ficou ligado X h", não "trabalhou". O diagnóstico
  da John Deere (Config) ganhou o passo "arquivos da conta (Files)": só conta por tipo; sem o escopo `files` vem 403.
  NADA disto foi testado no aparelho nem com a John Deere real.
- Largura no painel do mapa, diesel por máquina, Shapefile e contorno cruzado (26/11, pedido do Alisson depois de ver o
  agrônomo da Mangueira fechar o diesel máquina por máquina na mão). (1) `LarguraNoMapa` (feature `maquinas`, usada pelo
  `PainelSelecao` do mapa): máquina sem largura mostra o aviso e o campo ali mesmo; o painel sobe com o teclado
  (`useAlturaDoTeclado`). (2) `GET /v1/fechamento-diesel` e `/planilha` (`FechamentoDeDieselService`, contrato em
  `packages/shared/src/diesel.ts`, até 62 dias): uma linha por máquina e dia; L/h e L/ha usam SÓ as horas e a área dos
  dias COM litros (dia sem leitura fica nulo e fora da média, nunca zero). Planilha .csv com BOM, `;` e vírgula decimal.
  Tela `FechamentoDeDieselScreen` (rota `/fechamento-diesel`), aberta pelo botão abaixo do `CartaoDiesel`. (3)
  `lerShapefile` em `packages/deere/src/shapefile.ts` (zip ou arquivos soltos; `.prj` projetado = erro
  `SHAPEFILE_EM_METROS`, não reprojetamos). Soma aos talhões existentes, como o KML. (4) `contornoSeCruza` em
  `packages/shared/src/geo.ts`: a API recusa talhão desenhado (`CONTORNO_CRUZADO`) e a importação deixa o talhão de fora
  e devolve em `recusados` (campo opcional do `ResultadoImportacaoSchema`). Talhões que JÁ existem cruzados não são
  mexidos. (5) Busca do passado: `caminhoNoPeriodo` marca a máquina aberta (`naFrente`, 30 min) e empurra uma rodada
  (no máximo uma a cada 45 s); `recuperarPassado` lê primeiro todos os dias dela e não roda duas vezes ao mesmo tempo na
  mesma fazenda. Nada disso foi testado em aparelho nem com a conta real da John Deere.
- Pessoas da fazenda: dono, convites e um login por pessoa (26/11, pedido do Alisson: "em vez de todo mundo logar na
  mesma conta"; o dono da granja convida o agrônomo e pode apagar a conta dele se sair). `usuarios.dono` (migração
  0039, que marca como dono o admin mais antigo de cada fazenda) é uma MARCA, não um papel: o papel continua
  `admin | leitura` porque builds antigos validam esse enum fechado; `Usuario.dono` é opcional no contrato. Tabela
  `convites` (org, e-mail, papel, SHA-256 do código, vence em 7 dias; um por e-mail por fazenda). Tudo em
  `apps/api/src/auth/equipe.*` (`/v1/equipe`): listar é de qualquer admin; convidar, cancelar, mudar papel, remover e
  passar a fazenda são SÓ do dono, conferido no serviço pelo banco (a marca não vai no token). Passar a fazenda pede a
  senha de quem passa; o antigo dono fica admin. Convite: código de 8 letras/números sem 0/O/1/I/L, mostrado UMA vez
  (`ABCD-EFGH`); `POST /v1/equipe/convite/consultar` e `/aceitar` são públicas com limite apertado; aceitar cria a
  conta já ativa (não passa pelo cadastro fechado nem pela nossa aprovação) e abre a sessão. E-mail é único no
  sistema: quem já tem conta em outra fazenda precisa de outro e-mail (trocar de fazenda no app não existe). Remover
  APAGA a linha do usuário (sessões e conversas com a IA vão em cascata) e `TokenService.cortar` invalida na hora os
  tokens de acesso já emitidos (mapa em memória por usuário; claim `em` em ms; some se a API reinicia, aí vale o prazo
  de 15 min). Mudar papel também corta, e a renovação já traz o papel novo. O canal ao vivo (websocket) já aberto não
  é derrubado. App: feature `equipe` (`EquipeScreen`, rota `/equipe`, aberta pelo menu lateral da conta (`MenuDaConta`), só
  admin) e `ConviteScreen` na feature `auth` (rota `/convite`, botão "Tenho um convite" no login). PDF do relatório: o
  nome da fazenda na capa diminui a letra até caber (30 → 16) em vez de ser cortado. Nada disso testado em aparelho.
- Resumo da semana automático no WhatsApp (27/11, pedido do Alisson: "automático o disparo, o agrônomo pode desativar
  nas config"). É o PRIMEIRO envio que sai sozinho. `ResumoSemanalService` (`relatorios/resumo-semanal.service.ts`):
  relógio de 10 min, só com `DEERE_PROVEDOR=deere`; na segunda-feira, das 7h às 20h de Brasília, manda a cada fazenda
  com grupo escolhido (`WhatsappService.fazendasComGrupo`) o relatório `semana` com `data` = domingo (segunda a
  domingo), o mesmo PDF e texto do botão, mais um rodapé dizendo onde desligar. Uma vez por semana por fazenda:
  `ajustes_da_fazenda.resumo_semanal_em` guarda a segunda já tratada (migração 0040). Semana sem hora de máquina é
  marcada e NÃO manda nada; envio que falha não é marcado e a rodada seguinte tenta de novo, até as 20h. A fazenda de
  demonstração fica de fora. Ajuste `resumoSemanal` (ligado por padrão, coluna `resumo_semanal`): `Ajustes.resumoSemanal`
  é opcional no contrato e `MudarAjustesSchema` passou a ter os dois campos opcionais; `AjustesRepository.gravar` grava
  SÓ o que veio (o app antigo manda só o preço e não mexe no resumo). App: `ResumoSemanal` (feature `ajustes`), um
  interruptor em Config > Relatórios, só admin muda; com API antiga não aparece. Não é notificação push (a regra de
  não criar tipo novo continua valendo). Relógio na memória de UMA cópia da API. NÃO testado com o WhatsApp real.
- Muitos talhões: só no Talhio, ações em lote e mapa limpo (30/11, pedido do Maurício, estagiário da Mangueira, que
  importou os mapas por quarteirão: "ficou bastante poluído", "selecionar várias áreas de uma vez" e "deixar áreas sem
  enviar automaticamente; quando estiver certinha, habilitar o envio para os tratores"). (1) DESFAZ a decisão de 23/11
  de mandar talhão importado sozinho para a John Deere: saíram o envio automático da tela Importar e o da abertura do
  app (Início). `EnviarTalhoesParaDeere` ficou sem uso (o `POST /v1/talhoes/deere` continua na API). Talhão DESENHADO
  no app continua indo na criação, com o alerta. (2) `PlanosService.enviar`: talhão sem cópia na John Deere é criado
  lá na hora (`TalhoesService.criarNaDeere`) antes do plano; só fica `sem-talhao-na-deere` se a Deere recusar criar.
  (3) Tela `/talhoes` (`TalhoesScreen`, feature `talhoes`, aberta pelo menu lateral): lista com busca, "só os que não
  estão na John Deere", marcar vários/todos e, para admin, enviar para a John Deere, arquivar ou apagar de vez.
  `useTalhoesEmLote` chama as rotas de UM talhão, uma por vez, no aparelho (sem rota nova; mostra "N de M" e as falhas
  com o motivo; fechar o app no meio interrompe). (4) Nomes no mapa: cada nome é um componente em cima do mapa (o
  estilo não tem letras), então com muitos talhões pesava e cobria tudo. `useRotulosQueCabem` (`features/mapa`, usado
  no mapa e no Novo plano) mostra só os que cabem sem se cobrir, até 40, os maiores primeiro e o selecionado sempre
  (`rotulosQueCabem`, pura, em `features/mapa/rotulos.ts`); refaz quando a câmera PARA, com 3 perguntas ao mapa
  (transformação afim) em vez de uma por talhão; até 12 talhões nada muda. Contorno mais fino de longe (`line-width`
  pelo zoom). FALTA: agrupar por quarteirão (mostrar/esconder grupo nos Filtros) e uma forma de ver e limpar os
  talhões que o Talhio já criou errado na John Deere. Nada testado no aparelho.
- Talhão novo já nasce com o passado, grupos e limpeza (30/11, o Alisson: "toda vez que alguém upar um talhão, deve
  sincronizar onde os tratores passaram"). (1) `DeereProvedor.refazerPeloCaminho(orgId)`: para TODO dia com caminho
  guardado (`caminho_diario`, qualquer idade; `ArmazemDeUso.diasComCaminho`), refaz o que depende dos talhões e das
  larguras (tempo por talhão, hectares dentro/fora, hectares por turno, cobertura) a partir da linha guardada
  (`densificarCaminho`, `packages/deere/caminho.ts`: um ponto a cada 10 s na reta entre dois guardados), SEM pedir nada
  à John Deere. Horas por estado, paradas, combustível e horas de cada turno NÃO são mexidos (ficam como fechados com o
  caminho inteiro). Disparado 15 s depois de `importarFazenda`, `mapaMudou` e `larguraMudou` (as mudanças em sequência
  viram uma conta só; mudou durante a conta, roda de novo). `simplificarCaminho` passou a guardar também os dois pontos
  de cada virada de ritmo (parado / serviço / transporte, cortes de 0,5 e 16 km/h), senão uma parada no meio da reta
  virava "andando devagar"; linhas guardadas ANTES disto não têm esses pontos (o tempo andando/parado por talhão delas
  é aproximado; hectares e cobertura não mudam). `UsoDiarioRepository.refazer` agora marca para reler na John Deere só
  os dias SEM linha guardada. Os mapas de cobertura ficam até 10 min guardados no `TalhoesService`, então o talhão novo
  pode levar isso para aparecer pintado. (2) Grupos: tabela `grupos_de_talhao` (migração 0041; org + talhão -> nome,
  vale para talhão de qualquer origem), `Talhao.grupo` (opcional), `POST /v1/talhoes/grupo { ids, grupo | null }`
  (`@SoAdmin`). App: "Agrupar" na barra da tela Talhões; lista ordenada por grupo; `FiltrosDoMapa.gruposEscondidos`
  (`''` = sem grupo) e a seção "Grupos de talhões" nos Filtros; `useMapaDaFazenda` tira os escondidos de tudo. Nada de
  grupo automático pelo nome do arquivo (não sabemos se cada arquivo é um quarteirão ou um talhão). (3) Filtro "Só os
  que o Talhio criou na John Deere" na tela Talhões (`doApp`/`deArquivo` com `naDeere`). (4) Lição do dia: `interpolate`
  de `['zoom']` tem de ser a expressão DE FORA no estilo; dentro de `case` o MapLibre nativo derruba o app e o
  typecheck não acusa. Nada disto testado no aparelho nem com dado real.
- DXF do CAD na importação (30/11: na Mangueira o gestor desenha os talhões em CAD, exporta PDF sem coordenadas e o
  estagiário redesenhava tudo em KML). `lerDxf` (`packages/deere/src/dxf.ts`, puro): só a seção ENTITIES; cada
  LWPOLYLINE/POLYLINE FECHADA (flag 70 bit 1, ou último ponto igual ao primeiro) vira talhão; o nome é o TEXT/MTEXT que
  cai dentro (vai para o MENOR contorno que o contém; formatação do MTEXT é tirada) e, sem texto, "<camada> N"; menos
  de 0,1 ha é ignorado (símbolo do desenho). Arcos (bulge), blocos (INSERT) e hachuras não são lidos. Coordenadas em
  metros = UTM: `utmParaGraus` (série de Krüger, GRS80; conferida com o PROJ nas zonas 21S e 22S, erro abaixo de
  1e-7 grau). O DXF não diz a zona: `ImportacoesService.importarDxf` tira de onde a fazenda fica
  (`ondeFicaAFazenda`: um talhão que já existe ou a posição de uma máquina) e recusa com `DXF_FORA_DO_LUGAR` se tudo
  cair a mais de 300 km (desenho em coordenadas locais); sem referência nenhuma, `DXF_SEM_REFERENCIA`. A área em
  metros sai do próprio desenho dividida por k² (escala da UTM no lugar): é a que o CAD mostra. `.dwg` dá
  `FORMATO_DWG` ("Salvar como DXF"); DXF em Latin-1 é reconhecido (`textoDoCad`). Soma aos talhões, como o KML.
  NÃO testado com um arquivo real do CAD da fazenda (os testes usam DXF escrito à mão). ACHADO no caminho, NÃO
  corrigido: `areaHa` de `gen4.ts` (KML, Shapefile, pasta do monitor) usa 111.320 m por grau nas duas direções e dá
  cerca de 0,35% A MAIS nesta latitude (25,10 ha onde o certo é 25,01); corrigir muda a área de todo talhão importado.
- Talhio na web (30/11, pedido do Alisson depois de o agrônomo perguntar por um app web; "com Remix", "dentro do
  monorepo", "com as mesmas boas práticas do aplicativo"): `apps/web` (`@talhio/web`, `pnpm web`, porta 5190), React
  Router 8 em modo framework SEM servidor (`ssr: false`: o build é uma página só, `build/client`). Mesma API e mesmo
  login do app; `@talhio/shared` entra pelo código-fonte (alias no `vite.config.ts`). Telas: entrar, Talhões (tabela
  com busca, filtro, marcar vários, agrupar, arquivar, apagar de vez e importar arrastando arquivos), Mapa (MapLibre
  GL JS só em `app/mapa-motor`, conferido no typecheck; grupos ligam e desligam; lista de máquinas) e Relatórios
  (dia, 7 dias, mês; PDF e planilha de diesel). Mesmas regras do app: feature com `index.ts`, tela desenha / hook
  decide / `api/` busca e valida com o schema, TanStack Query com fábrica de chaves, estados de carregando, erro,
  vazio. CSS em `app/web.css` com as cores e fontes da marca. Em desenvolvimento o Vite repassa `/v1` para
  `VITE_API_ALVO` (padrão: a API de PRODUÇÃO; mexer ali mexe na fazenda de verdade); publicado, chama
  `VITE_API_URL` (padrão `https://api.talhio.com.br/v1`, só https) e a API precisa do endereço da web em
  `CORS_ORIGENS`. Sessão: token de acesso na memória, renovação no `localStorage`; por isso a CSP do
  `apps/web/nginx.conf` vai junto na publicação. Passo a passo (S3 + CloudFront com 403/404 -> `/index.html`) em
  `apps/web/LEIA-ME.md`. Conferido só com a API local de demonstração, num navegador sem tela; NÃO
  publicado nem testado com a API de produção.
- Web com as telas do aplicativo (30/11, o Alisson: "só tem que ficar de fora a IA, o cadastro do WhatsApp e o enviar
  plano, o restante todo tem, e tem que usar o ícone e tudo mais que fornecemos pelo app, além de layout e cores").
  Visual: `shared/components/Icone.tsx` é cópia dos desenhos do `Icone` do aplicativo (mudou lá, mude aqui), `Marca` é
  a logo oficial, `Cabecalho` é o topo verde arredondado do `CabecalhoTela` e as cores de estado (selo, bolha) são os
  tokens do app. A casca (`app/painel/Painel.tsx`, fora de `shared` porque usa features) tem o menu com as abas do
  app (Início, Máquinas, Mapa, Talhões, Relatórios, Escala) e o menu da conta (Notificações com contagem, Pessoas da
  fazenda só para admin, Config). Features novas, cada uma com `api`/`hooks`/`screens`/`index.ts`: `inicio` (painel,
  mapa, relatório de hoje em papel, escala de hoje), `maquinas` (lista e `/maquinas/:id` com largura do implemento,
  manutenção e falhas repetidas), `escala` (qualquer dia, turnos, confirmar sugestão, tirar operador, prévia e envio
  ao grupo; `textos.ts` é o MESMO do app para a mensagem sair igual), `notificacoes`, `ajustes` (preço do diesel e
  resumo semanal), `config`, `equipe` (convidar, mudar acesso, remover, passar a fazenda), `whatsapp` (só USA:
  `useEnviarAoGrupo` com `falta`; conectar número e escolher grupo é no app) e `talhoes/arquivados`. Relatórios
  ganhou período livre ("de~até", igual ao app), `SeletorDeMaquinas`, enviar ao grupo, os cartões do app
  (`components/Cartoes.tsx`: custo e rendimento, diesel parado, área por dia, planos, talhões trabalhados com
  `DesenhoDoTalhao` em SVG, cobertura, operações, operadores, turnos) e `/relatorios/diesel` (fechamento por máquina
  e dia + planilha). `useSouAdmin` (em `sessao.ts`) esconde o que `leitura` não pode. AINDA FALTA na web: no mapa,
  filtros por operação, passadas e área feita, caminho de hoje, painel da máquina e arquivar/criar na John Deere pelo
  talhão; "Ver por onde andou" da máquina; ao vivo do talhão; cadastro e "Tenho um
  convite"; conectar a John Deere (o retorno do login dela vai para `talhio://`, só o app recebe). De fora de
  propósito: IA, conexão do WhatsApp e o fluxo do plano (novo plano, linha AB, planejar, escala do plano, envio ao
  monitor). Conferido só com a API local de demonstração.
- Web: casca nova e desenhar talhão (30/11, o Alisson: "esconder a sidebar e deixar só os ícones, header no corpo" e
  "criar e editar talhão, deveria ter os 2"). CASCA (`app/painel/Painel.tsx` + o bloco "Casca nova" no fim de
  `web.css`, que vale por cima das regras antigas): trilho verde de 76 px só com os ícones (o botão do topo abre para
  236 px com os nomes; a escolha fica em `localStorage`), nome da tela ao lado do ícone no hover/foco, contagem de
  avisos vira ponto no sino, avatar com as iniciais; a tela fica numa FOLHA clara de cantos redondos e quem rola é a
  folha (`.painel__tela`), não a janela, então cada tela nova volta ao topo por efeito no `Painel`; o `Cabecalho`
  deixou de ser faixa verde e ficou dentro da folha, preso no topo com fundo translúcido. Em tela estreita o trilho
  vira barra de abas embaixo, como no app. Troca de tela com `viewTransition` (some com "reduzir movimento").
  Lição: efeito de uma linha que devolve o resultado de `scrollTo` derruba a tela (em navegador novo ele devolve
  promessa); efeito sempre com chaves. DESENHO: `MapaDeDesenho` no motor de mapa (clicar põe canto, arrastar ajusta
  com o mapa parado, ponto branco no meio do lado cria canto; o clique que vem junto de soltar um canto é ignorado
  por tempo, não por marca) + `useDesenhoDoTalhao(id?)` (histórico para desfazer, área com `areaHaDoPoligono`,
  `contornoSeCruza`) + `NovoTalhaoScreen` em `/talhoes/novo` e `/talhoes/:id/editar`. Criar com a John Deere
  conectada avisa antes e manda `enviarParaDeere: true`; editar segue direto e atualiza a cópia de lá; recusa da
  Deere mostra "Salvo só no Talhio". Editar só talhão `doApp` (os outros são mudados na origem). Entradas: "Desenhar
  talhão" e "Editar" na lista, "Editar este talhão" no painel do mapa. Delete/Backspace apaga o canto marcado e
  Ctrl/Cmd+Z desfaz. Só mouse (sem toque) e sem "arredondar canto". Sessão: o token de acesso fica em
  `sessionStorage` (recarregar não pede renovação; a API limita a 30 por minuto) e a renovação tem trava entre abas.
  Conferido só com a API local de demonstração; a escrita na John Deere pela web NÃO foi testada.
- Web: o mapa com o que o mapa do app tem (30/11, o Alisson: "falta quanto do talhão já foi feito e mostrar no mapa
  também", "ao clicar no trator, ele ir ao trator dando zoom", "tudo que o mapa tem no mobile, menos o novo plano").
  `MapaBase` (motor) ganhou: talhões na cor da operação mais recente (`feita`) com opacidade pelo `feito`, contorno
  rosa do app, `areaFeita` (chão coberto do talhão selecionado, por operação), `rastros` e `paradas` de hoje, auréola
  em quem trabalha, anel na máquina selecionada, `rotulos` (nomes como elementos presos ao mapa: o estilo não tem
  letras; até 40, os maiores) e `foco` (objeto novo = a câmera vai: `flyTo` na máquina ou `fitBounds`).
  `useMapaDaFazenda` segue a conta do app: `GET /talhoes/andamento` (60 s) pinta a fazenda e põe "T7 · 82%" no nome;
  `GET /talhoes/:id/cobertura` (15 s) do selecionado vira retângulos em `features/mapa/areaFeita.ts` (cópia da conta
  de `features/linhas/feitas.ts` do app; mudou lá, mude aqui) e a legenda "O que já foi feito" por operação
  (`medido` falso = "só o rastro", sem porcentagem); `GET /maquinas/rastros` (30 s). Clicar na máquina (mapa ou
  lista) seleciona, leva a câmera (zoom 15) e abre o painel dela com "Ver máquina"; "N trabalhando · ver no mapa"
  enquadra essas. Filtros (operações, máquinas por estado, caminho de hoje, grupos) num `<details>` do painel, valem
  enquanto a tela está aberta. Início ganhou o cartão "Talhões" ao lado da escala (importar e desenhar). FALTA do
  mapa do app: as passadas da linha AB (feitas e pendentes) no talhão selecionado, máquinas empilhadas num marcador
  com contagem, aviso de máquina fora da tela, arquivar/criar na John Deere pelo painel do talhão e largura no
  painel. A demonstração não tem andamento, cobertura nem rastros: a pintura foi conferida com dados de mentira
  injetados no navegador, NÃO com dado real.
- Web: desenho que bate com a porcentagem, nomes que cabem e ir ao talhão (30/11, o Alisson com a Mangueira aberta:
  "se tá 26% por que tá tudo laranja", "esconder um monte de nome", "o clique para ir ao talhão também", "cor mais
  neutra ao clicar"). (1) ACHADO que vale para o APP também: o `desenho` da cobertura junta o rastro de máquina SEM
  largura; num talhão em que uma delas andou por tudo ele cobre o talhão inteiro, com 26% medidos. Na web,
  `features/mapa/areaFeita.ts` pinta a operação MEDIDA pelo `mapa` (o mesmo de onde sai a porcentagem, grade cheia)
  e só usa o `desenho` na operação sem medida, marcada `rastro` e mais apagada. O app (`features/linhas/feitas.ts` +
  `CamadaAreaFeita`) foi corrigido do mesmo jeito em 09/12 (`rastro` sai com opacidade 0,25; a medida, 0,5); as duas
  cópias da conta têm de andar juntas. NÃO visto num aparelho. (2) `MapaBase.arrumarNomes`: todos os nomes vão ao mapa, mas só aparecem os que
  cabem sem se cobrir (medidos na tela, os maiores primeiro, até 40, o selecionado sempre), refeito quando a câmera
  para. (3) Clicar no talhão enquadra ele. (4) Talhão selecionado com contorno branco e quase sem fundo. (5) Paradas
  só a partir do zoom 13 e menores; a cor do talhão de longe vai de 0,08 a 0,7 pela porcentagem.

- Web: precisão no desenho do talhão (03/12, o Alisson: o pessoal da granja desenha os talhões no Field Area Measure e
  depois importa; "as funções para ter mais precisão nos talhões na criação"). `MapaDeDesenho` ganhou: ENCAIXE (o canto
  arrastado ou clicado gruda no canto de um talhão vizinho a até 12 px ou na borda a até 8 px, conta feita na tela,
  anel azul no lugar; Alt solta na hora e há um interruptor), a medida de cada lado escrita sobre ele (`medidas`,
  elementos presos ao mapa, só no lado que cabe), régua (`regua` + `aoMedir`: com ela o clique mede em vez de pôr
  canto e encaixa também nos cantos do próprio desenho), `marca` (ponto azul) e `foco` (ir a uma coordenada), escala
  em metros no canto. O teclado do mapa foi desligado (`m.keyboard.disable()`): as setas movem o CANTO marcado 0,5 m
  (Shift = 5 m; ajustes seguidos do mesmo canto são um passo só no desfazer). `features/talhoes/coordenada.ts`
  (puro): `lerCoordenada` (latitude primeiro; ponto ou vírgula decimal, letras N/S/L/O, graus-minutos-segundos),
  `empurrado`, `ladosEmMetros`, `comprimentoEmMetros` (com `distanciaM` de `@talhio/shared`). `components/Precisao.tsx`:
  `CoordenadaDoCanto` (ver e digitar a coordenada do canto marcado) e `IrParaUmLugar` (coordenada ou "Onde estou" pela
  localização do navegador, "Pôr canto aqui"). A área ganhou o perímetro embaixo. Lição: sem a foto de satélite
  (bloqueio, sem internet) o MapLibre não pede quadro novo e o `load` nunca chega; `m.on("error", () =>
  m.triggerRepaint())` resolve (está só no `MapaDeDesenho`; o `MapaBase` não tem). Nada disso deixa o talhão mais
  certo que a foto, que pode estar alguns metros fora do terreno. O KML/KMZ que o Field Area Measure exporta entra
  pela importação que já existe, mas NÃO foi conferido com um arquivo real dele. Conferido só no navegador sem tela,
  com a API local e sem a foto de satélite; sem toque e sem "arredondar canto", como antes.

- Avisos que cada pessoa escolhe e bússola no mapa (03/12, duas ideias da granja: "desativar as notificações de forma
  independente" e "rotação no mapa"). (1) Tabela `preferencias_de_notificacao` (migração 0043; usuário -> lista das
  categorias DESLIGADAS; sem linha = recebe tudo). Categorias em `CategoriaDeAvisoSchema` (`packages/shared`): os
  quatro tipos mais `manutencao`, que continua usando o tipo `falha-maquina` e é separada pela chave `manutencao:`
  (`categoriaDoAviso`); NÃO foi criado tipo novo de notificação. `GET|PUT /v1/notificacoes/preferencias` (qualquer
  papel, é escolha da pessoa, não da fazenda). Desligado vale para o push (`NotificacoesService.emitir` tira os
  aparelhos de `quemDesligou`) e para a aba e o contador dela (`semAsDesligadas` no repositório); os outros usuários
  não mudam, e religar traz de volta o que já tinha chegado. É por TIPO, não por máquina. App: `AvisosQueRecebo`
  (feature `notificacoes`) dentro da tela `/filtros-das-notificacoes` (`FiltrosDasNotificacoesScreen`), aberta pelo
  botão "Filtros" da tela de notificações ("Filtros · N" com N tipos desligados); o Alisson pediu fora da Config, `usePreferenciasDeAviso` (vira na hora, volta
  atrás se o servidor recusa); com API antiga não aparece. Na web, o mesmo componente e hook na feature `notificacoes`, dentro da Config (conferido
  com a API local: desliga, recarrega e continua desligado). (2) `BotaoDeRumo` (motor de
  mapa do app): bússola abaixo dos botões de zoom no mapa, no caminho da máquina e no novo plano (as telas com
  `permitirGirar`, onde girar com dois dedos já funcionava); tocar gira um quarto de volta, segurar volta o norte
  para cima, e a agulha fica amarela com o mapa girado. `MapaControle.girarPara(rumo)` (`setStop` só com `bearing`) e
  `ouvirRumo` (avisado só quando a câmera PARA, pelo `onRegionDidChange`). LIÇÃO (erro no simulador do Alisson, "NativeComponent
  ref is null, wait for the map being initialized"): os métodos do mapa da biblioteca (`getBearing`, `getZoom`...)
  LANÇAM na hora se o mapa ainda não montou, não devolvem promessa recusada: `?.` e `.catch` não seguram. Nunca chamar
  um deles durante a montagem de um componente; em comando disparado por código, embrulhar em `Promise.resolve().then`. Desenhar talhão e linha AB continuam sem
  girar. Na web, o `MapaBase` ganhou a bússola do próprio MapLibre (botão direito ou Ctrl + arrastar gira; clique na
  bússola volta o norte) e não inclina (`maxPitch: 0`). Testes da API passam e o app passa no typecheck; NADA disto foi visto num aparelho.

- Precisão no desenho do talhão também no aplicativo (03/12, o Alisson: "a precisão tem que ter no mobile também").
  A conta saiu da web e mora em `packages/shared/src/precisao.ts` (puro, usado pelos dois): `lerCoordenada`,
  `escreverCoordenada`, `empurrado`, `ladosEmMetros`, `comprimentoEmMetros`, `anelAberto` e `encaixarNoVizinho(ponto,
  aneis, alcanceDoCantoM, alcanceDaBordaM)` (alcance em METROS: quem chama converte do dedo para o chão); o
  `coordenada.ts` da web só reexporta (o `MapaDeDesenho` da web continua com o encaixe dele, medido na tela). Teste em
  `apps/api/src/shared/precisao.spec.ts` (o pacote shared não tem Vitest). No app (`NovoTalhaoScreen`): ENCAIXE no
  canto (18 pt) ou na borda (11 pt) do talhão vizinho, ao tocar e ao arrastar (`useArrastarCanto.ajustar`, que recebe
  os metros por ponto de tela da medição que o arrasto já fazia), com a pílula "Encaixe ligado/desligado"; cartão
  `AjusteDoCanto` no lugar do botão solto "Arredondar canto": os dois lados do canto em metros, a coordenada (ver e
  digitar; a câmera vai junto), quatro setas de 0,5 m por toque (`empurrarSelecionado`, o canto continua selecionado
  e `medirDeNovo` recoloca a alça) e o arredondar; RÉGUA (`CamadaRegua` no motor de mapa; com ela aberta o toque mede
  e nada é desenhado); perímetro ao lado da área no `PainelDesenho`. De fora no app: medida escrita sobre cada lado
  (o estilo não tem letras e cada rótulo seria um componente sobre o mapa), desfazer com histórico e "Onde estou" (o
  app não tem biblioteca de localização instalada; pôr canto andando pela divisa com o GPS do celular é o próximo
  passo natural e precisa de build nativo e de teste no aparelho). Passa no typecheck; NADA visto num aparelho.

- Editar talhão importado de arquivo (03/12, o Alisson: "tenho que poder editar um talhão importado também").
  `TalhoesService.editar` manda o talhão `deArquivo` para `editarDeArquivo`: nome, cultura e contorno são trocados
  DENTRO da fazenda importada (`fazendas_importadas` + `provedor.importarFazenda`, como no apagar), com o MESMO id
  (linhas, planos, escala e grupo continuam valendo) e a área recalculada pela conta do aplicativo
  (`areaHaDoPoligono`, que dá cerca de 0,35% a menos que a da importação). Importar o mesmo arquivo de novo traz o
  contorno do arquivo de volta (talhão de mesmo nome é trocado). Na John Deere só é mexida a cópia que o Talhio criou
  lá (`atualizarTalhao`), com `enviarParaDeere`; importado sem cópia continua só no Talhio (`envioDeere:
  'nao-pedido'`). Talhão que veio da PRÓPRIA John Deere continua 409 `TALHAO_DE_FORA`. App e web liberam o "Editar"
  para `doApp || deArquivo` (painel do mapa, lista da web e as duas telas de desenho). Testado na API com provedor de
  teste; NÃO testado com a fazenda real nem com a John Deere.

- Onde estou, no aplicativo (03/12, ideia do Maurício da Mangueira: "localização ativada do usuário"). Usa o que a
  biblioteca de mapa já traz (`LocationManager` e `UserLocation` do `@maplibre/maplibre-react-native`; nenhuma
  biblioteca nova): `mapa-motor/ondeEstou.tsx` com `useOndeEstou` (`ler()` pede a permissão e devolve
  `{ ponto, precisaoM }`, ou `'sem-permissao'`/`'sem-posicao'`), `CamadaOndeEstou` (o ponto azul com o círculo da
  incerteza; vai DENTRO do `MapaBase`, só quando `onde.mostrar`) e `BotaoOndeEstou` (leva o mapa até a pessoa). A
  permissão é pedida ao abrir o app já logado (`pedirLocalizacaoAoAbrir`, uma vez por abertura, janela do sistema; decisão do Alisson em 03/12) e de novo ao tocar no botão; a leitura única falhou no celular dele, então `ler` espera até 12 s a primeira posição do GPS (`primeiraPosicao`); depois de permitida, o ponto aparece nos mapas até fechar
  o app (variável do módulo). A posição fica só no aparelho: nada vai ao servidor. No mapa principal (abaixo da
  bússola) e no novo talhão (acima do zoom), onde a pílula "Canto onde estou" põe um canto na posição do celular
  depois de dizer quantos metros o GPS pode estar fora (acima de 8 m avisa que é muito para uma divisa). `app.json`
  ganhou `ACCESS_FINE_LOCATION` e `ACCESS_COARSE_LOCATION` no Android (precisa de build novo; no iPhone o texto de
  permissão já existia). NÃO testado em aparelho: o pedido de permissão, o ponto azul e a leitura do GPS.

- Registros de campo, primeira parte: observação com lugar, no mapa e na IA, ainda SEM foto (03/12, ideia do Maurício
  da Mangueira: "estou em algum lugar da lavoura e observo uma infestação de daninha ou inseto... que os outros
  usuários possam saber certinho onde é", "atrelado à IA para perguntar ou relembrar"). Contrato em
  `packages/shared/src/registros.ts` (`RegistroDeCampo`, `NovoRegistro`, categorias daninha | praga | doenca | outro,
  `NOME_DA_CATEGORIA`). API `apps/api/src/registros` (tabela `registros_de_campo`, migração 0044): `GET /v1/registros`
  (os 300 mais recentes, da fazenda inteira), `POST` (QUALQUER papel: quem está no campo costuma ser `leitura`) e
  `DELETE /:id` (quem registrou ou o administrador; 403 `REGISTRO_DE_OUTRA_PESSOA`). O talhão é descoberto no
  servidor pelo ponto (`pontoNoPoligono`) e fica guardado com o nome que tinha, junto com o nome de quem registrou.
  IA: ferramenta `consultar_registros_de_campo` (`de`, `ate?`, `talhao?`; até 60 por consulta, sem coordenadas); o
  resultado entra na conferência como TEXTO (`anotarTexto` -> `textos`), porque é o que alguém escreveu e não número
  calculado; as instruções mandam repetir como foi escrito, sem interpretar, diagnosticar nem recomendar produto.
  App: feature `registros` (`NovoRegistroScreen` em `/novo-registro`: lê a posição ao abrir, mostra o ponto num mapa
  parado e a incerteza do GPS, categoria e observação; `RegistrosScreen` em `/registros`, aberta pelo menu da conta,
  com "Ver no mapa" e "Apagar"); no mapa, `CamadaRegistros` (motor) desenha um alfinete por registro, tocar abre o
  `CartaoDoRegistro` no topo, o botão "Registrar" fica abaixo de "Novo plano" (só aparece com a API nova) e
  `/mapa?registro=<id>` já abre no ponto. FALTA: a FOTO (precisa de câmera no app e de um lugar para guardar no
  servidor: decisão do Alisson pendente, bucket S3 ou não), fila para registrar SEM SINAL (hoje o texto fica na tela
  e a pessoa tenta de novo), a web (lista e pontos no mapa), aviso aos outros quando alguém registra (não há tipo de
  notificação para isso, e não se cria tipo novo) e filtro dos registros no mapa. Testes da API passam; o app passa
  no typecheck; NADA visto num aparelho nem com o modelo de IA de verdade.

- Foto e Fitotoxidade nos registros de campo, e desenho do talhão menos carregado (04/12, retorno do Maurício da
  Mangueira: "só não encontrei a opção de foto", "a caixinha de Fitotoxidade" e "a ferramenta de edição ficou um pouco
  poluída"). (1) CATEGORIA `fitotoxidade`: o aplicativo que já está com os testadores valida `categoria` com a lista
  fechada de quatro, então a resposta leva `categoria` rebaixada (`categoriaAntiga`: o que ele não conhece vira
  `outro`) e o nome de verdade em `tipo` (opcional; o aplicativo novo lê `tipoDoRegistro(r)` e trata nome desconhecido
  como `outro`). Categoria nova entra SÓ em `CategoriaDoRegistroSchema`, nunca em `CategoriaAntigaSchema`. (2) FOTO:
  `NovoRegistro.foto` (JPEG em base64; o aplicativo reduz para 1600 px no lado maior e qualidade 0,6; limite de 3 MB,
  `FOTO_BYTES_MAXIMOS`; `/v1/registros` aceita corpo de 5 MB). A foto NÃO fica no banco: `ArmazemDeFotos`
  (`registros/armazem-de-fotos.ts`, token `ARMAZEM_DE_FOTOS`) com S3 (`FOTOS_BUCKET`, `FOTOS_REGIAO`; credenciais do
  ambiente), pasta `.dados/fotos` fora de produção e NENHUM em produção sem bucket; no banco só `registros_de_campo.
  foto_chave` (migração 0045; a chave é `<orgId>/<id>.jpg`, montada no service). `GET /v1/registros/fotos` diz se há
  onde guardar (o aplicativo só mostra o bloco "Foto" com isso), `GET /v1/registros/:id/foto` devolve o JPEG só à
  fazenda dona, `RegistroDeCampo.temFoto`. Foto que não é JPEG ou passa do limite é recusada antes de gravar; se o
  armazém falha, o registro é DESFEITO e o erro volta (`FOTO_NAO_GUARDADA`), para ninguém achar que a foto foi; apagar
  o registro apaga a foto. Para a IA o registro com foto leva `foto: 'tem foto no aplicativo'` (ela não vê a foto).
  App: `expo-image-picker` + `expo-image-manipulator` (carregados sob demanda em `useEscolherFoto`; plugin e textos de
  permissão no `app.json`; exige build novo), "Tirar foto" / "Escolher da galeria" no Novo registro, `FotoDoRegistro`
  no cartão (baixa com o login, guarda no cache do aparelho, tocar amplia). Para ligar em produção: `./infra/ligar-fotos.sh`
  (cria o bucket `talhio-fotos-<conta>` fechado ao público, o usuário do IAM `talhio-fotos` que só enxerga esse bucket e
  a chave dele, e põe `FOTOS_BUCKET`, `FOTOS_REGIAO`, `FOTOS_CHAVE_ID` e `FOTOS_CHAVE_SEGREDO` no `talhio/api-env`; a EC2
  não tem papel do IAM, por isso a chave), depois publicar a API e `./infra/aplicar-segredos.sh`. O roteiro NÃO foi
  executado por quem o escreveu: nem o ambiente do Claude nem o terminal que ele usa no Mac alcançam a AWS.
  (3) Novo talhão: `AjusteDoCanto` abre FECHADO (uma linha: "Canto 2 · 285 m e 1.550 m"; tocar abre coordenada, setas
  e arredondar) e régua, canto onde estou e encaixe ficam atrás de UM botão "Ferramentas". Testes da API e typecheck
  do app passam; NADA disto foi visto num aparelho, e o S3 de verdade não foi testado (só o armazém em memória).

- Site com os recursos de dezembro e o painel web (04/12, pedido do Alisson: "adicionar os recursos que temos agora,
  além disso, o dashboard web"). `conteudo.ts`: `recursos` passou a nove (o que já foi feito no mapa, talhões com
  precisão, registros de campo e avisos entraram; relatório ganhou período livre, operador, turno e custo do diesel;
  resumo semanal automático), `registro` (exemplo de registro de campo, terceira linha da seção da equipe),
  `noComputador` e duas perguntas novas (usar no computador; quem vê os registros e as fotos). Seção nova
  `#computador`, depois do monitor: texto + `public/painel-relatorios.webp`, que é uma CAPTURA DE VERDADE da tela
  Relatórios de `apps/web` com a fazenda de demonstração (para atualizar: API local + `pnpm web`, 1440x900). O endereço
  do painel vem de `VITE_URL_DO_PAINEL` (`site.painel`): com ele aparecem "Entrar" no menu, "Abrir o painel" na seção e
  o link no rodapé; sem ele a seção fica sem botão. Publicar com `VITE_URL_DO_SITE=https://www.talhio.com.br
  VITE_URL_DO_PAINEL=<endereço do painel> pnpm build` (o resto do roteiro de publicação não mudou). Menu: nada quebra
  em duas linhas; os destinos somem abaixo de 1060 px e o "Entrar" abaixo de 380 px. O site diz que a IA, a conexão do
  WhatsApp e o envio do plano ficam só no aplicativo, e que o envio do plano está "Em teste". Conferido no navegador
  sem tela (1360, 1070, 1000, 390 e 340 px, sem rolagem lateral); NÃO publicado por quem escreveu.

- Painel do talhão no mapa mais baixo (04/12, o Alisson: "as opções aqui são muitas e esconde a tela"): saíram as três
  caixas (máquinas, passadas, área; a área já está no topo) e entrou UMA linha (`resumoDoTalhao`: máquinas aqui, passadas,
  linha AB, só o que existe). "Criar na John Deere" com o aviso, "Editar" e "Arquivar" ficam atrás de "Mais opções"
  (`MaisOpcoes`, fechado ao tocar em outro talhão). Sempre à vista: nome, andamento por operação, "Criar linha AB" e
  "Planejar e enviar". Regra para painel sobre o mapa: o que se usa pouco fica fechado. NÃO visto num aparelho.

- IA mais rápida e resposta que não se perde (04/12, o Alisson: "o backend está uma skill gigante, o que faz a IA
  demorar; por que a gente não ativa só o necessário" e "perguntei como foi novembro e deu timeout"). O log de produção
  mostrou respostas de 25 a 33 s (as simples, 5 a 6 s), nenhuma falha no servidor, e a conexão do app caindo no meio:
  a resposta ia para a conexão que já não existia e o app esperava 45 s. O que mudou: (1) CACHE do modelo:
  `montarInstrucoes` deixa tudo que é FIXO em cima (regras e guia, iguais para toda fazenda) e, depois da linha
  `MARCA_DO_MOMENTO` ("AGORA:"), a hora e os DADOS; `blocosDasInstrucoes` (`modelo-ia.ts`) manda os dois blocos com
  marca de cache, e a marca anda também para o último resultado de consulta de cada rodada. NADA que muda de uma
  pergunta para outra pode ficar acima de "AGORA:" (nem hora, nem nome de fazenda): quebra o cache de todo mundo; há
  teste. (2) Todo pedido ao modelo vai em FLUXO (a segunda resposta, depois da conferência, ia sem fluxo e o prazo de
  30 s do cliente valia para a resposta inteira); prazo de 45 s até o modelo começar a responder. (3) Só o necessário
  nos DADOS: com mais de `TALHOES_NOS_DADOS` (40) talhões vai o resumo (quantidade, área total, os em operação) e a
  lista é buscada com a ferramenta nova `consultar_talhoes` (`nome` opcional, sem acento nem maiúscula; até 60); a
  cobertura por talhão dos relatórios vai ao modelo com os 40 de mais área e `coberturaDosTalhoesOmitidos`. Fazenda
  pequena não muda. (4) LOG: `[IA] resposta em X ms: modelo ... (entrada, cache lido, cache gravado, saída);
  consultar_relatorio ... (N mil caracteres)` e `[Assistente] pergunta respondida em X ms: retrato ... (tamanho de cada
  parte); 1ª resposta; a conferência recusou N número(s); 2ª resposta`: o próximo corte sai dessas linhas. (5) Canal ao
  vivo: `enviarAQuemPerguntou` manda os quadros do chat para a conexão mais nova da MESMA pessoa quando a da pergunta
  caiu (o app espera pelo `id` da pergunta, então vale para o app que já está instalado); o log diz "entregue na
  conexão nova" ou "NÃO entregue". O guia do aplicativo NÃO foi tirado das instruções: com o cache ele quase não
  custa, e tirá-lo poria uma consulta a mais em toda dúvida de uso. O guia foi acertado (convite existe, talhão
  importado fica só no Talhio e pode ser editado, "Mais opções" no painel do talhão). Testes passam; NÃO rodado com o
  modelo de verdade: o ganho do cache e o tamanho real dos DADOS da Mangueira só aparecem no log de produção.

- IA: pergunta sobre o ano lenta e que falhava (21/12, o Alisson: "a resposta da IA tá demorada, tive que refazer", na
  pergunta "O que podemos ajustar além do combustível para o próximo ano"). A causa exata da falha NÃO foi confirmada (o
  log de produção não foi lido). O que o código permitia e foi corrigido: (1) em `IaAnthropic`, na 8ª rodada de consulta
  (ou depois de 60 s consultando) o modelo é obrigado a responder (`tool_choice: none` + `RESPONDA_AGORA`); antes, se
  ainda pedia consulta, a resposta saía vazia e virava erro. (2) Resposta que cai NO MEIO (`caiuNoMeio`: conexão ou
  fornecedor sobrecarregado) é pedida de novo uma vez; o cliente só repete sozinho antes de ela começar. (3)
  `LIMITE_DE_SAIDA` 16.000 (o raciocínio conta nele) e teto de 150 s por pedido. (4) `RelatoriosService.montar(...,
  leve: 'totais')`: só os totais, sem período anterior, cobertura, turnos nem talhões (voltam vazios); é o que
  `historicoMensal` usa, e mês fechado há 7 dias ou mais fica 10 min guardado (`totaisDoMes`). (5) `consultasPrevias`:
  pergunta sobre o ano ou "o que ajustar/economizar" já leva o histórico mensal (e o mês atual) na primeira ida ao
  modelo. (6) O retrato usa os relatórios leves. (7) App: espera até 5 s o canal ao vivo abrir antes de usar a rota
  normal (o iPhone desiste de um pedido que passa 60 s calado). Ganho em segundos NÃO medido: olhar no log `[Assistente]
  pergunta respondida em` e `[IA] resposta em`; `[IA] falhou` diz o motivo quando falha.

- Resposta da IA que se perdia (22/12, causa CONFIRMADA no log de produção: "NÃO entregue: quem perguntou não está
  conectado", três perguntas seguidas de 21 a 29 s): o app fechava o canal ao sair da tela, a resposta ficava pronta com a
  pessoa fora e ninguém a reenviava; o app esperava até 45 s e mostrava erro. Agora o `AoVivoGateway.terminar` guarda o
  último quadro (`chat.fim`/`chat.erro`) por 10 min, até 3 por pessoa (fazenda + usuário, na memória desta cópia da API), e
  o manda logo depois do `pronto` a cada login no canal; o app só usa se ainda espera por aquele `id`, então vale também
  para o app já instalado. No app: `inactive` não fecha mais o canal (só `background`), e a espera de 45 s ganha mais 15 s
  se o canal está fechado naquela hora. Fechar o app de vez: a resposta continua só no histórico. NÃO visto num aparelho.

- Site mais direto (04/12 à noite, o Alisson: "deixar explícito que fazemos a leitura da telemetria e criamos os
  talhões e, com esses dados, geramos hectares, relatórios, escala, podendo enviar ao trator, e entregar pronto no
  WhatsApp, no grupo da empresa"). A frase da abertura do produto virou "Suas máquinas trabalham. O Talhio lê, calcula
  e entrega pronto no WhatsApp." e a faixa verde deixou de ser a lista de nove recursos: `recursos` (`conteudo.ts`)
  agora são os CINCO PASSOS do dado, numerados porque são uma ordem de verdade (ler a telemetria, criar os talhões,
  calcular o trabalho, escala + serviço ao trator, entregar no WhatsApp). O que saiu da lista continua nas seções de
  baixo (IA, registros de campo, computador) ou dentro do texto dos passos (mapa, avisos, precisão). Menu: "Recursos"
  virou "Como funciona". Título e descrição da página (SEO) dizem o mesmo. ATENÇÃO: o site que está no ar foi gerado
  SEM o contato (aparece "[SEU WHATSAPP OU E-MAIL DE CONTATO]" e o botão diz "Quero testar"): o build precisa de
  `VITE_CONTATO_WHATSAPP` (só números, com 55 e DDD). NÃO publicado por quem escreveu.

- Envio do plano de plantio e culturas da John Deere (05/12, primeiro teste real do envio: `400 "Crop inputs should be 1"` e
  depois `400 "CROP_TYPE not found"`). (1) Plantio exige EXATAMENTE um insumo `CROP`: a cultura fica em TODA tentativa de
  `enviarPlano` (completa -> cultura + máquina/linha -> só cultura) e cada tentativa registra no log o que foi mandado e o
  motivo da recusa (`plano <erid>, talhão <id>: tentativa 1 de 3 (...) RECUSADA, HTTP 400 ... | enviado: {...}` /
  `ACEITA`); `noCadastro` registra o que a lista da fazenda tem. (2) `SOYBEANS` foi RECUSADO pela John Deere; o formato
  `/cropTypes/{nome}` está certo e `CORN_WET` está na documentação. O nome certo vem da Crop Types API (`GET /cropTypes`,
  216 culturas, e `GET /organizations/{org}/cropTypes`, escopo `ag1`), que em 05/12 respondia 403: o aplicativo não tinha
  essa API (pedida no portal). Cultura NÃO se cria (só leitura). (3) `DeereProvedor.culturas(orgId)` (lista geral em
  português, ativas da fazenda primeiro; um dia guardada; 403 = nulo) -> `GET /v1/planos/culturas` (`Culturas`:
  `origem` fornecedor | padrao; sem acesso vale `CULTURAS_PADRAO`, a lista curta de antes; nunca falha).
  `NovoPlano.culturaDeere` (coluna `planos.cultura_deere`, migração 0046) guarda o nome técnico escolhido e é ele que
  vai no plano; sem ele (app antigo, lista padrão) vale a tabela `CULTURA_NA_DEERE`. (4) No app, `Autocompletar`
  (`features/planos/components`; genérico: linha que abre uma folha com busca, filtro local com `filtrarPorTexto` de
  `@talhio/shared`, só aceita item da lista; sobe para `shared/` quando outra feature usar) + `CampoDeCultura` +
  `useCulturas` (6 h sem reler; erro ou API antiga = lista padrão). Próximo: o mesmo campo para variedade, produto e
  operador, com "criar" na John Deere quando não existir (Products Write e Operators Write; formato do POST não
  conferido). A organização 599909 tinha 0 variedades, 0 planos e 1 operador em 05/12. NÃO testado: a lista real
  (403), o nome em português (`Accept-Language: pt-BR`) e a tela num aparelho.

- Preparo do solo e aviso do monitor (05/12). (1) O plano ganhou a operação `preparo` (no Work Planner, "Preparo do Solo",
  `dtiTillage`): não leva cultura nem produto; `profundidadeCm` (opcional, coluna `planos.profundidade_cm`, migração
  0047) vai como `fixedRate` em `cm` / `vrTillageDepthTarget`. É `OperacaoDoPlanoSchema` (`packages/shared/planos.ts`),
  À PARTE de `OperacaoSchema`: talhões, mapa e painel seguem com as quatro, e app antigo valida a operação com a lista
  fechada. Por isso: `GET /v1/planos` só entrega plano de preparo com `?comPreparo=1`; no relatório ele vem em
  `porOperacao[].tipo` (com `operacao` nula) e em `andamentoDoPreparo` (campo novo, mesmos campos de
  `andamentoDosPlanos`); PDF, resumo, destaques e os cartões do app e da web juntam os dois. NUNCA acrescentar valor a
  `OperacaoSchema`. No mapa, a passada do trator continua pintada como plantio (a operação do mapa vem do tipo da
  máquina, não do plano). No app, o seletor do plano tem cinco opções, na ordem da safra, e o campo "Profundidade de
  trabalho". (2) `avisoDoMonitor()` (`packages/shared/planos.ts`): a John Deere avisa no Work Planner que a partir de
  01/02/2027 só monitor com software 25.4 ou mais novo recebe plano à distância; o texto aparece no `EnvioAoMonitor` do
  app e no Início da web (`AvisoDoMonitor`, só administrador, "Entendi" guarda no navegador). O Talhio não lê a versão
  do monitor. (3) Visto na tela do Work Planner da Mangueira: "Envio Automático: Desabilitado" e botão "Enviar para
  Equipamento" à parte; plano criado pela API fica em "Planejado" e só desce ao trator quando alguém envia. O preparo
  NÃO foi testado contra a John Deere real nem visto num aparelho.

- Pedidos do Maurício de 07/12: linha AB no plano, % de plantio, implementos e planejamento por escolha (07/12, depois
  do primeiro envio real ao trator: "as áreas chegaram, a linha AB não foi compatível"). (1) LINHA AB. Causa achada no
  código: a linha criada quando o talhão só existia no Talhio ficava `so-no-talhio` e NUNCA era enviada depois; ao
  mandar o plano o talhão era criado lá, `enviarPlano` procurava a linha pelo nome no talhão de lá, não achava e a
  tirava em silêncio (o mesmo com a linha padrão da fazenda e com nome repetido). Agora `linhaDoPlano`
  (`planos.service.ts`) escolhe a MESMA linha que o app mostra (própria do Talhio -> a que o talhão já tem lá -> padrão
  da fazenda pelo centro do talhão) e manda os pontos em `PlanoExterno.linha`; `enviarPlano` cria a linha no talhão de
  lá se faltar (`POST guidanceLines`), escolhe a mais perto do ponto A se o nome se repete, e o aviso diz quando o
  plano foi sem linha. Máquina e linha saem do plano UMA de cada vez (completo -> sem dados -> só máquina -> só linha
  -> só talhão): a recusa de uma não tira a outra e o log mostra qual não passou. NÃO conferido com a John Deere real:
  o formato de `guidanceSettings` e do POST da linha continuam os da documentação; se o monitor ainda recusar, olhar
  no log a linha `tentativa N de M (...) RECUSADA`. (2) % DE PLANTIO. Toda passada de trator contava como plantio
  (`OPERACAO_DA_CATEGORIA`), inclusive gradeando ou adubando. Agora `operacaoDaPassada` (`talhoes.service.ts`) usa o
  IMPLEMENTO que estava na máquina NAQUELE DIA; preparo do solo e adubação não são nenhuma das três operações do mapa
  (contam no total do talhão, não como plantio; ainda NÃO são pintados por operação no mapa: `OperacaoNoMapa` é lista
  fechada). Sem implemento escolhido, segue o tipo da máquina, e a tela da máquina diz isso. Dias anteriores à
  primeira escolha de implemento continuam pelo tipo. (3) IMPLEMENTOS (`apps/api/src/implementos`, migração 0048:
  `implementos` e `implementos_das_maquinas`, uma linha por troca com `desde`). `GET/POST /v1/implementos`,
  `PUT/DELETE /v1/implementos/:id`, `POST /v1/implementos/maquinas/:maquinaId {implementoId|null}` (só admin).
  Implemento = nome, operação (as cinco do plano) e largura OPCIONAL, informada uma vez. Pôr na máquina grava a troca
  de hoje, tira o implemento da máquina em que estava e, se ele tem largura, ela vira a da máquina (mesma tabela e
  mesmo refazer de antes). `Maquina.implemento` (nome), `implementoId` e `operacaoDoImplemento`. No app: a tela
  Máquinas tem as abas "Máquinas | Implementos" (`ListaDeImplementos`, `FormularioDeImplemento`) e a tela da máquina
  troca a linha "Implemento" por um seletor (`ImplementoDaMaquina`); a largura digitada continua existindo. Limite: a
  largura é UMA por máquina, sem histórico; trocar de implemento refaz os hectares dos últimos 45 dias com a nova.
  WEB ainda não tem implementos. (4) PLANEJAMENTO. `GET /v1/planos/opcoes` (`OpcoesDoPlano`): variedades, defensivos
  e fertilizantes do cadastro da John Deere (`DeereProvedor.insumos`, só leitura) + o que a fazenda já usou, e os
  números já usados. No app, variedade e produto são ESCOLHIDOS (`CampoDeNome`, `Autocompletar` com `aoCriar`: nome
  novo é digitado uma vez na busca e passa a aparecer), os números têm os valores já usados para tocar
  (`ValoresUsados`) e "Aplicar o mesmo plano também em" virou `SeletorDeTalhoes` (uma linha de resumo que abre a
  tabela com nome, grupo, área, busca e marcar por grupo) no lugar da parede de siglas. Nada disso foi visto num
  aparelho: só typecheck e os testes da API.

- Gestão da safra (18/12, pedido do Alisson a partir da ideia do Maurício: manejos, estoque e custos, "sem parte fiscal e
  contábil"; começou com dados de exemplo e virou de verdade no mesmo dia). Contrato em `packages/shared/src/gestao.ts`;
  API em `apps/api/src/gestao` (`/v1/gestao`: `GET resumo`, `GET talhoes/:id` (caderno), `GET estoque`,
  `GET area-feita?talhaoId=&dia=`, `POST manejos`, `DELETE manejos/:id`, `POST compras`; escrita só `@SoAdmin`);
  tabelas `insumos`, `compras_de_insumo` e `manejos` (migração 0051). Safra = 1º de julho a 30 de junho (`safraDe`).
  FONTE PRINCIPAL = os PLANOS da safra (a Mangueira não usa o Operations Center, então dose e produto não vêm da John
  Deere): cada plano vira um manejo em cada talhão dele, montado na hora (não é gravado). Área feita = cobertura das
  MÁQUINAS DO PLANO no talhão desde o início (`TalhoesService.coberturaPorDia`, só passada com largura, ids do
  Talhio; cada passada vai para o plano mais novo que inclui máquina e talhão, como no relatório); 95% coberto conta
  como feito; plano mais velho que os 184 dias da cobertura conta o talhão inteiro. Consumo do plano = dose x área
  feita, sempre ESTIMADO (`estimado: true`, "≈" no app) até alguém CONFIRMAR: `POST manejos` com `planoId` grava os
  números de verdade e o plano some daquele talhão (`PLANO_JA_CONFIRMADO` se repetir). Produto e variedade escritos
  no plano viram insumo sozinhos (`garantirInsumos`, um por nome sem acento: `insumos.nome_busca`), com a unidade
  padrão do grupo (semente sc, fertilizante kg, defensivo L). Semente: a dose é SEMPRE sementes/ha; sem
  `sementes_por_unidade` (informado na compra) não baixa do estoque. Saldo e aviso de falta SÓ para insumo com compra
  lançada (`emFalta` em `packages/shared`). Preço = preço médio das compras com preço. Diesel não é insumo: entra no
  custo da safra (não do talhão) com os litros do monitor desde o início da safra x preço da Config. App:
  `features/gestao` (rotas `/gestao`, `/gestao/[id]`, `/gestao/estoque`, `/gestao/lancar?talhaoId=&planoId=`,
  `/gestao/compra?insumoId=`), entrada pelo menu da conta; "Lançar manejo" já vem com a área que as máquinas cobriram
  no dia. Relatório enviado ao grupo do WhatsApp (botão, IA e resumo semanal) leva logo depois uma mensagem
  "📦 Insumos" (`gestao/texto-insumos.ts`, `RelatoriosEnvioService.enviarInsumos`): só insumos com compra, usado no
  período ("≈" se estimado), saldo, o que os planos ainda vão usar e quanto falta; não vai em relatório de só algumas
  máquinas; falha nela não desfaz o relatório. Web (18/12, pedido do Alisson: "faça as telas para o web"): `apps/web/app/features/gestao`, mesma API e mesmas regras do app,
  rotas `/gestao`, `/gestao/estoque`, `/gestao/compra?insumoId=`, `/gestao/talhoes/:id` e `/gestao/talhoes/:id/lancar?planoId=`,
  item "Gestão da safra" no menu; talhões em tabela. FALTA: IA (o aviso de falta saiu em 21/12, ver abaixo). Não visto num aparelho.
- Gestão da safra editável (18/12, revisão do PR 4; o Alisson: "tem que dar para editar tudo isso"). `PUT|DELETE
  /v1/gestao/compras/:id`, `PUT|DELETE /v1/gestao/insumos/:id`, `PUT /v1/gestao/manejos/:id` (todas `@SoAdmin`).
  Insumo: nome (o antigo vira `insumos.apelidos`, o plano escrito com ele continua achando), grupo, unidade, mínimo e
  conversões; trocar a unidade de insumo com compra ou lançamento exige `fator` (unidades novas em 1 antiga) e converte
  compras, preço e doses lançadas numa transação (`UNIDADE_PRECISA_DE_CONVERSAO` sem ele). Compra "nova" com nome que já
  existe em outra unidade ou grupo: 409 `INSUMO_JA_EXISTE` (antes 10 t viravam 10 kg). A dose do PLANO é em kg/ha (adubo)
  ou L/ha (defensivo) e é convertida para a unidade do estoque (`fatorDaDose`: kg/t/g e L/mL sozinhos; outra unidade, como
  saco, só com `insumos.dose_por_unidade`, migração 0052; sem ele não baixa e o estoque mostra `semConversao`).
  `InsumoUsado.doseNoEstoque` é a dose do plano já na unidade do estoque (o "Confirmar" vem preenchido com ela).
  Confirmar o mesmo plano no mesmo talhão duas vezes ao mesmo tempo grava uma só (`pg_advisory_xact_lock` em
  `GestaoRepository.lancar`). Plano mais velho que a janela da cobertura (184 dias) e sem medida NÃO baixa estoque nem conta
  custo (antes contava o talhão inteiro). Lista de talhões da safra com busca e páginas de 20 (`useTalhoesDaSafra`, app e
  web). Visto só no painel web com a API local de demonstração.
- Gestão da safra com o que a fazenda documenta na John Deere (18/12, pergunta do Alisson: "se tiver na John Deere do
  cliente, deve vir?"). `manejoDaOperacao` (`packages/deere/src/manejos.ts`, puro) traduz uma operação de campo (plantio,
  aplicação, colheita, preparo; "carting" fica de fora) em manejo: cultura, variedade ou produtos (calda vira um insumo por
  componente, sem a água), dose média REAL e total, em L, kg ou sementes por hectare (`paraBase`: galão, libra, acre,
  milhares de sementes...; unidade desconhecida = nulo), e na colheita a produtividade em kg/ha (massa; bushel pelo peso da
  cultura) e a umidade. Aplicação é adubação se todo produto é `FERTILIZER` ou, sem tipo, se a dose é em massa (SUPOSIÇÃO).
  `DeereProvedor.manejosDasOperacoes(orgId, desde, jaLidos)` usa as MESMAS listas de operações por talhão que o resto já lê
  (nenhuma lista nova) e busca só a medição Result (`SeedingVarietiesResult`, `ApplicationRateResult`,
  `HarvestYieldResult`, com `Accept-UOM-System: METRIC` e, na colheita, `Accept-Yield-Preference: MASS`) das operações
  novas ou com `modifiedTime` mudado, até 150 por rodada (`MEDICOES_POR_RODADA`); 404 = manejo sem totais; outro erro =
  tenta na próxima rodada. `ManejosDaDeereService` roda no fim de cada rodada do `AreaOperacoesService` (a cada 6 h) e grava
  na tabela `manejos_da_deere` (migração 0053; uma linha por operação, safra atual), apagando o que a Deere não tem mais.
  Na gestão (`GestaoService`, repositório `@Optional()`): o talhão da Deere vira o do Talhio pela cópia
  (`TalhoesService.copiasNaDeere`); cada operação vira manejo `origem: 'john-deere'`, `situacao: 'feito'`; o total medido
  baixa o estoque (`Dose.totalReal`); o plano do MESMO serviço no talhão (`planoQueAOperacaoFez`: mais novo, começado até 3
  dias depois; pulverização e adubação valem uma pela outra) deixa de estimar ali; se o plano já foi confirmado à mão, a
  operação aparece mas não baixa de novo. Produto e variedade novos viram insumo sozinhos. Compras, preço, saldo e custo
  continuam do Talhio. Chamadas a mais: uma por operação nova ou mudada; fazenda que não documenta (a Mangueira) = zero.
  NÃO conferido com conta real: formas das respostas, se a lista traz `products`/`varieties` sem `embed`, os `unitId` em
  métrico, a colheita em massa e o `productType` dos totais. Testes usam os exemplos da documentação.
- Aviso de insumo acabando (21/12, pedido do Alisson): `AvisoDeInsumoService` (`gestao/aviso-de-insumo.service.ts`, textos
  em `aviso-de-insumo.ts`) roda a cada 15 min, só das 7h às 20h de Brasília, com a John Deere de verdade e `PUSH_ALERTAS`
  ligado, nas fazendas com alguma compra lançada (`GestaoRepository.fazendasComCompras`; demonstração fora). Insumo
  `emFalta` (saldo abaixo do que os planos ainda vão usar, ou abaixo do mínimo) vira UMA notificação (aba + push) com a
  chave `insumo:<id>` e o tipo `combustivel-baixo` (NUNCA tipo novo: app antigo recusa) e `destino: 'estoque'`
  (`Notificacao.destino`, opcional; derivado da chave ao ler; tocar abre `/gestao/estoque` no app, "Ver estoque" na web).
  Fecha sozinha quando o saldo volta a cobrir ou o insumo some; o mesmo insumo não avisa de novo antes de 24 h. Categoria
  nova `insumo` em `CategoriaDeAvisoSchema` (filtros de cada pessoa; `semAsDesligadas` separa insumo de combustível pela
  chave). Os que entraram em falta na rodada vão juntos numa mensagem ao grupo do WhatsApp, se o ajuste
  `avisoDeInsumoNoGrupo` (coluna `ajustes_da_fazenda.aviso_de_insumo_no_grupo`, migração 0054, ligado por padrão) estiver
  ligado e houver grupo; erro do WhatsApp não desfaz a notificação. Interruptor "Insumo acabando no WhatsApp" na Config >
  Relatórios (app e web). NÃO testado com push nem WhatsApp reais.
- Área do lançamento à mão sempre preenchida (18/12, o Alisson: "a área feita não deveria vir preenchida?"): vem a cobertura das máquinas no talhão e dia (`GET /v1/gestao/area-feita`); sem máquina com sinal no dia, vem a área do talhão inteiro (`areaDoTalhaoHa`), com o aviso dizendo de onde veio. No app e na web (`useFormularioDoManejo`, `AjudaDaArea`).
- Contrato de licença de API da John Deere (14/12, reunião com a John Deere Brasil; o contrato chega na semana de 21/12).
  (1) Privacidade e termos (cláusula 3.5.1): `apps/site` ganhou `/privacidade` e `/termos` (`routes/privacidade.tsx`,
  `routes/termos.tsx`, moldura `componentes/PaginaLegal.tsx` com a data da versão e o responsável: o EI do CNPJ
  34.563.971/0001-61), no prerender, no sitemap e no rodapé. O texto só afirma o que o código faz: o que é lido e escrito
  na John Deere, cada tabela que guarda dado de pessoa, fornecedores (AWS São Paulo, Anthropic sem treino, WhatsApp pelo
  Baileys, Expo/Apple/Google para push, Esri para a foto de satélite), fotos no S3, localização que só sai do aparelho
  ao salvar registro ou canto, voz pelo reconhecimento do SISTEMA do celular (o app não pede `requiresOnDeviceRecognition`:
  Apple/Google podem processar nos servidores deles; o áudio não vem ao Talhio), sem exclusão automática (os dados
  ficam enquanto a fazenda usar; cópias do banco somem em até 37 dias), pedido de exclusão por e-mail. Mudou coleta,
  guarda ou fornecedor: atualizar a política e `ATUALIZADO_EM`. App: `features/legal` (`LinksLegais`) no login,
  cadastro, convite e Config; web: `features/legal` na tela de entrar e na Config. (2) Plano de incidentes em
  `docs/RESPOSTA-A-INCIDENTES.md` (John Deere em até 24 h por apidevsupport@johndeere.com, chamado 4734914). (3) Marca
  (cláusula 6.2): o site só se refere à John Deere como "compatível com o John Deere Operations Center" e em texto
  corrido, sem logo; o menu diz "Compatibilidade"; o rodapé diz que não é feito, patrocinado nem endossado pela Deere.
  O vídeo da abertura (`1-soja`, pulverizador verde e amarelo que lembra máquina John Deere) foi tirado e VOLTOU no
  mesmo dia por decisão do Alisson ("vamos manter o pulverizador"), sabendo do risco com a cláusula 6.2. Sem vídeo, o
  fundo de fileiras agora é claro (a marca da abertura é escura). App e web: a Config diz o mesmo. FALTA:
  `public/og.png` ainda diz "Máquinas John Deere" e o lema antigo; a ficha das lojas (texto e capturas) não está no
  repositório e precisa da mesma revisão. Segurança conferida na produção em 14/12 (só leitura): ver a memória do projeto.
- Tela de importação depois de conectar a John Deere (18/12, pedido do Alisson: "uma tela de loading com um tratorzinho e
  embaixo as frases de importando informações, talhões etc., até a gente ter todos os dados"). Rota `/importando`
  (`ImportandoScreen`, feature `onboarding`; sem voltar por gesto). Abre quando a ligação fica `pronto` depois de uma ação
  da pessoa (`useAbrirImportacao` em `features/conexao`: concluir o login, escolher organizações ou "Já liberei"; nunca na
  demonstração), que antes invalida TODAS as consultas. `useImportacaoDaFazenda` espera as consultas de verdade das telas
  (máquinas com posição, talhões, implementos e o relatório de hoje) e cada frase vira check com o que chegou ("12
  máquinas, 9 com posição"); etapa que falha não segura a tela. Sai sozinha 1,4 s depois de tudo chegar (o onboarding cai
  no passo 2); depois de 60 s aparece "Entrar enquanto termina". `TratorAndando`: trator na passada, linha cheia atrás e
  tracejada na frente. O histórico de 12 meses NÃO é esperado (vem por trás; a tela diz isso). Só em desenvolvimento, a
  Config tem "Ver a tela de importação (dev)" (`/importando?previa=1`: busca tudo de novo e fecha sozinha como a de
  verdade). Volta para onde a pessoa estava (Config ou Primeiros passos, que pula para o passo 2 ao conectar). Não
  visto num aparelho.
- Conectar a John Deere pelo painel web, com a mesma tela de importação (18/12, o Alisson: "coloca no web a mesma coisa").
  `POST /deere/conexao/iniciar` aceita `{ destino: 'app' | 'web' }` (`IniciarConexaoSchema`); o destino vai DENTRO do
  `state` assinado e a volta do navegador (`/deere/callback`, aberta) só manda para `WEB_RETORNO_DEERE` (padrão
  `https://app.talhio.com.br/conexao-deere`) se a assinatura confere; senão, `talhio://deere`. Nenhum endereço vem
  de parâmetro solto (sem redirecionamento aberto). Web: feature `conexao` (`ConexaoDeere` na Config: conectar,
  escolher organizações, "Já liberei"), `/conexao-deere` (`VoltaDaDeereScreen`, conclui logado) e `/importando`
  (`ImportandoScreen`, tela cheia fora da casca; máquinas, talhões e relatório de hoje; a web não tem implementos),
  que volta ao caminho guardado em `sessionStorage` ao iniciar (`volta.ts`; padrão `/config`). `?previa=1` busca tudo
  de novo. O link "liberar acesso" da organização continua voltando para `talhio://` (no navegador a pessoa fecha a aba
  e clica em "Já liberei"). Conferido só com a API local de demonstração (que não tem John Deere para conectar).
- Excluir a conta e permissão da IA (22/12, exigências da App Store e do Google Play para ir à produção). (1) `POST
  /v1/conta/excluir { senha, apagarFazenda? }` (`apps/api/src/conta`, qualquer papel, 5/min): convidado apaga só o próprio
  login; o DONO precisa mandar `apagarFazenda: true` e apaga a fazenda inteira (WhatsApp, fotos e, por último, o banco).
  Códigos: `SENHA_INCORRETA`, `DONO_LEVA_A_FAZENDA`, `DEMONSTRACAO_NAO_SAI` (o dono da demonstração; os convidados dela
  podem), `CONTA_DO_SERVIDOR`, `EXCLUSAO_INCOMPLETA` (nada saiu do banco). Tabela nova com `org_id` SEM `onDelete:
  'cascade'` entra na lista de `ContaRepository.apagarFazenda` (há teste que cobra). Nada é apagado na John Deere. App:
  `features/conta` (`ExcluirConta`, em Config > Minha conta; tira também a fila de registros deste celular). Página
  `/excluir-conta` no site (o endereço vai na ficha do Google Play). (2) `AssistenteScreen` só monta a conversa depois
  da permissão (`features/assistente/permissao.ts`, por usuário, no aparelho; `PedirPermissao`; interruptor `PermissaoDaIa`
  em Minha conta). Mudou o fornecedor de IA ou o que é enviado: subir `VERSAO` ali e atualizar o texto e a política. NÃO
  visto num aparelho.
- Mapa 3D e relevo na web (29/12, pedido do Alisson: "podemos adicionar isso ao nosso web? um botão para ver em 3D?"): `GET /v1/relevo` (`apps/api/src/relevo`, `RelevoSchema` em `packages/shared/src/relevo.ts`) devolve a grade de altitudes em volta dos talhões (regiões de talhões vizinhos com 3 km de folga, no máximo 750 pontos de lado, em decímetros e como diferenças: a Mangueira dá 60 kB em gzip) e a altitude média, menor e maior de cada talhão. Fonte: Copernicus DEM GLO-30, aberto, lido por pedaços do bucket público da AWS (`CopernicusRelevo`, biblioteca `geotiff`; sem chave, sem tabela nova; cada região fica na memória da API; primeira leitura 2 a 3 s; fora do ar = 503 `RELEVO_INDISPONIVEL`). A média do talhão sai do dado original; o desenho usa a grade suavizada. Um ponto a cada 30 m, com erro de metros: compara talhões, NÃO serve para taipa nem nivelamento, e a tela diz isso. O crédito `CREDITO_DO_RELEVO` é exigência da licença. No mapa da web: botões "2D | 3D" e "Relevo" (`ControlesDoRelevo`, `useRelevo`); o terreno só é pedido quando alguém liga. `mapa-motor/relevo.ts` monta os quadros no navegador pelo endereço `relevo://` (altura para o 3D, desfeita até zero na borda; cor azul no baixo e vermelho no alto, recortada nos talhões). No 3D a altura é aumentada (`aumentoSugerido`: 30x na Mangueira, que é quase plana; botão "Real"); os metros escritos são sempre os verdadeiros. Com o Relevo ligado, as cores do que já foi feito somem, os nomes levam a altitude, o painel lista os potreiros (grupo do talhão ou o começo do nome) do mais alto ao mais baixo e "Baixar imagem" gera o PNG da fazenda inteira (`imagemDoRelevo.ts`). Conferido no navegador sem tela com os 227 talhões da Mangueira na API local; com a foto da Esri NÃO foi visto.
- Mapa 3D no aplicativo (29/12, o Alisson: "faça em ambos"): botão "3D" no mapa abre `/mapa-3d` (`Mapa3DScreen`, `useMapa3D`, `features/mapa`). A biblioteca de mapas do celular não desenha terreno, então a tela é uma `WebView` (`react-native-webview`, exige build novo) com a página `/mapa-3d-do-aplicativo` do painel (`MapaDoAplicativoScreen`), a mesma `MapaBase` da web. A página NÃO faz login nem chama a API: avisa `pronto`, o app lê `GET /relevo` e entrega talhões, máquinas e relevo por `window.receberDoApp` (só a parte que mudou); "Compartilhar imagem" devolve o PNG. Contrato em `packages/shared/src/mapa3d.ts`: a página muda sem loja e atende apps antigos, então campo novo é sempre opcional. ORDEM: publicar a API e a web ANTES do app. Endereço em `EXPO_PUBLIC_URL_DO_PAINEL`. Conferido no Chromium com tela de celular e os 227 talhões; NÃO visto num aparelho.
- 3D leve (29/12, o Alisson: "tá pesando muito, tem que ser leve"): o que travava eram os nomes dos talhões. Cada `maplibregl.Marker` no 3D lê a placa de vídeo de volta (`readPixels`) a cada quadro para saber se um morro o cobre: 227 nomes = 460 leituras por quadro. NUNCA usar `Marker` em quantidade no `MapaBase`: os nomes são elementos numa camada própria e só os à vista (até 40) são movidos. `m.on('mouseenter', camada)` também lê (por camada, a cada movimento do mouse): agora é UMA pergunta, com o mouse parado. Os quadros do relevo têm a conta por coluna feita uma vez e param no zoom 12 (altura) e 15 (cor); no 3D a nitidez vai até 1,25. Medir com `gl.readPixels` contado por quadro: parado e andando tem de dar zero.
- Limite do 3D (29/12, o Alisson: "tem que ter limite mesmo, no mapa, para não ter problema"): o 3D é só a fazenda (a região do relevo, 3 km em volta dos talhões). A foto usada nele é outra fonte, com `bounds` (`limite-foto`; a do mundo fica escondida), e termina numa névoa da cor do horizonte (`limite-nevoa`, quadro `nevoa`); fora dali nada é pedido. A câmera não sai (`transformCameraUpdate`) nem se afasta além de a fazenda caber (`setMinZoom`), e inclina até 70 graus. O 2D continua livre. Máquina fora da região não aparece no 3D: é no 2D.
- Névoa preta e ficha do talhão no 3D (29/12, o Alisson: "a névoa tem que ser preta e ir se fechando devagarinho" e "no app tem que mostrar as infos do talhão normalmente, só que com o relevo junto"): a névoa clara de 3 km virou preta e fecha em uns 10 km (`ALCANCE_DA_NEVOA`, `afastamento` em `relevo.ts`: distância até o retângulo dos talhões, cantos redondos); céu, fundo e horizonte são do MESMO preto (`COR_DA_NEVOA`), senão aparece borda. O terreno continua terminando a 3 km; a foto vai além, plana. Tela em pé inclina 50 graus em vez de 66. No aplicativo, tocar num talhão ou máquina do 3D abre o `PainelSelecao`, o mesmo do mapa normal, com a altitude (`altitude`), e o chão já feito é pintado: a página avisa `toque`, o app guarda a escolha e devolve `selecao` e `areaFeita` (contrato em `mapa3d.ts`). App que não manda `selecao` (builds até o 1.0.1 (40)/(16)) continua com a ficha pequena da página. Conferido no Chromium com tela de celular; o painel por cima da página NÃO foi visto num aparelho.
- Imagem com o satélite e PDF do relevo e da água (29/12, o Alisson: "tem que salvar com a imagem do satélite de fundo", "um PDF do mapa do relevo com a imagem de satélite com os dados de mais alto para mais baixo, além disso, da água também", "dizer que não é muito acurado porque a imagem é do dia tal"). (1) IMAGEM ("Baixar imagem" / "Compartilhar imagem", `imagemDoRelevo.ts`): feita no navegador, relevo translúcido sobre a mesma foto do mapa (`lerFotoDeSatelite` no motor), em JPEG; o aplicativo até o 1.0.1 (40)/(16) só compartilha PNG e recebe um PNG menor (`emPng`, pelo mesmo sinal da ficha: sem `selecao`). (2) PDF: `GET /v1/relevo/pdf` (`RelevoPdfService`, `relevo-pdf.ts`), feito no servidor e igual na web (legenda do relevo) e no aplicativo (botão "PDF" no topo do Mapa em 3D). Páginas: relevo sobre a foto da Esri, água, potreiros e talhões do mais alto ao mais baixo; área distante ganha as páginas dela (até 3). (3) ÁGUA (`AguaService`): Sentinel-2 do bucket público da AWS (`SentinelNaAws`, sem chave, pontos de 20 m), a passagem mais nova dos últimos 45 dias em que 80% dos talhões estão sem nuvem (ou a melhor de 10); 3 h na memória. O fundo da página é a foto DAQUELE dia. Classes: água à vista, solo molhado, escondido (nuvem) e `FECHADO` (planta fechada: o satélite não vê o chão). NUNCA escrever 0% de água em talhão de lavoura fechada: sai sem número no mapa e "fechada" na lista, porque arroz alagado fica assim. Sem imagem, o PDF sai sem a página da água e diz por quê; sem a foto da Esri, 503. A primeira geração leva uns 10 s. Os limites de cor da água foram os da prévia, NÃO conferidos em campo. `SATELITE_TILES` troca a foto de fundo (só para teste).

- Cores do relevo sumiam no iPhone (29/12, "o mapa do relevo não funciona aqui, só no web"): o quadro de cor usava a MESMA tela pequena para as cores e depois para o escuro em volta; o Safari guarda o `drawImage` para depois e a segunda escrita apagava a primeira. Regra: nunca reescrever um canvas que já foi usado como origem de `drawImage`. A página `/mapa-3d-do-aplicativo` roda no WebKit no iPhone: mudança em desenho por canvas é conferida lá, não só no Chromium (no Ubuntu: `apt install webkit2gtk-driver xvfb`, que dá o MiniBrowser por WebDriver).

- Botão "Água" no mapa (29/12, "e não tem o mapa da água também"): `GET /v1/relevo/agua` (`RelevoPdfService.agua`, contrato em `packages/shared/src/agua.ts`) devolve a MESMA leitura do PDF (mesmo dia, mesmos números) com um ponto a cada 20 m, só dentro dos talhões, em trechos repetidos (143 kB na Mangueira). No mapa da web e no 3D do aplicativo, "Relevo" e "Água" se alternam; a legenda abre com o dia da imagem, e o nome do talhão leva a parte com água à vista, "fechada" ou "nuvem", nunca 0% onde não dá para ver. No aplicativo a página pede (`aviso` `agua`) e ele busca; a página só mostra o botão a quem manda `agua` (mesmo nula), então precisa de versão nova do app. Celular em pé: o 3D abre mais perto e inclina 40 graus (metade da tela era céu preto).
- Água de outro dia e comparação entre dois (30/12, o Alisson: "Adiciona"): `GET /v1/relevo/agua/datas` lista os dias dos últimos 120 em que se vê metade dos talhões (na Mangueira, 15 dias; a primeira vez leva uns 10 s, depois só as passagens novas são abertas: `AguaService.vistos`; `promete` descarta pela ficha a passagem quase toda nublada ou que não pega a fazenda). `GET /v1/relevo/agua?dia=&antes=`: sem nada, a mais nova de cada talhão (a do PDF); `dia` = só aquela; `antes` compara (`compararAgua`, pontos em `PONTO_DA_COMPARACAO`, `Agua.comparacao`, `talhoes[].mudou` em hectares). REGRA: ponto com nuvem ou lavoura fechada num dos dois dias fica como "não dá para comparar", nunca vira água que saiu; solo molhado não conta como água. Com o arroz fechado sobra pouco para comparar (29/11 com 27/12: 932 de 5.596 ha): serve para antes de fechar. No mapa da web e no 3D do aplicativo, a legenda tem "Imagem de" e "Comparar com"; a página só os mostra a quem manda `datasDaAgua` (versão nova do app) e pede com o aviso `agua` + `dia`/`antes`. As linhas da ficha saem de `fichaDaAgua`. O PDF continua sempre na última imagem.
- Cabeçalho do 3D no aplicativo (29/12, "tem que cobrir"): o mapa passa por baixo dos cantos arredondados do `CabecalhoTela` (`CURVA_DO_CABECALHO`), e a página recebe `?topo=30` para descer os botões dela.
- Água: a imagem mais nova de CADA talhão e o histórico (29/12, aprovado pelo Alisson). (1) Sem data escolhida, `AguaService.daRegiao` não usa mais uma imagem para a fazenda toda: cada talhão sai da passagem mais nova que mostra 80% dele (ou, sem nenhuma, da que mais mostra, com metade ou mais), nos últimos 45 dias, juntando até 5 imagens (`imagemDeCadaTalhao`). `Agua.regioes` traz uma região POR DIA, só com os talhões daquele dia (o app antigo já mostra todas as datas na legenda), e `talhoes[].dia` diz o de cada um. No PDF o fundo e a água de cada talhão são do dia dele, e a lista ganhou a coluna "Imagem de". Medido na Mangueira: em 05/12 a regra antiga daria a imagem de 12/11; a nova usa 02/12, 29/11, 22/11, 12/11 e 09/11 (15 s na primeira leitura; 4 s quando uma imagem basta). Na escolha de datas da legenda é a opção padrão, "Mais nova"; comparar continua sendo sempre entre dois dias. (2) HISTÓRICO: `HistoricoDaAguaService` lê por trás (6 min depois de subir e a cada 6 h, só com a Deere ligada) cada passagem dos últimos 180 dias uma vez e guarda uma linha por talhão em `agua_dos_talhoes` (migração 0055; `v` nulo = nuvem naquele dia; talhão redesenhado é lido de novo). Primeira vez na Mangueira: 82 dias em 82 s. `GET /v1/relevo/agua/historico` (não abre imagem). "Teve água" = 10% do talhão ou mais com água à vista; imagem com a lavoura fechada não conta como imagem sem água (`aguaNoTempo`, `ondeAAguaMaisAparece` em `packages/shared/src/agua.ts`). Aparece na ficha do talhão (web e 3D do app) e na lista "Onde a água mais apareceu" da web, só com a Água ligada. Não separa chuva de irrigação.

Visual: o app usa a mesma marca do site (desde 10/11): verde lavoura (`cores.mata`), milho, folha,
algodão e papel nos tokens; fontes Outfit (`fontes.titulo/rotulo/rotuloLeve`) e Nunito Sans
(`regular/medio/semi/italico`), trocadas das condensadas porque o Alisson não gostou delas. Formas sempre arredondadas (pílulas, raios grandes, sem cantos retos). `Marca` é o
símbolo das passadas. As telas das abas e as de formulário/detalhe (máquina, importar, planejar, escala do plano) têm topo verde arredondado (`CabecalhoTela`, com `voltar` e `progresso` em passadas; barra de status clara enquanto em foco). Telas de mapa mantêm controles flutuantes redondos. Botões principais são pílulas de milho com texto `sobreMilho`. Toda cor e fonte vem de
`shared/theme/tokens.ts`. O app é só tema claro.

Fazenda de demonstração (17/11, para o revisor da Apple entrar sem conta John Deere): `DEMO_EMAIL` (opcional) é o e-mail
de uma conta que já existe (hoje `talhio.tester@talhio.com`); a fazenda dessa conta vira a de demonstração. Quem decide
é `DemonstracaoService` (`apps/api/src/demonstracao`, módulo global; resolve a fazenda pelo e-mail na subida, então a
conta precisa existir antes e a API reinicia depois de criar; a fazenda do administrador do servidor nunca vira
demonstração; sem `DEMO_EMAIL`, nenhuma é). O que muda nela: (1) `ProvedorPorFazenda` (`integracoes/deere`) manda cada
chamada de `PROVEDOR_MAQUINAS` ao `FakeProvedor` (dados de exemplo) se for a de demonstração e ao `DeereProvedor` nas
demais; os métodos opcionais da interface sempre existem nele e devolvem vazio/nulo quando a fonte da fazenda não os tem
(só é usado com a Deere ligada; com `DEERE_PROVEDOR=fake` o provedor é o `FakeProvedor` puro). (2) `ConexaoDeereService.estado`
devolve `{ modo: 'demonstracao', estado: 'pronto' }` e iniciar, concluir, escolher organização, conferir, desconectar,
diagnosticar, ativar aviso e `obterToken` são recusados com 403 `DEMONSTRACAO_SEM_DEERE`. (3) `WhatsappService`: estado
`indisponivel`, e pedir código, mandar texto/grupo/teste e desconectar são recusados (503 `WHATSAPP_INDISPONIVEL`).
(4) `fazendasProntas()` (sincronização, consumo, área, alertas) não inclui a demonstração. (5) A IA e o relatório funcionam
normalmente, porque só falam com o provedor. Não existe "excluir conta" na API ainda; quando existir, a demonstração
tem de recusar (e a Apple exige excluir conta dentro do app para apps com cadastro). Para ligar em produção: pôr
`DEMO_EMAIL` no segredo `talhio/api-env` e rodar `./infra/aplicar-segredos.sh` (ou recriar o contêiner com o env novo).

Publicação do site (17/11): o site estático fica no bucket S3 `www.talhio.com.br` e é servido por um CloudFront
(`E2FN50GAC4A7IH`, domínio `d3w3h26tb8hedp.cloudfront.net`, certificado ACM `talhio.com.br` + `www` em us-east-1, HTTP vira
HTTPS). No Registro.br, `www` é CNAME para o CloudFront; `talhio.com.br` (apex) é A para a EC2, onde o Caddy (`/srv/talhio-caddy/Caddyfile`)
emite o certificado e redireciona para `https://www.talhio.com.br`. Para publicar: `VITE_URL_DO_SITE=https://www.talhio.com.br pnpm build`
em `apps/site`, depois `aws s3 sync build/client s3://www.talhio.com.br --delete --exclude "video/LEIA-ME.txt" --exclude "media/*"` (o
`media/*` é o vídeo da abertura, que fica só no S3: sem o `--exclude` o sync o apaga) e `aws cloudfront create-invalidation --distribution-id
E2FN50GAC4A7IH --paths "/*"` (sem isso o CloudFront guarda a versão antiga por até 24 h). O vídeo é referido como `/media/hero/1-soja.*`
(`vite.config.ts`). Só a abertura e a troca do menu ao rolar têm animação; o resto da página é parado de propósito (público do campo).

- Implemento é criado na John Deere e vai no plano (07/12, decisão do Alisson, confirmada no fim do dia; a anotação anterior, que dizia "fica só no Talhio", estava errada): cadastrar um implemento cria também no cadastro de equipamentos da John Deere (`DeereProvedor.criarImplemento`, corpo `@type` + `name` + `model`, escopo `eq2`, id guardado em `implementos.externo_id`), e o plano, que segue sendo enviado só pelo botão, leva o implemento que está em cada máquina (`CAMPOS_DO_IMPLEMENTO`: tenta `equipmentImplementUris`, depois `implementUris`, depois sem implemento; nenhum dos dois nomes foi provado num envio real). NÃO tirar isso. O que o Talhio cria lá não dá para apagar pela API (DELETE devolve 400 "has a Controlling Organization", PATCH devolve 403): só arquivando ou removendo no Operations Center.
- Várias fotos por registro (07/12, pedido do agrônomo da Mangueira): `NovoRegistro.fotos` (até `FOTOS_MAXIMAS_POR_REGISTRO` = 5; `foto` única segue valendo para app antigo), `RegistroDeCampo.qtdFotos`, `GET /v1/registros/:id/foto?n=` (0 = primeira). Coluna `fotos_qtd` (migração 0050, preenche 1 onde já havia foto); chave da primeira `<org>/<id>.jpg`, das outras `<org>/<id>-<n>.jpg`. Foto ruim recusa o registro todo; falha no armazém desfaz tudo. Limite do corpo de `/v1/registros` subiu para 20 MB. App: miniaturas com × na tela de novo registro; cartão do mapa mostra a primeira com "+N"; tocar abre a galeria (passa de foto em foto).
- Implementos no app (07/12): sem botão "Sincronizar" (os da John Deere entram sozinhos, ver commit fc736c6). A tela da máquina não tem mais o campo "Largura do implemento": a largura vem do implemento escolhido. O passo 5 do onboarding virou "Confira os implementos" (`PassoImplementos`: lista com a largura editável de cada um). Registro aberto no mapa = folha embaixo (`PainelDoRegistro`) por cima do painel, com "Ver detalhes" para `/registro/[id]`. Ao escolher o implemento da máquina, o cache da máquina é atualizado na hora (`useMudarImplementos.colocar`).
- Editar plano salvo (07/12, pedido do Alisson: voltar nos passos do plano): `PUT /v1/planos/:id` (`@SoAdmin`, mesmo corpo do POST; refaz a tarefa na escala do dia de início; 409 `PLANO_JA_ENVIADO` se algum talhão já foi enviado à John Deere; envios recusados antes são apagados). No app, `/planejar?talhaoId=&planoId=` abre o formulário preenchido ("Salvar alterações"); o botão "Editar plano" fica na escala do plano e "Editar este plano" no plano recém-salvo. O formulário recebe o plano em `useFormularioDoPlano(..., inicial)`.
- Mapa menos poluído (07/12, retorno do agrônomo da Mangueira: "nomes dos quarteirões e das áreas poluem"): o mapa mostra o NOME CURTO do talhão (`nomeCurtoDoTalhao`: tira o grupo do começo, "POTREIRO 12 - Q9" vira "Q9"); a porcentagem feita só no talhão selecionado; afastado (menos de `ESCALA_DOS_GRUPOS` pontos por 0,01° de longitude, medido pela projeção em `useRotulosQueCabem`) mostra um rótulo por GRUPO no lugar dos talhões, e tocar nele enquadra o grupo (`rotulosDeGrupo`, id `grupo:<nome>`). Rótulos menores (24 pt, no máximo 24 ao mesmo tempo) e contornos mais finos e translúcidos nos talhões não selecionados. "Novo plano" e "Registrar" somem com cartão de registro ou painel de seleção aberto. Falta: botão para escolher nome, área ou nenhum.
- Texto do microfone no iPhone (04/12, a Apple recusou o envio 1.0.0 (27), erro 90683): `microphonePermission: false` no
  plugin do `expo-image-picker` APAGA `NSMicrophoneUsageDescription` (e bloqueia `RECORD_AUDIO` no Android), mesmo com o
  `expo-speech-recognition` e o `infoPlist` pedindo. O plugin leva o mesmo texto do microfone; nunca voltar para `false`.
  Conferir com `npx expo config --type introspect`.

- Ritmo das leituras na John Deere (05/12 à noite, decisão do Alisson, substitui os 2 min do mesmo dia): com alguém
  olhando a máquina, posição (andando ou parada há pouco), caminho de hoje e estado do aparelho a cada 30 s (é o ritmo
  em que a Deere entrega posição nova); sem rastro há mais de 5 min o caminho vai a 1 min; sem sinal há mais de 30 min,
  posição a 60 s, caminho e estado a 5 min. Horas com a chave ligada (10 min) e horímetro (15 min) NÃO aceleram com
  plateia. Estimativa para a Mangueira: cerca de 2 milhões de chamadas por mês (o sandbox permite 150 mil).

- Registros de campo na web (19/12, o Alisson: "não estão aparecendo"): feature `registros` em `apps/web` (rota
  `/registros`, no menu da conta com o ícone de atenção): lista do mais novo ao mais antigo com busca (texto, pessoa,
  talhão) e filtro por tipo, fotos em miniatura (baixadas com o login, `URL.createObjectURL`) que abrem grandes uma a
  uma, "Ver no mapa" e "Apagar" (quem registrou ou administrador). No mapa, um ponto vermelho por registro (a mesma cor
  do app, camada `registros` do `MapaBase`), clicar abre o cartão no painel; filtro "Registros de campo";
  `/mapa?registro=<id>` abre no ponto (o `foco` pedido antes de o mapa carregar agora espera o `load`). REGISTRAR
  continua só no aplicativo (precisa do GPS do celular). Conferido com a API local de demonstração.
  Na mesma leva (o Alisson: "coloca o tratorzinho no web também, para diferenciar"), as máquinas do `MapaBase` da web
  ficaram como no app: círculo na cor do estado (16/14/8 px, auréola em quem trabalha) com o desenho do tipo por cima
  (`mapa-motor/imagens/maquina-*.png`, CÓPIA dos PNG do app; mudou lá, mude aqui). `MaquinasGeo.tipo` escolhe o desenho.

## Referências

- O que a API da John Deere entrega, limites e links: [docs/JOHN-DEERE-API.md](./docs/JOHN-DEERE-API.md).
- Contexto do produto, decisões e escopo: [docs/CONTEXTO.md](./docs/CONTEXTO.md). Leia antes de propor mudanças de escopo.
- Guia de arquitetura: https://claude.ai/artifact/UviBkLA9dM7FAsjr614Lmh
- Protótipo das telas: https://claude.ai/artifact/7QHUAKkZynNw8p6x9GjDAj
## Publicar em produção (o caminho real, 09/12/2026)

Quando o Alisson pedir "publica", "manda para produção" ou parecido, o comando é **`./infra/publicar-producao.sh`**:

- `./infra/publicar-producao.sh estado`: mostra o que está no ar (imagem da API, saúde, data do painel web). Não muda nada.
- `./infra/publicar-producao.sh api`: monta a imagem do ÚLTIMO COMMIT, envia ao ECR, faz cópia do banco no servidor,
  guarda a imagem anterior, troca o container `talhio-api` na EC2 e confere a saúde. Se a API não subir, volta sozinho.
- `./infra/publicar-producao.sh web`: monta o painel (`apps/web`) do último commit, envia ao S3 e limpa o CloudFront.
- `./infra/publicar-producao.sh tudo`: API e depois web.
- `./infra/publicar-producao.sh voltar`: a API volta para a imagem anterior.

Regras: (1) só vai o que está COMMITADO; mudança sem commit fica de fora e o roteiro avisa. Antes de publicar, rodar
typecheck e os testes do que mudou, e commitar. (2) **Nunca** usar `infra/publicar.sh` para isso: ele cria ECS Express e
RDS cobrados por hora e não atualiza `api.talhio.com.br`. (3) O app do celular não é publicado por aqui: ver
"Publicar o aplicativo nas lojas", abaixo. (4) Segredos de produção ficam em `~/talhio-api.env` no servidor; não imprimir.
- Ícones de máquina novos no mapa (19/12, o Alisson mandou `talhio-icones-maquinario`): desenhos COLORIDOS vistos de cima
  (PNG de 128 px, reduzidos dos de 512) em `mapa-motor/imagens/maquina-*.png` do app e da web (cópia; mudou lá, mude
  aqui). Saiu o círculo colorido atrás do desenho: o estado do backend (trabalhando verde `folha`, parada amarelo,
  sem sinal cinza e o desenho apagado) virou um pontinho com borda branca no canto de baixo à direita; a selecionada
  ganha um anel. A propriedade do ponto é `desenho` (não mais `tipo`): trator com implemento de plantio usa
  `trator-plantadeira`. O pacote também tinha trator articulado e veículo de apoio, que NÃO entraram (o backend só
  conhece trator, pulverizador e colheitadeira). Os ícones de máquina das listas e cartões (`Icone`) não mudaram.
  Máquinas perto umas das outras (o Alisson: "não tá legal quando tem 2 tratores próximos"): o grupo agora junta a
  menos de 44 pt (o desenho tem uns 40) e é uma base branca redonda com o trator dentro, o pontinho do estado mais
  importante no mesmo canto da máquina sozinha e a quantidade no canto de cima à direita (não mais solta embaixo).
  21/12, o Alisson: "não tem que ter o círculo branco, somente o carrinho": saíram a base branca do grupo, o anel
  branco da selecionada e a auréola de quem trabalha. Selecionada = desenho um pouco maior + tracejado em volta
  (`imagens/selecao-tracejada.png`, branco com borda escura). Como o desenho não tem fundo, um círculo INVISÍVEL
  (`maquinas-toque`, raio 20) segura a área de toque de cada máquina e grupo.
- Organização das configurações (21/12, o Alisson: "temos que ter configurações dentro da notificação" e "as configurações têm coisas separadas"). (1) NOTIFICAÇÕES em duas abas, "Avisos" (a lista, com "Limpar") e "Ajustes" (`AjustesDosAvisos`, feature `notificacoes`): "No meu celular" (`AvisosQueRecebo`, por pessoa) e, só para administrador, "No grupo do WhatsApp" (grupo atual com atalho para a Config, `ResumoSemanal` e `AvisoDeInsumo` de `features/ajustes`). `/notificacoes?aba=ajustes` abre direto nos ajustes. A tela e a rota `filtros-das-notificacoes` saíram. (2) CONFIG virou uma lista por assunto (`GrupoDeAjustes`/`LinhaDeAjuste` em `features/config/components/ListaDeAjustes.tsx`), cada linha abre uma tela: Conexões (`/config/john-deere`, `/config/whatsapp`, com selo de pronto/falta), Avisos (abre a aba Ajustes das notificações), Fazenda (`/config/diesel`, Pessoas da fazenda), Cadastros (Implementos = `/maquinas?aba=implementos`, Talhões arquivados), Ajuda e conta (Rever os primeiros passos, `/config/conta`). As telas de cada item estão em `features/config/screens/SecoesDaConfig.tsx`; rotas em `src/app/config/`. Atalhos "Conectar o WhatsApp na Config" vão para `/config/whatsapp`. (3) MENU DA CONTA: grupo "Trabalho" (Talhões, Planos, Gestão da safra, Registros de campo), depois Configurações e "Sair da conta" (único lugar de sair; saiu da Config). Pessoas da fazenda foi para a Config. A tela Planos ganhou o botão "Novo plano". O guia da IA (`instrucoes.ts`) acompanha. Proposta aprovada em https://claude.ai/artifact/K5psJ3nJxGtFszCTTS4Gma. Passa no typecheck; NÃO visto num aparelho.
- App sem sinal (22/12, o Alisson: "vamos fazer", item 1 do levantamento de melhorias). (1) DADO FICA NA TELA: hook de
  leitura devolve `erro: erroSemDados(query)` (`shared/lib/consulta.ts`), que só é erro quando não há dado nenhum; a
  tela com dados passa `consultas={[chave]}` ao `CabecalhoTela` (ou usa `AvisoDadosGuardados`) e aparece "Sem sinal.
  Dados de 14:32". Hook novo segue isso: NUNCA `erro: query.error` numa tela que troca o conteúdo pelo erro. Conexões
  (John Deere, WhatsApp) e histórico da IA seguem como antes. `queryClient` usa `networkMode: 'always'`: sem internet
  falha na hora em vez de ficar em espera; `apiClient` desiste de leitura com mais de 45 s. (2) ABRIR SEM INTERNET:
  `shared/lib/cacheGuardado.ts` grava as consultas da lista `GUARDAR` num arquivo por usuário (pasta de cache; no
  máximo a cada 60 s e ao sair da tela) e as devolve ao entrar; vale 7 dias e só para a mesma versão do app; Início,
  escala e relatórios só voltam no MESMO dia (a tela diz "hoje"); sair da conta apaga. Linhas AB, coberturas, caminhos
  e conversa da IA não são guardados. (3) FILA DE REGISTROS (`features/registros/fila.ts`): todo registro é gravado no
  celular primeiro e enviado por trás (ao salvar, quando a rede volta, ao abrir o app e a cada 60 s); recusa do
  servidor para as tentativas e a pessoa decide; `RegistrosNaFila` (Início e mapa) e `CartaoNaFila` (lista). Sair da
  conta NÃO apaga a fila. `NovoRegistro.id` (UUID do app; o mesmo id não duplica) e `criadoEm` (a hora do campo; fora
  de 60 dias ou no futuro vale agora): sem a API nova publicada, o registro vai com a hora do envio e um reenvio pode
  duplicar. Sem biblioteca nova. A lógica foi conferida com simulação e a API com testes; NADA visto num aparelho.
- Menos passos no dia a dia (22/12, item 3 do levantamento). (1) INÍCIO: bloco "Precisa de atenção" (`PrecisaDeAtencao`,
  some sem pendência): até 2 avisos abertos (`useAvisosAbertos` de `features/notificacoes`; sem `sem-sinal`; aviso de
  máquina vale 24 h, porque falha não tem "passou") e, para administrador, "Confirmar a escala de hoje". Saíram o botão
  "Perguntar à IA" (o campo e a aba ficam) e os atalhos de talhão e importação, que foram para Talhões > "Adicionar";
  fazenda SEM talhão ainda vê "Importar" e "Desenhar" no Início. (2) QUEM SÓ CONSULTA não vê botão que a API recusa:
  `useSouAdmin()` (`shared/lib/sessao.ts`) é o jeito único de perguntar; botão novo que chama rota `@SoAdmin` segue isso.
  A IA também não oferece a essa pessoa atalho para tela de criar (`SO_DO_ADMIN` em `assistente/atalhos.ts`).
  (3) RELATÓRIOS: "Enviar ao grupo" e "PDF" num rodapé fixo; `MaisDetalhes` recolhe dia a dia, operações, operadores,
  turnos, planos e cobertura; resumo, destaques, indicadores, máquinas, talhões e diesel ficam à vista. (4) REPETIR
  PLANO: Início ("Repetir o último") e cada plano da lista ("Repetir") abrem `/novo-plano?repetirId=`, com o talhão do
  plano já escolhido; `repetirId` segue por linha AB e talhão novo até `/planejar`, que cria um plano NOVO
  (`paraRepetir`, `planos/repetir.ts`: começa hoje, sem o recado; os outros talhões só vêm se o talhão for do plano).
  (5) FILTROS DO MAPA guardados no aparelho por usuário (`mapa/filtros.ts`), o que muda a regra de 24/11 de valer só com
  o app aberto. NADA disto foi visto num aparelho.
- Números da IA na tela antes de o modelo escrever (22/12, decisão do Alisson: manter o Haiku e corrigir a demora): pergunta clara (como foi hoje/ontem/a semana/um mês, qual máquina mais gastou/trabalhou/fez área/ficou parada, compare as máquinas, o que melhorar) tem o começo da resposta escrito pelo SERVIDOR (`assistente/abertura.ts`, puro: `pedidoDeAbertura` só aceita pergunta em que TODA palavra é conhecida; `escreverAbertura` monta a frase e a tabela) e mandado em `chat.trecho` assim que os dados são lidos; o modelo recebe `continuacaoDa(...)` e escreve só a análise embaixo. Vale para o app já instalado (é o mesmo texto da resposta). Palavra fora da lista = o modelo responde inteiro, como antes. Quem foi "o que mais gastou" sai da ordem dos dados, não do modelo. Linha recusada pela conferência não fecha mais a `PortaDeLinhas` (as seguintes continuam saindo) e, quando o começo já respondeu ou são até 2 tópicos, ela só é tirada, sem segunda resposta. Falha passageira do modelo (`outro`, `limite`) deixa a resposta só com o começo; chave, crédito e modelo continuam dando erro. `ANTHROPIC_RACIOCINIO` passou a ter `low` de padrão (com `none` o Haiku mostra o raciocínio no texto). O log diz `números na tela em X ms` e o MOTIVO de cada número recusado. `maiorParada.talhaoNome` só vem no relatório de hoje com a máquina parada agora (antes era o talhão atual da máquina, mesmo num mês passado). Medido no Mac com o Haiku e a fazenda de demonstração (15 respostas): resposta completa de 9,6 s para 5,0 s, números na tela em menos de 0,1 s no servidor. A conferência entende nome de máquina pela metade ("8R 370", "330, 370 e 410") e queda sem o sinal ("28,6 ha a menos" = `diferenca` -28,6).
- Comparação do relatório do mês (22/12): mês fechado é comparado com o mês anterior INTEIRO (antes, novembro só com 1 a 30 de outubro); mês em andamento segue contra os mesmos primeiros dias do anterior (`intervalosDo`, `relatorios/periodos.ts`).
- OpenAI no assistente, para teste (22/12, pedido do Alisson: acha a resposta deles mais rápida): `IaOpenAi` (`assistente/modelo-openai.ts`, Responses API, SDK `openai`) ao lado do `IaAnthropic`, com as mesmas ferramentas, limites, conferência e linha de log. Quem responde sai de `IA_FORNECEDOR` (`anthropic`, o padrão, ou `openai`), com `OPENAI_API_KEY`, `OPENAI_MODELO` (padrão `gpt-6.1-terra`) e `OPENAI_RACIOCINIO` (none | low | medium | high; padrão low); `ANTHROPIC_RACIOCINIO` faz o mesmo no Claude (padrão low; medium é o do modelo; none desliga o raciocínio); vale também para a tradução das falhas. Sem a chave do fornecedor escolhido a IA fica desligada: nunca troca sozinha. Cuidados do formato: `store: false`, a saída do modelo volta INTEIRA na rodada seguinte (raciocínio cifrado e `phase`), texto com `phase: 'commentary'` não é resposta, parâmetro opcional vazio é tirado do pedido (`semVazios`), e as marcas de cache exigem GPT-5.6 ou mais novo. `pnpm --filter @talhio/api comparar-ia` compara os modelos nas mesmas perguntas (tempo, números recusados, custo), só com a fazenda de demonstração; as respostas ficam em `apps/api/comparacao-ia.log`. ANTES de ligar em produção: a política de privacidade do site (`routes/privacidade.tsx`) cita só a Anthropic e precisa da OpenAI, e a `OPENAI_API_KEY` entra na lista de segredos.
- Convite por e-mail, pelo Resend (23/12, pedido do Alisson): ao convidar, `EquipeService.convidar` manda o código à pessoa (`auth/convite-email.ts` monta o texto; `apps/api/src/email` envia, sem biblioteca, e só `resend.ts` conhece o fornecedor: outro e-mail usa `ENVIADOR_DE_EMAIL`). `ConviteCriado.emailEnviado`; e-mail que não sai (sem chave, recusa, 8 s) NÃO desfaz o convite: a tela diz e mostra o código, como antes. Da fazenda de demonstração nada sai. Variáveis `RESEND_API_KEY`, `EMAIL_REMETENTE` (padrão `convites@talhio.com.br`; domínio verificado no Resend) e `EMAIL_RESPOSTA`; em produção, `./infra/ligar-email.sh` e depois `./infra/aplicar-segredos.sh`. O convite continua sendo aceito só pelo aplicativo. Ligado em produção em 23/12 (chave no segredo e em `~/talhio-api.env`; e-mail de teste aceito pelo Resend). No mesmo dia a `ANTHROPIC_API_KEY` do segredo foi igualada à do servidor: as 24 variáveis batem nos dois lados. Trocou uma chave direto no servidor, troque também no segredo, senão o `aplicar-segredos.sh` traz a antiga de volta.

- Links do aplicativo no site (29/12, pedido do Alisson, app aprovado nas duas lojas): botões "Baixar na App Store" e "Baixar no Google Play" SÓ no rodapé (na abertura, por cima do vídeo, o Alisson achou poluído e mandou tirar no mesmo dia; `componentes/Lojas.tsx`; endereços em `lojas`, `app/site.ts`), e nos dados estruturados (`installUrl`).
- PDF do relatório com roscas e barras (29/12, pedido do Alisson: "mais bonito, com esse tipo de gráfico circular"): mesmos desenhos do painel, feitos no pdfkit (`relatorio-pdf.ts`: `desenharAnel` = uma fatia de um total, `desenharRosca` = partes, `linhaDeBarra` = ranking com a maior em milho). Roscas de tempo (parada x demais horas; some se a parada passa do total de horas) e de área dentro/fora dos talhões; quatro rankings de máquinas (6 por cartão, o resto na tabela; com uma máquina só, nenhum); "Diesel com a máquina parada" com anel e até 12 máquinas; horas por turno em barra dividida; planos em cartões com anel (substituem a tabela); operações em rosca (`COR_DA_OPERACAO`: a cor é da operação, nunca da posição). Em amarelo é quem lidera a lista, não mais a máquina que mais parou. Prévia: `SALVAR_PDF=<pasta> npx vitest run src/relatorios/relatorio-pdf.spec.ts` em `apps/api` (`relatorio-exemplo.ts`, números inventados).

## Publicar o aplicativo nas lojas (22/12, pedido do Alisson: "sem passar pelo Expo, que é pago")

`./infra/publicar-app.sh`, no Mac dele (Xcode e Android Studio; nada de EAS):

- `teste [ios|android]`: compila a `main` do GitHub numa cópia à parte (git worktree), com o próximo número de build que a
  loja aceita, e envia ao TestFlight (todos os grupos) e ao teste INTERNO do Google Play (decisão do Alisson em 22/12; em 29/12 ele pediu o FECHADO; para o
  fechado, `PLAY_FAIXA_DE_TESTE=alpha`).
- `producao [ios|android]`: NÃO compila; promove o último build de teste para a App Store (revisão da Apple, entra no ar
  sozinho) e para a produção do Google Play. Só com o pedido explícito do Alisson.
- `fichas [ios|android]`: preenche a ficha das lojas (`infra/fichas-das-lojas.mjs`) com os textos de `docs/lojas/ficha-pt-BR.md`
  e as imagens de `docs/lojas/imagens` (aprovadas pelo Alisson em 22/12), sem enviar para revisão. Só com os textos aprovados
  por ele. Contato e login dos revisores da Apple em `~/.talhio-lojas/revisor.env` (`REVISOR_NOME`, `REVISOR_SOBRENOME`,
  `REVISOR_TELEFONE`, `REVISOR_DEMO_LOGIN`, `REVISOR_DEMO_SENHA`), nunca aqui. Na App Store rodou de verdade em 22/12; o Google Play recusou
  gravar sem enviar para revisão, então lá a ficha só vai junto com o envio (com o ok do Alisson). As respostas dos
  formulários das lojas estão em `docs/lojas/formularios-de-privacidade.md`.
- `estado`: o que está em cada loja. `compilar`: só confere se compila. `preparar`: guarda as chaves, uma vez.

As chaves ficam em `~/.talhio-lojas`, fora do repositório (que é PÚBLICO); nunca imprimir nem commitar. Número de build e
versão não são mexidos na mão: se a versão do `app.json` já saiu na App Store, o roteiro usa a seguinte. A conversa com as
lojas está em `infra/lojas.mjs` (sem dependências). A chave do Android tem de ser a MESMA dos builds antigos do EAS, senão
o Google Play recusa. Rodado de verdade em 22/12: Android 1.0.0 (14) no teste
interno e iOS 1.0.0 (38) no TestFlight. `producao` rodou de verdade em 22/12: iOS 1.0.0 (39) em
revisão na App Store; no Google Play, app nunca publicado só aceita RASCUNHO pela API (o roteiro grava assim, com a ficha
junto se `COM_FICHA=1`) e o primeiro envio para revisão foi pelo Play Console (Visão geral da publicação). A senha da conta
de demonstração dos revisores se troca com `./infra/senha-da-demonstracao.sh`. A API do Google Play usa a
conta de serviço `talhio-publicar`, convidada no Play Console.

- Landsat no mapa da água, pronto mas DESLIGADO (30/12, o Alisson: "Landsat + sentinel o que daria" e "faça e me mostre"; o Mário quer acompanhar a água a cada 1 ou 2 dias). `apps/api/src/relevo/landsat.ts`: `LandsatNoPlanetary` (Landsat 8 e 9, Collection 2 nível 2, pelo Planetary Computer da Microsoft, sem conta: catálogo STAC + chave de leitura pública que vale 1 h; pontos de 30 m; os dois satélites passam em dois dias seguidos a cada 8) entrega as leituras com os nomes e a escala do Sentinel-2, e `VariosSatelites` junta as fontes (a principal falhar é erro; a outra fora do ar só deixa de somar; `Passagem.fonte` diz de quem é). Liga com `AGUA_LANDSAT=1`. Medido nos 227 talhões da Mangueira, 01/10 a 29/12/2026: imagem limpa por talhão de 10 (uma a cada 9 dias) para 14 (uma a cada 6); em 21/11 a imagem de quase todo talhão era de 9 dias antes e passava a ser do próprio dia. POR QUE FICOU DESLIGADO: nos dias em que os dois passaram juntos, a regra da água (`verde > curta`) não dá o mesmo resultado. 22/11: 189 ha de água à vista no Sentinel-2 e 33 no Landsat (ele vê "solo molhado" nos mesmos lugares); 07/12: 33 ha no Sentinel-2 e 92 no Landsat. São pontos escuros de lavoura com lâmina, onde o verde e o infravermelho curto ficam quase iguais e 100 de diferença entre os sensores vira a conta. Trocar ganhos ou o limite não acertou os dois dias. Onde os dois concordam: talhão seco (20 e 28/10: nenhum dos dois viu água) e "água OU solo molhado em 10% do talhão" em 22/11 (17 talhões nos dois, nenhum só num). Ligado como está, o histórico e a comparação entre dias misturariam os dois e mostrariam água entrando e saindo que é só troca de satélite. Antes de ligar: mostrar de que satélite é cada leitura, não comparar dias de satélites diferentes e contar "molhado" (água + solo molhado) em vez de só água à vista, ou conferir em campo qual dos dois acerta. O crédito (`CREDITO_DA_AGUA`) ainda só cita o Sentinel-2: ligar exige citar "Landsat, USGS". Em produção o servidor precisa alcançar `planetarycomputer.microsoft.com` e `landsateuwest.blob.core.windows.net`.
