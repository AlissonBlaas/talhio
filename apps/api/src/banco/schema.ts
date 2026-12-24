import type { FazendaImportada, InsumoDaOperacao, MarcaDoRefeito } from '@talhio/deere';
import { boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

/**
 * Tabelas do Talhio. Toda tabela de dados tem `org_id`: é por ele que cada fazenda só enxerga o que é dela.
 * Depois de mudar este arquivo, gere a migração: `pnpm --filter @talhio/api banco:gerar`.
 */

const criadoEm = () => timestamp('criado_em', { withTimezone: true }).notNull().defaultNow();

export const organizacoes = pgTable('organizacoes', {
  id: text('id').primaryKey(),
  nome: text('nome').notNull(),
  criadoEm: criadoEm(),
});

export const usuarios = pgTable(
  'usuarios',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id),
    nome: text('nome').notNull(),
    /** Sempre em minúsculas. */
    email: text('email').notNull().unique(),
    /** `scrypt$sal$hash`. A senha em texto nunca é guardada. */
    senhaHash: text('senha_hash').notNull(),
    /** admin = pode tudo na fazenda; leitura = só consulta. */
    papel: text('papel', { enum: ['admin', 'leitura'] }).notNull().default('admin'),
    /** false = conta nova esperando a nossa aprovação: existe, mas não consegue entrar. */
    ativo: boolean('ativo').notNull().default(true),
    /** Dono da fazenda (um por organização): o único que convida, remove e muda o acesso das pessoas. */
    dono: boolean('dono').notNull().default(false),
    criadoEm: criadoEm(),
  },
  (t) => [index('usuarios_org_idx').on(t.orgId)],
);

/** Convites para entrar numa fazenda. Somem ao serem aceitos, cancelados ou vencidos. */
export const convites = pgTable(
  'convites',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id),
    /** Sempre em minúsculas. A conta criada pelo convite usa este e-mail. */
    email: text('email').notNull(),
    papel: text('papel', { enum: ['admin', 'leitura'] }).notNull(),
    /** SHA-256 do código. O código em si não fica no banco. */
    codigoHash: text('codigo_hash').notNull().unique(),
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [index('convites_org_idx').on(t.orgId)],
);

export const sessoes = pgTable(
  'sessoes',
  {
    /** SHA-256 do token de renovação. O token em si não fica no banco. */
    tokenHash: text('token_hash').primaryKey(),
    usuarioId: text('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [index('sessoes_usuario_idx').on(t.usuarioId), index('sessoes_expira_idx').on(t.expiraEm)],
);

/** Conversas com o assistente. São de quem perguntou: outro usuário da mesma fazenda não as vê. */
export const conversas = pgTable(
  'conversas',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id),
    usuarioId: text('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
    titulo: text('titulo').notNull(),
    criadoEm: criadoEm(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('conversas_usuario_idx').on(t.usuarioId, t.atualizadoEm)],
);

export const mensagens = pgTable(
  'mensagens',
  {
    id: text('id').primaryKey(),
    conversaId: text('conversa_id').notNull().references(() => conversas.id, { onDelete: 'cascade' }),
    papel: text('papel', { enum: ['usuario', 'assistente'] }).notNull(),
    texto: text('texto').notNull(),
    /** Botões que a resposta ofereceu (telas do aplicativo). Nulo nas perguntas e nas respostas sem botão. */
    atalhos: jsonb('atalhos').$type<{ rotulo: string; rota: string }[]>(),
    /** Ordem dentro da conversa (o relógio sozinho empata quando pergunta e resposta são gravadas juntas). */
    ordem: integer('ordem').notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [index('mensagens_conversa_idx').on(t.conversaId, t.ordem)],
);

type Contorno = { type: 'Polygon'; coordinates: [number, number][][] };
type Ponto = { lat: number; lng: number };

/** Talhões criados no app. (Os que vêm da John Deere são lidos do provedor, não ficam aqui.) */
export const talhoes = pgTable(
  'talhoes',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id),
    nome: text('nome').notNull(),
    cultura: text('cultura'),
    areaHa: doublePrecision('area_ha').notNull(),
    /** GeoJSON Polygon. Vira coluna PostGIS quando precisarmos de consulta espacial no banco. */
    contorno: jsonb('contorno').$type<Contorno>().notNull(),
    /** Id do mesmo talhão no Operations Center, quando o administrador mandou criar lá. Nulo = só no Talhio. */
    deereId: text('deere_id'),
    criadoEm: criadoEm(),
  },
  (t) => [index('talhoes_org_idx').on(t.orgId)],
);

/** Linhas AB criadas no app. */
export const linhas = pgTable(
  'linhas',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id),
    /** Pode apontar para um talhão do provedor, por isso não é chave estrangeira. */
    talhaoId: text('talhao_id'),
    nome: text('nome').notNull(),
    a: jsonb('a').$type<Ponto>().notNull(),
    b: jsonb('b').$type<Ponto>().notNull(),
    direcaoGraus: doublePrecision('direcao_graus').notNull(),
    padraoDaFazenda: boolean('padrao_da_fazenda').notNull().default(false),
    criadoEm: criadoEm(),
  },
  (t) => [index('linhas_org_idx').on(t.orgId)],
);

