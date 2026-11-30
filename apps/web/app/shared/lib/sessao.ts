import { SessaoSchema, UsuarioSchema, type Sessao, type Usuario } from "@talhio/shared";
import { useSyncExternalStore } from "react";

/**
 * A sessão de quem entrou. O token de acesso (15 min) fica só na memória; o de renovação e os dados da pessoa ficam
 * no armazenamento do navegador, para não pedir a senha a cada vez que a página é recarregada. Quem lê isto é o
 * `apiClient` (manda e renova o token) e as telas (nome, papel).
 */
const CHAVE = "talhio.sessao";

type Estado = { status: "carregando" } | { status: "deslogado" } | { status: "logado"; usuario: Usuario };

let estado: Estado = { status: "carregando" };
let tokenAcesso: string | null = null;
let tokenRenovacao: string | null = null;
const ouvintes = new Set<() => void>();

function mudar(novo: Estado) {
  estado = novo;
  ouvintes.forEach((ouvinte) => ouvinte());
}

/**
 * O token de acesso (15 min) também fica guardado, mas só nesta aba (`sessionStorage`): recarregar a página não
 * precisa pedir outro ao servidor. Isso evita gastar o limite de renovações e perder a sessão se a página for
 * recarregada no meio de uma renovação (o token de renovação é de uso único).
 */
const CHAVE_DA_ABA = "talhio.acesso";
const naAba = {
  ler: () => {
    try {
      return sessionStorage.getItem(CHAVE_DA_ABA);
    } catch {
      return null;
    }
  },
  gravar: (token: string | null) => {
    try {
      if (token) sessionStorage.setItem(CHAVE_DA_ABA, token);
      else sessionStorage.removeItem(CHAVE_DA_ABA);
    } catch {
      // Navegador sem armazenamento da aba: só a memória.
    }
  },
};

/** Lê o que ficou guardado. Roda uma vez, no navegador (no build não existe `localStorage`). */
function carregar() {
  if (estado.status !== "carregando" || typeof localStorage === "undefined") return;
  try {
    const guardado = JSON.parse(localStorage.getItem(CHAVE) ?? "null") as { tokenRenovacao?: unknown; usuario?: unknown } | null;
    const usuario = UsuarioSchema.safeParse(guardado?.usuario);
    if (usuario.success && typeof guardado?.tokenRenovacao === "string") {
      tokenRenovacao = guardado.tokenRenovacao;
      tokenAcesso = naAba.ler();
      return mudar({ status: "logado", usuario: usuario.data });
    }
  } catch {
    // Conteúdo estranho no armazenamento: vale como deslogado.
  }
  mudar({ status: "deslogado" });
}

export const sessao = {
  tokenAcesso: () => tokenAcesso,
  tokenRenovacao: () => tokenRenovacao,
  definir(nova: Sessao) {
    const lida = SessaoSchema.parse(nova);
    tokenAcesso = lida.tokenAcesso;
    tokenRenovacao = lida.tokenRenovacao;
    naAba.gravar(tokenAcesso);
    localStorage.setItem(CHAVE, JSON.stringify({ tokenRenovacao, usuario: lida.usuario }));
    mudar({ status: "logado", usuario: lida.usuario });
  },
  /**
   * Outra aba pode ter renovado a sessão (o token de renovação é um só para o navegador): antes de renovar, esta aba
   * pega o que está guardado agora. Sem nada guardado, a pessoa saiu por outra aba.
   */
  sincronizar() {
    try {
      const guardado = JSON.parse(localStorage.getItem(CHAVE) ?? "null") as { tokenRenovacao?: unknown } | null;
      if (typeof guardado?.tokenRenovacao === "string") tokenRenovacao = guardado.tokenRenovacao;
      else if (estado.status === "logado") this.limpar();
    } catch {
      // Fica com o que tem na memória.
    }
  },
  limpar() {
    tokenAcesso = null;
    tokenRenovacao = null;
    naAba.gravar(null);
    localStorage.removeItem(CHAVE);
    mudar({ status: "deslogado" });
  },
};

const assinar = (ouvinte: () => void) => {
  ouvintes.add(ouvinte);
  carregar();
  return () => void ouvintes.delete(ouvinte);
};
const NO_BUILD: Estado = { status: "carregando" };

export function useSessao(): Estado {
  return useSyncExternalStore(assinar, () => estado, () => NO_BUILD);
}

/** Quem entrou pode mudar dados da fazenda? (O servidor confere de novo; isto só esconde o que a pessoa não pode usar.) */
export function useSouAdmin(): boolean {
  const atual = useSessao();
  return atual.status === "logado" && atual.usuario.papel === "admin";
}
