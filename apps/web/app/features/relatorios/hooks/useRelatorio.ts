import type { Periodo } from "@talhio/shared";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";

import { salvarArquivo } from "~/shared/lib/formato";

import { relatoriosApi } from "../api/relatoriosApi";
import { relatoriosKeys } from "../relatorios.keys";

const SEM_FILTRO: string[] = [];

/**
 * O relatório de um período, da fazenda inteira ou só de algumas máquinas. Trocar de dia ou de período mostra o
 * anterior esmaecido até o novo chegar; trocar as MÁQUINAS refaz do zero (a chave muda e não há anterior que sirva).
 */
export function useRelatorio(periodo: Periodo, data: string | null, maquinaIds: string[] = SEM_FILTRO) {
  const consulta = useQuery({
    queryKey: relatoriosKeys.um(periodo, data, maquinaIds),
    queryFn: () => relatoriosApi.buscar(periodo, data, maquinaIds),
    placeholderData: (anterior, consultaAnterior) => (consultaAnterior?.queryKey[3] === relatoriosKeys.um(periodo, data, maquinaIds)[3] ? keepPreviousData(anterior) : undefined),
  });
  return { relatorio: consulta.data, carregando: consulta.isPending, atualizando: consulta.isRefetching, trocando: consulta.isPlaceholderData, buscando: consulta.isFetching, erro: consulta.error, atualizar: () => void consulta.refetch() };
}

/** Baixar o PDF do relatório e a planilha de diesel do mesmo período. */
export function useArquivosDoRelatorio(periodo: Periodo, data: string | null, maquinaIds: string[] = SEM_FILTRO) {
  const pdf = useMutation({
    mutationFn: () => relatoriosApi.pdf(periodo, data, maquinaIds),
    onSuccess: ({ arquivo, nome }) => salvarArquivo(arquivo, nome ?? `relatorio-talhio-${periodo}.pdf`),
  });
  const planilha = useMutation({
    mutationFn: ({ de, ate }: { de: string; ate: string }) => relatoriosApi.planilhaDeDiesel(de, ate),
    onSuccess: ({ arquivo, nome }, { de, ate }) => salvarArquivo(arquivo, nome ?? `diesel-talhio-${de}-a-${ate}.csv`),
  });
  return { baixarPdf: () => pdf.mutate(), baixandoPdf: pdf.isPending, baixarPlanilha: planilha.mutate, baixandoPlanilha: planilha.isPending, erro: pdf.error ?? planilha.error };
}

/** O fechamento de diesel: uma linha por máquina, com os dias dentro. */
export function useFechamentoDeDiesel(de: string, ate: string) {
  const consulta = useQuery({ queryKey: relatoriosKeys.diesel(de, ate), queryFn: () => relatoriosApi.diesel(de, ate), placeholderData: keepPreviousData });
  return { fechamento: consulta.data, carregando: consulta.isPending, trocando: consulta.isPlaceholderData, erro: consulta.error, atualizar: () => void consulta.refetch() };
}
