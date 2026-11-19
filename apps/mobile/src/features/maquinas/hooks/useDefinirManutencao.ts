import type { ManutencaoDaMaquina } from '@talhio/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { maquinasApi } from '../api/maquinasApi';
import { maquinasKeys } from '../maquinas.keys';

/** Cadastra, muda ou apaga a manutenção por horas de motor da máquina, e marca como feita. */
export function useDefinirManutencao(maquinaId: string) {
  const queryClient = useQueryClient();
  const mutacao = useMutation({
    mutationFn: (dados: ManutencaoDaMaquina) => maquinasApi.definirManutencao(maquinaId, dados),
    onSuccess: (maquina) => {
      queryClient.setQueryData(maquinasKeys.detalhe(maquinaId), maquina);
      void queryClient.invalidateQueries({ queryKey: maquinasKeys.todas });
    },
  });
  return { definir: mutacao.mutate, salvando: mutacao.isPending, erro: mutacao.error };
}
