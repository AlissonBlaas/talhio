import { SEM_OPCOES_DO_PLANO } from '@talhio/shared';
import { useQuery } from '@tanstack/react-query';

import { planosApi } from '../api/planosApi';
import { planosKeys } from '../planos.keys';

/**
 * O que o formulário do plano oferece para escolher em vez de digitar: variedades e produtos do cadastro da John
 * Deere e os que a fazenda já usou, mais os números já usados. Nunca trava o formulário: sem resposta (ou com a API
 * antiga, que não tem a rota) as listas ficam vazias e a pessoa digita o nome uma vez.
 */
export function useOpcoesDoPlano() {
  const query = useQuery({ queryKey: planosKeys.opcoes(), queryFn: planosApi.opcoes, staleTime: 5 * 60_000, retry: 1 });
  return { opcoes: query.data ?? SEM_OPCOES_DO_PLANO, carregando: query.isPending };
}
