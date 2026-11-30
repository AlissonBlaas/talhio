import { MaquinaSchema, type Maquina } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

export const maquinasApi = {
  // Máquina com dado estranho fica de fora sozinha, em vez de derrubar a lista.
  listar: async (): Promise<Maquina[]> => {
    const bruto = await apiClient.get("/maquinas");
    if (!Array.isArray(bruto)) return [];
    return bruto.flatMap((item) => {
      const lida = MaquinaSchema.safeParse(item);
      return lida.success ? [lida.data] : [];
    });
  },
};
