import type { Plano } from '@talhio/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';

import { useSessao } from '@/shared/lib/sessao';

import { planosApi } from '../api/planosApi';

/**
 * Apagar um plano. Pergunta antes e, se o plano foi enviado à John Deere, deixa escolher se sai de lá também (só sai o
 * que ainda não foi executado). `aoApagar` roda depois, com o que aconteceu na John Deere já dito à pessoa.
 */
export function useApagarPlano(plano: Plano, aoApagar: () => void) {
  const queryClient = useQueryClient();
  const sessao = useSessao();
  const remocao = useMutation({
    mutationFn: planosApi.apagar,
    onSuccess: async (resultado) => {
      await queryClient.invalidateQueries();
      if (resultado.naDeere === 'parcial') Alert.alert('Plano apagado no Talhio', 'Parte dele ficou no Work Planner da John Deere: já estava em execução ou concluído, ou a John Deere não deixou apagar.');
      aoApagar();
    },
  });
  const enviado = (plano.envioDeere?.talhoes ?? []).some((t) => t.estado === 'enviado' && t.situacao !== null);
  return {
    pode: sessao.status === 'logado' && sessao.usuario.papel === 'admin',
    apagando: remocao.isPending,
    erro: remocao.error,
    apagar: () =>
      Alert.alert(
        'Apagar este plano?',
        enviado
          ? 'O plano sai do Talhio e dos relatórios. Ele também está no Work Planner da John Deere: dá para apagar de lá o que ainda não foi executado.'
          : 'O plano sai do Talhio e dos relatórios. A escala já montada não muda.',
        [
          { text: 'Cancelar', style: 'cancel' },
          ...(enviado ? [{ text: 'Apagar só no Talhio', onPress: () => remocao.mutate({ id: plano.id, naDeere: false }) }] : []),
          { text: enviado ? 'Apagar também na John Deere' : 'Apagar', style: 'destructive' as const, onPress: () => remocao.mutate({ id: plano.id, naDeere: enviado }) },
        ],
      ),
  };
}
