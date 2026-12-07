import type { Implemento, NovoImplemento } from '@talhio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { implementosApi } from '../api/implementosApi';
import { maquinasKeys } from '../maquinas.keys';

const SEM_IMPLEMENTOS: Implemento[] = [];

/** Os implementos do cadastro da fazenda. Mudam pouco: valem 5 min sem reler. */
export function useImplementos() {
  const query = useQuery({ queryKey: maquinasKeys.implementos(), queryFn: implementosApi.listar, staleTime: 5 * 60_000 });
  return { implementos: query.data ?? SEM_IMPLEMENTOS, carregando: query.isPending, erro: query.error, atualizando: query.isRefetching, atualizar: () => void query.refetch() };
}

/**
 * Criar, mudar, apagar e pôr na máquina. Tudo isso mexe no que as máquinas mostram (nome do implemento, largura,
 * hectares refeitos no servidor): máquinas e implementos são buscados de novo.
 */
export function useMudarImplementos() {
  const queryClient = useQueryClient();
  const reler = () => void queryClient.invalidateQueries({ queryKey: maquinasKeys.todas });
  const salvar = useMutation({ mutationFn: ({ id, dados }: { id: string | null; dados: NovoImplemento }) => (id ? implementosApi.editar(id, dados) : implementosApi.criar(dados)), onSuccess: reler });
  const apagar = useMutation({ mutationFn: (id: string) => implementosApi.apagar(id), onSuccess: reler });
  const colocar = useMutation({
    mutationFn: ({ maquinaId, implementoId }: { maquinaId: string; implementoId: string | null }) => implementosApi.colocarNaMaquina(maquinaId, implementoId),
    onSuccess: (lista) => {
      queryClient.setQueryData(maquinasKeys.implementos(), lista);
      reler();
    },
  });
  const trazer = useMutation({
    mutationFn: () => implementosApi.trazerDaDeere(),
    onSuccess: (resultado) => {
      queryClient.setQueryData(maquinasKeys.implementos(), resultado.implementos);
      reler();
    },
  });
  return {
    trazer: trazer.mutate,
    trazendo: trazer.isPending,
    trazidos: trazer.data ?? null,
    erroAoTrazer: trazer.error,
    salvar: salvar.mutate,
    apagar: apagar.mutate,
    colocar: colocar.mutate,
    ocupado: salvar.isPending || apagar.isPending || colocar.isPending,
    erro: salvar.error ?? apagar.error ?? colocar.error,
    limparErro: () => {
      salvar.reset();
      apagar.reset();
      colocar.reset();
    },
  };
}
