import type { CoberturaDoTalhao } from '@talhio/shared';
import { useQuery } from '@tanstack/react-query';

import { talhoesApi } from '../api/talhoesApi';
import { talhoesKeys } from '../talhoes.keys';

/**
 * Por onde as máquinas já passaram no talhão, para o mapa pintar as passadas feitas. Nulo enquanto carrega, quando o
 * servidor não tem passada guardada ou quando ele ainda não conhece essa consulta (API antiga): quem usa trata como
 * "sem dado", nunca como "nada feito". Atualiza a cada 15 s enquanto o talhão está na tela.
 */
export function useCoberturaDoTalhao(talhaoId: string | null): CoberturaDoTalhao | null {
  const consulta = useQuery({
    queryKey: talhoesKeys.cobertura(talhaoId ?? ''),
    queryFn: () => talhoesApi.cobertura(talhaoId!),
    enabled: talhaoId !== null,
    // A passada pintada acompanha o trator: o servidor refaz a parte de hoje a cada 10 pontos novos do caminho.
    // Resposta igual à anterior devolve o MESMO objeto (o React Query compara), e quem desenha não refaz nada.
    staleTime: 10_000,
    refetchInterval: 15_000,
    retry: false,
  });
  return consulta.data ?? null;
}
