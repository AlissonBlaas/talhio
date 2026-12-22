import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { erroSemDados } from '@/shared/lib/consulta';

import { talhoesApi } from '../api/talhoesApi';
import { talhoesKeys } from '../talhoes.keys';

/** Arquivar um talhão. Ele some do mapa, das listas e dos planos novos: todas as consultas vencem. */
export function useArquivarTalhao() {
  const queryClient = useQueryClient();
  const arquivamento = useMutation({ mutationFn: talhoesApi.arquivar, onSuccess: () => queryClient.invalidateQueries() });
  return { arquivar: arquivamento.mutate, arquivando: arquivamento.isPending };
}

/**
 * Os talhões arquivados e o que dá para fazer com eles: restaurar (volta ao mapa) ou apagar de vez (sai do Talhio e
 * da John Deere, sem volta). As duas ações mudam o que as outras telas mostram, então todas as consultas vencem.
 */
export function useTalhoesArquivados() {
  const queryClient = useQueryClient();
  const lista = useQuery({ queryKey: talhoesKeys.arquivados(), queryFn: talhoesApi.arquivados });
  const aoMudar = () => queryClient.invalidateQueries();
  const restauracao = useMutation({ mutationFn: talhoesApi.restaurar, onSuccess: aoMudar });
  const remocao = useMutation({ mutationFn: (id: string) => talhoesApi.apagar({ id, naDeere: true }), onSuccess: aoMudar });
  return {
    arquivados: lista.data ?? [],
    carregando: lista.isPending,
    erro: erroSemDados(lista),
    atualizando: lista.isRefetching,
    atualizar: () => void lista.refetch(),
    restaurar: restauracao.mutate,
    apagar: remocao.mutate,
    /** O id do talhão que está sendo restaurado ou apagado agora (os botões dele ficam esperando). */
    ocupado: restauracao.isPending ? restauracao.variables : remocao.isPending ? remocao.variables : null,
  };
}
