import { useQuery } from '@tanstack/react-query';

import { erroSemDados } from '@/shared/lib/consulta';
import { useMemo } from 'react';

import { maquinasApi } from '../api/maquinasApi';
import { geoDoCaminho, limitesDoCaminho, SEM_CAMINHO } from '../caminho';
import { maquinasKeys } from '../maquinas.keys';

const diaDeBrasilia = (data: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(data);

/** Período com que o histórico abre: os últimos 7 dias, terminando hoje. */
export function periodoInicialDoCaminho(agora: Date = new Date()): { de: string; ate: string } {
  return { de: diaDeBrasilia(new Date(agora.getTime() - 6 * 86_400_000)), ate: diaDeBrasilia(agora) };
}

/** Por onde a máquina andou no período. Período que inclui hoje atualiza a cada minuto; período fechado não muda. */
export function useCaminhoDaMaquina(id: string, de: string, ate: string) {
  const incluiHoje = ate >= diaDeBrasilia(new Date());
  const query = useQuery({
    queryKey: maquinasKeys.caminho(id, de, ate),
    queryFn: () => maquinasApi.caminho(id, de, ate),
    enabled: !!id,
    staleTime: incluiHoje ? 60_000 : 10 * 60_000,
    refetchInterval: incluiHoje ? 60_000 : false,
    retry: 1,
  });
  const dias = query.data?.dias;
  // O mesmo objeto enquanto o dado não muda: a camada do mapa só é refeita quando chega caminho novo.
  const geo = useMemo(() => (dias ? geoDoCaminho(dias) : SEM_CAMINHO), [dias]);
  const limites = useMemo(() => (dias ? limitesDoCaminho(dias) : null), [dias]);
  return { dias: dias ?? null, geo, limites, carregando: query.isPending, buscando: query.isFetching, erro: erroSemDados(query), tentarDeNovo: () => void query.refetch() };
}
