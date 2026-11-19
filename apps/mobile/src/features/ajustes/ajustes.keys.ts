/** Fábrica de chaves de cache: a mesma chave busca e invalida. */
export const ajustesKeys = {
  todas: ['ajustes'] as const,
  daFazenda: () => [...ajustesKeys.todas, 'fazenda'] as const,
};
