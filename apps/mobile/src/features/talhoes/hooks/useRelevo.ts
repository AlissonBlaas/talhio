import { aguaNoTempo } from '@talhio/shared';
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

/** A água vista do satélite. A primeira leitura leva uns segundos no servidor: só é pedida quando alguém liga a camada. */
export function useAgua(ligada: boolean) {
  const query = useQuery({ queryKey: talhoesKeys.agua(), queryFn: talhoesApi.agua, enabled: ligada, staleTime: 60 * 60_000 });
  return { agua: query.data ?? null, erro: query.isFetching ? null : erroSemDados(query), atualizar: () => void query.refetch() };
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
