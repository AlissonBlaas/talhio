import { ListaNotificacoesSchema, PreferenciasDeNotificacaoSchema, type ListaNotificacoes, type PreferenciasDeNotificacao } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

export const notificacoesApi = {
  listar: async (): Promise<ListaNotificacoes> => ListaNotificacoesSchema.parse(await apiClient.get("/notificacoes")),
  preferencias: async (): Promise<PreferenciasDeNotificacao> => PreferenciasDeNotificacaoSchema.parse(await apiClient.get("/notificacoes/preferencias")),
  mudarPreferencias: async (dados: PreferenciasDeNotificacao): Promise<PreferenciasDeNotificacao> => PreferenciasDeNotificacaoSchema.parse(await apiClient.put("/notificacoes/preferencias", dados)),
  marcarLidas: async (): Promise<void> => void (await apiClient.post("/notificacoes/lidas", {})),
  /** Esvazia a lista de quem pediu; os outros da fazenda continuam vendo. */
  limpar: async (): Promise<void> => void (await apiClient.post("/notificacoes/limpar", {})),
};
