import { aguaNoTempo, ondeAAguaMaisAparece } from "@talhio/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { talhoesKeys } from "~/features/talhoes";

import { relevoApi } from "../api/relevoApi";

/**
 * O que as imagens guardadas viram da água, talhão por talhão. Só é pedido com a camada de água ligada; servidor antigo ou
 * fora do ar = sem histórico na tela, sem atrapalhar o mapa.
 */
export function useHistoricoDaAgua<T extends { id: string }>(ligada: boolean, talhoes: T[], talhaoId: string | null) {
  const { data = null } = useQuery({ queryKey: talhoesKeys.historicoDaAgua(), queryFn: relevoApi.historicoDaAgua, enabled: ligada, staleTime: 60 * 60_000, refetchOnWindowFocus: false, retry: false });
  const historico = ligada ? data : null;
  return {
    onde: useMemo(() => ondeAAguaMaisAparece(historico, talhoes), [historico, talhoes]),
    doTalhao: useMemo(() => (talhaoId ? aguaNoTempo(historico, talhaoId) : null), [historico, talhaoId]),
  };
}
