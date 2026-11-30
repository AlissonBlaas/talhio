import type { Periodo } from "@talhio/shared";

export const relatoriosKeys = {
  todas: ["relatorios"] as const,
  um: (periodo: Periodo, data: string | null, maquinaIds: string[] = []) => [...relatoriosKeys.todas, periodo, data ?? "atual", [...maquinaIds].sort().join(",")] as const,
  diesel: (de: string, ate: string) => [...relatoriosKeys.todas, "diesel", de, ate] as const,
};
