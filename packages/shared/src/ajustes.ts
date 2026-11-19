import { z } from 'zod';

/** Ajustes da fazenda que valem para todo mundo dela. Nulo = ainda não informado. */
export const AjustesSchema = z.object({
  /** Preço do litro de diesel, em reais. É o que transforma litros em custo nos relatórios. */
  precoDoDiesel: z.number().nullable(),
});
export type Ajustes = z.infer<typeof AjustesSchema>;

/** O que o administrador pode mudar. Preço fora da faixa quase sempre é erro de digitação (centavos sem vírgula). */
export const MudarAjustesSchema = z.object({
  precoDoDiesel: z.number().min(1, 'Informe o preço por litro, em reais.').max(30, 'Confira o preço: é por litro, em reais.').nullable(),
});
export type MudarAjustes = z.infer<typeof MudarAjustesSchema>;
