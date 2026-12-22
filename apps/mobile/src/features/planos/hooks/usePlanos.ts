import { useQuery } from '@tanstack/react-query';

import { erroSemDados } from '@/shared/lib/consulta';

import { planosApi } from '../api/planosApi';
import { planosKeys } from '../planos.keys';

/** Os planos mais recentes da fazenda, do mais novo ao mais antigo, com o envio à John Deere de cada um. */
export function usePlanos() {
  const query = useQuery({ queryKey: planosKeys.lista(), queryFn: planosApi.listar, staleTime: 60 * 1000 });
  return { planos: query.data ?? [], carregando: query.isPending, erro: erroSemDados(query), atualizando: query.isRefetching, atualizar: () => void query.refetch() };
}
