import { ConviteCriadoSchema, EquipeSchema, type Convidar, type ConviteCriado, type Equipe, type PapelNaFazenda } from '@talhio/shared';

import { apiClient } from '@/shared/lib/apiClient';

export const equipeApi = {
  listar: async (): Promise<Equipe> => EquipeSchema.parse(await apiClient.get('/equipe')),
  convidar: async (dados: Convidar): Promise<ConviteCriado> => ConviteCriadoSchema.parse(await apiClient.post('/equipe/convites', dados)),
  cancelarConvite: (id: string) => apiClient.apagar(`/equipe/convites/${encodeURIComponent(id)}`),
  mudarPapel: ({ id, papel }: { id: string; papel: PapelNaFazenda }) => apiClient.put(`/equipe/pessoas/${encodeURIComponent(id)}`, { papel }),
  remover: (id: string) => apiClient.apagar(`/equipe/pessoas/${encodeURIComponent(id)}`),
  passarFazenda: (dados: { usuarioId: string; senha: string }) => apiClient.post('/equipe/passar', dados),
};
