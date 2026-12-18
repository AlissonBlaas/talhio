import { useMutation, useQueryClient } from '@tanstack/react-query';

import { conexaoApi } from '../api/conexaoApi';
import { conexaoKeys } from '../conexao.keys';
import { useAbrirImportacao } from './useAbrirImportacao';

/** Escolher a organização, conferir a liberação e desconectar. Todas refazem o estado da ligação. */
export function useMudarConexao() {
  const queryClient = useQueryClient();
  const abrirImportacao = useAbrirImportacao();
  const atualizar = (estado: Awaited<ReturnType<typeof conexaoApi.escolher>>) => {
    queryClient.setQueryData(conexaoKeys.estado(), estado);
    void queryClient.invalidateQueries({ queryKey: conexaoKeys.organizacoes() });
  };
  // Trocar de fazenda muda tudo o que está na tela (máquinas, talhões, relatórios, escala): refaz todas as consultas.
  const escolher = useMutation({
    mutationFn: conexaoApi.escolher,
    onSuccess: (estado) => {
      atualizar(estado);
      void queryClient.invalidateQueries();
      // Ficou pronta (sem organização para liberar): mostra a importação até os dados da escolha chegarem.
      abrirImportacao(estado);
    },
  });
  const conferir = useMutation({
    mutationFn: conexaoApi.conferir,
    onSuccess: (estado) => {
      // Conferir de novo com a fazenda já pronta não é importação nova.
      const antes = queryClient.getQueryData<typeof estado>(conexaoKeys.estado())?.estado;
      atualizar(estado);
      if (antes !== 'pronto') abrirImportacao(estado);
    },
  });
  const desconectar = useMutation({
    mutationFn: conexaoApi.desconectar,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: conexaoKeys.todas }),
  });
  return {
    escolher: escolher.mutate,
    escolhendo: escolher.isPending,
    conferir: () => conferir.mutate(),
    conferindo: conferir.isPending,
    desconectar: () => desconectar.mutate(),
    desconectando: desconectar.isPending,
    erro: escolher.error ?? conferir.error ?? desconectar.error,
  };
}