/** Escala do dia: quem opera cada máquina, em que talhão e fazendo o quê. Uma linha por máquina e dia. */
export const escalas = pgTable(
  'escalas',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id),
    /** AAAA-MM-DD no fuso da fazenda. */
    dia: text('dia').notNull(),
    /** Máquina do provedor (John Deere), por isso não é chave estrangeira. */
    maquinaId: text('maquina_id').notNull(),
    operador: text('operador').notNull(),
    tarefa: text('tarefa'),
    talhaoId: text('talhao_id'),
    turno: text('turno', { enum: ['dia-todo', 'manha', 'tarde', 'noite'] }).notNull().default('dia-todo'),
    enviadaEm: timestamp('enviada_em', { withTimezone: true }),
    criadoEm: criadoEm(),
  },
  // Uma linha por máquina e TURNO: a mesma máquina pode ter um operador de manhã e outro à tarde.
  (t) => [uniqueIndex('escalas_org_dia_maquina_turno_idx').on(t.orgId, t.dia, t.maquinaId, t.turno)],
);

/**
 * Em que grupo cada talhão está. Só organiza o Talhio (lista e filtros do mapa): nada disto vai à John Deere.
 * Fora da tabela `talhoes` porque vale também para talhão de arquivo e da John Deere, que não moram no banco.
 */
export const gruposDeTalhao = pgTable(
  'grupos_de_talhao',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    /** Talhão de qualquer origem (app, arquivo ou John Deere), pelo id que o Talhio mostra. */
    talhaoId: text('talhao_id').notNull(),
    /** Nome do grupo, como o administrador escreveu (quarteirão, fazenda, arrendamento...). */
    grupo: text('grupo').notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.talhaoId] })],
);

/**
 * Talhões arquivados pelo aplicativo: somem do mapa e das listas, e ficam na tela "Talhões arquivados", de onde
 * voltam (restaurar) ou saem de vez (apagar). Vale para os três tipos (`origem`): desenhado no app, de arquivo e da
 * conta John Deere. O nome e a área ficam aqui porque o talhão arquivado na John Deere não volta mais na lista dela.
 */
export const talhoesArquivados = pgTable(
  'talhoes_arquivados',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    talhaoId: text('talhao_id').notNull(),
    nome: text('nome').notNull(),
    areaHa: doublePrecision('area_ha').notNull(),
    origem: text('origem').$type<'app' | 'arquivo' | 'deere'>().notNull(),
    /** O id do talhão na John Deere (a cópia, ou ele mesmo se veio de lá). Nulo = só existe no Talhio. */
    deereId: text('deere_id'),
    arquivadoEm: timestamp('arquivado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.talhaoId] })],
);

/**
 * Talhão importado de arquivo (KML, pasta do monitor) que foi criado também na John Deere: o id dele no Talhio e o id
 * da cópia lá. Os talhões desenhados no app guardam isso na própria linha (`talhoes.deere_id`).
 */
export const talhoesDeArquivoNaDeere = pgTable(
  'talhoes_de_arquivo_na_deere',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    talhaoId: text('talhao_id').notNull(),
    deereId: text('deere_id').notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.talhaoId] })],
);

/**
 * O envio de um plano à John Deere, talhão a talhão (lá é um plano por talhão). `erid` é o id do plano no Work
 * Planner, criado ANTES do primeiro envio e reusado em toda nova tentativa: é o que impede plano em dobro.
 */
export const planosEnvios = pgTable(
  'planos_envios',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    planoId: text('plano_id').notNull(),
    talhaoId: text('talhao_id').notNull(),
    erid: text('erid').notNull(),
    estado: text('estado', { enum: ['enviado', 'sem-talhao-na-deere', 'recusado'] }).notNull(),
    /** Situação lida do Work Planner da última vez (PLANNED, IN_PROGRESS, COMPLETED). */
    situacao: text('situacao'),
    aviso: text('aviso'),
    enviadoEm: timestamp('enviado_em', { withTimezone: true }),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.planoId, t.talhaoId] })],
);

/**
 * Máquinas que alguém deixou SEM operador num dia, de propósito: tirou quem estava escalado ou recusou a sugestão.
 * Sem isso, a sugestão (a última escala da máquina) voltaria na hora. Escalar alguém na máquina nesse dia apaga a linha.
 */
