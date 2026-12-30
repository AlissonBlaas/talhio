import type { PedidoDaAgua } from '@talhio/shared';
import { useMutation, useQuery } from '@tanstack/react-query';

import { compartilharArquivo } from '@/shared/lib/compartilharArquivo';
import { erroSemDados } from '@/shared/lib/consulta';

import { talhoesApi } from '../api/talhoesApi';
import { talhoesKeys } from '../talhoes.keys';

/** O terreno em volta dos talhões. Não muda; só é relido porque um talhão novo pode ficar fora do que já veio. */
export function useRelevo() {
  const query = useQuery({ queryKey: talhoesKeys.relevo(), queryFn: talhoesApi.relevo, staleTime: 5 * 60_000 });
  return { relevo: query.data ?? null, erro: erroSemDados(query), atualizar: () => void query.refetch() };
}

/** A água vista do satélite, na última imagem ou na escolhida. A primeira leitura leva uns segundos no servidor: nulo = ninguém ligou a camada. */
export function useAgua(pedido: PedidoDaAgua | null) {
  const query = useQuery({ queryKey: talhoesKeys.agua(pedido?.dia, pedido?.antes), queryFn: () => talhoesApi.agua(pedido!), enabled: pedido !== null, staleTime: 60 * 60_000 });
  return { agua: query.data ?? null, erro: query.isFetching ? null : erroSemDados(query), atualizar: () => void query.refetch() };
}

/** Os dias com imagem boa, para escolher. Sem eles (servidor antigo, sem sinal), fica só a última imagem. */
export function useDatasDaAgua(ligada: boolean) {
  const query = useQuery({ queryKey: talhoesKeys.datasDaAgua(), queryFn: talhoesApi.datasDaAgua, enabled: ligada, staleTime: 60 * 60_000 });
  return query.data?.datas ?? null;
}

/** Baixa o PDF do relevo e da água e abre o compartilhar do aparelho. */
export function useRelevoEmPdf() {
  const mutacao = useMutation({ mutationFn: async () => compartilharArquivo(await talhoesApi.relevoPdf(), 'relevo-e-agua.pdf', 'pdf', 'Relevo e água dos talhões') });
  return { baixar: mutacao.mutate, baixando: mutacao.isPending, erro: mutacao.error };
}
