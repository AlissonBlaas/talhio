import { useMutation, useQueryClient } from "@tanstack/react-query";

import { sessao } from "~/shared/lib/sessao";

import { authApi } from "../api/authApi";

/** Entrar com e-mail e senha. Deu certo, a sessão muda e a tela de entrar leva ao painel. */
export function useEntrar() {
  const entrada = useMutation({ mutationFn: authApi.entrar, onSuccess: (nova) => sessao.definir(nova) });
  return { entrar: entrada.mutate, entrando: entrada.isPending, erro: entrada.error, limparErro: entrada.reset };
}

/** Sair: revoga a sessão no servidor, limpa o navegador e o que estava guardado da fazenda. */
export function useSair() {
  const queryClient = useQueryClient();
  return () => {
    const token = sessao.tokenRenovacao();
    if (token) void authApi.sair(token);
    sessao.limpar();
    queryClient.clear();
  };
}