export const escalasSemOperador = pgTable(
  'escalas_sem_operador',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    dia: text('dia').notNull(),
    maquinaId: text('maquina_id').notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.dia, t.maquinaId] })],
);

/** Planos de trabalho montados no app. O envio ao monitor depende da John Deere (Work Plans). */
export const planos = pgTable(
  'planos',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id),
    /** Talhões e máquinas podem vir do provedor, por isso são listas de ids e não chaves estrangeiras. */
    talhaoIds: jsonb('talhao_ids').$type<string[]>().notNull(),
    maquinaIds: jsonb('maquina_ids').$type<string[]>().notNull(),
    operacao: text('operacao', { enum: ['plantio', 'pulverizacao', 'adubacao', 'colheita', 'preparo'] }).notNull(),
    cultura: text('cultura'),
    /** Nome técnico da cultura no cadastro da John Deere, quando foi escolhida da lista de lá. */
    culturaDeere: text('cultura_deere'),
    variedade: text('variedade'),
    sementesPorHa: doublePrecision('sementes_por_ha'),
    espacamentoCm: doublePrecision('espacamento_cm'),
    produto: text('produto'),
    doseProduto: doublePrecision('dose_produto'),
    /** Preparo do solo: profundidade de trabalho, em cm. */
    profundidadeCm: doublePrecision('profundidade_cm'),
    /** AAAA-MM-DD no fuso da fazenda. */
    dataInicio: text('data_inicio').notNull(),
    recado: text('recado'),
    criadoEm: criadoEm(),
  },
  (t) => [index('planos_org_idx').on(t.orgId, t.criadoEm)],
);

/**
 * A fazenda importada dos arquivos do monitor (talhões e linhas), já lida. Uma por organização:
 * cada importação substitui a anterior. Fica no banco para sobreviver a reinício e a troca de servidor.
 */
export const fazendasImportadas = pgTable('fazendas_importadas', {
  orgId: text('org_id').primaryKey().references(() => organizacoes.id),
  dados: jsonb('dados').$type<FazendaImportada>().notNull(),
  importadaEm: timestamp('importada_em', { withTimezone: true }).notNull().defaultNow(),
});

/** Ligação da fazenda com a John Deere. Os tokens ficam cifrados (AES-256-GCM); nunca em texto. */
export const conexoesDeere = pgTable('conexoes_deere', {
  orgId: text('org_id').primaryKey().references(() => organizacoes.id, { onDelete: 'cascade' }),
  acessoCifrado: text('acesso_cifrado').notNull(),
  renovacaoCifrada: text('renovacao_cifrada').notNull(),
  /** Quando o token de acesso vence (a Deere dá 12 h). */
  expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
  escopos: text('escopos').notNull(),
  /** Organização do Operations Center escolhida para esta fazenda. */
  deereOrgId: text('deere_org_id'),
  deereOrgNome: text('deere_org_nome'),
  /** Outras organizações usadas junto com a principal (ids separados por vírgula). */
  deereOrgExtras: text('deere_org_extras').notNull().default(''),
  /** true enquanto a organização ainda precisa liberar o app no site da Deere. */
  precisaLiberar: boolean('precisa_liberar').notNull().default(false),
  conectadoEm: criadoEm(),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
});

/** Quais operações da John Deere já foram lidas (export ponto a ponto) e com que versão, para não pedir de novo. */
export const exportacoesDeere = pgTable(
  'exportacoes_deere',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    operacaoId: text('operacao_id').notNull(),
    versao: text('versao').notNull(),
    lidoEm: timestamp('lido_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.operacaoId] })],
);

/** Largura do implemento que o administrador informou para cada máquina, em metros. Entra na conta dos hectares. */
export const largurasDeImplemento = pgTable(
  'larguras_de_implemento',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    maquinaId: text('maquina_id').notNull(),
    larguraM: doublePrecision('largura_m').notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.maquinaId] })],
);

/** Implementos do cadastro da fazenda: o que cada um faz e a largura de trabalho (nula = não informada). */
export const implementos = pgTable(
  'implementos',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    operacao: text('operacao').$type<'plantio' | 'pulverizacao' | 'adubacao' | 'colheita' | 'preparo'>().notNull(),
    larguraM: doublePrecision('largura_m'),
    /** Id do implemento no cadastro de equipamentos da John Deere. Nulo = só no Talhio (os trazidos de lá têm o id no próprio `id`). */
    externoId: text('externo_id'),
    criadoEm: criadoEm(),
  },
  (t) => [index('implementos_org_idx').on(t.orgId)],
);

/**
 * Qual implemento estava em cada máquina A PARTIR de cada dia (AAAA-MM-DD, no fuso da fazenda): uma linha por troca.
 * A operação fica gravada junto (o implemento pode ser apagado depois). `implemento_id` e `operacao` nulos = a
 * máquina ficou sem implemento naquele dia. É por aqui que a passada de um dia sabe de qual operação é.
 */
