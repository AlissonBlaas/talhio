export const talhoesKeys = {
  todas: ["talhoes"] as const,
  lista: () => [...talhoesKeys.todas, "lista"] as const,
  deere: () => [...talhoesKeys.todas, "deere-ligada"] as const,
  arquivados: () => [...talhoesKeys.todas, "arquivados"] as const,
};
