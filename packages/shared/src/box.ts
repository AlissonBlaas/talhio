import { z } from 'zod';

/**
 * Talhio Box: o aparelho próprio de telemetria (tomada de 9 pinos ou, no trator antigo, alternador). O programa dele
 * está em `firmware/talhio-box`. Campo ausente = a máquina não informou: nunca vira zero nem estimativa.
 */
const medida = (menor: number, maior: number) => z.number().min(menor).max(maior).optional();

/** Uma amostra da Box: o que aconteceu nos `dur` segundos até o instante `t`. */
export const LeituraDaBoxSchema = z.object({
  /** Segundos desde 1970 (UTC). É também o que impede gravar a mesma amostra duas vezes. */
  t: z.number().int().positive(),
  dur: z.number().positive().max(600),
  lat: medida(-90, 90),
  lng: medida(-180, 180),
  /** Velocidade pelo GPS da Box. */
  kmh: medida(0, 150),
  rpm: medida(0, 8000),
  /** Segundos de motor ligado dentro da amostra. */
  motorS: medida(0, 600),
  /** Litros gastos dentro da amostra (vazão do motor x tempo). */
  litros: medida(0, 50),
  cargaPct: medida(0, 250),
  tempC: medida(-60, 250),
  tanquePct: medida(0, 100),
  bateriaV: medida(0, 60),
  engatePct: medida(0, 100),
  emTrabalho: z.boolean().optional(),
  tdfRpm: medida(0, 8000),
  horimetroH: medida(0, 200_000),
  dieselTotalL: medida(0, 10_000_000),
});
export type LeituraDaBox = z.infer<typeof LeituraDaBoxSchema>;

/** O que a Box manda. As leituras são conferidas uma a uma no servidor: uma ruim não segura a fila das outras. */
export const EnvioDaBoxSchema = z.object({ versao: z.string().max(20), leituras: z.array(z.unknown()).min(1).max(200) });
export type EnvioDaBox = z.infer<typeof EnvioDaBoxSchema>;

export const ReciboDaBoxSchema = z.object({ gravadas: z.number().int(), repetidas: z.number().int(), recusadas: z.number().int() });
export type ReciboDaBox = z.infer<typeof ReciboDaBoxSchema>;

export const BoxSchema = z.object({
  id: z.string(),
  nome: z.string(),
  /** Máquina do Talhio em que ela está. Nulo = máquina que o Talhio não conhece (outra marca, trator antigo). */
  maquinaId: z.string().nullable(),
  versao: z.string().nullable(),
  ultimoSinal: z.string().nullable(),
});
export type Box = z.infer<typeof BoxSchema>;

export const NovaBoxSchema = z.object({ nome: z.string().trim().min(1, 'Dê um nome à Box').max(60), maquinaId: z.string().min(1).max(100).nullable().default(null) });
export type NovaBox = z.input<typeof NovaBoxSchema>;

/** A chave só aparece aqui, uma vez: o servidor guarda apenas o SHA-256 dela. */
export const BoxCriadaSchema = z.object({ box: BoxSchema, chave: z.string() });
export type BoxCriada = z.infer<typeof BoxCriadaSchema>;

/** O dia de uma Box, para comparar com o Operations Center ou com o horímetro. Nulo = sem leitura. */
export const DiaDaBoxSchema = z.object({
  dia: z.string(),
  leituras: z.number().int(),
  primeira: z.string().nullable(),
  ultima: z.string().nullable(),
  motorH: z.number().nullable(),
  /** Motor ligado sem andar. */
  paradoH: z.number().nullable(),
  /** Nulo também quando faltou a vazão em alguma leitura com o motor ligado: um total pela metade enganaria. */
  litros: z.number().nullable(),
  /** Leituras com o motor ligado em que o consumo não veio. */
  leiturasSemConsumo: z.number().int(),
  horimetroH: z.number().nullable(),
});
export type DiaDaBox = z.infer<typeof DiaDaBoxSchema>;
