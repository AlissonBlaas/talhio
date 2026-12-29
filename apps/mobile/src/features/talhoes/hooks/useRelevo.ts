import { useQuery } from '@tanstack/react-query';

import { erroSemDados } from '@/shared/lib/consulta';

import { talhoesApi } from '../api/talhoesApi';
import { talhoesKeys } from '../talhoes.keys';

/** O terreno em volta dos talhões. Não muda; só é relido porque um talhão novo pode ficar fora do que já veio. */
export function useRelevo() {
  const query = useQuery({ queryKey: talhoesKeys.relevo(), queryFn: talhoesApi.relevo, staleTime: 5 * 60_000 });
  return { relevo: query.data ?? null, erro: erroSemDados(query), atualizar: () => void query.refetch() };
}
