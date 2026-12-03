import { ListaDeRegistrosSchema, RegistroDeCampoSchema, type NovoRegistro, type RegistroDeCampo } from '@talhio/shared';

import { apiClient } from '@/shared/lib/apiClient';

/** Camada de dados: só fala com o backend e devolve dados validados pelo contrato. */
export const registrosApi = {
  listar: async (): Promise<RegistroDeCampo[]> => ListaDeRegistrosSchema.parse(await apiClient.get('/registros')),
  criar: async (dados: NovoRegistro): Promise<RegistroDeCampo> => RegistroDeCampoSchema.parse(await apiClient.post('/registros', dados)),
  apagar: async (id: string): Promise<void> => {
    await apiClient.apagar(`/registros/${encodeURIComponent(id)}`);
  },
};
