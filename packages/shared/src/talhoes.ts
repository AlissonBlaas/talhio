import { z } from 'zod';
import { PoligonoSchema } from './geo';

export const OperacaoSchema = z.enum(['plantio', 'pulverizacao', 'adubacao', 'colheita']);
export type Operacao = z.infer<typeof OperacaoSchema>;

export const TalhaoSchema = z.object({
  id: z.string().min(1),
  nome: z.string().min(1),
  areaHa: z.number().positive(),
  cultura: z.string().nullable(),
  contorno: PoligonoSchema,
  /** Operação em andamento no talhão, se houver. */
  operacao: OperacaoSchema.nullable(),
  /** Quanto da operação em andamento já foi feito, de 0 a 100. Nulo sem operação. */
  percentualFeito: z.number().min(0).max(100).nullable(),
  /**
   * Só na resposta de criar um talhão desenhado no app: foi criado também no Operations Center (`enviado`), a John
   * Deere recusou ou o servidor não está ligado a ela (`recusado`), ou ninguém pediu o envio (`nao-pedido`).
   * Nos três casos o talhão está salvo no Talhio.
   */
  envioDeere: z.enum(['enviado', 'recusado', 'nao-pedido']).optional(),
  /** Talhão desenhado no Talhio: só esses podem ser editados e apagados pelo aplicativo. Ausente = veio da John Deere ou de arquivo. */
  doApp: z.boolean().optional(),
  /** Talhão que veio de arquivo importado (KML ou pasta do monitor): existe só no Talhio até ser criado na John Deere. */
  deArquivo: z.boolean().optional(),
  /** Talhão do aplicativo ou de arquivo que tem cópia no Operations Center da fazenda. */
  naDeere: z.boolean().optional(),
  /** Grupo em que o administrador pôs o talhão (quarteirão, fazenda...). Nulo = sem grupo. Ausente em API antiga. */
  grupo: z.string().nullable().optional(),
});
export type Talhao = z.infer<typeof TalhaoSchema>;

/** Põe os talhões no grupo, ou tira de qualquer grupo com `grupo: null`. */
export const AgruparTalhoesSchema = z.object({
  ids: z.array(z.string().min(1).max(200)).min(1).max(1000),
  grupo: z.string().trim().min(1, 'Dê um nome ao grupo').max(40, 'Nome de grupo com até 40 letras').nullable(),
});
export type AgruparTalhoes = z.input<typeof AgruparTalhoesSchema>;

export const ListaTalhoesSchema = z.array(TalhaoSchema);

/** Dados para criar um talhão desenhado no app. A área é calculada pelo backend. */
export const NovoTalhaoSchema = z.object({
  nome: z.string().trim().min(1, 'Dê um nome ao talhão').max(60),
  cultura: z.string().trim().min(1).max(40).nullable().default(null),
  contorno: PoligonoSchema.refine((p) => (p.coordinates[0]?.length ?? 0) >= 4, 'O contorno precisa de pelo menos 3 cantos'),
  /**
   * Criar o talhão também na conta John Deere da fazenda (Operations Center), para a linha AB e o plano poderem
   * chegar ao monitor. É uma escrita na conta do cliente: só com o "sim" de quem está salvando.
   */
  enviarParaDeere: z.boolean().default(false),
});
export type NovoTalhao = z.input<typeof NovoTalhaoSchema>;

/**
 * Mudança num talhão desenhado no app. Só vai o que mudou; a área é recalculada pelo backend quando o contorno muda.
 * `enviarParaDeere` manda o talhão como ficou para o Operations Center (cria lá se ainda não existe; se existe,
 * troca o contorno e o nome). É escrita na conta do cliente: só com o "sim" de quem está salvando.
 */
export const EditarTalhaoSchema = z.object({
  nome: NovoTalhaoSchema.shape.nome.optional(),
  cultura: z.string().trim().min(1).max(40).nullable().optional(),
  contorno: NovoTalhaoSchema.shape.contorno.optional(),
  enviarParaDeere: z.boolean().default(false),
});
export type EditarTalhao = z.input<typeof EditarTalhaoSchema>;

/** `?naDeere=1` ao apagar: arquiva também a cópia do talhão no Operations Center. */
export const PedidoDeApagarTalhaoSchema = z.object({ naDeere: z.enum(['0', '1']).default('0') });

/**
 * O que aconteceu com a cópia na John Deere quando o talhão foi apagado do Talhio: `arquivado` (some de lá e do
 * mapa; dá para desarquivar no Operations Center), `recusado` (a John Deere não aceitou: a cópia continua lá e volta
 * a aparecer no mapa como talhão dela), `mantido` (ninguém pediu para arquivar: idem) ou `nao-tinha`.
 */
export const TalhaoApagadoSchema = z.object({ naDeere: z.enum(['arquivado', 'recusado', 'mantido', 'nao-tinha']) });
export type TalhaoApagado = z.infer<typeof TalhaoApagadoSchema>;

/**
 * Envio em lote, para a John Deere, dos talhões que só existem no Talhio (de arquivo ou desenhados no app sem cópia
 * lá). `faltam` = quantos ainda não estão lá; `emAndamento` = o servidor está criando agora; `criados` e `recusados`
 * contam o último envio (zerados enquanto nenhum rodou).
 */
export const EnvioDosTalhoesSchema = z.object({ faltam: z.number().int().min(0), emAndamento: z.boolean(), criados: z.number().int().min(0), recusados: z.number().int().min(0) });
export type EnvioDosTalhoes = z.infer<typeof EnvioDosTalhoesSchema>;

