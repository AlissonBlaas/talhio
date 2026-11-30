/** Fábrica de chaves de cache: a mesma chave busca e invalida. */
export const maquinasKeys = {
  todas: ["maquinas"] as const,
  lista: () => [...maquinasKeys.todas, "lista"] as const,
  detalhe: (id: string) => [...maquinasKeys.todas, "detalhe", id] as const,
  falhas: (id: string) => [...maquinasKeys.todas, "falhas", id] as const,
  caminho: (id: string, de: string, ate: string) => [...maquinasKeys.todas, "caminho", id, de, ate] as const,
};
