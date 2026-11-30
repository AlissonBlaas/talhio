export const ajustesKeys = {
  todas: ["ajustes"] as const,
  daFazenda: () => [...ajustesKeys.todas, "fazenda"] as const,
};
