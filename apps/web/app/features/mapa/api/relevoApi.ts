import { AguaSchema, HistoricoDaAguaSchema, RelevoSchema, type Agua, type HistoricoDaAgua, type Relevo } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

export const relevoApi = {
  daFazenda: async (): Promise<Relevo> => RelevoSchema.parse(await apiClient.get("/relevo")),
  agua: async (): Promise<Agua> => AguaSchema.parse(await apiClient.get("/relevo/agua")),
  historicoDaAgua: async (): Promise<HistoricoDaAgua> => HistoricoDaAguaSchema.parse(await apiClient.get("/relevo/agua/historico")),
  pdf: () => apiClient.baixar("/relevo/pdf"),
};
