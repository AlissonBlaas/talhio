import { tipoDoRegistro, type CategoriaDoRegistro } from "@talhio/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import { registrosApi } from "../api/registrosApi";
import { registrosKeys } from "../registros.keys";

export type RegistrosGeo = GeoJSON.FeatureCollection<GeoJSON.Point, { id: string; categoria: CategoriaDoRegistro }>;
const SEM_PONTOS: RegistrosGeo = { type: "FeatureCollection", features: [] };

/**
 * Os registros de campo da fazenda (o que as pessoas anotaram na lavoura pelo aplicativo), do mais novo para o mais
 * antigo. Atualiza a cada minuto. `disponivel` falso = servidor antigo, sem registros. `pontos` é o mesmo objeto enquanto
 * a lista não muda (o mapa não refaz a camada à toa).
 */
export function useRegistros() {
  const consulta = useQuery({ queryKey: registrosKeys.lista(), queryFn: registrosApi.listar, refetchInterval: 60_000, retry: false });
  const registros = consulta.data;
  const pontos = useMemo<RegistrosGeo>(
    () =>
      registros?.length
        ? { type: "FeatureCollection", features: registros.map((r) => ({ type: "Feature", properties: { id: r.id, categoria: tipoDoRegistro(r) }, geometry: { type: "Point", coordinates: [r.posicao.lng, r.posicao.lat] } })) }
        : SEM_PONTOS,
    [registros],
  );
  return { registros: registros ?? [], pontos, disponivel: registros !== undefined, carregando: consulta.isPending, erro: consulta.error, atualizar: () => void consulta.refetch() };
}

export function useApagarRegistro() {
  const queryClient = useQueryClient();
  const remocao = useMutation({ mutationFn: registrosApi.apagar, onSuccess: () => queryClient.invalidateQueries({ queryKey: registrosKeys.lista() }) });
  return { apagar: remocao.mutate, apagando: remocao.isPending, erro: remocao.error };
}

/** A foto `n` de um registro, como endereço que a tag `<img>` abre. Baixa uma vez: a foto de um registro não muda. */
export function useFotoDoRegistro(id: string, n = 0) {
  const consulta = useQuery({
    queryKey: registrosKeys.foto(id, n),
    queryFn: async () => URL.createObjectURL(await registrosApi.foto(id, n)),
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: 1,
  });
  return { url: consulta.data ?? null, carregando: consulta.isPending, erro: consulta.isError, tentarDeNovo: () => void consulta.refetch() };
}
