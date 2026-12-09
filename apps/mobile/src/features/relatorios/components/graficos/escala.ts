/**
 * Só escala de gráfico: onde ficam as marcas do eixo e quais rótulos do eixo dos dias cabem. Nenhuma conta do
 * relatório. (Cópia da do painel web: os dois apps não importam um do outro.)
 */

/** Marcas "redondas" do eixo Y de 0 até um valor que cobre o máximo (de 3 a 5 intervalos). */
export function marcasDoEixo(maximo: number): number[] {
  if (!(maximo > 0)) return [0, 1];
  const bruto = maximo / 4;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((f) => f * potencia).find((p) => p >= bruto) ?? bruto;
  const quantas = Math.ceil(maximo / passo - 1e-9);
  return Array.from({ length: quantas + 1 }, (_, i) => Math.round(i * passo * 1e6) / 1e6);
}

/** Quais dias levam rótulo: de k em k, o suficiente para não se cobrirem. O primeiro sempre aparece. */
export function diasComRotulo(quantos: number, larguraUtil: number, larguraDoRotulo = 34): Set<number> {
  const cabem = Math.max(1, Math.floor(larguraUtil / larguraDoRotulo));
  const passo = Math.max(1, Math.ceil(quantos / cabem));
  const escolhidos = new Set<number>();
  for (let i = 0; i < quantos; i += passo) escolhidos.add(i);
  const ultimo = quantos - 1;
  if (ultimo % passo >= passo / 2) escolhidos.add(ultimo);
  return escolhidos;
}

/** "12" no meio do mês e "12/11" no primeiro dia mostrado e na virada do mês. */
export function rotuloDoDia(dia: string, anterior: string | null): string {
  const [, mes, d] = dia.split('-');
  const virou = anterior === null || anterior.slice(5, 7) !== mes;
  return virou ? `${d}/${mes}` : (d ?? '');
}
