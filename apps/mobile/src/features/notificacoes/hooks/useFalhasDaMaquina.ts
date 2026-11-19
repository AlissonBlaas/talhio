import { useQuery } from '@tanstack/react-query';

import { notificacoesApi } from '../api/notificacoesApi';
import { notificacoesKeys } from '../notificacoes.keys';

/** As falhas que a máquina registrou nos últimos dias, agrupadas pela descrição (a que mais se repete primeiro). */
export function useFalhasDaMaquina(maquinaId: string) {
  const consulta = useQuery({ queryKey: notificacoesKeys.falhas(maquinaId), queryFn: () => notificacoesApi.falhasDaMaquina(maquinaId), staleTime: 5 * 60_000 });
  return { falhas: consulta.data?.falhas ?? [], dias: consulta.data?.dias ?? 30, carregando: consulta.isPending, erro: consulta.error };
}
