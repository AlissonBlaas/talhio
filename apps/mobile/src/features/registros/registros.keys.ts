/** Fábrica de chaves de cache: a mesma chave busca e invalida. */
export const registrosKeys = {
  todas: ['registros'] as const,
  lista: () => [...registrosKeys.todas, 'lista'] as const,
  /** Se o servidor guarda fotos. */
  fotos: () => [...registrosKeys.todas, 'fotos'] as const,
  /** O arquivo da foto de um registro, já no aparelho. */
  foto: (id: string, n = 0) => [...registrosKeys.todas, 'foto', id, n] as const,
};
