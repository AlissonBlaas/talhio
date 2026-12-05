import type { Relatorio } from '@talhio/shared';

type Destaque = Relatorio['destaques'][number];
type Dados = Pick<Relatorio, 'indicadores' | 'porMaquina' | 'porTurno' | 'coberturaDosTalhoes' | 'andamentoDosPlanos'> & Partial<Pick<Relatorio, 'andamentoDoPreparo'>>;

/** No máximo este tanto de destaques por relatório: mais que isso ninguém lê. */
const MAXIMO = 3;
const MARCHA_LENTA_PCT = 15;
const MARCHA_LENTA_L = 20;
const REPASSE_PCT = 10;
const REPASSE_HA = 1;
/** Diferença, em pontos percentuais, entre o turno que mais e o que menos fica ligado e parado. */
const TURNO_PONTOS = 15;
const TURNO_DIAS = 3;
const TURNO_HORAS = 5;
/** Variação contra o período anterior que vale um destaque. */
const VARIACAO_PCT = 15;

const numero = (valor: number, casas = 0) => valor.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const reais = (valor: number) => valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const dataCurta = (dia: string) => new Date(`${dia}T12:00:00Z`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const OPERACAO = { plantio: 'Plantio', pulverizacao: 'Pulverização', adubacao: 'Adubação', colheita: 'Colheita', preparo: 'Preparo do solo' } as const;
const TURNO = { manha: 'de manhã', tarde: 'à tarde', noite: 'à noite' } as const;

/**
 * O que vale olhar primeiro no relatório: até três frases, escolhidas por regra fixa e escritas por modelo fixo, só
 * com números que o relatório já traz. Não aponta causa nem culpado. Sem nada acima dos cortes, lista vazia.
 * Ordem: desperdício (marcha lenta, repasse, turno), mudança contra o período anterior, andamento do plano.
 */
export function escolherDestaques(r: Dados): Destaque[] {
  const lista: Destaque[] = [];
  const { marchaLenta, custo, rendimento, consumoLPorHa } = r.indicadores;

  if (marchaLenta.litrosOciosos !== null && marchaLenta.parteDoConsumoPct !== null && marchaLenta.parteDoConsumoPct >= MARCHA_LENTA_PCT && marchaLenta.litrosOciosos >= MARCHA_LENTA_L) {
    const quemMais = [...r.porMaquina].filter((m) => (m.litrosOciosos ?? 0) > 0).sort((a, b) => b.litrosOciosos! - a.litrosOciosos!)[0];
    lista.push({
      tipo: 'marcha-lenta',
      tom: 'atencao',
      texto: `Marcha lenta: ${numero(marchaLenta.litrosOciosos)} L de diesel com a máquina ligada e parada (${numero(marchaLenta.parteDoConsumoPct)}% do diesel que o motor detalhou)${custo.marchaLenta !== null ? `, ${reais(custo.marchaLenta)}` : ''}.${quemMais && r.porMaquina.length > 1 ? ` Quem mais ficou assim: ${quemMais.nome} (${numero(quemMais.litrosOciosos!)} L).` : ''}`,
    });
  }

  const repasse = [...r.coberturaDosTalhoes].filter((t) => t.repassadaPct !== null && t.repassadaPct >= REPASSE_PCT && t.repassadaHa >= REPASSE_HA).sort((a, b) => b.repassadaHa - a.repassadaHa)[0];
  if (repasse) {
    lista.push({ tipo: 'repasse', tom: 'atencao', texto: `Repasse: no talhão ${repasse.nome}, ${numero(repasse.repassadaHa, 1)} ha foram cobertos de novo pela mesma máquina no mesmo dia (${numero(repasse.repassadaPct!)}% do coberto).` });
  }

  const turnos = r.porTurno.filter((t) => t.parteOciosaPct !== null && t.diasDeMaquina >= TURNO_DIAS && t.trabalhandoH + t.ociosoH >= TURNO_HORAS).sort((a, b) => b.parteOciosaPct! - a.parteOciosaPct!);
  const maisParado = turnos[0];
  const menosParado = turnos[turnos.length - 1];
  if (maisParado && menosParado && maisParado.parteOciosaPct! - menosParado.parteOciosaPct! >= TURNO_PONTOS) {
    lista.push({ tipo: 'turno', tom: 'atencao', texto: `Turnos: ${TURNO[maisParado.turno]} as máquinas ficaram ${numero(maisParado.parteOciosaPct!)}% do tempo ligadas e paradas; ${TURNO[menosParado.turno]}, ${numero(menosParado.parteOciosaPct!)}%.` });
  }

  const variacao = (par: { valor: number | null; anterior: number | null }) => (par.valor !== null && par.anterior !== null && par.anterior > 0 ? Math.round(((par.valor - par.anterior) / par.anterior) * 100) : null);
  const doRendimento = variacao(rendimento);
  if (doRendimento !== null && Math.abs(doRendimento) >= VARIACAO_PCT) {
    lista.push({ tipo: 'rendimento', tom: doRendimento < 0 ? 'atencao' : 'bom', texto: `Rendimento: ${numero(rendimento.valor!, 1)} ha por hora de máquina, ${Math.abs(doRendimento)}% a ${doRendimento < 0 ? 'menos' : 'mais'} que no período anterior (${numero(rendimento.anterior!, 1)}).` });
  }
  const doConsumo = variacao(consumoLPorHa);
  if (doConsumo !== null && Math.abs(doConsumo) >= VARIACAO_PCT) {
    lista.push({ tipo: 'consumo', tom: doConsumo > 0 ? 'atencao' : 'bom', texto: `Consumo: ${numero(consumoLPorHa.valor!, 1)} L por hectare, ${Math.abs(doConsumo)}% a ${doConsumo > 0 ? 'mais' : 'menos'} que no período anterior (${numero(consumoLPorHa.anterior!, 1)}).` });
  }

  const plano = [...r.andamentoDosPlanos, ...(r.andamentoDoPreparo ?? [])].filter((p) => p.previsaoDeTermino !== null && p.feitoPct !== null && p.faltamHa !== null).sort((a, b) => b.faltamHa! - a.faltamHa!)[0];
  if (plano) {
    lista.push({ tipo: 'plano', tom: 'info', texto: `${OPERACAO[plano.operacao]} em ${plano.talhoes.join(', ')}: ${numero(plano.feitoPct!)}% feito, faltam ${numero(plano.faltamHa!, 1)} ha. Nesse ritmo, trabalhando todo dia, termina em ${dataCurta(plano.previsaoDeTermino!)}.` });
  }

  return lista.slice(0, MAXIMO);
}
