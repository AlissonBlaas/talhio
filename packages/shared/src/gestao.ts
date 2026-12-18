import { z } from 'zod';
import { DiaSchema } from './relatorio';

/**
 * Gestão da safra (18/12, pedido do Alisson): caderno de campo por talhão, estoque de insumos e custo de produção.
 * Sem fiscal nem contábil: o Talhio registra o que foi feito em cada talhão, o que saiu do estoque e quanto custou
 * por hectare e por saca. Rotas em `/v1/gestao`. A fonte principal são os PLANOS do Talhio: a dose do plano vezes a
 * área que as máquinas cobriram no talhão (a mesma cobertura do mapa) é o consumo ESTIMADO, até alguém confirmar o
 * que foi feito. A Mangueira não usa o Operations Center, então a dose aplicada não vem da John Deere.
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
   * `true` = ESTIMADO: dose do plano x área que as máquinas já fizeram (pelo caminho delas). `false` = informada à mão
   * (manejo lançado, ou o plano confirmado no talhão).
   */
  estimado: z.boolean(),
  /**
   * A mesma dose na unidade do ESTOQUE por hectare (semente: sementes por hectare), que é como o "Lançar manejo" pede.
   * Nulo = não dá para converter ainda (falta dizer quanto da dose cabe em cada unidade do estoque).
   */
  doseNoEstoque: z.number().nullable().optional(),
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
  /** O plano de onde o manejo saiu (origem `plano`) ou que ele confirmou (origem `manual`). */
  planoId: z.string().nullable(),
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
  /** Manejos que vieram sozinhos dos planos (com a área medida pelas máquinas) nesta safra. */
  manejosAutomaticos: z.number(),
  /** Manejos que vieram das operações documentadas na John Deere (com a dose medida pelo monitor) nesta safra. */
  manejosDaJohnDeere: z.number().optional(),
  manejosTotal: z.number(),
  /** Diesel da safra lido do monitor, em litros (nulo = sem leitura). Entra no custo com o preço da Config. */
  dieselLitros: z.number().nullable().optional(),
  /** Preço do diesel da Config; nulo = sem preço, o diesel fica fora do custo. */
  precoDoDiesel: z.number().nullable().optional(),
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
  /** Só na entrada: o preço por unidade lançado na compra (para corrigir a compra). */
  precoUnitario: z.number().nullable().optional(),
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
  /** Só semente: quantas sementes vêm em cada unidade. Sem isso o Talhio não converte sementes/ha em sacos. */
  sementesPorUnidade: z.number().nullable(),
  /**
   * Fertilizante, defensivo e outro: quanto da dose do plano (em `unidadeDaDose`) cabe em uma unidade do estoque. Ex.:
   * adubo em sacos de 50 kg = 50. Só é preciso quando a unidade não converte sozinha (kg e t, L e mL).
   */
  dosePorUnidade: z.number().nullable().optional(),
  /** Em que unidade o PLANO dá a dose deste insumo: "kg" (adubo), "L" (defensivo); nulo em semente e outro. */
  unidadeDaDose: z.string().nullable().optional(),
  /** A unidade do estoque não converte para a do plano e falta o `dosePorUnidade`: o plano não dá baixa. */
  semConversao: z.boolean().optional(),
  /** Quanto já saiu nesta safra. */
  usadoNaSafra: z.number(),
  /** Quanto do que saiu é estimativa pelo plano (manejo em andamento, sem a dose do monitor ainda). */
  estimadoNaSafra: z.number(),
  /** Quanto os manejos planejados ainda vão tirar. */
  previsto: z.number(),
  movimentos: z.array(MovimentoSchema),
});
export type InsumoDoEstoque = z.infer<typeof InsumoDoEstoqueSchema>;

/** Precisa comprar: o saldo não cobre o que os planos ainda vão tirar, ou ficou abaixo do mínimo. Sem compra, nunca. */
export const emFalta = (i: Pick<InsumoDoEstoque, 'saldo' | 'minimo' | 'previsto'>) => i.saldo !== null && (i.saldo - i.previsto < 0 || (i.minimo !== null && i.saldo < i.minimo));
export const EstoqueSchema = z.array(InsumoDoEstoqueSchema);

