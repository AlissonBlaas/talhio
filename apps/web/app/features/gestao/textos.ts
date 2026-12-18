import type { GrupoDeInsumo, TipoDeManejo } from "@talhio/shared";

/** "R$ 12.480" (sem centavos: custo de lavoura não precisa deles). */
export const reais = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
/** "R$ 41,30" para valores pequenos, como custo por saca e preço unitário. */
export const reaisComCentavos = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const quantidade = (v: number, unidade: string) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: v < 10 ? 2 : 0 })} ${unidade}`;
/** "28 out." */
export const diaCurto = (dia: string) => new Date(`${dia}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
export const ha = (n: number) => `${n.toLocaleString("pt-BR")} ha`;

/** "2,5" -> 2.5; vazio, zero ou inválido -> null. */
export const lerNumero = (texto: string): number | null => {
  const n = Number(texto.replace(/\./g, "").replace(",", ".").trim());
  return texto.trim() && Number.isFinite(n) && n > 0 ? n : null;
};
export const paraTexto = (n: number | null | undefined) => (n === null || n === undefined ? "" : n.toLocaleString("pt-BR"));

/** Cor de cada manejo na linha do tempo (as mesmas do aplicativo). */
export const COR_DO_MANEJO: Record<TipoDeManejo, string> = {
  preparo: "#8A6A3C",
  plantio: "#F08A3C",
  adubacao: "#3F7A2C",
  pulverizacao: "#5AA9E6",
  colheita: "#2F9E5B",
  observacao: "#E7B31F",
};

export const COR_DO_GRUPO: Record<GrupoDeInsumo, string> = { semente: "#F08A3C", fertilizante: "#3F7A2C", defensivo: "#5AA9E6", combustivel: "#6b756f", outro: "#b3b8a8" };
