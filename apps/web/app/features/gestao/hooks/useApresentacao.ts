import { useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router";

const CHAVE = "talhio:gestao-apresentada";

/**
 * Se a pessoa já passou pela apresentação da Gestão da safra neste navegador. Navegador que recusa o armazenamento
 * (janela anônima, dados bloqueados) conta como "já viu": melhor não mostrar do que levar a pessoa para lá toda vez.
 */
export function jaViuAApresentacao(): boolean {
  try {
    return localStorage.getItem(CHAVE) === "1";
  } catch {
    return true;
  }
}

function marcarComoVista() {
  try {
    localStorage.setItem(CHAVE, "1");
  } catch {
    // sem armazenamento: vale só para esta abertura
  }
}

/** Endereço de um passo da apresentação (1 é o primeiro). Usado também como "volta" de telas abertas no meio dela. */
export const enderecoDoPasso = (passo: number) => `/gestao/comecar?passo=${passo}`;

/**
 * O passo atual fica no endereço (`?passo=`): voltar do navegador volta um passo, e quem sai para lançar uma compra
 * volta exatamente onde estava.
 */
export function useApresentacao(total: number) {
  const navegar = useNavigate();
  const [params] = useSearchParams();
  const lido = Number(params.get("passo"));
  const passo = Number.isInteger(lido) && lido >= 1 && lido <= total ? lido : 1;
  const irPara = useCallback((n: number) => navegar(enderecoDoPasso(Math.min(Math.max(n, 1), total)), { viewTransition: true }), [navegar, total]);
  const concluir = useCallback(() => {
    marcarComoVista();
    navegar("/gestao", { viewTransition: true });
  }, [navegar]);
  return { passo, irPara, concluir, primeiro: passo === 1, ultimo: passo === total };
}
