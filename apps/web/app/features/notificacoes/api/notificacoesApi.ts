import { ListaNotificacoesSchema, type ListaNotificacoes } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

export const notificacoesApi = {
  listar: async (): Promise<ListaNotificacoes> => ListaNotificacoesSchema.parse(await apiClient.get("/notificacoes")),
  marcarLidas: async (): Promise<void> => void (await apiClient.post("/notificacoes/lidas", {})),
  /** Esvazia a lista de quem pediu; os outros da fazenda continuam vendo. */
  limpar: async (): Promise<void> => void (await apiClient.post("/notificacoes/limpar", {})),
};
