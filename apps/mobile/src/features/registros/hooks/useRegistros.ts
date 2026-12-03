import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { registrosApi } from '../api/registrosApi';
import { registrosKeys } from '../registros.keys';

const SEM_PONTOS: GeoJSON.FeatureCollection<GeoJSON.Point, { id: string }> = { type: 'FeatureCollection', features: [] };

/**
 * Os registros de campo da fazenda (o que as pessoas anotaram na lavoura), do mais novo para o mais antigo. Atualiza a
 * cada minuto: o registro de um colega aparece sem recarregar. `disponivel` falso = servidor antigo, sem registros.
 */
export function useRegistros() {
  const consulta = useQuery({ queryKey: registrosKeys.lista(), queryFn: registrosApi.listar, refetchInterval: 60_000, refetchIntervalInBackground: false, retry: false });
  const registros = consulta.data;
  // O mesmo objeto enquanto a lista não muda: a camada do mapa não é refeita à toa.
  const pontos = useMemo(
    () => (registros?.length ? { type: 'FeatureCollection' as const, features: registros.map((r) => ({ type: 'Feature' as const, properties: { id: r.id }, geometry: { type: 'Point' as const, coordinates: [r.posicao.lng, r.posicao.lat] } })) } : SEM_PONTOS),
    [registros],
  );
  return { registros: registros ?? [], pontos, disponivel: registros !== undefined, carregando: consulta.isPending, erro: consulta.error, atualizando: consulta.isRefetching, atualizar: () => void consulta.refetch() };
}

/** Grava um registro novo e o põe na lista na hora. */
export function useCriarRegistro() {
  const queryClient = useQueryClient();
  const criacao = useMutation({ mutationFn: registrosApi.criar, onSuccess: () => queryClient.invalidateQueries({ queryKey: registrosKeys.todas }) });
  return { criar: criacao.mutate, salvando: criacao.isPending, erro: criacao.error };
}

export function useApagarRegistro() {
  const queryClient = useQueryClient();
  const remocao = useMutation({ mutationFn: registrosApi.apagar, onSuccess: () => queryClient.invalidateQueries({ queryKey: registrosKeys.todas }) });
  return { apagar: remocao.mutate, apagando: remocao.isPending };
}
