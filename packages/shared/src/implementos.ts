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
