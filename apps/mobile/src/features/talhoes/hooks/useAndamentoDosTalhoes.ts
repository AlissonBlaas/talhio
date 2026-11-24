import type { AndamentoDosTalhoes } from '@talhio/shared';
import { useQuery } from '@tanstack/react-query';

import { talhoesApi } from '../api/talhoesApi';
import { talhoesKeys } from '../talhoes.keys';

const NADA: AndamentoDosTalhoes = [];

/**
 * Quanto de cada talhão já foi coberto, por operação, para o mapa da fazenda colorir os talhões sem ninguém tocar
 * neles. Vazio enquanto carrega ou quando o servidor ainda não conhece essa consulta (API antiga): o mapa só fica
 * sem a cor. Atualiza a cada minuto; resposta igual devolve o MESMO objeto e nada é redesenhado.
 */
export function useAndamentoDosTalhoes(): AndamentoDosTalhoes {
  const consulta = useQuery({ queryKey: talhoesKeys.andamento(), queryFn: talhoesApi.andamento, staleTime: 30_000, refetchInterval: 60_000, retry: false });
  return consulta.data ?? NADA;
}
