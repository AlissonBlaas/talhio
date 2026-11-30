import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { equipeApi } from "../api/equipeApi";
import { equipeKeys } from "../equipe.keys";

/** As pessoas da fazenda e os convites em aberto. Só o dono muda; o servidor confere de novo. */
export function useEquipe() {
  const queryClient = useQueryClient();
  const consulta = useQuery({ queryKey: equipeKeys.lista(), queryFn: equipeApi.listar });
  const refazer = () => void queryClient.invalidateQueries({ queryKey: equipeKeys.todas });
  const convite = useMutation({ mutationFn: equipeApi.convidar, onSuccess: refazer });
  const cancelamento = useMutation({ mutationFn: equipeApi.cancelarConvite, onSuccess: refazer });
  const papel = useMutation({ mutationFn: equipeApi.mudarPapel, onSuccess: refazer });
  const remocao = useMutation({ mutationFn: equipeApi.remover, onSuccess: refazer });
  const passagem = useMutation({ mutationFn: equipeApi.passarFazenda, onSuccess: refazer });
  return {
    equipe: consulta.data,
    carregando: consulta.isPending,
    erro: consulta.error,
    atualizar: () => void consulta.refetch(),
    convidar: convite.mutate,
    convidando: convite.isPending,
    erroDoConvite: convite.error,
    limparConvite: convite.reset,
    cancelarConvite: cancelamento.mutate,
    mudarPapel: papel.mutate,
    remover: remocao.mutate,
    passarFazenda: passagem.mutate,
    ocupado: cancelamento.isPending || papel.isPending || remocao.isPending || passagem.isPending,
    erroDaAcao: cancelamento.error ?? papel.error ?? remocao.error ?? passagem.error,
    limparErro: () => [cancelamento, papel, remocao, passagem].forEach((m) => m.reset()),
  };
}
