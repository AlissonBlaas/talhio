import { z } from 'zod';

/** Quantos dias, no máximo, o fechamento de diesel cobre de uma vez. */
export const DIAS_MAXIMOS_DO_FECHAMENTO = 62;

/**
 * Os números de diesel de uma máquina num dia, ou somados no período. Tudo que depende de leitura do motor é NULO
 * quando não há leitura (nunca zero): a tela e a planilha mostram "—".
 */
const NumerosDoDieselSchema = z.object({
  /** Horas de motor ligado (trabalhando + parada com o motor ligado + transporte). */
  horas: z.number(),
  /** Litros que o motor informou. Nulo = sem leitura. */
  litros: z.number().nullable(),
  /** Litros por hora de motor. */
  lPorHora: z.number().nullable(),
  /** Litros gastos com a máquina parada e o motor ligado. Nulo = sem o consumo separado por estado. */
  litrosParada: z.number().nullable(),
  /** Minutos com o motor ligado e a máquina parada. */
  paradoMin: z.number(),
  areaHa: z.number(),
  /** Litros por hectare. Nulo sem litros ou sem área. */
  lPorHa: z.number().nullable(),
  /** Custo do diesel em reais (litros x preço). Nulo sem litros ou sem preço informado. */
  custo: z.number().nullable(),
});

/**
 * Fechamento de diesel: cada máquina, dia a dia, num período. É a conta que o agrônomo fazia na mão, máquina por
 * máquina. Só entram os dias em que a máquina teve motor ligado ou litros lidos.
 */
export const FechamentoDeDieselSchema = z.object({
  de: z.string(),
  ate: z.string(),
  /** Preço do litro usado nos custos; nulo = não informado (os custos vêm nulos). */
  precoDoDiesel: z.number().nullable(),
  maquinas: z.array(
    z.object({
      id: z.string(),
      nome: z.string(),
      total: NumerosDoDieselSchema,
      /** Dias com motor ligado e SEM litros lidos: o total de litros da máquina não inclui esses dias. */
      diasSemLeitura: z.number().int().nonnegative(),
      dias: z.array(NumerosDoDieselSchema.extend({ dia: z.string() })),
    }),
  ),
  total: NumerosDoDieselSchema,
});
export type FechamentoDeDiesel = z.infer<typeof FechamentoDeDieselSchema>;
export type NumerosDoDiesel = z.infer<typeof NumerosDoDieselSchema>;
