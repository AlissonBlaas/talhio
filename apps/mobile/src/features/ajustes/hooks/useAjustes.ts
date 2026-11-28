import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ajustesApi } from '../api/ajustesApi';
import { ajustesKeys } from '../ajustes.keys';

/** Ajustes da fazenda (preço do diesel e resumo semanal no WhatsApp). Mudar o preço muda os custos de todos os relatórios: eles são buscados de novo. */
export function useAjustes() {
  const queryClient = useQueryClient();
  const consulta = useQuery({ queryKey: ajustesKeys.daFazenda(), queryFn: ajustesApi.ler, staleTime: 5 * 60_000 });
  const mudanca = useMutation({
    mutationFn: ajustesApi.mudar,
    onSuccess: (ajustes) => {
      queryClient.setQueryData(ajustesKeys.daFazenda(), ajustes);
      return queryClient.invalidateQueries({ queryKey: ['relatorios'] });
    },
  });
  return { ajustes: consulta.data ?? null, carregando: consulta.isPending, erro: consulta.error, mudar: mudanca.mutate, salvando: mudanca.isPending, erroAoSalvar: mudanca.error };
}
