import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { maquinasApi } from "../api/maquinasApi";
import { maquinasKeys } from "../maquinas.keys";

/** As máquinas da fazenda, relidas a cada 15 s enquanto a tela está aberta (o mesmo ritmo do aplicativo sem o canal ao vivo). */
export function useMaquinas() {
  const consulta = useQuery({ queryKey: maquinasKeys.lista(), queryFn: maquinasApi.listar, refetchInterval: 15_000 });
  return { maquinas: consulta.data ?? [], carregando: consulta.isPending, atualizando: consulta.isRefetching, erro: consulta.error, atualizar: () => void consulta.refetch() };
}

export function useMaquina(id: string) {
  const consulta = useQuery({ queryKey: maquinasKeys.detalhe(id), queryFn: () => maquinasApi.buscar(id), refetchInterval: 15_000 });
  return { maquina: consulta.data, carregando: consulta.isPending, erro: consulta.error, atualizar: () => void consulta.refetch() };
}

export function useFalhasDaMaquina(id: string) {
  const consulta = useQuery({ queryKey: maquinasKeys.falhas(id), queryFn: () => maquinasApi.falhas(id), staleTime: 5 * 60_000 });
  return { falhas: consulta.data?.falhas ?? [], dias: consulta.data?.dias ?? 30 };
}

/** Largura do implemento e manutenção: mudam o que o relatório calcula, então o cache dele também é refeito. */
export function useAjustarMaquina(id: string) {
  const queryClient = useQueryClient();
  const refazer = () => {
    void queryClient.invalidateQueries({ queryKey: maquinasKeys.todas });
    void queryClient.invalidateQueries({ queryKey: ["relatorios"] });
  };
  const largura = useMutation({ mutationFn: (larguraM: number | null) => maquinasApi.definirLargura({ id, larguraM }), onSuccess: refazer });
  const manutencao = useMutation({ mutationFn: (dados: Parameters<typeof maquinasApi.definirManutencao>[0]["dados"]) => maquinasApi.definirManutencao({ id, dados }), onSuccess: refazer });
  return {
    definirLargura: largura.mutate,
    salvandoLargura: largura.isPending,
    erroDaLargura: largura.error,
    definirManutencao: manutencao.mutate,
    salvandoManutencao: manutencao.isPending,
    erroDaManutencao: manutencao.error,
  };
}
