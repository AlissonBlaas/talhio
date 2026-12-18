import { z } from 'zod';
import { DiaSchema } from './relatorio';

/**
 * Gestão da safra (VERSÃO DE TESTE, 18/12): caderno de campo por talhão, estoque de insumos e custo de produção.
 * Sem fiscal nem contábil: o Talhio registra o que foi feito em cada talhão, o que saiu do estoque e quanto custou
 * por hectare e por saca. Por enquanto só o aplicativo usa estes tipos, com DADOS DE EXEMPLO (não há rota na API).
 * Quando a API servir isto, o caderno se preenche sozinho pelas operações de campo da John Deere
 * (`fieldOperations` + `measurementTypes`: produto, dose, semente, produtividade) e o que faltar é lançado à mão.
 */

/** O que aconteceu no talhão, na ordem da safra. `observacao` é anotação livre (ex.: monitoramento de praga). */
export const TipoDeManejoSchema = z.enum(['preparo', 'plantio', 'adubacao', 'pulverizacao', 'colheita', 'observacao']);
export type TipoDeManejo = z.infer<typeof TipoDeManejoSchema>;
export const NOME_DO_MANEJO: Record<TipoDeManejo, string> = {
  preparo: 'Preparo do solo',
  plantio: 'Plantio',
  adubacao: 'Adubação',
  pulverizacao: 'Pulverização',
  colheita: 'Colheita',
  observacao: 'Anotação',
};

/** De onde veio o lançamento: lido da John Deere (sozinho), do plano do Talhio, ou lançado à mão. */
export const OrigemDoManejoSchema = z.enum(['john-deere', 'plano', 'manual']);
export type OrigemDoManejo = z.infer<typeof OrigemDoManejoSchema>;

export const GrupoDeInsumoSchema = z.enum(['semente', 'fertilizante', 'defensivo', 'combustivel', 'outro']);
export type GrupoDeInsumo = z.infer<typeof GrupoDeInsumoSchema>;
export const NOME_DO_GRUPO: Record<GrupoDeInsumo, string> = { semente: 'Sementes', fertilizante: 'Fertilizantes', defensivo: 'Defensivos', combustivel: 'Diesel', outro: 'Outros' };

/** Insumo usado num manejo: dose por hectare e o total que saiu do estoque. */
export const InsumoUsadoSchema = z.object({
  insumoId: z.string().nullable(),
  nome: z.string(),
  grupo: GrupoDeInsumoSchema,
  dose: z.number().nullable(),
  /** Unidade da dose, por hectare: "kg/ha", "L/ha", "sem/ha". */
  unidadeDose: z.string().nullable(),
  total: z.number().nullable(),
  /** Unidade do total e do estoque: "kg", "L", "sc". */
  unidade: z.string().nullable(),
  /** Custo deste insumo no manejo, em reais (total x preço médio do estoque). Nulo = sem preço. */
  custo: z.number().nullable(),
  /**
   * `true` = ESTIMADO: dose do plano x área que as máquinas já fizeram (pelo caminho delas). `false` = dose lida do
   * monitor (operação da John Deere) ou informada à mão. Quando a John Deere mandar a dose aplicada, ela substitui.
   */
  estimado: z.boolean(),
});
export type InsumoUsado = z.infer<typeof InsumoUsadoSchema>;

export const ManejoSchema = z.object({
  id: z.string(),
  talhaoId: z.string(),
  tipo: TipoDeManejoSchema,
  origem: OrigemDoManejoSchema,
  /**
   * `feito` = terminado; `em-andamento` = plano que as máquinas estão fazendo agora (o estoque já baixou a parte feita,
   * estimada pelo plano); `planejado` = num plano e ainda não começou.
   */
  situacao: z.enum(['feito', 'em-andamento', 'planejado']),
  dia: DiaSchema,
  diaFim: DiaSchema.nullable(),
  /** Uma linha que resume ("Soja TMG 7063", "Herbicida em pós-emergência"). */
  titulo: z.string(),
  areaHa: z.number().nullable(),
  /** Em andamento: quantos hectares as máquinas do plano já cobriram (pelo caminho). Nulo nos outros. */
  areaFeitaHa: z.number().nullable(),
  insumos: z.array(InsumoUsadoSchema),
  maquinas: z.array(z.string()),
  operadores: z.array(z.string()),
  /** Só na colheita: produtividade em sacas de 60 kg por hectare, e a umidade média. */
  produtividadeScHa: z.number().nullable(),
  umidadePct: z.number().nullable(),
  /** Diesel gasto pelas máquinas no manejo (lido do monitor), em litros. */
  dieselL: z.number().nullable(),
  observacao: z.string().nullable(),
  autor: z.string().nullable(),
});
export type Manejo = z.infer<typeof ManejoSchema>;

/** Custo por grupo, em reais, no talhão e na safra. */
export const CustoDoTalhaoSchema = z.object({
  total: z.number(),
  porHa: z.number(),
  /** Custo por saca colhida; nulo até a colheita. */
  porSaca: z.number().nullable(),
  porGrupo: z.array(z.object({ grupo: GrupoDeInsumoSchema, valor: z.number() })),
});
export type CustoDoTalhao = z.infer<typeof CustoDoTalhaoSchema>;

/** Em que pé está a lavoura do talhão. */
export const EstagioSchema = z.enum(['pousio', 'preparo', 'plantado', 'em-desenvolvimento', 'colhendo', 'colhido']);
export type Estagio = z.infer<typeof EstagioSchema>;
export const NOME_DO_ESTAGIO: Record<Estagio, string> = { pousio: 'Sem lavoura', preparo: 'Em preparo', plantado: 'Plantado', 'em-desenvolvimento': 'Em desenvolvimento', colhendo: 'Colhendo', colhido: 'Colhido' };

