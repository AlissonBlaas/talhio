export const mapaKeys = {
  todas: ["mapa"] as const,
  maquinas: () => [...mapaKeys.todas, "maquinas"] as const,
};
