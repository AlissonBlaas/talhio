import type { EditarCompra, EditarInsumo, NovaEntrada, NovoManejo } from "@talhio/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { gestaoApi } from "../api/gestaoApi";
import { gestaoKeys } from "../gestao.keys";

/** Resumo da safra: custos, área, produtividade e cada talhão. */
export function useResumoDaSafra() {
  const consulta = useQuery({ queryKey: gestaoKeys.resumo(), queryFn: gestaoApi.resumo });
  return { resumo: consulta.data, carregando: consulta.isPending, erro: consulta.error, atualizar: () => void consulta.refetch() };
}

/** O caderno de campo de um talhão: a linha do tempo dos manejos da safra. */
export function useCadernoDoTalhao(talhaoId: string) {
  const consulta = useQuery({ queryKey: gestaoKeys.caderno(talhaoId), queryFn: () => gestaoApi.caderno(talhaoId), enabled: !!talhaoId });
  return { caderno: consulta.data, carregando: consulta.isPending, erro: consulta.error, atualizar: () => void consulta.refetch() };
}

/** Área que o Talhio mediu no talhão naquele dia, pelo caminho das máquinas. Anotação não tem área: nem pergunta. */
export function useAreaFeita(talhaoId: string, dia: string, ligado: boolean) {
  const consulta = useQuery({ queryKey: gestaoKeys.areaFeita(talhaoId, dia), queryFn: () => gestaoApi.areaFeita(talhaoId, dia), enabled: !!talhaoId && !!dia && ligado });
  return { medida: consulta.data, medindo: consulta.isFetching };
}

export function useEstoque() {
  const consulta = useQuery({ queryKey: gestaoKeys.estoque(), queryFn: gestaoApi.estoque });
  return { insumos: consulta.data ?? [], carregando: consulta.isPending, erro: consulta.error, atualizar: () => void consulta.refetch() };
}

/** Lançar, apagar e comprar mudam caderno, estoque e custo ao mesmo tempo: invalidam tudo da gestão. */
function useMudancaDaGestao<T>(fazer: (dado: T) => Promise<void>) {
  const queryClient = useQueryClient();
  const m = useMutation({ mutationFn: fazer, onSuccess: () => queryClient.invalidateQueries({ queryKey: gestaoKeys.todas }) });
  return { fazer: m.mutate, salvando: m.isPending, erro: m.error };
}

export const useLancarManejo = () => useMudancaDaGestao((novo: NovoManejo) => gestaoApi.lancarManejo(novo));
export const useApagarManejo = () => useMudancaDaGestao((id: string) => gestaoApi.apagarManejo(id));
export const useRegistrarEntrada = () => useMudancaDaGestao((nova: NovaEntrada) => gestaoApi.registrarEntrada(nova));
export const useEditarManejo = () => useMudancaDaGestao(({ id, novo }: { id: string; novo: NovoManejo }) => gestaoApi.editarManejo(id, novo));
export const useEditarCompra = () => useMudancaDaGestao(({ id, compra }: { id: string; compra: EditarCompra }) => gestaoApi.editarCompra(id, compra));
export const useApagarCompra = () => useMudancaDaGestao((id: string) => gestaoApi.apagarCompra(id));
export const useEditarInsumo = () => useMudancaDaGestao(({ id, edicao }: { id: string; edicao: EditarInsumo }) => gestaoApi.editarInsumo(id, edicao));
export const useApagarInsumo = () => useMudancaDaGestao((id: string) => gestaoApi.apagarInsumo(id));
