export const equipeKeys = {
  todas: ["equipe"] as const,
  lista: () => [...equipeKeys.todas, "lista"] as const,
};