export const implementosDasMaquinas = pgTable(
  'implementos_das_maquinas',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    maquinaId: text('maquina_id').notNull(),
    desde: text('desde').notNull(),
    implementoId: text('implemento_id'),
    operacao: text('operacao').$type<'plantio' | 'pulverizacao' | 'adubacao' | 'colheita' | 'preparo'>(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.maquinaId, t.desde] })],
);

/**
 * O chão de cada talhão que cada máquina cobriu em cada dia: uma grade de células com um bit por célula (`mapa`, em
 * base64). Fica fora de `uso_diario` porque é grande e só o relatório lê. Refeito junto com os fechamentos.
 */
export const coberturaDiaria = pgTable(
  'cobertura_diaria',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    maquinaId: text('maquina_id').notNull(),
    dia: text('dia').notNull(),
    talhaoId: text('talhao_id').notNull(),
    nome: text('nome').notNull(),
    celM: doublePrecision('cel_m').notNull(),
    colunas: integer('colunas').notNull(),
    linhas: integer('linhas').notNull(),
    lng0: doublePrecision('lng0').notNull(),
    lat0: doublePrecision('lat0').notNull(),
    celulas: integer('celulas').notNull(),
    cobertas: integer('cobertas').notNull(),
    repassadas: integer('repassadas').notNull(),
    larguraM: doublePrecision('largura_m').notNull(),
    mapa: text('mapa').notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.maquinaId, t.dia, t.talhaoId] })],
);

/**
 * Por onde cada máquina andou em cada dia (o "Histórico de Localização" do Operations Center), já reduzido: cada trecho
 * é uma lista corrida de números, quatro por ponto (segundos desde 1970, longitude, latitude, km/h). A John Deere só
 * devolve o caminho de uns 45 dias; aqui ele fica guardado. `pontos` 0 = dia lido, sem caminho.
 */
export const caminhoDiario = pgTable(
  'caminho_diario',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    maquinaId: text('maquina_id').notNull(),
    dia: text('dia').notNull(),
    trechos: jsonb('trechos').$type<number[][]>().notNull(),
    pontos: integer('pontos').notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.maquinaId, t.dia] })],
);

/**
 * Com que talhões e larguras os dias passados de cada fazenda foram refeitos pela última vez
 * (`DeereProvedor.refazerPeloCaminho`). Enquanto a marca de agora for igual à guardada, não há o que refazer: sem
 * isto, toda subida da API refazia centenas de dias. Fazenda sem linha aqui = nunca refeita (refaz uma vez).
 */
export const diasRefeitos = pgTable('dias_refeitos', {
  orgId: text('org_id').primaryKey().references(() => organizacoes.id, { onDelete: 'cascade' }),
  marca: jsonb('marca').$type<MarcaDoRefeito>().notNull(),
  refeitoEm: timestamp('refeito_em', { withTimezone: true }).notNull().defaultNow(),
});

/** Fechamento do dia de cada máquina, calculado do caminho que ela fez (busca do passado). Um por máquina e dia. */
export const usoDiario = pgTable(
  'uso_diario',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    maquinaId: text('maquina_id').notNull(),
    dia: text('dia').notNull(),
    trabalhandoH: doublePrecision('trabalhando_h').notNull(),
    ociosoH: doublePrecision('ocioso_h').notNull(),
    transporteH: doublePrecision('transporte_h').notNull(),
    areaHa: doublePrecision('area_ha').notNull(),
    /** Da área do dia, quanto foi fora de todos os talhões. */
    areaForaHa: doublePrecision('area_fora_ha').notNull().default(0),
    paradas: integer('paradas').notNull(),
    porTalhao: jsonb('por_talhao').$type<{ talhaoId: string | null; nome: string; andandoH: number; paradoH: number }[]>().notNull(),
    pontos: integer('pontos').notNull(),
    /** O dia separado por turno (manhã, tarde, noite). Nulo nos dias fechados antes de isso existir. */
    porTurno: jsonb('por_turno').$type<{ turno: 'manha' | 'tarde' | 'noite'; trabalhandoH: number; ociosoH: number; transporteH: number; areaHa: number }[]>(),
    /** Litros gastos no dia, pela queda do nível do tanque. Nulo sem leitura confiável. */
    combustivelL: doublePrecision('combustivel_l'),
    fechadoEm: timestamp('fechado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.maquinaId, t.dia] })],
);

/** Totais por operação, máquina e dia, tirados do export. O app lê daqui: já está pronto quando o usuário entra. */
export const atividadeDeere = pgTable(
  'atividade_deere',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    operacaoId: text('operacao_id').notNull(),
    maquinaId: text('maquina_id').notNull(),
    dia: text('dia').notNull(),
    horas: doublePrecision('horas').notNull(),
    areaHa: doublePrecision('area_ha').notNull(),
    combustivelL: doublePrecision('combustivel_l').notNull(),
    paradoMin: doublePrecision('parado_min').notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.operacaoId, t.maquinaId, t.dia] }), index('atividade_deere_busca').on(t.orgId, t.maquinaId, t.dia)],
);

