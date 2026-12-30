import { aguaNoTempo, type PedidoDaAgua } from '@talhio/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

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

/** O que as imagens guardadas viram da água no talhão. Sem resposta (servidor antigo, sem sinal) a ficha só fica sem isso. */
export function useHistoricoDaAgua(ligado: boolean, talhaoId: string | null) {
  const { data = null } = useQuery({ queryKey: talhoesKeys.historicoDaAgua(), queryFn: talhoesApi.historicoDaAgua, enabled: ligado, staleTime: 60 * 60_000, retry: false });
  return useMemo(() => (ligado && talhaoId ? aguaNoTempo(data, talhaoId) : null), [ligado, data, talhaoId]);
}

/** Baixa o PDF do relevo e da água e abre o compartilhar do aparelho. */
export function useRelevoEmPdf() {
  const mutacao = useMutation({ mutationFn: async () => compartilharArquivo(await talhoesApi.relevoPdf(), 'relevo-e-agua.pdf', 'pdf', 'Relevo e água dos talhões') });
  return { baixar: mutacao.mutate, baixando: mutacao.isPending, erro: mutacao.error };
}
