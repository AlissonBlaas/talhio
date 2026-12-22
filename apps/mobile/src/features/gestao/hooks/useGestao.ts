import type { EditarCompra, EditarInsumo, NovaEntrada, NovoManejo, TipoDeManejo } from '@talhio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSessao } from '@/shared/lib/sessao';
import { erroSemDados } from '@/shared/lib/consulta';

import { gestaoApi } from '../api/gestaoApi';
import { gestaoKeys } from '../gestao.keys';

/** Resumo da safra: custos, área, produtividade e cada talhão. */
export function useResumoDaSafra() {
  const consulta = useQuery({ queryKey: gestaoKeys.resumo(), queryFn: gestaoApi.resumo });
  return { resumo: consulta.data, carregando: consulta.isPending, erro: erroSemDados(consulta), atualizando: consulta.isRefetching, atualizar: () => void consulta.refetch() };
}

/** O caderno de campo de um talhão: a linha do tempo dos manejos da safra. */
export function useCadernoDoTalhao(talhaoId: string) {
  const consulta = useQuery({ queryKey: gestaoKeys.caderno(talhaoId), queryFn: () => gestaoApi.caderno(talhaoId), enabled: !!talhaoId });
  return { caderno: consulta.data, carregando: consulta.isPending, erro: erroSemDados(consulta), atualizando: consulta.isRefetching, atualizar: () => void consulta.refetch() };
}

/** Área que o Talhio mediu no talhão naquele dia, pelo caminho das máquinas. */
export function useAreaFeita(talhaoId: string, tipo: TipoDeManejo, dia: string) {
  const consulta = useQuery({ queryKey: gestaoKeys.areaFeita(talhaoId, tipo, dia), queryFn: () => gestaoApi.areaFeita(talhaoId, tipo, dia), enabled: !!talhaoId && tipo !== 'observacao' });
  return { medida: consulta.data, medindo: consulta.isFetching };
}

export function useEstoque() {
  const consulta = useQuery({ queryKey: gestaoKeys.estoque(), queryFn: gestaoApi.estoque });
  return { insumos: consulta.data ?? [], carregando: consulta.isPending, erro: erroSemDados(consulta), atualizando: consulta.isRefetching, atualizar: () => void consulta.refetch() };
}

/** Lançar um manejo muda o caderno, o estoque (baixa) e o custo: invalida tudo da gestão. */
export function useLancarManejo() {
  const queryClient = useQueryClient();
  const m = useMutation({ mutationFn: (novo: NovoManejo) => gestaoApi.lancarManejo(novo), onSuccess: () => queryClient.invalidateQueries({ queryKey: gestaoKeys.todas }) });
  return { lancar: m.mutate, salvando: m.isPending };
}

/** Apagar um lançamento à mão devolve o insumo ao estoque e tira o custo: invalida tudo da gestão. */
export function useApagarManejo() {
  const queryClient = useQueryClient();
  const m = useMutation({ mutationFn: (id: string) => gestaoApi.apagarManejo(id), onSuccess: () => queryClient.invalidateQueries({ queryKey: gestaoKeys.todas }) });
  return { apagar: m.mutate, apagando: m.isPending };
}

/** Lançar, comprar e apagar são do administrador (a API confere de novo). */
export function useSouAdmin() {
  const sessao = useSessao();
  return sessao.status === 'logado' && sessao.usuario.papel === 'admin';
}

/** Uma compra muda o saldo e o preço médio (e com ele o custo dos talhões). */
export function useRegistrarEntrada() {
  const queryClient = useQueryClient();
  const m = useMutation({ mutationFn: (nova: NovaEntrada) => gestaoApi.registrarEntrada(nova), onSuccess: () => queryClient.invalidateQueries({ queryKey: gestaoKeys.todas }) });
  return { registrar: m.mutate, salvando: m.isPending };
}

/** Qualquer correção (manejo, compra, insumo) mexe em caderno, estoque e custo: invalida tudo da gestão. */
function useCorrecao<T>(fazer: (dado: T) => Promise<void>) {
  const queryClient = useQueryClient();
  const m = useMutation({ mutationFn: fazer, onSuccess: () => queryClient.invalidateQueries({ queryKey: gestaoKeys.todas }) });
  return { fazer: m.mutate, salvando: m.isPending };
}

export const useEditarManejo = () => useCorrecao(({ id, novo }: { id: string; novo: NovoManejo }) => gestaoApi.editarManejo(id, novo));
export const useEditarCompra = () => useCorrecao(({ id, compra }: { id: string; compra: EditarCompra }) => gestaoApi.editarCompra(id, compra));
export const useApagarCompra = () => useCorrecao((id: string) => gestaoApi.apagarCompra(id));
export const useEditarInsumo = () => useCorrecao(({ id, edicao }: { id: string; edicao: EditarInsumo }) => gestaoApi.editarInsumo(id, edicao));
export const useApagarInsumo = () => useCorrecao((id: string) => gestaoApi.apagarInsumo(id));
