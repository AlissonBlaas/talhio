import { escreverAbertura, pedidoDeAbertura } from './abertura.js';

const HOJE = '2026-12-22';
const pedido = (pergunta: string) => pedidoDeAbertura(pergunta, HOJE);

describe('pedidoDeAbertura', () => {
  it('reconhece as perguntas claras', () => {
    expect(pedido('Como foi o dia hoje?')).toEqual({ tipo: 'visao', fonte: 'hoje' });
    expect(pedido('como foi a semana')).toEqual({ tipo: 'visao', fonte: 'semana' });
    expect(pedido('Como foi novembro?')).toMatchObject({ tipo: 'visao', fonte: [{ pedido: { periodo: 'mes', data: '2026-11-01' } }] });
    expect(pedido('Como foi o dia de ontem?')).toMatchObject({ tipo: 'visao', fonte: [{ pedido: { periodo: 'dia', data: '2026-12-21' } }] });
    expect(pedido('Qual máquina mais gastou diesel nos últimos 7 dias e quanto?')).toEqual({ tipo: 'ranking', medida: 'litros', fonte: 'semana' });
    expect(pedido('Quem ficou mais tempo parado hoje?')).toEqual({ tipo: 'ranking', medida: 'paradoMin', fonte: 'hoje' });
    expect(pedido('Compare as máquinas este mês em uma tabela: área, horas e consumo por hora.')).toMatchObject({ tipo: 'tabela', terceira: 'consumoLPorHora', fonte: [{ pedido: { periodo: 'mes' } }] });
    expect(pedido('O que podemos ajustar além do combustível para o próximo ano?')).toMatchObject({ tipo: 'melhorar', semDiesel: true });
    expect(pedido('O que podemos ajustar para o próximo ano?')).toMatchObject({ tipo: 'melhorar', semDiesel: false });
  });

  it('na dúvida, deixa tudo com o modelo', () => {
    for (const pergunta of [
      'Como foi o plantio em novembro?', // serviço
      'Como foi o trator 24 hoje?', // uma máquina
      'Como foi hoje e ontem?', // dois períodos
      'Como foi a semana passada?', // semana que o retrato não tem
      'Como foi novembro de 2025?', // outro ano
      'Compare novembro e outubro', // dois meses
      'Qual máquina mais gastou diesel por hora este mês?', // consumo, não total
      'Qual máquina menos gastou diesel hoje?',
      'Por que o trator parou hoje?',
      'Como faço a escala de hoje?',
      'Como está a fazenda?', // sem período
      'E ontem?',
    ])
      expect(pedido(pergunta), pergunta).toBeNull();
  });
});

describe('escreverAbertura', () => {
  const maquina = (nome: string, areaHa: number, horas: number, litros: number | null, paradoMin = 0) => ({ nome, areaHa, horas, litros, paradoMin, consumoLPorHora: null, consumoLPorHa: null });
  const novembro = {
    periodo: 'mes', inicio: '2026-11-01', fim: '2026-11-30', anteriorInicio: '2026-10-01', anteriorFim: '2026-10-31', combustivelEstimado: false, combustivelDesde: null,
    indicadores: { areaHa: { valor: 1200.5, anterior: 1000 }, horas: { valor: 150, anterior: 1 }, litros: { valor: 3000, anterior: null }, consumoLPorHora: { valor: 20, anterior: null }, paradoMin: { valor: 90, anterior: 0 } },
    porMaquina: [maquina('Pulverizador', 900, 50, 1000), maquina('Trator 24', 300.5, 100, 2000, 90), maquina('Colheitadeira', 0, 5, null), maquina('Encostada', 0, 0, null)],
  };
  const escrever = (pergunta: string, dado: unknown = novembro) => escreverAbertura(pedido(pergunta)!, { hoje: dado, semana: dado, consultas: [dado] }, HOJE);

  it('visão do mês: números, comparação com as datas certas e tabela só de quem trabalhou', () => {
    expect(escrever('Como foi novembro?')).toBe(
      'Em novembro a fazenda fez **1.200,5 ha** em 150 h de motor ligado, com 3.000 L de diesel (20 L/h). As máquinas ficaram 1,5 h paradas com o motor ligado. A área ficou 20% acima da de outubro (1.000 ha).\n\n' +
        '| Máquina | Área (ha) | Horas | Litros |\n|---|---|---|---|\n| Pulverizador | 900 | 50 | 1.000 |\n| Trator 24 | 300,5 | 100 | 2.000 |\n| Colheitadeira | 0 | 5 | — |',
    );
  });

  it('mês no meio: a comparação diz até que dia vai', () => {
    expect(escrever('Como foi novembro?', { ...novembro, anteriorFim: '2026-10-22' })).toContain('acima da do período de 1 a 22 de outubro (1.000 ha)');
  });

  it('ranking: o primeiro sai da ordem dos dados e quem não tem leitura é dito', () => {
    expect(escrever('Qual máquina mais gastou diesel em novembro?')).toBe('Em novembro a máquina que mais gastou diesel foi Trator 24: **2.000 L**. Sem leitura de diesel e fora da conta: Colheitadeira.\n\n| Máquina | Litros |\n|---|---|\n| Trator 24 | 2.000 |\n| Pulverizador | 1.000 |');
  });

  it('sem leitura não vira zero, sem trabalho vira uma frase, e coluna sem leitura é trocada', () => {
    const semDiesel = { ...novembro, indicadores: { ...novembro.indicadores, litros: { valor: null, anterior: null } }, porMaquina: novembro.porMaquina.map((m) => ({ ...m, litros: null })) };
    expect(escrever('Como foi novembro?', semDiesel)).toContain('Não há leitura de diesel nesse período.');
    expect(escrever('Qual máquina mais gastou diesel em novembro?', semDiesel)).toBeNull();
    expect(escrever('Como foi novembro?', { ...novembro, porMaquina: [] })).toBe('Em novembro não há trabalho de máquina registrado.');
    expect(escrever('Compare as máquinas em novembro: consumo por hora')).toContain('Não há leitura de consumo por hora nesse período; a tabela traz os litros.');
    expect(escreverAbertura(pedido('Como foi novembro?')!, { hoje: null, semana: null, consultas: [undefined] }, HOJE)).toBeNull();
  });
});
