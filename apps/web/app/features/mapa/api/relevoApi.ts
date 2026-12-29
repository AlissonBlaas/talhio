import { AguaSchema, RelevoSchema, type Agua, type Relevo } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

export const relevoApi = {
  daFazenda: async (): Promise<Relevo> => RelevoSchema.parse(await apiClient.get("/relevo")),
  agua: async (): Promise<Agua> => AguaSchema.parse(await apiClient.get("/relevo/agua")),
  pdf: () => apiClient.baixar("/relevo/pdf"),
};
