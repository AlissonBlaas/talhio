import { FechamentoDeDieselSchema, RelatorioSchema, consultaDaData, type FechamentoDeDiesel, type Periodo, type Relatorio } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

/**
 * `data` (AAAA-MM-DD) escolhe o dia, o último dos 7 dias ou o mês; no período livre é "de~até"; sem ela vale o período
 * corrente. `maquinaIds` vazio = a fazenda inteira.
 */
export function consultaDoRelatorio(data: string | null, maquinaIds: string[] = []): string {
  const partes = [...consultaDaData(data), ...(maquinaIds.length ? [`maquinas=${maquinaIds.map(encodeURIComponent).join(",")}`] : [])];
  return partes.length ? `?${partes.join("&")}` : "";
}

export const relatoriosApi = {
  buscar: async (periodo: Periodo, data: string | null, maquinaIds: string[]): Promise<Relatorio> => RelatorioSchema.parse(await apiClient.get(`/relatorios/${periodo}${consultaDoRelatorio(data, maquinaIds)}`)),
  pdf: (periodo: Periodo, data: string | null, maquinaIds: string[]) => apiClient.baixar(`/relatorios/${periodo}/pdf${consultaDoRelatorio(data, maquinaIds)}`),
  /** Diesel de cada máquina, dia a dia. Até 62 dias. */
  diesel: async (de: string, ate: string): Promise<FechamentoDeDiesel> => FechamentoDeDieselSchema.parse(await apiClient.get(`/fechamento-diesel?de=${de}&ate=${ate}`)),
  /** O mesmo, em planilha (.csv que abre no Excel). */
  planilhaDeDiesel: (de: string, ate: string) => apiClient.baixar(`/fechamento-diesel/planilha?de=${de}&ate=${ate}`),
};
