/** Fábrica de chaves de cache: a mesma chave busca e invalida. */
export const gestaoKeys = {
  todas: ['gestao'] as const,
  resumo: () => [...gestaoKeys.todas, 'resumo'] as const,
  caderno: (talhaoId: string) => [...gestaoKeys.todas, 'caderno', talhaoId] as const,
  areaFeita: (talhaoId: string, tipo: string, dia: string) => [...gestaoKeys.todas, 'area-feita', talhaoId, tipo, dia] as const,
  estoque: () => [...gestaoKeys.todas, 'estoque'] as const,
};
