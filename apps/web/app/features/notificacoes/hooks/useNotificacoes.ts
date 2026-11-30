import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { notificacoesApi } from "../api/notificacoesApi";
import { notificacoesKeys } from "../notificacoes.keys";

/** Os avisos da fazenda (máquina parada, sem sinal, combustível baixo, falha). Relidos a cada minuto. */
export function useNotificacoes() {
  const queryClient = useQueryClient();
  const consulta = useQuery({ queryKey: notificacoesKeys.lista(), queryFn: notificacoesApi.listar, refetchInterval: 60_000 });
  const refazer = () => void queryClient.invalidateQueries({ queryKey: notificacoesKeys.todas });
  const lidas = useMutation({ mutationFn: notificacoesApi.marcarLidas, onSuccess: refazer });
  const limpeza = useMutation({ mutationFn: notificacoesApi.limpar, onSuccess: refazer });
  return {
    avisos: consulta.data?.itens ?? [],
    naoLidas: consulta.data?.naoLidas ?? 0,
    carregando: consulta.isPending,
    erro: consulta.error,
    atualizar: () => void consulta.refetch(),
    marcarLidas: lidas.mutate,
    limpar: limpeza.mutate,
    limpando: limpeza.isPending,
  };
}

/** Só a contagem, para o menu. */
export function useNaoLidas(): number {
  return useQuery({ queryKey: notificacoesKeys.lista(), queryFn: notificacoesApi.listar, refetchInterval: 60_000 }).data?.naoLidas ?? 0;
}
