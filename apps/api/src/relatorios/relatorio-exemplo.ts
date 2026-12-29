import { RelatorioSchema, type Relatorio } from '@talhio/shared';

const soma = (valores: number[]) => Math.round(valores.reduce((a, b) => a + b, 0) * 10) / 10;
const uma = (v: number) => Math.round(v * 10) / 10;

/** Um relatório de mês com TODAS as seções preenchidas, com números inventados que fecham entre si. Só para testes e prévias do PDF. */
export function relatorioDeExemplo(): Relatorio {
  const PRECO = 6.73;
  // nome, área, horas, litros, minutos parada, litros parada
  const frota: [string, number, number, number, number, number][] = [
    ['Trator 8R 24', 486, 212.4, 4880, 2610, 227],
    ['Trator 8R 29', 412, 188.1, 4210, 1920, 166],
    ['Trator 8R 23', 365, 171.6, 3790, 1480, 127],
    ['Trator 8R 22', 298, 140.2, 3010, 1130, 98],
    ['Trator 6J 28', 121, 96.5, 1020, 1240, 61],
    ['Pulverizador M4040', 684, 74.3, 1105, 610, 31],
    ['Colheitadeira S760 20', 146, 61.8, 2240, 420, 18],
    ['Colheitadeira S760 26', 118, 52.4, 1890, 300, 11],
  ];
  const porMaquina = frota.map(([nome, areaHa, horas, litros, paradoMin, litrosOciosos], i) => ({
    maquinaId: `m${i}`, nome, areaHa, horas, litros, paradoMin, litrosOciosos,
    horasOciosas: uma(paradoMin / 60), consumoLPorHa: uma(litros / areaHa), consumoLPorHora: uma(litros / horas),
    parteOciosaPct: uma((litrosOciosos / litros) * 100), rendimento: uma(areaHa / horas), custoPorHectare: (litros / areaHa) * PRECO, destaque: i === 0,
  }));
  const area = soma(frota.map((f) => f[1]));
  const horas = soma(frota.map((f) => f[2]));
  const litros = soma(frota.map((f) => f[3]));
  const paradoMin = soma(frota.map((f) => f[4]));
  const litrosOciosos = soma(frota.map((f) => f[5]));
  // Os dias repartem os totais por pesos (domingos mais fracos).
  const pesos = Array.from({ length: 30 }, (_, i) => (i % 7 === 0 ? 0.25 : 0.8 + ((i * 37) % 11) / 20));
  const totalDosPesos = pesos.reduce((a, b) => a + b, 0);
  const porDia = pesos.map((p, i) => ({ dia: `2026-11-${String(i + 1).padStart(2, '0')}`, areaHa: uma((area * p) / totalDosPesos), horas: uma((horas * p) / totalDosPesos), paradoMin: Math.round((paradoMin * p) / totalDosPesos), litros: Math.round((litros * p) / totalDosPesos) }));
  const contorno = (n: number): [number, number][] => [[-52.4, -31.5], [-52.394 + n * 0.0004, -31.5], [-52.394, -31.497], [-52.397, -31.4965 + n * 0.0003], [-52.3975, -31.494], [-52.4, -31.494]];
  const miniatura = (ate: number) => {
    const bits = new Uint8Array(Math.ceil((40 * 40) / 8));
    for (let l = 0; l < ate; l++) for (let c = 0; c < 40; c++) if (c % 7 < 6) bits[(l * 40 + c) >> 3]! |= 1 << ((l * 40 + c) & 7);
    return { lng0: -52.4, lat0: -31.5, lngPorCelula: 0.006 / 40, latPorCelula: 0.006 / 40, colunas: 40, linhas: 40, mapa: Buffer.from(bits).toString('base64') };
  };
  const talhoes: [string, number, number | null][] = [['Potreiro 12', 86.4, 100], ['Várzea 3', 64.2, 82], ['Sede Norte', 112.8, 61], ['Quarteirão 9', 41.5, null], ['Barragem 2', 58.9, 44], ['Coxilha 7', 73.1, 26]];
  const operacoes: ['plantio' | 'pulverizacao' | 'colheita' | 'adubacao' | null, number, number][] = [['plantio', 1190, 10.9], ['pulverizacao', 684, 1.6], ['adubacao', 371, 6.2], ['colheita', 264, 15.6], [null, 121, 8.4]];
  const plano = { cultura: 'Soja', dataInicio: '2026-11-03', primeiroDia: '2026-11-03', ultimoDia: '2026-11-29' };
  return RelatorioSchema.parse({
    periodo: 'mes', fazendaNome: 'Fazenda Exemplo', inicio: '2026-11-01', fim: '2026-11-30', anteriorInicio: '2026-10-01', anteriorFim: '2026-10-31',
    resumo: `Em novembro foram ${area.toLocaleString('pt-BR')} ha em ${horas.toLocaleString('pt-BR')} horas de máquina, 12% a mais que no mês anterior. Quem mais fez área foi o Pulverizador M4040, com 684 ha.`,
    destaques: [
      { tipo: 'marcha-lenta', tom: 'atencao', texto: 'O Trator 8R 24 gastou 227 L de diesel com o motor ligado e parado, o maior número entre as máquinas.' },
      { tipo: 'rendimento', tom: 'bom', texto: 'O rendimento subiu de 2,4 para 2,6 hectares por hora de máquina contra o mês anterior.' },
    ],
    indicadores: {
      areaHa: { valor: area, anterior: 2348 }, areaForaDosTalhoesHa: 312, horas: { valor: horas, anterior: 978 },
      consumoLPorHa: { valor: uma(litros / area), anterior: 9 }, consumoLPorHora: { valor: uma(litros / horas), anterior: 21.6 },
      paradoMin: { valor: paradoMin, anterior: 10400 }, litros: { valor: litros, anterior: 21130 },
      marchaLenta: { litrosOciosos, horasOciosas: uma(paradoMin / 60), parteDoConsumoPct: uma((litrosOciosos / litros) * 100), litrosOciososAnterior: 802 },
      rendimento: { valor: uma(area / horas), anterior: 2.4 }, custo: { diesel: litros * PRECO, porHectare: (litros / area) * PRECO, marchaLenta: litrosOciosos * PRECO },
    },
    precoDoDiesel: PRECO, porDia, porMaquina, maiorParada: null,
    porOperacao: operacoes.map(([operacao, areaHa, lha]) => ({ operacao, areaHa, litros: Math.round(areaHa * lha), consumoLPorHa: lha, custoPorHectare: lha * PRECO })),
    porOperador: [['João', 24, 486, 212.4, 10, 2610], ['Marcos', 22, 412, 188.1, 10.2, 1920], ['Everton', 21, 365, 171.6, 10.4, 1480]].map(([operador, dias, areaHa, h, lha, parado]) => ({ operador, dias, maquinas: ['Trator 8R'], areaHa, horas: h, litros: null, consumoLPorHa: lha, consumoLPorHora: null, paradoMin: parado, rendimento: uma((areaHa as number) / (h as number)), litrosOciosos: null, parteOciosaPct: null })),
    porTurno: [
      { turno: 'manha', diasDeMaquina: 150, trabalhandoH: 318.2, ociosoH: 62.4, transporteH: 21.7, areaHa: 1012, rendimento: 3.2, parteOciosaPct: 16 },
      { turno: 'tarde', diasDeMaquina: 161, trabalhandoH: 361.9, ociosoH: 74.1, transporteH: 18.3, areaHa: 1204, rendimento: 3.3, parteOciosaPct: 16 },
      { turno: 'noite', diasDeMaquina: 48, trabalhandoH: 96.5, ociosoH: 25.3, transporteH: 6.2, areaHa: 414, rendimento: 4.3, parteOciosaPct: 20 },
    ],
    coberturaDosTalhoes: talhoes.filter((t) => t[2] !== null).map(([nome, areaHa, pct], i) => ({ talhaoId: `t${i}`, nome, areaHa, cobertaHa: uma((areaHa * pct!) / 100), cobertaPct: pct, semPassadaHa: uma(areaHa * (1 - pct! / 100)), repassadaHa: uma((areaHa * pct!) / 1600), repassadaPct: 6, diasDeMaquina: 4 })),
    talhoesTrabalhados: talhoes.map(([nome, areaHa, pct], i) => ({ talhaoId: `t${i}`, nome, areaHa, horas: 38.4 - i * 5, paradoMin: 40 + i * 13, maquinas: ['Trator 8R 24', 'Pulverizador M4040'], cobertaHa: pct === null ? null : uma((areaHa * pct) / 100), cobertaPct: pct, contorno: contorno(i), miniatura: pct === null ? null : miniatura(Math.round((pct / 100) * 40)) })),
    andamentoDosPlanos: [
      { ...plano, planoId: 'p1', operacao: 'plantio', talhoes: ['Potreiro 12', 'Várzea 3', 'Sede Norte'], planejadaHa: 263.4, feitaHa: 207.8, feitoPct: 79, faltamHa: 55.6, diasTrabalhados: 14, ritmoDiarioHa: 14.8, previsaoDeTermino: '2026-12-04' },
      { ...plano, planoId: 'p2', operacao: 'pulverizacao', talhoes: ['Barragem 2', 'Coxilha 7'], planejadaHa: 132, feitaHa: 44.9, feitoPct: 34, faltamHa: 87.1, diasTrabalhados: 3, ritmoDiarioHa: 15, previsaoDeTermino: '2026-12-06' },
      { ...plano, planoId: 'p3', operacao: 'colheita', cultura: 'Milho', talhoes: ['Quarteirão 9'], planejadaHa: 41.5, feitaHa: null, feitoPct: null, faltamHa: null, diasTrabalhados: 0, ritmoDiarioHa: null, previsaoDeTermino: null },
    ],
    foraDosOperadores: { diasSemEscala: 11, diasDivididos: 4 },
  });
}
