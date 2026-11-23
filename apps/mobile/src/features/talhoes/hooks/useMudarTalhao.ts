import { useMutation, useQueryClient } from '@tanstack/react-query';

import { talhoesApi } from '../api/talhoesApi';

/** Editar um talhão desenhado no app. Como criar, mexe em quase tudo que está na tela: todas as consultas vencem. Arquivar, restaurar e apagar ficam em `useTalhoesArquivados`. */
export function useMudarTalhao() {
  const queryClient = useQueryClient();
  const edicao = useMutation({ mutationFn: talhoesApi.editar, onSuccess: () => queryClient.invalidateQueries() });
  return {
    editar: edicao.mutate,
    salvando: edicao.isPending,
    salvo: edicao.data ?? null,
    erro: edicao.error,
    limparErro: () => edicao.reset(),
  };
}
