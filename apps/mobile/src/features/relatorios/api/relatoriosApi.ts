import { consultaDaData, FechamentoDeDieselSchema, RelatorioSchema, type FechamentoDeDiesel, type Periodo, type Relatorio } from '@talhio/shared';

import { apiClient } from '@/shared/lib/apiClient';

/** `?data=...&maquinas=id1,id2` (no período livre, `?de=...&data=...`): só o que foi escolhido entra no endereço. */
export function consulta(data: string | null, maquinaIds: string[] = []): string {
  const partes = [...consultaDaData(data), maquinaIds.length ? `maquinas=${maquinaIds.map(encodeURIComponent).join(',')}` : null].filter(Boolean);
  return partes.length ? `?${partes.join('&')}` : '';
}

export const relatoriosApi = {
  /** `data` (AAAA-MM-DD) escolhe o dia, o último dos 7 dias ou o mês; sem ela vale hoje. `maquinaIds` vazio = a fazenda inteira. */
  buscar: async (periodo: Periodo, data: string | null, maquinaIds: string[] = []): Promise<Relatorio> => RelatorioSchema.parse(await apiClient.get(`/relatorios/${periodo}${consulta(data, maquinaIds)}`)),
  pdf: (periodo: Periodo, data: string | null, maquinaIds: string[] = []): Promise<Uint8Array> => apiClient.baixar(`/relatorios/${periodo}/pdf${consulta(data, maquinaIds)}`),
  /** Diesel de cada máquina, dia a dia, de `de` a `ate` (AAAA-MM-DD). */
  diesel: async (de: string, ate: string): Promise<FechamentoDeDiesel> => FechamentoDeDieselSchema.parse(await apiClient.get(`/fechamento-diesel?de=${de}&ate=${ate}`)),
  planilhaDeDiesel: (de: string, ate: string): Promise<Uint8Array> => apiClient.baixar(`/fechamento-diesel/planilha?de=${de}&ate=${ate}`),
};
