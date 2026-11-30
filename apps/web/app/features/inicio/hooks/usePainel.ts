import { PainelSchema, type Painel } from "@talhio/shared";
import { useQuery } from "@tanstack/react-query";

import { apiClient } from "~/shared/lib/apiClient";

const buscar = async (): Promise<Painel> => PainelSchema.parse(await apiClient.get("/painel"));

/** O painel da fazenda (nome, contagem das máquinas por estado, alerta e operação em andamento), relido a cada 30 s. */
export function usePainel() {
  const consulta = useQuery({ queryKey: ["inicio", "painel"] as const, queryFn: buscar, refetchInterval: 30_000 });
  return { painel: consulta.data, carregando: consulta.isPending, erro: consulta.error, atualizar: () => void consulta.refetch() };
}
