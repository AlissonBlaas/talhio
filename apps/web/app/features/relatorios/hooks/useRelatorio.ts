import type { Periodo } from "@talhio/shared";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";

import { salvarArquivo } from "~/shared/lib/formato";

import { relatoriosApi } from "../api/relatoriosApi";
import { relatoriosKeys } from "../relatorios.keys";

/** O relatório de um período. Trocar de dia ou de período mostra o anterior esmaecido até o novo chegar. */
export function useRelatorio(periodo: Periodo, data: string | null) {
  const consulta = useQuery({ queryKey: relatoriosKeys.um(periodo, data), queryFn: () => relatoriosApi.buscar(periodo, data), placeholderData: keepPreviousData });
  return { relatorio: consulta.data, carregando: consulta.isPending, trocando: consulta.isPlaceholderData, buscando: consulta.isFetching, erro: consulta.error, atualizar: () => void consulta.refetch() };
}

/** Baixar o PDF do relatório e a planilha de diesel do mesmo período. */
export function useArquivosDoRelatorio(periodo: Periodo, data: string | null) {
  const pdf = useMutation({
    mutationFn: () => relatoriosApi.pdf(periodo, data),
    onSuccess: ({ arquivo, nome }) => salvarArquivo(arquivo, nome ?? `relatorio-talhio-${periodo}.pdf`),
  });
  const planilha = useMutation({
    mutationFn: ({ de, ate }: { de: string; ate: string }) => relatoriosApi.planilhaDeDiesel(de, ate),
    onSuccess: ({ arquivo, nome }, { de, ate }) => salvarArquivo(arquivo, nome ?? `diesel-talhio-${de}-a-${ate}.csv`),
  });
  return { baixarPdf: () => pdf.mutate(), baixandoPdf: pdf.isPending, baixarPlanilha: planilha.mutate, baixandoPlanilha: planilha.isPending, erro: pdf.error ?? planilha.error };
}
