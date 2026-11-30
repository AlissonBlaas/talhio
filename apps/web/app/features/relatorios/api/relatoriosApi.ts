import { RelatorioSchema, type Periodo, type Relatorio } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

const consulta = (data: string | null) => (data ? `?data=${data}` : "");

export const relatoriosApi = {
  /** `data` (AAAA-MM-DD) escolhe o dia, o último dos 7 dias ou o mês; sem ela vale o período corrente. */
  buscar: async (periodo: Periodo, data: string | null): Promise<Relatorio> => RelatorioSchema.parse(await apiClient.get(`/relatorios/${periodo}${consulta(data)}`)),
  pdf: (periodo: Periodo, data: string | null) => apiClient.baixar(`/relatorios/${periodo}/pdf${consulta(data)}`),
  /** Diesel de cada máquina, dia a dia, em planilha (.csv que abre no Excel). Até 62 dias. */
  planilhaDeDiesel: (de: string, ate: string) => apiClient.baixar(`/fechamento-diesel/planilha?de=${de}&ate=${ate}`),
};