/**
 * Ligação da fazenda com o WhatsApp (Baileys): só o estado, uma linha pequena por fazenda. Credenciais e chaves de
 * sessão ficam no Redis (cifradas): mudam o tempo todo e crescem, não cabem no Postgres.
 */
export const conexoesWhatsapp = pgTable('conexoes_whatsapp', {
  orgId: text('org_id').primaryKey().references(() => organizacoes.id, { onDelete: 'cascade' }),
  /** true depois que o código foi digitado no WhatsApp e a conexão abriu. Só estas voltam sozinhas quando a API sobe. */
  pareado: boolean('pareado').notNull().default(false),
  numero: text('numero'),
  conectadoEm: timestamp('conectado_em', { withTimezone: true }),
  /** Grupo que recebe as notificações da fazenda (escolhido pelo administrador). */
  grupoId: text('grupo_id'),
  grupoNome: text('grupo_nome'),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Combustível ACUMULADO do motor (ISO 15143-3), a última leitura vista em cada dia por máquina. Os litros de um dia
 * são a leitura dele menos a do dia anterior: o mesmo número do monitor, sem estimativa.
 */
export const combustivelAcumulado = pgTable(
  'combustivel_acumulado',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    serie: text('serie').notNull(),
    dia: text('dia').notNull(),
    litros: doublePrecision('litros').notNull(),
    lidoEm: timestamp('lido_em', { withTimezone: true }).notNull().defaultNow(),
    /** Primeira leitura do dia: base do consumo de hoje quando não existe a última de ontem. Nunca é trocada depois. */
    primeiraLitros: doublePrecision('primeira_litros'),
    primeiraEm: timestamp('primeira_em', { withTimezone: true }),
    /** Horas de motor acumuladas (ISO) lidas junto: da última leitura do dia e da primeira. O L/h sai só delas. */
    horasMotor: doublePrecision('horas_motor'),
    primeiraHorasMotor: doublePrecision('primeira_horas_motor'),
    /** Hora (da Deere) em que a máquina reportou cada contador. Combustível e horas chegam em momentos diferentes. */
    litrosEm: timestamp('litros_em', { withTimezone: true }),
    horasEm: timestamp('horas_em', { withTimezone: true }),
    primeiraLitrosEm: timestamp('primeira_litros_em', { withTimezone: true }),
    primeiraHorasEm: timestamp('primeira_horas_em', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.serie, t.dia] })],
);

/**
 * Consumo de combustível por máquina e dia importado do Operations Center (Analisador da Máquina, export em CSV): o
 * número do monitor, com as horas de motor do mesmo dia. Serve para os dias em que ainda não havia leitura do
 * contador da ISO. Dia sem linha aqui = sem dado importado (não é zero litro).
 */
/**
 * Área e horas de cada máquina em cada dia, lidas das operações de campo da John Deere (Field Operations) mês a mês.
 * É o que dá área ao relatório de meses antigos, de antes de o Talhio acompanhar o caminho das máquinas.
 */
