import { CaminhoDaMaquinaSchema, FalhasDaMaquinaSchema, ListaMaquinasSchema, MaquinaSchema, type CaminhoDaMaquina, type FalhasDaMaquina, type ManutencaoDaMaquina, type Maquina } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

const da = (id: string) => `/maquinas/${encodeURIComponent(id)}`;

/** Camada de dados: só fala com o backend e devolve dados validados pelo contrato. */
export const maquinasApi = {
  listar: async (): Promise<Maquina[]> => ListaMaquinasSchema.parse(await apiClient.get("/maquinas")),
  buscar: async (id: string): Promise<Maquina> => MaquinaSchema.parse(await apiClient.get(da(id))),
  definirLargura: async ({ id, larguraM }: { id: string; larguraM: number | null }): Promise<Maquina> => MaquinaSchema.parse(await apiClient.post(`${da(id)}/largura`, { larguraM })),
  definirManutencao: async ({ id, dados }: { id: string; dados: ManutencaoDaMaquina }): Promise<Maquina> => MaquinaSchema.parse(await apiClient.post(`${da(id)}/manutencao`, dados)),
  /** As falhas que a máquina repetiu nos últimos 30 dias. */
  falhas: async (id: string): Promise<FalhasDaMaquina> => FalhasDaMaquinaSchema.parse(await apiClient.get(`/notificacoes/falhas/${encodeURIComponent(id)}`)),
  /** Por onde a máquina andou no período (de a ate, AAAA-MM-DD). */
  caminho: async (id: string, de: string, ate: string): Promise<CaminhoDaMaquina> => CaminhoDaMaquinaSchema.parse(await apiClient.get(`${da(id)}/caminho?de=${de}&ate=${ate}`)),
};
