export const talhoesKeys = {
  todas: ["talhoes"] as const,
  lista: () => [...talhoesKeys.todas, "lista"] as const,
  deere: () => [...talhoesKeys.todas, "deere-ligada"] as const,
  andamento: () => [...talhoesKeys.todas, "andamento"] as const,
  cobertura: (id: string) => [...talhoesKeys.todas, "cobertura", id] as const,
  /** Embaixo de "talhoes": talhão criado, editado ou apagado muda o relevo também. */
  relevo: () => [...talhoesKeys.todas, "relevo"] as const,
  agua: (dia?: string, antes?: string) => [...talhoesKeys.todas, "agua", dia ?? "ultima", antes ?? null] as const,
  datasDaAgua: () => [...talhoesKeys.todas, "agua", "datas"] as const,
  historicoDaAgua: () => [...talhoesKeys.todas, "historico-da-agua"] as const,
  arquivados: () => [...talhoesKeys.todas, "arquivados"] as const,
};
