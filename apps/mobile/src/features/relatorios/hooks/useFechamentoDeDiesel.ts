import { File, Paths } from 'expo-file-system';
import { useMutation, useQuery } from '@tanstack/react-query';

import { erroSemDados } from '@/shared/lib/consulta';
import { Share } from 'react-native';

import { relatoriosApi } from '../api/relatoriosApi';
import { relatoriosKeys } from '../relatorios.keys';

const diaDeBrasilia = (data: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(data);

/** Período com que o fechamento abre: do dia 1 do mês até hoje. */
export function periodoInicialDoDiesel(agora: Date = new Date()): { de: string; ate: string } {
  const hoje = diaDeBrasilia(agora);
  return { de: `${hoje.slice(0, 8)}01`, ate: hoje };
}

/** Diesel de cada máquina, dia a dia, no período. */
export function useFechamentoDeDiesel(de: string, ate: string) {
  const query = useQuery({ queryKey: relatoriosKeys.diesel(de, ate), queryFn: () => relatoriosApi.diesel(de, ate), staleTime: 60_000, retry: 1 });
  return { fechamento: query.data ?? null, carregando: query.isPending, atualizando: query.isRefetching, erro: erroSemDados(query), atualizar: () => void query.refetch() };
}

/**
 * Baixa a planilha do fechamento (CSV que o Excel abre) e abre o compartilhar do aparelho, como o PDF do relatório.
 * O módulo de compartilhar é carregado sob demanda: sem ele, usa o do React Native.
 */
export function useBaixarPlanilhaDeDiesel() {
  const mutacao = useMutation({
    mutationFn: async ({ de, ate }: { de: string; ate: string }) => {
      const bytes = await relatoriosApi.planilhaDeDiesel(de, ate);
      const arquivo = new File(Paths.cache, `diesel-talhio-${de}-a-${ate}.csv`);
      if (arquivo.exists) arquivo.delete();
      arquivo.create();
      await arquivo.write(bytes);
      try {
        const { isAvailableAsync, shareAsync } = await import('expo-sharing');
        if (await isAvailableAsync()) {
          await shareAsync(arquivo.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: 'Diesel por máquina' });
          return;
        }
      } catch {
        // Aparelho compilado sem o módulo: cai para o compartilhar do React Native.
      }
      await Share.share({ url: arquivo.uri });
    },
  });
  return { baixar: mutacao.mutate, baixando: mutacao.isPending, erro: mutacao.error };
}