export const areaDasOperacoes = pgTable(
  'area_das_operacoes',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    maquinaId: text('maquina_id').notNull(),
    dia: text('dia').notNull(),
    areaHa: doublePrecision('area_ha').notNull(),
    horas: doublePrecision('horas').notNull(),
    lidoEm: timestamp('lido_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.maquinaId, t.dia] })],
);

export const combustivelImportado = pgTable(
  'combustivel_importado',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    /** Id da máquina na John Deere (o mesmo de `uso_diario.maquina_id`). */
    maquinaId: text('maquina_id').notNull(),
    dia: text('dia').notNull(),
    litros: doublePrecision('litros').notNull(),
    /** Horas de motor do mesmo dia (operação + ocioso + transporte), do mesmo arquivo. */
    horasMotor: doublePrecision('horas_motor'),
    /** Litros e horas por estado da máquina (só quando vêm da API Machine Measurements). */
    litrosTrabalhando: doublePrecision('litros_trabalhando'),
    litrosOcioso: doublePrecision('litros_ocioso'),
    litrosTransporte: doublePrecision('litros_transporte'),
    horasTrabalhando: doublePrecision('horas_trabalhando'),
    horasOcioso: doublePrecision('horas_ocioso'),
    horasTransporte: doublePrecision('horas_transporte'),
    /** De onde veio o dia: "csv" (export do Operations Center) ou "api" (Machine Measurements). */
    fonte: text('fonte').notNull().default('csv'),
    importadoEm: timestamp('importado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.maquinaId, t.dia] })],
);

/** Aparelhos que recebem push (token do Expo). Um aparelho pertence a um usuário; sair da conta apaga o token. */
export const dispositivosPush = pgTable(
  'dispositivos_push',
  {
    id: text('id').primaryKey(),
    usuarioId: text('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    plataforma: text('plataforma', { enum: ['ios', 'android'] }).notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('dispositivos_push_org_idx').on(t.orgId)],
);

/**
 * Notificações da fazenda (alertas das máquinas): o que aparece na aba do app e o que já virou push. `chave` agrupa
 * os episódios do mesmo problema (ex.: "maquina-parada:741710"): enquanto um episódio está aberto não se avisa de novo,
 * e quando o problema acaba (`resolvidaEm`) um novo episódio pode avisar outra vez.
 */
export const notificacoes = pgTable(
  'notificacoes',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    chave: text('chave').notNull(),
    tipo: text('tipo', { enum: ['maquina-parada', 'sem-sinal', 'combustivel-baixo', 'falha-maquina'] }).notNull(),
    severidade: text('severidade', { enum: ['alta', 'media', 'baixa'] }).notNull(),
    maquinaId: text('maquina_id'),
    maquinaNome: text('maquina_nome'),
    titulo: text('titulo').notNull(),
    texto: text('texto').notNull(),
    /**
     * Falha da máquina: o texto como a John Deere mandou (em inglês), guardado quando `texto` já é a tradução.
     * Nulo = ainda não traduzido (ou não é falha de máquina).
     */
    textoOriginal: text('texto_original'),
    criadaEm: timestamp('criada_em', { withTimezone: true }).notNull().defaultNow(),
    resolvidaEm: timestamp('resolvida_em', { withTimezone: true }),
  },
  (t) => [index('notificacoes_org_criada_idx').on(t.orgId, t.criadaEm), index('notificacoes_org_chave_idx').on(t.orgId, t.chave)],
);

/** Até quando cada usuário já viu a aba de notificações (o que veio depois conta como não lido). */
export const notificacoesLidas = pgTable('notificacoes_lidas', {
  usuarioId: text('usuario_id').primaryKey().references(() => usuarios.id, { onDelete: 'cascade' }),
  lidoAte: timestamp('lido_ate', { withTimezone: true }).notNull().defaultNow(),
  /** Até quando o usuário LIMPOU a aba: o que veio antes não aparece mais para ele (continua para os outros). */
  limpoAte: timestamp('limpo_ate', { withTimezone: true }),
});

/**
 * Registros de campo: o que alguém viu na lavoura, com o lugar. São da fazenda (todos veem). O nome de quem registrou
 * e o do talhão ficam guardados no próprio registro: continuam legíveis se a pessoa sair ou o talhão for apagado.
 */
export const registrosDeCampo = pgTable(
  'registros_de_campo',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id),
    usuarioId: text('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
    autorNome: text('autor_nome').notNull(),
    categoria: text('categoria').$type<'daninha' | 'praga' | 'doenca' | 'fitotoxidade' | 'outro'>().notNull(),
    texto: text('texto').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    precisaoM: doublePrecision('precisao_m'),
    talhaoId: text('talhao_id'),
    talhaoNome: text('talhao_nome'),
    /** A chave da foto no armazém de fotos (`<orgId>/<id>.jpg`); nulo = sem foto. A foto NÃO fica no banco. */
    fotoChave: text('foto_chave'),
    /** Quantas fotos o registro tem. A primeira é `<orgId>/<id>.jpg`; a de índice n (n >= 1) é `<orgId>/<id>-<n>.jpg`. */
    fotosQtd: integer('fotos_qtd').notNull().default(0),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('registros_de_campo_org_quando').on(t.orgId, t.criadoEm)],
);

/** Os avisos que cada usuário desligou para si (push e aba). Sem linha = recebe tudo. */
export const preferenciasDeNotificacao = pgTable('preferencias_de_notificacao', {
  usuarioId: text('usuario_id').primaryKey().references(() => usuarios.id, { onDelete: 'cascade' }),
  /** Categorias desligadas (`CategoriaDeAviso`), como lista. */
  desligadas: jsonb('desligadas').$type<string[]>().notNull().default([]),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Dicionário das falhas das máquinas: o texto que a John Deere manda em inglês e a tradução, uma linha por texto.
 * Não tem `org_id` de propósito: é o texto genérico do código de diagnóstico, igual para qualquer fazenda, e nada
 * aqui identifica máquina, pessoa ou lugar.
 */
export const traducoes = pgTable('traducoes', {
  /** SHA-256 do original em minúsculas. */
  chave: text('chave').primaryKey(),
  original: text('original').notNull(),
  traducao: text('traducao').notNull(),
  criadaEm: timestamp('criada_em', { withTimezone: true }).notNull().defaultNow(),
});

/** Ajustes da fazenda (uma linha por organização). Hoje: o preço do diesel, que vira custo nos relatórios. */
export const ajustesDaFazenda = pgTable('ajustes_da_fazenda', {
  orgId: text('org_id').primaryKey().references(() => organizacoes.id, { onDelete: 'cascade' }),
  /** R$ por litro. Nulo = não informado. */
  precoDoDiesel: doublePrecision('preco_do_diesel'),
  /** Resumo da semana automático no grupo do WhatsApp (segunda de manhã). */
  resumoSemanal: boolean('resumo_semanal').notNull().default(true),
  /** A segunda-feira (AAAA-MM-DD) do último resumo semanal tratado: é o que impede mandar duas vezes. */
  resumoSemanalEm: text('resumo_semanal_em'),
  /** Aviso no grupo do WhatsApp quando um insumo com compra vai faltar. */
  avisoDeInsumoNoGrupo: boolean('aviso_de_insumo_no_grupo').notNull().default(true),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
});

/** Manutenção por horas de motor de cada máquina, cadastrada pelo administrador. */
export const manutencoes = pgTable(
  'manutencoes',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    maquinaId: text('maquina_id').notNull(),
    /** De quantas em quantas horas de motor. */
    intervaloH: doublePrecision('intervalo_h').notNull(),
    /** Horímetro em que a última foi feita. */
    feitaComH: doublePrecision('feita_com_h').notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.maquinaId] })],
);

