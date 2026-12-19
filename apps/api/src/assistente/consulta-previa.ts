/**
 * Pergunta que quase certamente pede UM relatório (o mês atual, o mês passado, um mês pelo nome, ontem): o servidor já
 * busca antes de chamar o modelo, e ele responde na primeira rodada, sem a volta "pedir a consulta -> receber -> escrever"
 * (uns 2 a 4 s a menos). Na dúvida devolve null e o modelo escolhe a consulta, como sempre. Pura.
 */
export type ConsultaPrevia = { periodo: 'mes' | 'dia'; data?: string; rotulo: string };

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Sinais de que a pergunta é sobre vários períodos ou outra coisa: aí o modelo escolhe a consulta certa. */
const VARIOS_PERIODOS = /\b(ano|anos|meses|semana|semanas|compar|hist[oó]ric|evolu|desde|at[eé] agora|safra|trimestre|semestre|entre|e o m[eê]s)\b|\b20\d\d\b/;

const doisDigitos = (n: number) => String(n).padStart(2, '0');

export function consultaPrevia(pergunta: string, hoje: string): ConsultaPrevia | null {
  const texto = pergunta.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (VARIOS_PERIODOS.test(texto)) return null;
  const [ano, mes] = hoje.split('-').map(Number) as [number, number];
  const citados = MESES.filter((m) => new RegExp(`\\b${m}\\b`).test(texto));
  const ontem = /\bontem\b/.test(texto);
  const mesPassado = /\bm[eê]s (passado|anterior)\b/.test(texto);
  const mesAtual = /\b(m[eê]s)\b/.test(texto) && !mesPassado;
  // Mais de um sinal (dois meses, "ontem e no mês"...): não é UM relatório.
  if (citados.length + Number(ontem) + Number(mesPassado) + Number(mesAtual && citados.length === 0) !== 1) return null;
  if (ontem) {
    const d = new Date(`${hoje}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return { periodo: 'dia', data: d.toISOString().slice(0, 10), rotulo: 'o dia de ontem' };
  }
  if (mesPassado) {
    const [a, m] = mes === 1 ? [ano - 1, 12] : [ano, mes - 1];
    return { periodo: 'mes', data: `${a}-${doisDigitos(m)}-01`, rotulo: `o mês passado (${MESES[m - 1]} de ${a})` };
  }
  if (citados.length === 1) {
    const m = MESES.indexOf(citados[0]!) + 1;
    // O mês citado mais recente que já começou: "novembro" em dezembro é o deste ano; "dezembro" em janeiro, o do ano passado.
    const a = m <= mes ? ano : ano - 1;
    return { periodo: 'mes', data: m === mes ? undefined : `${a}-${doisDigitos(m)}-01`, rotulo: `${MESES[m - 1]} de ${a}`.replace('marco', 'março') };
  }
  return { periodo: 'mes', data: undefined, rotulo: 'o mês atual' };
}
