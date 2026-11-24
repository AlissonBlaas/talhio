import type { CoberturaDoTalhao } from '@talhio/shared';
import { useQuery } from '@tanstack/react-query';

import { talhoesApi } from '../api/talhoesApi';
import { talhoesKeys } from '../talhoes.keys';

/**
 * Por onde as máquinas já passaram no talhão, para o mapa pintar as passadas feitas. Nulo enquanto carrega, quando o
 * servidor não tem passada guardada ou quando ele ainda não conhece essa consulta (API antiga): quem usa trata como
 * "sem dado", nunca como "nada feito". Atualiza a cada minuto, que é o ritmo em que a conta é refeita no servidor.
 */
export function useCoberturaDoTalhao(talhaoId: string | null): CoberturaDoTalhao | null {
  const consulta = useQuery({
    queryKey: talhoesKeys.cobertura(talhaoId ?? ''),
    queryFn: () => talhoesApi.cobertura(talhaoId!),
    enabled: talhaoId !== null,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  });
  return consulta.data ?? null;
}
