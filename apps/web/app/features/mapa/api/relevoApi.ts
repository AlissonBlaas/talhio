import { AguaSchema, DatasDaAguaSchema, HistoricoDaAguaSchema, RelevoSchema, type Agua, type DatasDaAgua, type HistoricoDaAgua, type PedidoDaAgua, type Relevo } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

export const relevoApi = {
  daFazenda: async (): Promise<Relevo> => RelevoSchema.parse(await apiClient.get("/relevo")),
  agua: async (pedido: PedidoDaAgua): Promise<Agua> => AguaSchema.parse(await apiClient.get(`/relevo/agua?${new URLSearchParams(pedido)}`)),
  datasDaAgua: async (): Promise<DatasDaAgua> => DatasDaAguaSchema.parse(await apiClient.get("/relevo/agua/datas")),
  historicoDaAgua: async (): Promise<HistoricoDaAgua> => HistoricoDaAguaSchema.parse(await apiClient.get("/relevo/agua/historico")),
  pdf: () => apiClient.baixar("/relevo/pdf"),
};
