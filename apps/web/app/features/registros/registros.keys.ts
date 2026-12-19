/** Fábrica de chaves de cache: a mesma chave busca e invalida. */
export const registrosKeys = {
  todas: ["registros"] as const,
  lista: () => [...registrosKeys.todas, "lista"] as const,
  /** A foto `n` de um registro, já baixada (endereço local do navegador). */
  foto: (id: string, n = 0) => [...registrosKeys.todas, "foto", id, n] as const,
};
