export const talhoesKeys = {
  todas: ['talhoes'] as const,
  lista: () => [...talhoesKeys.todas, 'lista'] as const,
  envioParaDeere: () => [...talhoesKeys.todas, 'envio-para-deere'] as const,
  arquivados: () => [...talhoesKeys.todas, 'arquivados'] as const,
};
