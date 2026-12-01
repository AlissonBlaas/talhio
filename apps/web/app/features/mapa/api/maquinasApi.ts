import { ListaRastrosSchema, MaquinaSchema, type Maquina, type RastroDaMaquina } from "@talhio/shared";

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
  /** O caminho de hoje de cada máquina que deu sinal, em trechos, e as paradas de 2 min ou mais. */
  rastros: async (): Promise<RastroDaMaquina[]> => ListaRastrosSchema.parse(await apiClient.get("/maquinas/rastros")),
};
