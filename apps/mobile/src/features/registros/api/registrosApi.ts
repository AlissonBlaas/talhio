import { FotosDosRegistrosSchema, ListaDeRegistrosSchema, RegistroDeCampoSchema, type NovoRegistro, type RegistroDeCampo } from '@talhio/shared';

import { apiClient } from '@/shared/lib/apiClient';

/** Camada de dados: só fala com o backend e devolve dados validados pelo contrato. */
export const registrosApi = {
  listar: async (): Promise<RegistroDeCampo[]> => ListaDeRegistrosSchema.parse(await apiClient.get('/registros')),
  criar: async (dados: NovoRegistro): Promise<RegistroDeCampo> => RegistroDeCampoSchema.parse(await apiClient.post('/registros', dados)),
  /** Se o servidor guarda fotos. */
  fotos: async (): Promise<boolean> => FotosDosRegistrosSchema.parse(await apiClient.get('/registros/fotos')).disponivel,
  /** Os bytes do JPEG da foto de um registro. */
  foto: (id: string): Promise<Uint8Array> => apiClient.baixar(`/registros/${encodeURIComponent(id)}/foto`),
  apagar: async (id: string): Promise<void> => {
    await apiClient.apagar(`/registros/${encodeURIComponent(id)}`);
  },
};
