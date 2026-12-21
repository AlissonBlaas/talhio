import { z } from 'zod';

/** Ajustes da fazenda que valem para todo mundo dela. Nulo = ainda não informado. */
export const AjustesSchema = z.object({
  /** Preço do litro de diesel, em reais. É o que transforma litros em custo nos relatórios. */
  precoDoDiesel: z.number().nullable(),
  /**
   * Resumo da semana mandado sozinho ao grupo do WhatsApp, toda segunda de manhã. Ligado por padrão (só sai se a
   * fazenda tiver o grupo escolhido). Ausente em API antiga.
   */
  resumoSemanal: z.boolean().optional(),
  /**
   * Aviso no grupo do WhatsApp quando um insumo com compra lançada vai faltar (saldo abaixo do que os planos ainda vão
   * usar, ou abaixo do mínimo). Ligado por padrão. O push do mesmo aviso é escolha de cada pessoa (Filtros das
   * notificações). Ausente em API antiga.
   */
  avisoDeInsumoNoGrupo: z.boolean().optional(),
});
export type Ajustes = z.infer<typeof AjustesSchema>;

/** O que o administrador pode mudar. Preço fora da faixa quase sempre é erro de digitação (centavos sem vírgula). */
export const MudarAjustesSchema = z.object({
  /** Ausente = não mexe (cada tela manda só o que mudou; o app antigo manda só o preço). */
  precoDoDiesel: z.number().min(1, 'Informe o preço por litro, em reais.').max(30, 'Confira o preço: é por litro, em reais.').nullable().optional(),
  resumoSemanal: z.boolean().optional(),
  avisoDeInsumoNoGrupo: z.boolean().optional(),
});
export type MudarAjustes = z.infer<typeof MudarAjustesSchema>;
