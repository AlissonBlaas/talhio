import type { Maquina, StatusMaquina, TipoMaquina } from "@talhio/shared";

import type { NomeIcone } from "~/shared/components/Icone";
import { duracaoDesde } from "~/shared/lib/tempo";

export const ROTULO_DO_STATUS: Record<StatusMaquina, string> = { trabalhando: "Trabalhando", parada: "Parada", "sem-sinal": "Sem sinal" };
export const ICONE_DO_TIPO: Record<TipoMaquina, NomeIcone> = { trator: "trator", pulverizador: "pulverizador", colheitadeira: "colheitadeira" };
export const ORDEM_DO_STATUS: StatusMaquina[] = ["trabalhando", "parada", "sem-sinal"];

/** Uma linha dizendo o que a máquina faz agora, só com o que o servidor informou. */
export function agora(maquina: Maquina): string {
  if (maquina.status === "sem-sinal") return `Último sinal há ${duracaoDesde(maquina.ultimoSinal)}`;
  const onde = maquina.talhaoNome ?? "Fora dos talhões";
  if (maquina.status === "parada") return [onde, maquina.paradaDesde ? `parada há ${duracaoDesde(maquina.paradaDesde)}` : null, maquina.motorLigado ? "motor ligado" : null].filter(Boolean).join(" · ");
  return [onde, maquina.velocidadeKmH !== null ? `${maquina.velocidadeKmH.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km/h` : null].filter(Boolean).join(" · ");
}
