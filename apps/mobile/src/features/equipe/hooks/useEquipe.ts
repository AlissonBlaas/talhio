import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { erroSemDados } from '@/shared/lib/consulta';

import { equipeApi } from '../api/equipeApi';
import { equipeKeys } from '../equipe.keys';

/** As pessoas da fazenda e, para o dono, o que dá para fazer com elas. */
export function useEquipe() {
  const queryClient = useQueryClient();
  const lista = useQuery({ queryKey: equipeKeys.lista(), queryFn: equipeApi.listar });
  const aoMudar = () => queryClient.invalidateQueries({ queryKey: equipeKeys.todas });
  const convite = useMutation({ mutationFn: equipeApi.convidar, onSuccess: aoMudar });
  const cancelamento = useMutation({ mutationFn: equipeApi.cancelarConvite, onSuccess: aoMudar });
  const papel = useMutation({ mutationFn: equipeApi.mudarPapel, onSuccess: aoMudar });
  const remocao = useMutation({ mutationFn: equipeApi.remover, onSuccess: aoMudar });
  const passagem = useMutation({ mutationFn: equipeApi.passarFazenda, onSuccess: aoMudar });
  return {
    equipe: lista.data,
    carregando: lista.isPending,
    erro: erroSemDados(lista),
    atualizando: lista.isRefetching,
    atualizar: () => void lista.refetch(),
    convidar: convite.mutate,
    convidando: convite.isPending,
    erroDoConvite: convite.error,
    /** O convite que acabou de ser criado: é a única hora em que o código aparece. */
    conviteCriado: convite.data,
    fecharConvite: convite.reset,
    cancelarConvite: cancelamento.mutate,
    mudarPapel: papel.mutate,
    remover: remocao.mutate,
    passarFazenda: passagem.mutate,
    passando: passagem.isPending,
    /** O id da pessoa ou do convite com uma mudança em andamento (o cartão dela fica esperando). */
    ocupado: papel.isPending ? papel.variables.id : remocao.isPending ? remocao.variables : cancelamento.isPending ? cancelamento.variables : passagem.isPending ? passagem.variables.usuarioId : null,
  };
}
