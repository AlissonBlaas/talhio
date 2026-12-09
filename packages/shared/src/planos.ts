import { z } from 'zod';
import { OperacaoSchema } from './talhoes';

const DiaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Escolha a data');
const texto = (max: number) => z.string().trim().min(1).max(max).nullable().default(null);
const numero = (max: number) => z.number().positive().max(max).nullable().default(null);

/**
 * Em que pé está o envio do plano ao monitor da máquina. Os valores são os de antes de o envio existir (app antigo
 * valida com esta lista fechada: NÃO acrescentar valor). Hoje: `aguardando-liberacao` = ainda não enviado à John
 * Deere; `na-fila` = criado no Work Planner do Operations Center, esperando a máquina; `recebido` = a máquina já
 * começou ou concluiu. O detalhe por talhão está em `Plano.envioDeere`.
 */
export const EnvioDoPlanoSchema = z.enum(['aguardando-liberacao', 'na-fila', 'recebido']);
export type EnvioDoPlano = z.infer<typeof EnvioDoPlanoSchema>;

/**
 * As operações de um PLANO: as quatro de sempre mais o preparo do solo (05/12/2026; no Work Planner da John Deere,
 * "Preparo do Solo", `dtiTillage`). É uma lista À PARTE de `OperacaoSchema` de propósito: talhões, mapa e painel
 * continuam com as quatro, e app antigo valida a operação com a lista fechada antiga. Por isso plano de preparo só é
 * entregue a quem pede (`GET /planos?comPreparo=1`) e, no relatório, aparece em campos novos e opcionais
 * (`porOperacao[].tipo`, `andamentoDoPreparo`). NÃO acrescentar valor a `OperacaoSchema`.
 */
export const OperacaoDoPlanoSchema = z.enum([...OperacaoSchema.options, 'preparo']);
export type OperacaoDoPlano = z.infer<typeof OperacaoDoPlanoSchema>;
export const NOME_DA_OPERACAO_DO_PLANO: Record<OperacaoDoPlano, string> = { plantio: 'Plantio', pulverizacao: 'Pulverização', adubacao: 'Adubação', colheita: 'Colheita', preparo: 'Preparo do solo' };

/** Plano de trabalho: o que fazer, em quais talhões, com quais máquinas e a partir de quando. */
export const NovoPlanoSchema = z
  .object({
    /** O primeiro é o talhão principal; os demais recebem o mesmo plano. */
    talhaoIds: z.array(z.string().min(1).max(100)).min(1, 'Escolha o talhão').max(20),
    operacao: OperacaoDoPlanoSchema,
    cultura: texto(40),
    /** Nome técnico da cultura no cadastro da John Deere (de `GET /planos/culturas`). Sem ele, vale o nome escrito. */
    culturaDeere: texto(60),
    variedade: texto(60),
    sementesPorHa: numero(2_000_000),
    espacamentoCm: numero(500),
    /** Adubo ou defensivo. */
    produto: texto(60),
    /** kg/ha (adubo) ou L/ha (pulverização). */
    doseProduto: numero(100_000),
    /** Profundidade de trabalho do preparo do solo, em cm. Opcional. */
    profundidadeCm: numero(100),
    dataInicio: DiaSchema,
    recado: texto(300),
    maquinaIds: z.array(z.string().min(1).max(100)).min(1, 'Escolha pelo menos uma máquina').max(30),
  })
  .superRefine((plano, ctx) => {
    if (plano.operacao !== 'plantio') return;
    if (!plano.cultura) ctx.addIssue({ code: 'custom', path: ['cultura'], message: 'Escolha a cultura' });
    if (!plano.variedade) ctx.addIssue({ code: 'custom', path: ['variedade'], message: 'Informe a variedade' });
    if (!plano.sementesPorHa) ctx.addIssue({ code: 'custom', path: ['sementesPorHa'], message: 'Informe a taxa' });
  });
export type NovoPlano = z.input<typeof NovoPlanoSchema>;

