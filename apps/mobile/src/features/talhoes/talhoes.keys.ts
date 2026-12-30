export const talhoesKeys = {
  todas: ['talhoes'] as const,
  lista: () => [...talhoesKeys.todas, 'lista'] as const,
  envioParaDeere: () => [...talhoesKeys.todas, 'envio-para-deere'] as const,
  andamento: () => [...talhoesKeys.todas, 'andamento'] as const,
  cobertura: (id: string) => [...talhoesKeys.todas, 'cobertura', id] as const,
  relevo: () => [...talhoesKeys.todas, 'relevo'] as const,
  agua: () => [...talhoesKeys.todas, 'agua'] as const,
  historicoDaAgua: () => [...talhoesKeys.todas, 'historico-da-agua'] as const,
  arquivados: () => [...talhoesKeys.todas, 'arquivados'] as const,
};
