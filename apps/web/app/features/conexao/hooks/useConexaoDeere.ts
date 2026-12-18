import type { ConexaoDeere } from "@talhio/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";

import { conexaoApi } from "../api/conexaoApi";
import { conexaoKeys } from "../conexao.keys";
import { guardarOrigem } from "../volta";

/** Em que ponto está a ligação da fazenda com a John Deere. */
export function useConexaoDeere() {
  const consulta = useQuery({ queryKey: conexaoKeys.estado(), queryFn: conexaoApi.estado });
  return { conexao: consulta.data, carregando: consulta.isPending, erro: consulta.error, atualizar: () => void consulta.refetch() };
}

export function useOrganizacoesDeere(ligado: boolean) {
  const consulta = useQuery({ queryKey: conexaoKeys.organizacoes(), queryFn: conexaoApi.organizacoes, enabled: ligado });
  return { organizacoes: consulta.data ?? [], carregando: consulta.isPending && ligado, erro: consulta.error, atualizar: () => void consulta.refetch() };
}

/**
 * Ligação ficou pronta por uma ação da pessoa: tudo o que o painel tinha guardado é de antes, então é marcado como velho
 * e abre a tela que mostra a importação até os dados novos chegarem.
 */
export function useAbrirImportacao() {
  const queryClient = useQueryClient();
  const navegar = useNavigate();
  return (estado: ConexaoDeere, opcoes?: { substituir?: boolean }) => {
    queryClient.setQueryData(conexaoKeys.estado(), estado);
    if (estado.estado !== "pronto" || estado.modo === "demonstracao") return false;
    void queryClient.invalidateQueries();
    void navegar("/importando", { replace: opcoes?.substituir });
    return true;
  };
}

/** Leva ao login da John Deere neste mesmo navegador. A volta cai em `/conexao-deere`, que conclui. */
export function useConectarDeere() {
  const mutacao = useMutation({
    mutationFn: conexaoApi.iniciar,
    onSuccess: ({ url }) => {
      guardarOrigem(window.location.pathname);
      window.location.assign(url);
    },
  });
  // Depois do sucesso o navegador já está saindo para a John Deere: o botão continua ocupado até a página trocar.
  return { conectar: () => mutacao.mutate(), conectando: mutacao.isPending || mutacao.isSuccess, erro: mutacao.error };
}

/** Escolher as organizações e conferir a liberação. Ficando pronta, abre a importação. */
export function useMudarConexao() {
  const queryClient = useQueryClient();
  const abrir = useAbrirImportacao();
  const depois = (estado: ConexaoDeere, antes?: string) => {
    void queryClient.invalidateQueries({ queryKey: conexaoKeys.organizacoes() });
    // Conferir de novo com a fazenda já pronta não é importação nova.
    if (antes === "pronto") queryClient.setQueryData(conexaoKeys.estado(), estado);
    else abrir(estado);
  };
  const escolher = useMutation({
    mutationFn: conexaoApi.escolher,
    onSuccess: (estado) => {
      // Trocar as organizações muda tudo o que está na tela: sempre mostra a importação.
      if (!abrir(estado)) void queryClient.invalidateQueries({ queryKey: conexaoKeys.organizacoes() });
    },
  });
  const conferir = useMutation({ mutationFn: conexaoApi.conferir, onSuccess: (estado) => depois(estado, queryClient.getQueryData<ConexaoDeere>(conexaoKeys.estado())?.estado) });
  return {
    escolher: escolher.mutate,
    escolhendo: escolher.isPending,
    conferir: () => conferir.mutate(),
    conferindo: conferir.isPending,
    erro: escolher.error ?? conferir.error,
  };
}

/** A volta do login: entrega o código ao servidor, que confere que o pedido saiu desta fazenda e guarda o acesso. */
export function useConcluirConexao() {
  const abrir = useAbrirImportacao();
  const mutacao = useMutation({ mutationFn: ({ codigo, estado }: { codigo: string; estado: string }) => conexaoApi.concluir(codigo, estado), onSuccess: (estado) => abrir(estado, { substituir: true }) });
  return { concluir: mutacao.mutate, concluida: mutacao.data, erro: mutacao.error };
}
