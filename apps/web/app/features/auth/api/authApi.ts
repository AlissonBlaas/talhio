import { SessaoSchema, type Entrar, type Sessao } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

export const authApi = {
  entrar: async (dados: Entrar): Promise<Sessao> => SessaoSchema.parse(await apiClient.post("/auth/entrar", dados, { semLogin: true })),
  /** Revoga o token de renovação no servidor. Falhar aqui não impede de sair deste navegador. */
  sair: (tokenRenovacao: string) => apiClient.post("/auth/sair", { tokenRenovacao }, { semLogin: true }).catch(() => undefined),
};
