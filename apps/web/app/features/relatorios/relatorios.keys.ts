import type { Periodo } from "@talhio/shared";

export const relatoriosKeys = {
  todas: ["relatorios"] as const,
  um: (periodo: Periodo, data: string | null) => [...relatoriosKeys.todas, periodo, data ?? "atual"] as const,
};
