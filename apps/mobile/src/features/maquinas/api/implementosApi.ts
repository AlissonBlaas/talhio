import { ImplementoSchema, ImplementosTrazidosSchema, ListaImplementosSchema, type Implemento, type ImplementosTrazidos, type NovoImplemento } from '@talhio/shared';

import { apiClient } from '@/shared/lib/apiClient';

/** Camada de dados dos implementos: só fala com o backend e devolve dados validados pelo contrato. */
export const implementosApi = {
  listar: async (): Promise<Implemento[]> => ListaImplementosSchema.parse(await apiClient.get('/implementos')),
  criar: async (dados: NovoImplemento): Promise<Implemento> => ImplementoSchema.parse(await apiClient.post('/implementos', dados)),
  editar: async (id: string, dados: NovoImplemento): Promise<Implemento> => ImplementoSchema.parse(await apiClient.put(`/implementos/${id}`, dados)),
  apagar: async (id: string): Promise<void> => void (await apiClient.apagar(`/implementos/${id}`)),
  /** Traz para o cadastro os implementos que a fazenda tem na John Deere. */
  trazerDaDeere: async (): Promise<ImplementosTrazidos> => ImplementosTrazidosSchema.parse(await apiClient.post('/implementos/deere', {})),
  /** Põe o implemento na máquina (nulo tira). Devolve a lista já com a troca. */
  colocarNaMaquina: async (maquinaId: string, implementoId: string | null): Promise<Implemento[]> => ListaImplementosSchema.parse(await apiClient.post(`/implementos/maquinas/${maquinaId}`, { implementoId })),
};
