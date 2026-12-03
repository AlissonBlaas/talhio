import type { CategoriaDeAviso, PreferenciasDeNotificacao } from '@talhio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { notificacoesApi } from '../api/notificacoesApi';
import { notificacoesKeys } from '../notificacoes.keys';

/**
 * Os avisos que ESTA pessoa escolheu não receber (push e aba). A chave vira na hora e volta atrás se o servidor
 * recusar. `disponivel` falso = servidor antigo, sem essa escolha: a tela não mostra nada.
 */
export function usePreferenciasDeAviso() {
  const queryClient = useQueryClient();
  const chave = notificacoesKeys.preferencias();
  const consulta = useQuery({ queryKey: chave, queryFn: notificacoesApi.preferencias, staleTime: 5 * 60_000, retry: false });
  const mudanca = useMutation({
    mutationFn: notificacoesApi.mudarPreferencias,
    onMutate: async (novas) => {
      await queryClient.cancelQueries({ queryKey: chave });
      const antes = queryClient.getQueryData<PreferenciasDeNotificacao>(chave);
      queryClient.setQueryData(chave, novas);
      return { antes };
    },
    onError: (_erro, _novas, contexto) => queryClient.setQueryData(chave, contexto?.antes),
    onSuccess: (gravadas) => {
      queryClient.setQueryData(chave, gravadas);
      // A aba e o contador mudam junto com a escolha.
      return queryClient.invalidateQueries({ queryKey: notificacoesKeys.lista() });
    },
  });
  const desligadas = consulta.data?.desligadas ?? [];
  return {
    disponivel: consulta.data !== undefined,
    /** Quantos tipos de aviso estão desligados (para o botão "Filtros · N"). */
    desligados: desligadas.length,
    recebe: (categoria: CategoriaDeAviso) => !desligadas.includes(categoria),
    mudar: (categoria: CategoriaDeAviso, receber: boolean) => mudanca.mutate({ desligadas: receber ? desligadas.filter((c) => c !== categoria) : [...desligadas.filter((c) => c !== categoria), categoria] }),
    erroAoSalvar: mudanca.error,
  };
}
