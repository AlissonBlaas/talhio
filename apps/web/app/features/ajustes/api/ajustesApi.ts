import { AjustesSchema, type Ajustes, type MudarAjustes } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

export const ajustesApi = {
  ler: async (): Promise<Ajustes> => AjustesSchema.parse(await apiClient.get("/ajustes")),
  mudar: async (dados: MudarAjustes): Promise<Ajustes> => AjustesSchema.parse(await apiClient.put("/ajustes", dados)),
};
