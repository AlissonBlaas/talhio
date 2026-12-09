/** Contas de calendário usadas pelos seletores de data. Dias são sempre texto `AAAA-MM-DD`, na data do aparelho. */

export const doisDigitos = (n: number): string => String(n).padStart(2, '0');

export const diaIso = (data: Date): string => `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`;

/** O dia `dias` depois (ou antes, se negativo) de `dia`. */
export function somarDias(dia: string, dias: number): string {
  const [ano, mes, d] = dia.split('-').map(Number) as [number, number, number];
  return diaIso(new Date(ano, mes - 1, d + dias));
}

/** As semanas do mês (`AAAA-MM`): cada casa é um dia AAAA-MM-DD ou nulo (casa vazia antes do dia 1 e depois do último). */
export function semanasDo(mes: string): (string | null)[][] {
  const [ano, m] = mes.split('-').map(Number) as [number, number];
  const vazias = new Date(ano, m - 1, 1).getDay();
  const ultimo = new Date(ano, m, 0).getDate();
  const casas: (string | null)[] = [...Array<null>(vazias).fill(null), ...Array.from({ length: ultimo }, (_, i) => `${mes}-${doisDigitos(i + 1)}`)];
  while (casas.length % 7 !== 0) casas.push(null);
  return Array.from({ length: casas.length / 7 }, (_, i) => casas.slice(i * 7, i * 7 + 7));
}

export function mudarMes(mes: string, passo: -1 | 1): string {
  const [ano, m] = mes.split('-').map(Number) as [number, number];
  const d = new Date(ano, m - 1 + passo, 1);
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}`;
}

export const DIAS_DA_SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
