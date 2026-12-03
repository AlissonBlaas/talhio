/** Fábrica de chaves de cache: a mesma chave busca e invalida. */
export const notificacoesKeys = {
  todas: ['notificacoes'] as const,
  lista: () => [...notificacoesKeys.todas, 'lista'] as const,
  preferencias: () => [...notificacoesKeys.todas, 'preferencias'] as const,
  falhas: (maquinaId: string) => [...notificacoesKeys.todas, 'falhas', maquinaId] as const,
};
