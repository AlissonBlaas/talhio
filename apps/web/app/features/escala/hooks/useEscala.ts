import type { Escala } from "@talhio/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { escalaApi } from "../api/escalaApi";
import { escalaKeys } from "../escala.keys";

/** A escala de um dia e o que dá para mudar nela. Toda mudança devolve a escala nova, que já entra no cache. */
export function useEscala(dia: string) {
  const queryClient = useQueryClient();
  const consulta = useQuery({ queryKey: escalaKeys.doDia(dia), queryFn: () => escalaApi.buscar(dia), staleTime: 5 * 60_000 });
  const guardar = (nova: Escala) => {
    queryClient.setQueryData(escalaKeys.doDia(dia), nova);
    // O operador escalado passa a valer nos cartões das máquinas.
    void queryClient.invalidateQueries({ queryKey: ["maquinas"] });
  };
  const definicao = useMutation({ mutationFn: escalaApi.definir, onSuccess: guardar });
  const retirada = useMutation({ mutationFn: escalaApi.tirar, onSuccess: guardar });
  const confirmacao = useMutation({ mutationFn: () => escalaApi.confirmar(dia), onSuccess: guardar });
  const envio = useMutation({ mutationFn: () => escalaApi.marcarEnviada(dia), onSuccess: guardar });
  return {
    escala: consulta.data ?? null,
    carregando: consulta.isPending,
    erro: consulta.error,
    atualizar: () => void consulta.refetch(),
    definir: definicao.mutate,
    tirar: retirada.mutate,
    confirmar: confirmacao.mutate,
    marcarEnviada: envio.mutate,
    salvando: definicao.isPending || retirada.isPending || confirmacao.isPending,
    erroAoSalvar: definicao.error ?? retirada.error ?? confirmacao.error,
    limparErro: () => [definicao, retirada, confirmacao].forEach((m) => m.reset()),
  };
}