/**
 * Lançar à mão um manejo (distribuidor sem monitor, serviço terceirizado, anotação) ou CONFIRMAR um plano num talhão
 * (`planoId`): aí os números lançados substituem a estimativa do plano. A dose da semente é em sementes por hectare;
 * a dos outros insumos, na unidade do estoque por hectare.
 */
export const NovoManejoSchema = z.object({
  talhaoId: z.string().min(1),
  tipo: TipoDeManejoSchema,
  dia: DiaSchema,
  areaHa: z.number().positive().max(100_000).nullable(),
  insumos: z.array(z.object({ insumoId: z.string().min(1), dose: z.number().positive().max(2_000_000) })).max(8),
  observacao: z.string().trim().max(1000).nullable(),
  planoId: z.string().min(1).max(100).nullable().optional(),
  cultura: z.string().trim().max(40).nullable().optional(),
  produtividadeScHa: z.number().positive().max(1000).nullable().optional(),
  umidadePct: z.number().positive().max(60).nullable().optional(),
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

/** Insumo novo, cadastrado junto com a primeira compra. O diesel não entra: ele vem do monitor e da Config. */
export const NovoInsumoSchema = z.object({
  nome: z.string().trim().min(2).max(60),
  grupo: GrupoDeInsumoSchema.exclude(['combustivel']),
  unidade: z.string().trim().min(1).max(10),
});
export type NovoInsumo = z.infer<typeof NovoInsumoSchema>;

/**
 * Compra lançada no estoque: de um insumo que já existe (`insumoId`) ou de um novo (`novo`). Junto dá para acertar o
 * mínimo do aviso e, na semente, quantas sementes vêm em cada unidade.
 */
export const NovaEntradaSchema = z
  .object({
    insumoId: z.string().min(1).nullable(),
    novo: NovoInsumoSchema.nullable().optional(),
    dia: DiaSchema.optional(),
    quantidade: z.number().positive().max(10_000_000),
    precoUnitario: z.number().positive().max(1_000_000).nullable(),
    descricao: z.string().trim().max(200).nullable(),
    minimo: z.number().nonnegative().max(10_000_000).nullable().optional(),
    sementesPorUnidade: z.number().positive().max(100_000_000).nullable().optional(),
    dosePorUnidade: z.number().positive().max(1_000_000).nullable().optional(),
  })
  .refine((e) => (e.insumoId ? !e.novo : !!e.novo), { message: 'Escolha um insumo ou cadastre um novo', path: ['insumoId'] });
export type NovaEntrada = z.infer<typeof NovaEntradaSchema>;

/**
 * Corrigir um insumo (tudo, de uma vez). Mudando a unidade de um insumo que já tem compra ou lançamento, `fator` diz
 * quantas unidades NOVAS há em uma antiga (de sc para kg, com sacos de 40 kg: 40): compras, preço, mínimo e doses
 * lançadas são convertidos juntos. Nome novo: o antigo continua valendo para os planos escritos com ele.
 */
export const EditarInsumoSchema = z.object({
  nome: z.string().trim().min(2).max(60),
  grupo: GrupoDeInsumoSchema.exclude(['combustivel']),
  unidade: z.string().trim().min(1).max(10),
  fator: z.number().positive().max(1_000_000).nullable().optional(),
  minimo: z.number().nonnegative().max(10_000_000).nullable(),
  sementesPorUnidade: z.number().positive().max(100_000_000).nullable(),
  dosePorUnidade: z.number().positive().max(1_000_000).nullable(),
});
export type EditarInsumo = z.infer<typeof EditarInsumoSchema>;

/** Corrigir uma compra já lançada. */
export const EditarCompraSchema = z.object({
  dia: DiaSchema,
  quantidade: z.number().positive().max(10_000_000),
  precoUnitario: z.number().positive().max(1_000_000).nullable(),
  descricao: z.string().trim().max(200).nullable(),
});
export type EditarCompra = z.infer<typeof EditarCompraSchema>;

/** A unidade da dose do plano converte sozinha para estas unidades do estoque (quanto da dose cabe em 1 unidade). */
export const CONVERSAO_DA_DOSE: Record<string, Record<string, number>> = { kg: { kg: 1, t: 1000, g: 0.001 }, L: { l: 1, ml: 0.001 } };
