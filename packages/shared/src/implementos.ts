import { z } from 'zod';
import { NOME_DA_OPERACAO_DO_PLANO, OperacaoDoPlanoSchema, type OperacaoDoPlano } from './planos';

/**
 * O que o implemento faz no chão: as mesmas cinco operações do plano (preparo do solo, plantio, adubação,
 * pulverização e colheita). É o que diz de qual operação é a passada de uma máquina: o mesmo trator planta com a
 * plantadeira e prepara o solo com a grade.
 */
export const OperacaoDoImplementoSchema = OperacaoDoPlanoSchema;
export type OperacaoDoImplemento = OperacaoDoPlano;
export const NOME_DA_OPERACAO_DO_IMPLEMENTO = NOME_DA_OPERACAO_DO_PLANO;
/** Na ordem da safra, como no plano. */
export const OPERACOES_DO_IMPLEMENTO: OperacaoDoImplemento[] = ['preparo', 'plantio', 'adubacao', 'pulverizacao', 'colheita'];

const LarguraSchema = z.number().min(0.5, 'Informe a largura em metros').max(60, 'Largura grande demais');

/** Implemento do cadastro da fazenda (plantadeira, grade, barra do pulverizador, plataforma...). */
export const ImplementoSchema = z.object({
  id: z.string().min(1),
  nome: z.string().min(1),
  operacao: OperacaoDoImplementoSchema,
  /** Largura de trabalho, em metros. Nulo = não informada: a máquina usa a largura das linhas do talhão. */
  larguraM: z.number().positive().nullable(),
  /** Máquinas em que o implemento está agora. */
  maquinaIds: z.array(z.string()).default([]),
});
export type Implemento = z.infer<typeof ImplementoSchema>;
export const ListaImplementosSchema = z.array(ImplementoSchema);

export const NovoImplementoSchema = z.object({
  nome: z.string().trim().min(1, 'Dê um nome ao implemento').max(60),
  operacao: OperacaoDoImplementoSchema,
  larguraM: LarguraSchema.nullable().default(null),
});
export type NovoImplemento = z.input<typeof NovoImplementoSchema>;

/** Qual implemento está na máquina. Nulo = nenhum (a máquina volta a ser lida pelo tipo dela). */
export const ImplementoDaMaquinaSchema = z.object({ implementoId: z.string().min(1).nullable() });
export type ImplementoDaMaquina = z.infer<typeof ImplementoDaMaquinaSchema>;

/**
 * A operação que o MAPA mostra para a passada de um implemento. O mapa separa três (plantio, pulverização e
 * colheita); preparo do solo e adubação não entram em nenhuma delas (nulo): a passada conta no total do talhão, mas
 * não como plantado, pulverizado nem colhido.
 */
export function operacaoNoMapaDoImplemento(operacao: OperacaoDoImplemento): 'plantio' | 'pulverizacao' | 'colheita' | null {
  return operacao === 'plantio' || operacao === 'pulverizacao' || operacao === 'colheita' ? operacao : null;
}

/**
 * A operação de um implemento pelo tipo que o fornecedor dá a ele (em inglês na John Deere, às vezes em português
 * no nome). Nulo = o Talhio não reconhece: esse não é trazido sozinho, a pessoa cadastra dizendo o que ele faz.
 */
export function operacaoDoTipoDeImplemento(tipo: string | null, nome = ''): OperacaoDoImplemento | null {
  const t = `${tipo ?? ''} ${nome}`.toLowerCase();
  if (/platform|header|draper|corn ?head|plataforma|colh/.test(t)) return 'colheita';
  if (/planter|seeder|drill|plantadeira|semeadora|plant/.test(t)) return 'plantio';
  if (/sprayer|boom|pulveriz/.test(t)) return 'pulverizacao';
  if (/spreader|fertiliz|adub|distribuidor/.test(t)) return 'adubacao';
  if (/tillage|disk|disc|harrow|plow|plough|ripper|cultivator|grade|arado|subsolador|escarificador/.test(t)) return 'preparo';
  return null;
}

/**
 * Largura de trabalho (m) de uma plataforma de colheita pelo MODELO: nas plataformas John Deere os dois últimos
 * algarismos são a largura em pés (730FD = 30 pés = 9,1 m; 725D e 625F = 25 pés = 7,6 m; 622 = 22 pés = 6,7 m).
 * Só plataformas (o cadastro da John Deere não informa a largura; plantadeira, grade e barra não a trazem no
 * modelo). Nulo = não dá para saber: a pessoa preenche. É um ponto de partida: quem cadastra confere.
 */
export function larguraDoModeloDaPlataforma(tipo: string | null, modelo: string | null): number | null {
  if (!/platform|header|draper|plataforma/i.test(tipo ?? '')) return null;
  const achado = /^\D*\d(\d{2})\D*$/.exec((modelo ?? '').trim());
  const pes = achado ? Number(achado[1]) : 0;
  return pes >= 15 && pes <= 50 ? Math.round(pes * 0.3048 * 10) / 10 : null;
}

/** O que o "Trazer da John Deere" fez: a lista já atualizada e a conta do que entrou. */
export const ImplementosTrazidosSchema = z.object({
  implementos: ListaImplementosSchema,
  /** Quantos entraram agora no cadastro. */
  trazidos: z.number().int().min(0),
  /** Quantos de lá já estavam no cadastro (trazidos antes, ou com o mesmo nome). */
  jaExistiam: z.number().int().min(0),
  /** Nomes dos que ficaram de fora porque o Talhio não soube dizer o que fazem. */
  semOperacao: z.array(z.string()),
});
export type ImplementosTrazidos = z.infer<typeof ImplementosTrazidosSchema>;
