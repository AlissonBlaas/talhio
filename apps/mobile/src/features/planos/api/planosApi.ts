import { ListaPlanosSchema, PlanoApagadoSchema, PlanoSchema, type NovoPlano, type Plano, type PlanoApagado } from '@talhio/shared';

import { apiClient } from '@/shared/lib/apiClient';

export const planosApi = {
  listar: async (): Promise<Plano[]> => ListaPlanosSchema.parse(await apiClient.get('/planos')),
  buscar: async (id: string): Promise<Plano> => PlanoSchema.parse(await apiClient.get(`/planos/${encodeURIComponent(id)}`)),
  /** Manda o plano para a John Deere (Work Planner). Repetir não cria plano em dobro. */
  enviar: async (id: string): Promise<Plano> => PlanoSchema.parse(await apiClient.post(`/planos/${encodeURIComponent(id)}/envio`, {})),
  apagar: async ({ id, naDeere }: { id: string; naDeere: boolean }): Promise<PlanoApagado> => PlanoApagadoSchema.parse(await apiClient.apagar(`/planos/${encodeURIComponent(id)}${naDeere ? '?naDeere=1' : ''}`)),
  criar: async (dados: NovoPlano): Promise<Plano> => PlanoSchema.parse(await apiClient.post('/planos', dados)),
};
