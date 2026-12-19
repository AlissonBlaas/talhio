/** Fábrica de chaves de cache: a mesma chave busca e invalida. */
export const conexaoKeys = {
  todas: ["conexao-deere"] as const,
  estado: () => [...conexaoKeys.todas, "estado"] as const,
  organizacoes: () => [...conexaoKeys.todas, "organizacoes"] as const,
};
