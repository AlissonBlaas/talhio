import type { Periodo } from "@talhio/shared";

export type Melhor = "sobe" | "desce" | "neutro";
type Tom = "bom" | "ruim" | "neutro";
export type Comparado = { sentido: "sobe" | "desce" | "igual"; pct: number; tom: Tom };

/**
 * Sinal e tom da variação contra o período anterior. A porcentagem é só a diferença entre os dois números que o
 * servidor já mandou. `melhor` diz o que é bom: diesel e tempo parado subindo é ruim; a área subindo é boa.
 */
export function comparar(valor: number | null, anterior: number | null, melhor: Melhor): Comparado | null {
  if (valor === null || anterior === null || anterior === 0) return null;
  const pct = Math.round(((valor - anterior) / Math.abs(anterior)) * 100);
  if (pct === 0) return { sentido: "igual", pct: 0, tom: "neutro" };
  const sentido = pct > 0 ? "sobe" : "desce";
  const tom: Tom = melhor === "neutro" ? "neutro" : sentido === melhor ? "bom" : "ruim";
  return { sentido, pct, tom };
}

const REFERENCIA: Record<Periodo, string> = { dia: "o dia anterior", semana: "os 7 dias antes", mes: "o mês anterior", intervalo: "o período anterior" };
export const referenciaDe = (periodo: Periodo) => REFERENCIA[periodo];

const TOM_EM_PALAVRAS: Record<Tom, string> = { bom: "melhor", ruim: "pior", neutro: "" };

/** Seta + porcentagem. Cor e seta juntas, e o texto fala do sentido, para não depender só da cor. */
export function Variacao({ comparado, referencia }: { comparado: Comparado | null; referencia: string }) {
  if (!comparado) return null;
  const { sentido, pct, tom } = comparado;
  const texto = sentido === "igual" ? `igual a ${referencia}` : `${pct > 0 ? "+" : ""}${pct}% contra ${referencia}`;
  const leitura = sentido === "igual" ? texto : `${sentido === "sobe" ? "Subiu" : "Caiu"} ${Math.abs(pct)}% contra ${referencia}${TOM_EM_PALAVRAS[tom] ? `, ${TOM_EM_PALAVRAS[tom]}` : ""}`;
  return (
    <span className={`variacao variacao--${tom}`} title={leitura} aria-label={leitura}>
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
        {sentido === "igual" ? <path d="M2 7h10" /> : sentido === "sobe" ? <path d="M7 12V3M3 6.5 7 2.5l4 4" /> : <path d="M7 2v9M3 7.5l4 4 4-4" />}
      </svg>
      <span aria-hidden>{texto}</span>
    </span>
  );
}
