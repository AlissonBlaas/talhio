import { RelevoSchema, type Relevo } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

export const relevoApi = {
  daFazenda: async (): Promise<Relevo> => RelevoSchema.parse(await apiClient.get("/relevo")),
  pdf: () => apiClient.baixar("/relevo/pdf"),
};
