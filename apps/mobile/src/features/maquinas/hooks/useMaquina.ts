import type { Maquina } from '@talhio/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { intervaloDeAtualizacao } from '@/shared/lib/canalAoVivo';
import { ApiErro } from '@/shared/lib/apiClient';
import { erroSemDados } from '@/shared/lib/consulta';

import { maquinasApi } from '../api/maquinasApi';
import { maquinasKeys } from '../maquinas.keys';

/** Uma máquina, com tudo que o backend sabe dela. Abre na hora com o que a lista já tinha em cache. */
export function useMaquina(id: string) {
  const queryClient = useQueryClient();
  const naLista = () => queryClient.getQueryData<Maquina[]>(maquinasKeys.lista())?.find((m) => m.id === id);
  const query = useQuery({
    queryKey: maquinasKeys.detalhe(id),
    queryFn: () => maquinasApi.buscar(id),
    placeholderData: naLista,
    // Mesmo ritmo da lista: atualiza a cada 30 s com a tela aberta.
    refetchInterval: intervaloDeAtualizacao,
    refetchIntervalInBackground: false,
  });
  // Sem sinal e sem o detalhe guardado: fica com o que a lista tem.
  const semConexao = query.error instanceof ApiErro && query.error.codigo === 'SEM_CONEXAO';
  return {
    maquina: query.data ?? (semConexao ? naLista() : null) ?? null,
    carregando: query.isPending && !query.data,
    erro: erroSemDados(query),
    atualizando: query.isRefetching,
    atualizar: () => void query.refetch(),
  };
}
