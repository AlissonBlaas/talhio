import type { ExcluirConta } from '@talhio/shared';

import { apiClient } from '@/shared/lib/apiClient';

export const contaApi = {
  excluir: (dados: ExcluirConta) => apiClient.post('/conta/excluir', dados),
};