/**
 * Gestão da safra: insumos do estoque da fazenda (semente, fertilizante, defensivo, outro). O diesel NÃO entra aqui:
 * o que ele custa sai do monitor (`combustivel_importado`) e do preço da Config. `nome_busca` é o nome sem acento e em
 * minúsculas: é por ele que o produto escrito no plano encontra o insumo (um por nome na fazenda).
 */
export const insumos = pgTable(
  'insumos',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    nomeBusca: text('nome_busca').notNull(),
    grupo: text('grupo').$type<'semente' | 'fertilizante' | 'defensivo' | 'outro'>().notNull(),
    /** Unidade do estoque e da compra: "kg", "L", "sc". */
    unidade: text('unidade').notNull(),
    /** Só semente: quantas sementes vêm em cada unidade (o plano diz sementes por hectare). Nulo = não informado. */
    sementesPorUnidade: doublePrecision('sementes_por_unidade'),
    /**
     * Fertilizante, defensivo e outro: quanto da DOSE DO PLANO (kg para adubo, L para defensivo) cabe em uma unidade do
     * estoque. Ex.: adubo em sacos de 50 kg = 50. Só é preciso quando a unidade não converte sozinha (kg, t, L).
     */
    dosePorUnidade: doublePrecision('dose_por_unidade'),
    /** Nomes antigos (já em `nome_busca`) de um insumo renomeado: o plano escrito com o nome antigo continua achando ele. */
    apelidos: jsonb('apelidos').$type<string[]>().notNull().default([]),
    /** Abaixo disto o estoque avisa "precisa comprar". Nulo = sem aviso. */
    minimo: doublePrecision('minimo'),
    criadoEm: criadoEm(),
  },
  (t) => [uniqueIndex('insumos_org_nome_idx').on(t.orgId, t.nomeBusca)],
);

/** Compras lançadas (entradas no estoque). O saldo é a soma delas menos o que os manejos usaram. */
export const comprasDeInsumo = pgTable(
  'compras_de_insumo',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    insumoId: text('insumo_id').notNull().references(() => insumos.id, { onDelete: 'cascade' }),
    /** AAAA-MM-DD. */
    dia: text('dia').notNull(),
    quantidade: doublePrecision('quantidade').notNull(),
    /** Reais por unidade; nulo = sem preço (entra no saldo, não no preço médio). */
    precoUnitario: doublePrecision('preco_unitario'),
    descricao: text('descricao'),
    criadoEm: criadoEm(),
  },
  (t) => [index('compras_de_insumo_org_idx').on(t.orgId, t.insumoId)],
);

/**
 * Manejos lançados à mão no caderno do talhão. Os que vêm dos PLANOS não são gravados aqui: são montados na hora a
 * partir do plano e da área que as máquinas cobriram. Com `plano_id`, o lançamento CONFIRMA o plano naquele talhão
 * (os números dele passam a valer no lugar da estimativa).
 */
