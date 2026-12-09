import type { NovoPlano } from '@talhio/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { planosApi } from '../api/planosApi';
import { planosKeys } from '../planos.keys';

/** Salva o plano. Com `planoId`, muda o plano que já existe em vez de criar outro (voltar e editar). */
export function useCriarPlano(planoId?: string) {
  const queryClient = useQueryClient();
  const mutacao = useMutation({
    mutationFn: (dados: NovoPlano) => (planoId ? planosApi.editar({ id: planoId, dados }) : planosApi.criar(dados)),
    // Um plano que começa hoje entra na escala, e a escala muda o operador das máquinas.
    onSuccess: async (plano) => {
      await queryClient.invalidateQueries();
      // O passo seguinte (a escala do plano) abre sem precisar buscar o plano de novo.
      queryClient.setQueryData(planosKeys.plano(plano.id), plano);
    },
  });
  return {
    criar: mutacao.mutate,
    salvando: mutacao.isPending,
    salvo: mutacao.data ?? null,
    erro: mutacao.error,
    /** Volta ao formulário (para mudar algo e salvar outro plano). */
    recomecar: mutacao.reset,
  };
}