export const TalhaoDaSafraSchema = z.object({
  id: z.string(),
  nome: z.string(),
  grupo: z.string().nullable(),
  areaHa: z.number(),
  cultura: z.string().nullable(),
  variedade: z.string().nullable(),
  estagio: EstagioSchema,
  plantioEm: DiaSchema.nullable(),
  /** Dias desde o plantio (DAP); nulo sem plantio. */
  diasDesdePlantio: z.number().nullable(),
  aplicacoes: z.number(),
  ultimoManejo: z.object({ tipo: TipoDeManejoSchema, dia: DiaSchema }).nullable(),
  custo: CustoDoTalhaoSchema,
  produtividadeScHa: z.number().nullable(),
});
export type TalhaoDaSafra = z.infer<typeof TalhaoDaSafraSchema>;

export const ResumoDaSafraSchema = z.object({
  /** "2026/27": de 1º de julho a 30 de junho. */
  safra: z.string(),
  areaHa: z.number(),
  areaPlantadaHa: z.number(),
  areaColhidaHa: z.number(),
  custoTotal: z.number(),
  custoPorHa: z.number(),
  porGrupo: z.array(z.object({ grupo: GrupoDeInsumoSchema, valor: z.number() })),
  /** Média ponderada pela área colhida; nula sem colheita. */
  produtividadeScHa: z.number().nullable(),
  talhoes: z.array(TalhaoDaSafraSchema),
  /** Insumos abaixo do mínimo no estoque. */
  insumosEmFalta: z.number(),
  /** Lançamentos que vieram sozinhos da John Deere nesta safra. */
  manejosAutomaticos: z.number(),
  manejosTotal: z.number(),
});
export type ResumoDaSafra = z.infer<typeof ResumoDaSafraSchema>;

export const CadernoDoTalhaoSchema = z.object({
  talhao: TalhaoDaSafraSchema,
  /** Do mais recente para o mais antigo; os planejados primeiro. */
  manejos: z.array(ManejoSchema),
});
export type CadernoDoTalhao = z.infer<typeof CadernoDoTalhaoSchema>;

/** Movimento do estoque: entrada (compra) ou saída (manejo; `automatica` = baixada sozinha pela operação). */
export const MovimentoSchema = z.object({
  id: z.string(),
  dia: DiaSchema,
  tipo: z.enum(['entrada', 'saida']),
  quantidade: z.number(),
  /** Saída: o talhão e o manejo. Entrada: o fornecedor/nota (texto livre). */
  descricao: z.string(),
  automatica: z.boolean(),
  /** Saída calculada pela dose do plano x área feita, ainda sem a dose lida do monitor. */
  estimado: z.boolean(),
});
export type Movimento = z.infer<typeof MovimentoSchema>;

export const InsumoDoEstoqueSchema = z.object({
  id: z.string(),
  nome: z.string(),
  grupo: GrupoDeInsumoSchema,
  unidade: z.string(),
  /**
   * Comprado menos o que saiu. NULO = nenhuma compra lançada: sem compra o Talhio não sabe quanto tem, então não
   * calcula saldo nem avisa que vai faltar (decisão do Alisson, 18/12). O uso continua aparecendo.
   */
  saldo: z.number().nullable(),
  minimo: z.number().nullable(),
  /** Preço médio de compra, em reais por unidade. */
  precoMedio: z.number().nullable(),
  /** Quanto já saiu nesta safra. */
  usadoNaSafra: z.number(),
  /** Quanto do que saiu é estimativa pelo plano (manejo em andamento, sem a dose do monitor ainda). */
  estimadoNaSafra: z.number(),
  /** Quanto os manejos planejados ainda vão tirar. */
  previsto: z.number(),
  movimentos: z.array(MovimentoSchema),
});
export type InsumoDoEstoque = z.infer<typeof InsumoDoEstoqueSchema>;
export const EstoqueSchema = z.array(InsumoDoEstoqueSchema);

/** Lançar à mão o que a John Deere não registrou (ou um talhão sem monitor). */
export const NovoManejoSchema = z.object({
  talhaoId: z.string().min(1),
  tipo: TipoDeManejoSchema,
  dia: DiaSchema,
  areaHa: z.number().positive().max(100_000).nullable(),
  insumos: z.array(z.object({ insumoId: z.string().min(1), dose: z.number().positive().max(100_000) })).max(8),
  observacao: z.string().trim().max(1000).nullable(),
});
export type NovoManejo = z.infer<typeof NovoManejoSchema>;

/**
 * Área que o Talhio mediu num talhão num dia, pelo caminho das máquinas que passaram lá em ritmo de serviço
 * (a mesma cobertura do mapa). Serve para o "Lançar manejo" já vir com a área feita. `areaHa` nulo = nenhuma
 * máquina com sinal trabalhou ali nesse dia (distribuidor sem monitor, serviço terceirizado): a pessoa digita.
 */
export const AreaFeitaNoTalhaoSchema = z.object({
  talhaoId: z.string(),
  dia: DiaSchema,
  areaHa: z.number().nonnegative().nullable(),
  /** Área do talhão, para comparar. */
  areaDoTalhaoHa: z.number().positive(),
  maquinas: z.array(z.string()),
});
export type AreaFeitaNoTalhao = z.infer<typeof AreaFeitaNoTalhaoSchema>;

/** Entrada de compra no estoque. */
export const NovaEntradaSchema = z.object({
  insumoId: z.string().min(1),
  quantidade: z.number().positive().max(10_000_000),
  precoUnitario: z.number().positive().max(1_000_000).nullable(),
  descricao: z.string().trim().max(200).nullable(),
});
export type NovaEntrada = z.infer<typeof NovaEntradaSchema>;
