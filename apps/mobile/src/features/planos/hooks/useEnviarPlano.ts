import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';

import { useConexaoDeere } from '@/features/conexao';
import { useSessao } from '@/shared/lib/sessao';

import { planosApi } from '../api/planosApi';
import { planosKeys } from '../planos.keys';

/**
 * Envio do plano à John Deere (Work Planner, de onde ele segue ao monitor). É escrita na conta do cliente: `enviar`
 * sempre pergunta antes. `pode` é falso para quem não é administrador ou sem a John Deere conectada (`falta` diz o que fazer).
 */
export function useEnviarPlano(planoId: string) {
  const queryClient = useQueryClient();
  const sessao = useSessao();
  const { conexao } = useConexaoDeere();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const conectada = conexao?.modo === 'deere' && conexao.estado === 'pronto';
  const mutacao = useMutation({
    mutationFn: () => planosApi.enviar(planoId),
    onSuccess: (plano) => {
      queryClient.setQueryData(planosKeys.plano(plano.id), plano);
      void queryClient.invalidateQueries({ queryKey: planosKeys.lista() });
    },
  });
  return {
    /** Enquanto a conexão não chegou, não acusa nada. */
    falta: !conexao ? null : !admin ? null : !conectada ? 'Conecte a John Deere em Configurações para enviar o plano ao monitor.' : null,
    pode: admin && conectada,
    /** Quem só consulta vê o andamento do envio, sem o botão. */
    mostraBotao: admin,
    enviando: mutacao.isPending,
    /** O plano como voltou do envio (com o resultado de cada talhão). */
    enviado: mutacao.data ?? null,
    erro: mutacao.error,
    enviar: () =>
      Alert.alert(
        'Enviar o plano à John Deere?',
        'O Talhio cria o plano no Work Planner da conta John Deere da fazenda, um por talhão, com a máquina, a linha AB e as instruções. De lá ele segue para o monitor. O Talhio não apaga planos de lá.',
        [
          { text: 'Agora não', style: 'cancel' },
          { text: 'Enviar', onPress: () => mutacao.mutate() },
        ],
      ),
  };
}
