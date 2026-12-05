import { CULTURAS_PADRAO } from '@talhio/shared';
import { useQuery } from '@tanstack/react-query';

import { planosApi } from '../api/planosApi';
import { planosKeys } from '../planos.keys';

const HORA = 60 * 60 * 1000;

/**
 * As culturas que o plano pode levar. A lista muda raramente (é o cadastro da John Deere), então fica 6 horas sem
 * reler e um dia guardada. Nunca trava o formulário: se o servidor não responde, ou é antigo e não tem a rota, vale a
 * lista curta do Talhio (`origem: 'padrao'`) e uma nova leitura acontece na próxima abertura.
 */
export function useCulturas() {
  const query = useQuery({ queryKey: planosKeys.culturas(), queryFn: planosApi.culturas, staleTime: 6 * HORA, gcTime: 24 * HORA, retry: 1 });
  const veio = query.data;
  return {
    culturas: veio?.culturas ?? (query.isError ? CULTURAS_PADRAO : []),
    /** De onde veio a lista; nulo enquanto a primeira leitura não termina. */
    origem: veio?.origem ?? (query.isError ? ('padrao' as const) : null),
    carregando: query.isPending,
    tentarDeNovo: () => void query.refetch(),
  };
}
