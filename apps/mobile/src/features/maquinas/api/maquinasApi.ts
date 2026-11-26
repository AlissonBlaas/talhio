import { AnaliseDaMaquinaSchema, CaminhoDaMaquinaSchema, type CaminhoDaMaquina, ListaMaquinasSchema, ListaRastrosSchema, MaquinaSchema, type AnaliseDaMaquina, type Maquina, type RastroDaMaquina, type ManutencaoDaMaquina } from '@talhio/shared';

import { apiClient } from '@/shared/lib/apiClient';

/** Camada de dados: só fala com o backend e devolve dados validados pelo contrato. */
export const maquinasApi = {
  listar: async (): Promise<Maquina[]> => ListaMaquinasSchema.parse(await apiClient.get('/maquinas')),
  rastros: async (): Promise<RastroDaMaquina[]> => ListaRastrosSchema.parse(await apiClient.get('/maquinas/rastros')),
  definirLargura: async (id: string, larguraM: number | null): Promise<Maquina> => MaquinaSchema.parse(await apiClient.post(`/maquinas/${id}/largura`, { larguraM })),
  definirManutencao: async (id: string, dados: ManutencaoDaMaquina): Promise<Maquina> => MaquinaSchema.parse(await apiClient.post(`/maquinas/${id}/manutencao`, dados)),
  /** Todas as medições do Analisador da Máquina da Deere no período (de a ate, AAAA-MM-DD). */
  analise: async (id: string, de: string, ate: string): Promise<AnaliseDaMaquina> => AnaliseDaMaquinaSchema.parse(await apiClient.get(`/maquinas/${id}/analise?de=${de}&ate=${ate}`)),
  /** Por onde a máquina andou no período (de a ate, AAAA-MM-DD). */
  caminho: async (id: string, de: string, ate: string): Promise<CaminhoDaMaquina> => CaminhoDaMaquinaSchema.parse(await apiClient.get(`/maquinas/${id}/caminho?de=${de}&ate=${ate}`)),
  buscar: async (id: string): Promise<Maquina> => MaquinaSchema.parse(await apiClient.get(`/maquinas/${id}`)),
};
