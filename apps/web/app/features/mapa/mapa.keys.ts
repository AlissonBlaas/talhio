export const mapaKeys = {
  todas: ["mapa"] as const,
  rastros: () => [...mapaKeys.todas, "rastros"] as const,
  maquinas: () => [...mapaKeys.todas, "maquinas"] as const,
};
