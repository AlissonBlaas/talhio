/** Fábrica de chaves de cache: a mesma chave busca e invalida. */
export const registrosKeys = {
  todas: ['registros'] as const,
  lista: () => [...registrosKeys.todas, 'lista'] as const,
};