/**
 * Talhão arquivado pelo aplicativo: saiu do mapa e das listas e fica na tela "Talhões arquivados", de onde volta
 * (restaurar) ou sai de vez (apagar). `origem`: desenhado no app, vindo de arquivo ou da conta John Deere.
 */
export const TalhaoArquivadoSchema = z.object({
  id: z.string(),
  nome: z.string(),
  areaHa: z.number(),
  origem: z.enum(['app', 'arquivo', 'deere']),
  /** Existe (ou existia) também na conta John Deere da fazenda. */
  naDeere: z.boolean(),
  arquivadoEm: z.string(),
});
export type TalhaoArquivado = z.infer<typeof TalhaoArquivadoSchema>;
export const ListaDeTalhoesArquivadosSchema = z.array(TalhaoArquivadoSchema);

/**
 * O que aconteceu na John Deere ao arquivar ou restaurar um talhão: `feito` (arquivado ou desarquivado lá também),
 * `recusado` (a John Deere não aceitou: lá ele ficou como estava) ou `nao-tinha` (o talhão só existe no Talhio).
 */
export const ArquivamentoDoTalhaoSchema = z.object({ naDeere: z.enum(['feito', 'recusado', 'nao-tinha']) });
export type ArquivamentoDoTalhao = z.infer<typeof ArquivamentoDoTalhaoSchema>;

/**
 * O chão do talhão por onde as máquinas já passaram em ritmo de serviço, dia após dia (o caminho alargado pela largura
 * do implemento), para o mapa pintar as passadas FEITAS. É uma grade de células quadradas de `celM` metros, com o
 * canto sudoeste em (`lng0`, `lat0`); `mapa` tem um bit por célula, linha a linha a partir do sul, em base64.
 * Célula de um ponto: coluna = (lng - lng0) * mPorLng / celM, linha = (lat - lat0) * mPorLat / celM.
 * O Talhio não sabe se o implemento estava baixado: é "passou aqui", não "plantou aqui".
 */
export const CoberturaDoTalhaoSchema = z.object({
  talhaoId: z.string(),
  /** Primeiro e último dia (AAAA-MM-DD) com passada guardada dentro do período olhado. */
  desde: z.string(),
  ate: z.string(),
  /** Quantos dias para trás o servidor olhou. */
  diasOlhados: z.number().int().positive(),
  celM: z.number().positive(),
  colunas: z.number().int().positive(),
  linhas: z.number().int().positive(),
  lng0: z.number(),
  lat0: z.number(),
  mPorLng: z.number().positive(),
  mPorLat: z.number().positive(),
  /**
   * Há cobertura com ÁREA (largura do implemento conhecida)? Falso = só o rastro das máquinas: `cobertaPct` é 0 e
   * `mapa` vem vazio, e o que existe para mostrar é o `desenho` de cada operação. API antiga não manda (vale true).
   */
  medido: z.boolean().default(true),
  /** Parte do talhão coberta, em % (só o que tem área). */
  cobertaPct: z.number().min(0).max(100),
  mapa: z.string(),
  /**
   * A grade do `desenho` de cada operação: a mesma origem (`lng0`, `lat0`), com células de `celM` metros (maiores que
   * as de `mapa`, para o desenho ficar leve). Nulo em API antiga.
   */
  miniatura: z.object({ celM: z.number().positive(), colunas: z.number().int().positive(), linhas: z.number().int().positive() }).nullable().default(null),
  /**
   * O mesmo chão separado por operação, pelo TIPO da máquina que passou: colheitadeira = colheita, pulverizador =
   * pulverização, trator = plantio (o trator também aduba; o Talhio não distingue os dois sem plano). Cada item tem o
   * mapa na MESMA grade. Só vêm as operações com alguma passada; API antiga não manda (vale `mapa`, tudo junto).
   */
  porOperacao: z
    .array(z.object({
        operacao: z.enum(['plantio', 'pulverizacao', 'colheita']),
        /** Tem área (largura conhecida)? Falso = só o rastro: `cobertaPct` 0 e `mapa` vazio. */
        medido: z.boolean().default(true),
        cobertaPct: z.number().min(0).max(100),
        desde: z.string(),
        ate: z.string(),
        mapa: z.string(),
        /** Por onde as máquinas dessa operação passaram, rastro incluído, na grade de `miniatura` (um bit por célula, base64). */
        desenho: z.string().nullable().default(null),
      }))
    .default([]),
});
export type CoberturaDoTalhao = z.infer<typeof CoberturaDoTalhaoSchema>;
/** As operações que o mapa separa nas passadas feitas. */
export type OperacaoNoMapa = CoberturaDoTalhao['porOperacao'][number]['operacao'];
/** Nulo: nenhuma passada guardada nesse talhão no período (ou falta a largura do implemento para fazer a conta). */
export const CoberturaDoTalhaoOuNadaSchema = CoberturaDoTalhaoSchema.nullable();

/**
 * Quanto de cada talhão já foi coberto, por operação (a mesma conta de `CoberturaDoTalhao`, sem os mapas): é o que o
 * mapa da fazenda usa para colorir o talhão inteiro sem ninguém tocar nele. Só vêm talhões com alguma passada.
 */
export const AndamentoDosTalhoesSchema = z.array(
  z.object({
    talhaoId: z.string(),
    porOperacao: z.array(z.object({ operacao: z.enum(['plantio', 'pulverizacao', 'colheita']), cobertaPct: z.number().min(0).max(100), ate: z.string() })),
  }),
);
export type AndamentoDosTalhoes = z.infer<typeof AndamentoDosTalhoesSchema>;
