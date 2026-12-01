import { useQuery } from "@tanstack/react-query";

import { talhoesApi } from "../api/talhoesApi";
import { talhoesKeys } from "../talhoes.keys";

/** Quanto de cada talhão já foi feito, por operação. Relido a cada minuto (o servidor guarda a conta por 30 s). */
export function useAndamentoDosTalhoes() {
  return useQuery({ queryKey: talhoesKeys.andamento(), queryFn: talhoesApi.andamento, refetchInterval: 60_000 }).data;
}

/** A cobertura de UM talhão (o selecionado no mapa), relida a cada 15 s: as passadas aparecem quase ao vivo. */
export function useCoberturaDoTalhao(id: string | null) {
  const consulta = useQuery({ queryKey: talhoesKeys.cobertura(id ?? ""), queryFn: () => talhoesApi.cobertura(id!), enabled: id !== null, refetchInterval: 15_000 });
  return { cobertura: consulta.data ?? null, carregando: id !== null && consulta.isPending };
}
