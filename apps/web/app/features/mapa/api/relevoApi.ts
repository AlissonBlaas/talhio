import { AguaSchema, DatasDaAguaSchema, RelevoSchema, type Agua, type DatasDaAgua, type PedidoDaAgua, type Relevo } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

export const relevoApi = {
  daFazenda: async (): Promise<Relevo> => RelevoSchema.parse(await apiClient.get("/relevo")),
  agua: async (pedido: PedidoDaAgua): Promise<Agua> => AguaSchema.parse(await apiClient.get(`/relevo/agua?${new URLSearchParams(pedido)}`)),
  datasDaAgua: async (): Promise<DatasDaAgua> => DatasDaAguaSchema.parse(await apiClient.get("/relevo/agua/datas")),
  pdf: () => apiClient.baixar("/relevo/pdf"),
};
