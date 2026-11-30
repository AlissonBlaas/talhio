import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { talhoesApi } from "../api/talhoesApi";
import { talhoesKeys } from "../talhoes.keys";

/** Os talhões arquivados: restaurar devolve ao mapa; apagar de vez tira do Talhio e da conta John Deere. */
export function useTalhoesArquivados() {
  const queryClient = useQueryClient();
  const consulta = useQuery({ queryKey: talhoesKeys.arquivados(), queryFn: talhoesApi.arquivados });
  const refazer = () => void queryClient.invalidateQueries({ queryKey: talhoesKeys.todas });
  const restauracao = useMutation({ mutationFn: talhoesApi.restaurar, onSuccess: refazer });
  const remocao = useMutation({ mutationFn: talhoesApi.apagar, onSuccess: refazer });
  return {
    arquivados: consulta.data ?? [],
    carregando: consulta.isPending,
    erro: consulta.error,
    atualizar: () => void consulta.refetch(),
    restaurar: restauracao.mutate,
    apagar: remocao.mutate,
    ocupadoCom: restauracao.isPending ? restauracao.variables : remocao.isPending ? remocao.variables : null,
    erroDaAcao: restauracao.error ?? remocao.error,
    resultado: restauracao.data ?? null,
  };
}
