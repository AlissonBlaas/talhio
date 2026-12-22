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

export type ConsultaAntecipada = { ferramenta: 'consultar_relatorio'; pedido: { periodo: 'mes' | 'dia'; data?: string }; rotulo: string } | { ferramenta: 'consultar_historico_mensal'; pedido: { meses: number }; rotulo: string };

/** "este ano", "no ano", "para o próximo ano" (a resposta sai do ano que está acabando). Ano passado e ano escrito ficam com o modelo. */
const DO_ANO = /\b(este|esse|neste|nesse|deste|desse|no|do|proximo) ano\b(?!\s+(passado|anterior|retrasado|de 20))|\bano que vem\b/;
const OUTRO_ANO = /\bano (passado|anterior|retrasado)\b|\b20\d\d\b/;
/** "o que podemos ajustar", "onde dá para economizar", "como melhorar": pede o mês atual e os meses do ano. */
const O_QUE_MELHORAR = /\b(o que|que|onde|como|quanto)\b.{0,25}\b(ajustar|melhorar|economizar|reduzir|cortar)\b/;
/** Melhorar ou ajustar uma coisa do aplicativo é dúvida de uso, não pede número da fazenda. */
const DO_APLICATIVO = /\b(largura|implementos?|escala|turnos?|contorno|linha|senha|preco|config\w*|aplicativo|app|avisos?|notificac\w*|whatsapp|mapa|planos?)\b/;

/**
 * Tudo que o servidor busca antes de chamar o modelo: o relatório de `consultaPrevia` e, quando a pergunta é sobre o ano
 * ou sobre o que melhorar, o histórico mensal (janeiro até agora). Lista vazia = o modelo escolhe. Pura.
 */
export function consultasPrevias(pergunta: string, hoje: string): ConsultaAntecipada[] {
  const um = consultaPrevia(pergunta, hoje);
  if (um) return [{ ferramenta: 'consultar_relatorio', pedido: { periodo: um.periodo, ...(um.data ? { data: um.data } : {}) }, rotulo: um.rotulo }];
  const texto = pergunta.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (OUTRO_ANO.test(texto) || DO_APLICATIVO.test(texto)) return [];
  const doAno = DO_ANO.test(texto);
  const melhorar = O_QUE_MELHORAR.test(texto);
  // Sem falar do ano, outro período citado (semana, safra, um dia) é escolha do modelo.
  if (!doAno && (!melhorar || VARIOS_PERIODOS.test(texto) || /\b(hoje|ontem|dia)\b/.test(texto))) return [];
  const historico: ConsultaAntecipada = { ferramenta: 'consultar_historico_mensal', pedido: { meses: Number(hoje.slice(5, 7)) }, rotulo: `os meses de ${hoje.slice(0, 4)}` };
  return melhorar ? [{ ferramenta: 'consultar_relatorio', pedido: { periodo: 'mes' }, rotulo: 'o mês atual' }, historico] : [historico];
}
