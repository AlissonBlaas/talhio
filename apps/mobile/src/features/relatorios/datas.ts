import { DIAS_MAXIMOS_DO_INTERVALO, pontasDoIntervalo, type Periodo } from '@talhio/shared';

const doisDigitos = (n: number) => String(n).padStart(2, '0');
const paraIso = (d: Date) => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;

export const hojeIso = () => paraIso(new Date());

/**
 * Anda um período para trás (-1) ou para frente (+1): um dia, 7 dias ou um mês.
 * Devolve null quando chega em hoje (ou no mês atual): null significa "o período corrente", sem data fixa.
 */
export function mover(data: string | null, periodo: Periodo, passo: -1 | 1): string | null {
  const hoje = hojeIso();
  // Período livre: anda o seu próprio tamanho, sem passar de hoje. Nunca vira null (não existe "período corrente").
  const pontas = periodo === 'intervalo' ? pontasDoIntervalo(data) : null;
  if (pontas) {
    const tamanho = diasEntre(pontas.de, pontas.ate);
    const ate = somarDias(pontas.ate, passo * tamanho);
    const fim = ate > hoje ? hoje : ate;
    return intervalo(somarDias(fim, -(tamanho - 1)), fim);
  }
  const base = new Date(`${data ?? hoje}T12:00:00`);
  if (periodo === 'mes') {
    base.setDate(1);
    base.setMonth(base.getMonth() + passo);
  } else {
    base.setDate(base.getDate() + passo * (periodo === 'semana' ? 7 : 1));
  }
  const novo = paraIso(base);
  const alcancouHoje = periodo === 'mes' ? novo.slice(0, 7) >= hoje.slice(0, 7) : novo >= hoje;
  return alcancouHoje ? null : novo;
}

/** Soma `n` dias (pode ser negativo) a um dia AAAA-MM-DD. */
export function somarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00`);
  d.setDate(d.getDate() + n);
  return paraIso(d);
}

/** Quantos dias há de `de` a `ate`, contando os dois. */
export const diasEntre = (de: string, ate: string) => Math.round((new Date(`${ate}T12:00:00`).getTime() - new Date(`${de}T12:00:00`).getTime()) / 86_400_000) + 1;

/** O período livre anda pela tela como UMA data: "de~até" (ver `pontasDoIntervalo`). */
export const intervalo = (de: string, ate: string) => `${de}~${ate}`;

/** O período livre com que a aba "Período" abre: os últimos 30 dias. */
export const intervaloPadrao = () => intervalo(somarDias(hojeIso(), -29), hojeIso());

/** Maior período que o servidor aceita, em dias. */
export const MAXIMO_DE_DIAS = DIAS_MAXIMOS_DO_INTERVALO;
