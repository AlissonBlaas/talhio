export const notificacoesKeys = {
  todas: ["notificacoes"] as const,
  preferencias: () => [...notificacoesKeys.todas, "preferencias"] as const,
  lista: () => [...notificacoesKeys.todas, "lista"] as const,
};
