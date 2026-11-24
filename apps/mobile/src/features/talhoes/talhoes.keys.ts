export const talhoesKeys = {
  todas: ['talhoes'] as const,
  lista: () => [...talhoesKeys.todas, 'lista'] as const,
  envioParaDeere: () => [...talhoesKeys.todas, 'envio-para-deere'] as const,
  andamento: () => [...talhoesKeys.todas, 'andamento'] as const,
  cobertura: (id: string) => [...talhoesKeys.todas, 'cobertura', id] as const,
  arquivados: () => [...talhoesKeys.todas, 'arquivados'] as const,
};
