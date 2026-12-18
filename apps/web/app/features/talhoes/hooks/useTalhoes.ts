import { useQuery } from "@tanstack/react-query";

import { talhoesApi } from "../api/talhoesApi";
import { talhoesKeys } from "../talhoes.keys";

/** Os talhões da fazenda (sem os arquivados) e se a John Deere está pronta para receber talhão. */
export function useTalhoes() {
  const lista = useQuery({ queryKey: talhoesKeys.lista(), queryFn: talhoesApi.listar });
  const deere = useQuery({ queryKey: talhoesKeys.deere(), queryFn: talhoesApi.deereLigada, staleTime: 5 * 60_000 });
  return {
    talhoes: lista.data ?? [],
    carregando: lista.isPending,
    atualizando: lista.isRefetching,
    erro: lista.error,
    atualizar: () => void lista.refetch(),
    deereLigada: deere.data === true,
  };
}
