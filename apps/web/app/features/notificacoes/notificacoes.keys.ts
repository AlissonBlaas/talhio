export const notificacoesKeys = {
  todas: ["notificacoes"] as const,
  lista: () => [...notificacoesKeys.todas, "lista"] as const,
};