export const manejos = pgTable(
  'manejos',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    talhaoId: text('talhao_id').notNull(),
    planoId: text('plano_id'),
    tipo: text('tipo').$type<'preparo' | 'plantio' | 'adubacao' | 'pulverizacao' | 'colheita' | 'observacao'>().notNull(),
    /** AAAA-MM-DD. */
    dia: text('dia').notNull(),
    areaHa: doublePrecision('area_ha'),
    /** Dose por hectare de cada insumo, na unidade do estoque (semente: sementes por hectare). */
    insumos: jsonb('insumos').$type<{ insumoId: string; dose: number }[]>().notNull(),
    cultura: text('cultura'),
    produtividadeScHa: doublePrecision('produtividade_sc_ha'),
    umidadePct: doublePrecision('umidade_pct'),
    observacao: text('observacao'),
    usuarioId: text('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
    autorNome: text('autor_nome'),
    criadoEm: criadoEm(),
  },
  (t) => [index('manejos_org_talhao_idx').on(t.orgId, t.talhaoId)],
);

/**
 * Manejos lidos das operações de campo da John Deere (Field Operations), um por operação: o que foi plantado, aplicado e
 * colhido, com produto, variedade, dose REAL e produtividade. Entram no caderno do talhão marcados "Veio da John Deere"
 * e dão baixa no estoque com o total aplicado no lugar da estimativa do plano. `modificado_em` é o `modifiedTime` da
 * operação: só é relida quando muda.
 */
export const manejosDaDeere = pgTable(
  'manejos_da_deere',
  {
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    operacaoId: text('operacao_id').notNull(),
    /** Id do talhão NA John Deere (o Talhio traduz para o dele ao montar o caderno). */
    talhaoDeereId: text('talhao_deere_id').notNull(),
    tipo: text('tipo').$type<'preparo' | 'plantio' | 'adubacao' | 'pulverizacao' | 'colheita'>().notNull(),
    /** AAAA-MM-DD no fuso da fazenda: primeiro e último dia da operação. */
    dia: text('dia').notNull(),
    diaFim: text('dia_fim'),
    modificadoEm: text('modificado_em'),
    cultura: text('cultura'),
    areaHa: doublePrecision('area_ha'),
    insumos: jsonb('insumos').$type<InsumoDaOperacao[]>().notNull(),
    produtividadeKgHa: doublePrecision('produtividade_kg_ha'),
    umidadePct: doublePrecision('umidade_pct'),
    maquinaIds: jsonb('maquina_ids').$type<string[]>().notNull(),
    operadores: jsonb('operadores').$type<string[]>().notNull(),
    /** A medição com os totais foi lida (falso = só o nome do produto e a taxa, sem total). */
    comTotais: boolean('com_totais').notNull(),
    lidoEm: timestamp('lido_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.operacaoId] }), index('manejos_da_deere_org_dia_idx').on(t.orgId, t.dia)],
);

/** Talhio Box: cada aparelho e a máquina em que ele está. A chave dele fica só como SHA-256. */
export const boxes = pgTable(
  'boxes',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    /** Nulo = máquina que o Talhio não conhece (outra marca, trator antigo). */
    maquinaId: text('maquina_id'),
    chaveHash: text('chave_hash').notNull().unique(),
    /** Versão do programa que ela disse ter no último envio. */
    versao: text('versao'),
    ultimoSinal: timestamp('ultimo_sinal', { withTimezone: true }),
    criadoEm: criadoEm(),
  },
  (t) => [index('boxes_org_idx').on(t.orgId)],
);

/**
 * As amostras de cada Box (uma a cada 10 s de máquina ligada). A chave é a Box e o instante: a Box reenvia o que não
 * teve resposta, e a mesma amostra não entra duas vezes. Coluna nula = a máquina não informou.
 */
export const leiturasDaBox = pgTable(
  'leituras_da_box',
  {
    boxId: text('box_id').notNull().references(() => boxes.id, { onDelete: 'cascade' }),
    instante: timestamp('instante', { withTimezone: true }).notNull(),
    orgId: text('org_id').notNull().references(() => organizacoes.id, { onDelete: 'cascade' }),
    dur: doublePrecision('dur').notNull(),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    kmh: doublePrecision('kmh'),
    rpm: doublePrecision('rpm'),
    motorS: doublePrecision('motor_s'),
    litros: doublePrecision('litros'),
    cargaPct: doublePrecision('carga_pct'),
    tempC: doublePrecision('temp_c'),
    tanquePct: doublePrecision('tanque_pct'),
    bateriaV: doublePrecision('bateria_v'),
    engatePct: doublePrecision('engate_pct'),
    emTrabalho: boolean('em_trabalho'),
    tdfRpm: doublePrecision('tdf_rpm'),
    horimetroH: doublePrecision('horimetro_h'),
    dieselTotalL: doublePrecision('diesel_total_l'),
  },
  (t) => [primaryKey({ columns: [t.boxId, t.instante] })],
);