export const PlanoSchema = z.object({
  id: z.string().min(1),
  talhoes: z.array(z.object({ id: z.string(), nome: z.string() })),
  operacao: OperacaoDoPlanoSchema,
  cultura: z.string().nullable(),
  culturaDeere: z.string().nullable().optional(),
  variedade: z.string().nullable(),
  sementesPorHa: z.number().nullable(),
  espacamentoCm: z.number().nullable(),
  produto: z.string().nullable(),
  doseProduto: z.number().nullable(),
  profundidadeCm: z.number().nullable().optional(),
  dataInicio: DiaSchema,
  recado: z.string().nullable(),
  maquinas: z.array(z.object({ id: z.string(), nome: z.string(), envio: EnvioDoPlanoSchema })),
  /**
   * O envio à John Deere, talhão a talhão (o Work Planner tem um plano por talhão). Nulo = ninguém mandou ainda.
   * `estado`: `enviado` (criado no Work Planner), `sem-talhao-na-deere` (o talhão só existe no Talhio: não há para
   * onde mandar) ou `recusado` (a John Deere não aceitou; `aviso` diz o que fazer). `situacao` é a do Work Planner:
   * planejado, em execução ou concluído (nula se não enviado ou se foi apagado lá). `aviso` também aparece em plano
   * enviado sem a máquina ou sem a linha.
   */
  envioDeere: z
    .object({
      talhoes: z.array(
        z.object({
          talhaoId: z.string(),
          nome: z.string(),
          estado: z.enum(['enviado', 'sem-talhao-na-deere', 'recusado']),
          situacao: z.enum(['PLANNED', 'IN_PROGRESS', 'COMPLETED']).nullable(),
          aviso: z.string().nullable(),
        }),
      ),
      enviadoEm: z.string().nullable(),
    })
    .nullable()
    .default(null),
  criadoEm: z.string(),
});
export type Plano = z.infer<typeof PlanoSchema>;
export const ListaPlanosSchema = z.array(PlanoSchema);

/** `?naDeere=1` ao apagar: apaga também, do Work Planner, os planos que o Talhio criou lá e que ainda não foram executados. */
export const PedidoDeApagarPlanoSchema = z.object({ naDeere: z.enum(['0', '1']).default('0') });

/**
 * O plano saiu do Talhio. Na John Deere: `apagado` (tudo que estava lá e ainda não tinha sido executado), `parcial`
 * (algum ficou: já estava em execução ou concluído, ou a John Deere recusou), `mantido` (ninguém pediu para apagar
 * lá) ou `nao-tinha` (o plano nunca foi enviado).
 */
export const PlanoApagadoSchema = z.object({ naDeere: z.enum(['apagado', 'parcial', 'mantido', 'nao-tinha']) });
export type PlanoApagado = z.infer<typeof PlanoApagadoSchema>;

/**
 * Aviso da John Deere no Work Planner (visto em 05/12/2026): a partir de 01/02/2027 só monitor com software 25.4 ou
 * mais novo recebe plano à distância. Vale para o plano enviado pelo Talhio, que segue pelo mesmo caminho. O Talhio
 * não lê a versão do monitor, então o aviso é geral; depois da data o texto muda.
 */
export function avisoDoMonitor(hoje = new Date()): string {
  return hoje < new Date(2027, 1, 1)
    ? 'A partir de 1º de fevereiro de 2027, o monitor da máquina precisa do software 25.4 ou mais novo para receber planos à distância. Confira a versão dos monitores com a concessionária antes dessa data.'
    : 'O monitor da máquina precisa do software 25.4 ou mais novo para receber planos à distância. Se o plano não chegar ao trator, confira a versão do monitor com a concessionária.';
}

/**
 * O que o formulário do plano oferece para ESCOLHER em vez de digitar: os nomes do cadastro da John Deere em uso na
 * fazenda (`doCadastro`: é o nome que vai como dado no plano) e o que a fazenda já usou em planos anteriores, do mais
 * recente para o mais antigo. `valores` são os números já usados (sementes por hectare, espaçamento, doses,
 * profundidade), para repetir com um toque.
 */
const NomeDoPlanoSchema = z.object({ nome: z.string().min(1), doCadastro: z.boolean() });
export const OpcoesDoPlanoSchema = z.object({
  variedades: z.array(NomeDoPlanoSchema),
  defensivos: z.array(NomeDoPlanoSchema),
  fertilizantes: z.array(NomeDoPlanoSchema),
  valores: z.object({
    sementesPorHa: z.array(z.number()),
    espacamentoCm: z.array(z.number()),
    doseDefensivo: z.array(z.number()),
    doseFertilizante: z.array(z.number()),
    profundidadeCm: z.array(z.number()),
  }),
});
export type OpcoesDoPlano = z.infer<typeof OpcoesDoPlanoSchema>;
export const SEM_OPCOES_DO_PLANO: OpcoesDoPlano = { variedades: [], defensivos: [], fertilizantes: [], valores: { sementesPorHa: [], espacamentoCm: [], doseDefensivo: [], doseFertilizante: [], profundidadeCm: [] } };
