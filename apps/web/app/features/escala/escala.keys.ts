export const escalaKeys = {
  todas: ["escala"] as const,
  doDia: (dia: string) => [...escalaKeys.todas, dia] as const,
};
