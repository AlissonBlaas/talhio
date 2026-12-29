import { escolherDestaques } from './destaques.js';
import { organizacoes } from '../banco/schema.js';
import { UsoDiarioRepository } from '../integracoes/deere/uso-diario.repository.js';
import { Test } from '@nestjs/testing';
import { PlanosRepository } from '../planos/planos.repository.js';
import { LarguraImplementoRepository } from '../integracoes/deere/largura-implemento.repository.js';
import { FakeProvedor, type ProvedorMaquinas } from '@talhio/deere';
import { RelatorioSchema } from '@talhio/shared';
import { BANCO } from '../banco/banco.module.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { MaquinasService } from '../maquinas/maquinas.service.js';
import { EscalaRepository } from '../escala/escala.repository.js';
import { TalhoesRepository } from '../talhoes/talhoes.repository.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { RelatoriosService } from './relatorios.service.js';
import { escreverResumo } from './resumo.js';
import { textoDoRelatorioParaWhatsapp } from './texto-whatsapp.js';
import { AjustesRepository } from '../ajustes/ajustes.repository.js';
import { ConsumoDeereRepository } from '../integracoes/deere/consumo-deere.repository.js';

// Meio-dia em Brasília de 10/11/2026.
const AGORA = new Date('2026-11-10T15:00:00.000Z');

describe('RelatoriosService', () => {
  let service: RelatoriosService;
  let planos: PlanosRepository;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      providers: [RelatoriosService, PlanosRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor(() => AGORA) }],
    }).compile();
    service = modulo.get(RelatoriosService);
    planos = modulo.get(PlanosRepository);
  });

  it('o dia soma as máquinas e bate com o que as outras telas mostram', async () => {
    const relatorio = RelatorioSchema.parse(await service.montar('org-demo', 'dia', undefined, AGORA));
    expect(relatorio).toMatchObject({ periodo: 'dia', inicio: '2026-11-10', fim: '2026-11-10' });
    // 38 + 41 + 44 + 210 + 9 hectares, como nos cartões das máquinas.
    expect(relatorio.indicadores.areaHa.valor).toBe(342);
    expect(relatorio.porMaquina.map((m) => m.nome)).toEqual(['Trator 7R 330', 'Trator 8R 370', 'Trator 8R 410', 'Pulverizador M4040', 'Trator 6M 195']); // por horas
    expect(relatorio.maiorParada).toMatchObject({ maquinaId: 'm-6m195', minutos: 80 });
    expect(relatorio.porMaquina.filter((m) => m.destaque).map((m) => m.maquinaId)).toEqual(['m-6m195']);
  });

  it('só os totais (histórico da IA): os mesmos números do relatório do mês, sem ler o período anterior', async () => {
    const inteiro = await service.montar('org-demo', 'mes', '2026-09-15', AGORA);
    const totais = await service.montar('org-demo', 'mes', '2026-09-15', AGORA, undefined, undefined, 'totais');
    expect(totais.porMaquina).toEqual(inteiro.porMaquina);
    for (const campo of ['areaHa', 'horas', 'litros', 'consumoLPorHa', 'consumoLPorHora', 'paradoMin'] as const) expect(totais.indicadores[campo].valor).toBe(inteiro.indicadores[campo].valor);
    expect(totais.indicadores.areaForaDosTalhoesHa).toBe(inteiro.indicadores.areaForaDosTalhoesHa);
    expect(totais.indicadores.horas.anterior).toBe(0);
  });

  it('divide os hectares pela operação do plano que valia para cada máquina; sem plano algum, não divide', async () => {
    const semPlanos = await service.montar('org-demo', 'mes', '2026-10-15', AGORA); // outro período: o do dia fica guardado por 10 s
    expect(semPlanos.porOperacao).toEqual([]);
    expect(semPlanos.resumo).not.toContain('Pelos planos');

    const base = { talhaoIds: ['t-1'], cultura: 'Soja', variedade: 'X', sementesPorHa: 300000, espacamentoCm: 50, produto: null, doseProduto: null, recado: null };
    // Plano antigo de adubação e, por cima dele, um de plantio que começa no dia pedido: vale o mais recente já começado.
    await planos.salvar('org-demo', { ...base, operacao: 'adubacao', dataInicio: '2026-11-01', maquinaIds: ['m-6m195', 'm-7r330'] } as never);
    await planos.salvar('org-demo', { ...base, operacao: 'plantio', dataInicio: '2026-11-09', maquinaIds: ['m-7r330'] } as never);
    await planos.salvar('org-demo', { ...base, operacao: 'colheita', dataInicio: '2026-11-10', maquinaIds: ['m-7r330'] } as never); // ainda não começou
    await planos.salvar('outra-org', { ...base, operacao: 'colheita', dataInicio: '2026-11-01', maquinaIds: ['m-6m195'] } as never).catch(() => undefined); // outra fazenda não entra

    const depois = await service.montar('org-demo', 'dia', '2026-11-09', AGORA);
    const area = (id: string) => depois.porMaquina.find((m) => m.maquinaId === id)!.areaHa;
    expect(depois.porOperacao).toMatchObject([
      { operacao: 'plantio', areaHa: area('m-7r330') },
      { operacao: 'adubacao', areaHa: area('m-6m195') },
      { operacao: null, areaHa: Math.round((depois.indicadores.areaHa.valor - area('m-7r330') - area('m-6m195')) * 10) / 10 },
    ]);
    // O diesel da operação é o das mesmas máquinas nos mesmos dias, e o L/ha sai dele.
    const litrosDe = (id: string) => depois.porMaquina.find((m) => m.maquinaId === id)!.litros;
    expect(depois.porOperacao[1]).toMatchObject({ litros: litrosDe('m-6m195'), consumoLPorHa: depois.porMaquina.find((m) => m.maquinaId === 'm-6m195')!.consumoLPorHa, custoPorHectare: null });
    expect(depois.resumo).toContain('Pelos planos:');
    expect(depois.resumo).toContain('de plantio');
    expect(depois.resumo).toContain('de máquinas sem plano');
  });

  it('cada máquina do relatório traz litros, consumo e parada, e sem leitura de combustível fica nulo (nunca zero)', async () => {
    const r = await service.montar('org-demo', 'semana', '2026-11-08', AGORA);
    expect(r.porMaquina.length).toBeGreaterThan(0);
    for (const m of r.porMaquina) {
      expect(m.paradoMin).toBeGreaterThanOrEqual(0);
      if (m.litros === null) expect([m.consumoLPorHa, m.consumoLPorHora]).toEqual([null, null]);
      else expect(m.litros).toBeGreaterThan(0);
      if (m.consumoLPorHa !== null) expect(m.consumoLPorHa).toBeCloseTo(m.litros! / m.areaHa, 0);
    }
  });

  it('a semana cobre 7 dias e dá o mesmo resultado a cada chamada', async () => {
    const a = await service.montar('org-demo', 'semana', undefined, AGORA);
    const b = await service.montar('org-demo', 'semana', undefined, AGORA);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ inicio: '2026-11-04', fim: '2026-11-10' });
    const dia = await service.montar('org-demo', 'dia', undefined, AGORA);
    expect(a.indicadores.areaHa.valor).toBeGreaterThan(dia.indicadores.areaHa.valor * 5);
    expect(a.indicadores.areaHa.anterior).toBeGreaterThan(0);
  });

  it('o texto do resumo usa exatamente os números dos indicadores', async () => {
    const relatorio = await service.montar('org-demo', 'dia', undefined, AGORA);
    expect(relatorio.resumo).toContain('Hoje foram 342 ha');
    expect(relatorio.resumo).toContain('Trator 6M 195 ficou 1h20 parado');
    expect(relatorio.resumo).toContain('Trator 7R 330 está sem sinal');
  });
});

describe('períodos escolhidos', () => {
  let service: RelatoriosService;
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      providers: [RelatoriosService, PlanosRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor(() => AGORA) }],
    }).compile();
    service = modulo.get(RelatoriosService);
  });

  it('um dia específico traz o dia pedido e a série de um ponto só', async () => {
    const r = RelatorioSchema.parse(await service.montar('org-demo', 'dia', '2026-11-05', AGORA));
    expect(r).toMatchObject({ inicio: '2026-11-05', fim: '2026-11-05', anteriorInicio: '2026-11-04' });
    expect(r.porDia).toHaveLength(1);
    expect(r.resumo).toContain('Em 5 de novembro foram');
  });

  it('o mês vai do dia 1 até hoje e compara com os mesmos dias do mês anterior', async () => {
    const r = RelatorioSchema.parse(await service.montar('org-demo', 'mes', undefined, AGORA));
    expect(r).toMatchObject({ inicio: '2026-11-01', fim: '2026-11-10', anteriorInicio: '2026-10-01', anteriorFim: '2026-10-10' });
    expect(r.porDia).toHaveLength(10);
    // A soma dos dias bate com o total do período.
    const soma = Math.round(r.porDia.reduce((t, d) => t + d.areaHa, 0));
    expect(Math.abs(soma - r.indicadores.areaHa.valor)).toBeLessThanOrEqual(1);
  });

  it('mês fechado traz o mês inteiro, e data no futuro vale hoje', async () => {
    const r = await service.montar('org-demo', 'mes', '2026-10-15', AGORA);
    expect(r).toMatchObject({ inicio: '2026-10-01', fim: '2026-10-31' });
    expect(r.porDia).toHaveLength(31);
    expect(r.resumo).toContain('Em outubro de 2026 foram');
    const futuro = await service.montar('org-demo', 'dia', '2027-01-01', AGORA);
    expect(futuro.fim).toBe('2026-11-10');
  });
});

describe('período livre', () => {
  let service: RelatoriosService;
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      providers: [RelatoriosService, PlanosRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, { provide: BANCO, useValue: await criarBancoDeTeste('org-demo') }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor() }],
    }).compile();
    service = modulo.get(RelatoriosService);
  });

  it('vai do primeiro ao último dia pedidos e compara com a mesma quantidade de dias logo antes', async () => {
    const r = RelatorioSchema.parse(await service.montar('org-demo', 'intervalo', '2026-11-08', AGORA, undefined, '2026-10-20'));
    expect(r).toMatchObject({ periodo: 'intervalo', inicio: '2026-10-20', fim: '2026-11-08' });
    expect(r.porDia).toHaveLength(20);
    // A soma dos dias é o total do período: nada é contado de fora dele.
    expect(r.porDia.reduce((s, d) => s + d.areaHa, 0)).toBeCloseTo(r.indicadores.areaHa.valor, 0);
    // O texto fala do período pedido, e o do grupo leva o título certo.
    expect(r.resumo).toContain('20 de outubro');
    expect(textoDoRelatorioParaWhatsapp(r)).toContain('Relatório do período');
    // Os mesmos 20 dias pedidos como 20 relatórios de um dia dão a mesma área.
    const semana = await service.montar('org-demo', 'semana', '2026-11-08', AGORA);
    const ultimos7 = await service.montar('org-demo', 'intervalo', '2026-11-08', AGORA, undefined, '2026-11-02');
    expect(ultimos7.indicadores.areaHa).toEqual(semana.indicadores.areaHa);
  });

  it('último dia no futuro vale hoje; sem primeiro dia, invertido ou longo demais é recusado com código estável', async () => {
    const r = await service.montar('org-demo', 'intervalo', '2027-01-01', AGORA, undefined, '2026-11-01');
    expect(r).toMatchObject({ inicio: '2026-11-01', fim: '2026-11-10' });
    expect(() => service.montar('org-demo', 'intervalo', '2026-11-08', AGORA)).toThrow(expect.objectContaining({ response: expect.objectContaining({ codigo: 'PERIODO_SEM_INICIO' }) }));
    expect(() => service.montar('org-demo', 'intervalo', '2026-11-01', AGORA, undefined, '2026-11-05')).toThrow(expect.objectContaining({ response: expect.objectContaining({ codigo: 'PERIODO_INVERTIDO' }) }));
    expect(() => service.montar('org-demo', 'intervalo', '2026-11-08', AGORA, undefined, '2025-11-08')).toThrow(expect.objectContaining({ response: expect.objectContaining({ codigo: 'PERIODO_LONGO_DEMAIS' }) }));
  });
});

describe('talhões trabalhados', () => {
  it('lista o talhão em que a máquina esteve, com as horas, a cobertura e o desenho; sem cobertura fica nulo (não zero)', async () => {
    const provedor = new FakeProvedor();
    const [comCobertura, semCobertura] = await provedor.listarTalhoes();
    const maquina = (await provedor.listarMaquinas())[0]!;
    // Grade de 8 x 8 células no talhão: a metade de baixo coberta.
    const mapa = Buffer.from([255, 255, 255, 255, 0, 0, 0, 0]).toString('base64');
    Object.assign(provedor, {
      tempoPorTalhaoNoDia: async (_org: string, maquinaId: string) =>
        maquinaId === maquina.id
          ? [
              { talhaoId: comCobertura!.id, nome: comCobertura!.nome, andandoH: 2.5, paradoH: 0.5 },
              { talhaoId: semCobertura!.id, nome: semCobertura!.nome, andandoH: 1, paradoH: 0 },
              { talhaoId: null, nome: 'Fora dos talhões', andandoH: 3, paradoH: 0 },
            ]
          : [],
      coberturaNoPeriodo: async () => [{ talhaoId: comCobertura!.id, nome: comCobertura!.nome, celM: 3, colunas: 8, linhas: 8, lng0: comCobertura!.contorno[0]![0], lat0: comCobertura!.contorno[0]![1], celulas: 64, cobertas: 32, repassadas: 0, larguraM: 12, mapa, maquinaId: maquina.id, dia: '2026-11-10' }],
    });
    const modulo = await Test.createTestingModule({
      providers: [RelatoriosService, PlanosRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, { provide: BANCO, useValue: await criarBancoDeTeste('org-demo') }, { provide: PROVEDOR_MAQUINAS, useValue: provedor }],
    }).compile();
    const r = RelatorioSchema.parse(await modulo.get(RelatoriosService).montar('org-demo', 'dia', undefined, AGORA));

    expect(r.talhoesTrabalhados.map((t) => t.nome)).toEqual([comCobertura!.nome, semCobertura!.nome]);
    const [primeiro, segundo] = r.talhoesTrabalhados;
    expect(primeiro).toMatchObject({ horas: 2.5, paradoMin: 30, maquinas: [maquina.nome], cobertaPct: 50 });
    expect(primeiro!.cobertaHa).toBeCloseTo(comCobertura!.areaHa / 2, 0);
    expect(primeiro!.contorno.length).toBeGreaterThanOrEqual(3);
    expect(primeiro!.miniatura).toMatchObject({ colunas: 8, linhas: 8, mapa });
    expect(segundo).toMatchObject({ horas: 1, cobertaHa: null, cobertaPct: null, miniatura: null });
  });
});

describe('escreverResumo', () => {
  const base = { periodo: 'dia' as const, maiorParada: null, porMaquina: [], semSinal: [] };
  const indicadores = (valor: number, anterior: number) => ({ areaHa: { valor, anterior }, areaForaDosTalhoesHa: 0, horas: { valor: 0, anterior: 0 }, consumoLPorHa: { valor: null, anterior: null }, consumoLPorHora: { valor: null, anterior: null }, paradoMin: { valor: 0, anterior: 0 }, litros: { valor: null, anterior: null } });

  it('compara para cima, para baixo e sem base de comparação', () => {
    expect(escreverResumo({ ...base, indicadores: indicadores(109, 100) })).toBe('Hoje foram 109 ha, 9% a mais que ontem.');
    expect(escreverResumo({ ...base, indicadores: indicadores(90, 100) })).toBe('Hoje foram 90 ha, 10% a menos que ontem.');
    expect(escreverResumo({ ...base, indicadores: indicadores(50, 0) })).toBe('Hoje foram 50 ha.');
    // Área pequena aparece com uma casa; e o texto separa o que foi dentro do que foi fora dos talhões.
    expect(escreverResumo({ ...base, indicadores: indicadores(0.3, 0) })).toBe('Hoje foram 0,3 ha.');
    expect(escreverResumo({ ...base, indicadores: { ...indicadores(120, 0), areaForaDosTalhoesHa: 95.5 } })).toBe('Hoje foram 120 ha. Desse total, 25 ha foram dentro dos talhões e 96 ha fora.');
    expect(escreverResumo({ ...base, indicadores: { ...indicadores(40, 0), areaForaDosTalhoesHa: 40 } })).toBe('Hoje foram 40 ha. Toda essa área foi fora dos talhões que têm contorno no mapa.');
    expect(escreverResumo({ ...base, indicadores: indicadores(50, 0), semSinal: ['A', 'B', 'C', 'D'] })).toContain('4 máquinas que deram sinal nos últimos dias estão sem sinal agora');
    expect(escreverResumo({ ...base, indicadores: indicadores(0, 80) })).toBe('Hoje ainda não há área trabalhada registrada.');
  });

  it('só menciona parada que importa', () => {
    const parada = (minutos: number) => ({ maquinaId: 'm', maquinaNome: 'Trator A', minutos, talhaoNome: 'Talhão 3' });
    expect(escreverResumo({ ...base, indicadores: indicadores(10, 10), maiorParada: parada(20) })).not.toContain('parado');
    expect(escreverResumo({ ...base, indicadores: indicadores(10, 10), maiorParada: parada(95) })).toContain('O Trator A ficou 1h35 parado no Talhão 3.');
  });
});

describe('relatório só de algumas máquinas', () => {
  let service: RelatoriosService;
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      providers: [RelatoriosService, PlanosRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor(() => AGORA) }],
    }).compile();
    service = modulo.get(RelatoriosService);
  });

  it('com máquinas escolhidas, só elas entram nos totais, na lista e na comparação', async () => {
    const todas = await service.montar('org-demo', 'semana', '2026-11-08', AGORA);
    expect(todas.soMaquinas).toBeNull();
    const [primeira, segunda] = todas.porMaquina;
    const so = await service.montar('org-demo', 'semana', '2026-11-08', AGORA, [primeira!.maquinaId]);
    expect(so.soMaquinas).toEqual([{ maquinaId: primeira!.maquinaId, nome: primeira!.nome }]);
    expect(so.porMaquina.map((m) => m.maquinaId)).toEqual([primeira!.maquinaId]);
    expect(so.indicadores.areaHa.valor).toBe(primeira!.areaHa);
    expect(so.indicadores.horas.valor).toBe(primeira!.horas);
    expect(so.porDia.reduce((t, d) => t + d.horas, 0)).toBeCloseTo(primeira!.horas, 0);
    const duas = await service.montar('org-demo', 'semana', '2026-11-08', AGORA, [primeira!.maquinaId, segunda!.maquinaId]);
    expect(duas.indicadores.horas.valor).toBeCloseTo(primeira!.horas + segunda!.horas, 1);
    expect(duas.indicadores.horas.valor).toBeLessThan(todas.indicadores.horas.valor);
  });

  it('máquina que não é da fazenda dá erro com código estável', async () => {
    await expect(service.montar('org-demo', 'dia', '2026-11-07', AGORA, ['nao-existe'])).rejects.toMatchObject({ response: { codigo: 'MAQUINA_NAO_ENCONTRADA' } });
  });
});

describe('marcha lenta, rendimento e custo do diesel', () => {
  let service: RelatoriosService;
  let consumo: ConsumoDeereRepository;
  let ajustes: AjustesRepository;
  // Um dia de leitura do motor: 100 L no total, dos quais `ocioso` com a máquina ligada e parada.
  const leitura = (dia: string, ocioso: number, horasOcioso: number) => ({ dia, litros: 100, litrosTrabalhando: 90 - ocioso, litrosOcioso: ocioso, litrosTransporte: 10, horasMotor: 8, horasTrabalhando: 7 - horasOcioso, horasOcioso, horasTransporte: 1 });

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      providers: [RelatoriosService, PlanosRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, ConsumoDeereRepository, AjustesRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor(() => AGORA) }],
    }).compile();
    service = modulo.get(RelatoriosService);
    consumo = modulo.get(ConsumoDeereRepository);
    ajustes = modulo.get(AjustesRepository);
    await consumo.guardar('org-demo', 'm-7r330', [leitura('2026-11-08', 10, 0.5), leitura('2026-11-09', 30, 2), leitura('2026-10-30', 50, 3)]);
    await consumo.guardar('org-demo', 'm-6m195', [leitura('2026-11-09', 20, 1.5)]);
  });

  it('sem leitura por estado e sem preço, tudo isso fica nulo (não zero)', async () => {
    const r = RelatorioSchema.parse(await service.montar('org-demo', 'dia', '2026-11-05', AGORA));
    expect(r.indicadores.marchaLenta).toEqual({ litrosOciosos: null, horasOciosas: null, parteDoConsumoPct: null, litrosOciososAnterior: null });
    expect(r.indicadores.custo).toEqual({ diesel: null, porHectare: null, marchaLenta: null });
    expect(r.precoDoDiesel).toBeNull();
    expect(r.porMaquina.every((m) => m.litrosOciosos === null && m.custoPorHectare === null)).toBe(true);
    expect(r.resumo).not.toContain('ligada e parada');
  });

  it('soma o diesel em marcha lenta do período, por máquina e no total, com a fatia do consumo', async () => {
    const r = RelatorioSchema.parse(await service.montar('org-demo', 'semana', '2026-11-09', AGORA));
    // 10 + 30 do 7R e 20 do 6M; 300 L nos mesmos três dias de máquina.
    expect(r.indicadores.marchaLenta).toEqual({ litrosOciosos: 60, horasOciosas: 4, parteDoConsumoPct: 20, litrosOciososAnterior: 50 });
    const por = Object.fromEntries(r.porMaquina.map((m) => [m.maquinaId, m]));
    expect(por['m-7r330']).toMatchObject({ litrosOciosos: 40, horasOciosas: 2.5, parteOciosaPct: 20 });
    expect(por['m-6m195']).toMatchObject({ litrosOciosos: 20, horasOciosas: 1.5, parteOciosaPct: 20 });
    expect(por['m-8r410']).toMatchObject({ litrosOciosos: null, horasOciosas: null, parteOciosaPct: null });
    // A frase vai para os destaques (no topo do relatório) e, por isso, sai do resumo: não se repete.
    expect(r.destaques).toEqual([{ tipo: 'marcha-lenta', tom: 'atencao', texto: 'Marcha lenta: 60 L de diesel com a máquina ligada e parada (20% do diesel que o motor detalhou). Quem mais ficou assim: Trator 7R 330 (40 L).' }]);
    expect(r.resumo).not.toContain('ligada e parada');
    expect(escreverResumo({ ...r, semSinal: [] })).toContain('60 L de diesel foram gastos com máquina ligada e parada, 20% do diesel que o motor detalhou por estado. Quem mais gastou assim foi o Trator 7R 330, com 40 L.');
    expect(textoDoRelatorioParaWhatsapp(r)).toContain('👀 *Para olhar*\n• Marcha lenta: 60 L');
    expect(textoDoRelatorioParaWhatsapp(r)).toContain('💤 Diesel em marcha lenta: 60 L (20% do diesel detalhado pelo motor)');
  });

  it('o filtro de máquinas vale para a marcha lenta, e outra fazenda não entra', async () => {
    const so = await service.montar('org-demo', 'semana', '2026-11-09', AGORA, ['m-6m195']);
    expect(so.indicadores.marchaLenta).toMatchObject({ litrosOciosos: 20, horasOciosas: 1.5, parteDoConsumoPct: 20, litrosOciososAnterior: null });
    expect((await consumo.marchaLenta('org-outra', '2026-11-01', '2026-11-30')).size).toBe(0);
  });

  it('rendimento é a área pelas horas de máquina, no total e por máquina', async () => {
    const r = await service.montar('org-demo', 'dia', undefined, AGORA);
    const { areaHa, horas, rendimento } = r.indicadores;
    expect(rendimento.valor).toBe(Math.round((areaHa.valor / horas.valor) * 10) / 10);
    for (const m of r.porMaquina) expect(m.rendimento).toBe(m.areaHa > 0 && m.horas > 0 ? Math.round((m.areaHa / m.horas) * 10) / 10 : null);
  });

  it('com o preço do diesel informado, a marcha lenta vira reais; mudar o preço muda o custo', async () => {
    await ajustes.gravar('org-demo', { precoDoDiesel: 6.2 });
    const r = RelatorioSchema.parse(await service.montar('org-demo', 'semana', '2026-11-09', AGORA, ['m-7r330', 'm-6m195']));
    expect(r.precoDoDiesel).toBe(6.2);
    expect(r.indicadores.custo.marchaLenta).toBe(372); // 60 L x R$ 6,20
    expect(r.destaques[0]!.texto).toMatch(/\(20% do diesel que o motor detalhou\), R\$\s372\./);
    expect(escreverResumo({ ...r, semSinal: [] })).toContain('60 L de diesel (R$ 372) foram gastos com máquina ligada e parada');
    expect(textoDoRelatorioParaWhatsapp(r)).toContain('(20% do diesel detalhado pelo motor) · R$ 372');
    // O custo total é litros x preço, e o custo por hectare é o L/ha x preço: nenhuma conta além dessa.
    const { litros, consumoLPorHa, custo } = r.indicadores;
    expect(custo.diesel).toBe(Math.round(litros.valor! * 6.2 * 100) / 100);
    expect(custo.porHectare).toBe(Math.round(consumoLPorHa.valor! * 6.2 * 100) / 100);
    const sete = r.porMaquina.find((m) => m.maquinaId === 'm-7r330')!;
    expect(sete.custoPorHectare).toBe(Math.round(sete.consumoLPorHa! * 6.2 * 100) / 100);
    expect(textoDoRelatorioParaWhatsapp(r)).toMatch(/💰 Custo do diesel: R\$\s[\d.]+ \(R\$\s[\d.,]+\/ha\)/);
    // Mudar o preço refaz o relatório na hora: o pedido seguinte, igual, já vem com o preço novo (não o de 10 s atrás).
    await ajustes.gravar('org-demo', { precoDoDiesel: 7 });
    const depois = await service.montar('org-demo', 'semana', '2026-11-09', AGORA, ['m-7r330', 'm-6m195']);
    expect(depois.precoDoDiesel).toBe(7);
    expect(depois.indicadores.custo.marchaLenta).toBe(420);
    expect(await ajustes.ler('org-outra')).toEqual({ precoDoDiesel: null, resumoSemanal: true, avisoDeInsumoNoGrupo: true });
  });
});

describe('o relatório por operador, pela escala', () => {
  let service: RelatoriosService;
  let escala: EscalaRepository;
  let consumo: ConsumoDeereRepository;
  const escalar = (dia: string, maquinaId: string, operador: string, turno: 'dia-todo' | 'manha' | 'tarde' | 'noite' = 'dia-todo') => escala.definir('org-demo', dia, maquinaId, { operador, tarefa: null, talhaoId: null, turno });

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      providers: [RelatoriosService, PlanosRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, ConsumoDeereRepository, AjustesRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor(() => AGORA) }],
    }).compile();
    service = modulo.get(RelatoriosService);
    escala = modulo.get(EscalaRepository);
    consumo = modulo.get(ConsumoDeereRepository);
  });

  it('sem escala no período não há comparação de operadores', async () => {
    const r = RelatorioSchema.parse(await service.montar('org-demo', 'dia', '2026-11-03', AGORA));
    expect(r.porOperador).toEqual([]);
    expect(r.foraDosOperadores).toEqual({ diasSemEscala: 0, diasDivididos: 0 });
  });

  it('cada dia de máquina vai para quem estava escalado nela; dia com dois operadores e dia sem escala ficam de fora', async () => {
    // João: 7R nos dias 8 e 9 (no 9, manhã e tarde com ele mesmo) e o 6M no dia 9. Pedro: 8R 410 no dia 9.
    await escalar('2026-11-08', 'm-7r330', 'João');
    await escalar('2026-11-09', 'm-7r330', 'João', 'manha');
    await escalar('2026-11-09', 'm-7r330', 'joão', 'tarde');
    await escalar('2026-11-09', 'm-6m195', 'João');
    await escalar('2026-11-09', 'm-8r410', 'Pedro');
    // 8R 370 no dia 9: manhã com um, tarde com outro. O dia é da máquina inteira: não entra em nenhum dos dois.
    await escalar('2026-11-09', 'm-8r370', 'Pedro', 'manha');
    await escalar('2026-11-09', 'm-8r370', 'Marcos', 'tarde');
    await consumo.guardar('org-demo', 'm-7r330', [{ dia: '2026-11-09', litros: 100, litrosTrabalhando: 60, litrosOcioso: 30, litrosTransporte: 10, horasMotor: 8, horasTrabalhando: 5, horasOcioso: 2, horasTransporte: 1 }]);

    const r = RelatorioSchema.parse(await service.montar('org-demo', 'semana', '2026-11-09', AGORA));
    const dia8 = await service.montar('org-demo', 'dia', '2026-11-08', AGORA);
    const dia9 = await service.montar('org-demo', 'dia', '2026-11-09', AGORA);
    const de = (rel: typeof dia9, id: string) => rel.porMaquina.find((m) => m.maquinaId === id)!;
    const soma = (campo: 'areaHa' | 'horas' | 'paradoMin', ...partes: { areaHa: number; horas: number; paradoMin: number }[]) => Math.round(partes.reduce((s, p) => s + p[campo], 0) * 10) / 10;

    expect(r.porOperador.map((o) => o.operador).sort()).toEqual(['João', 'Pedro']);
    const joao = r.porOperador.find((o) => o.operador === 'João')!;
    const doJoao = [de(dia8, 'm-7r330'), de(dia9, 'm-7r330'), de(dia9, 'm-6m195')];
    expect(joao).toMatchObject({ dias: 3, maquinas: ['Trator 6M 195', 'Trator 7R 330'] });
    // Os números do operador são a soma dos dias de máquina dele (o arredondamento de cada dia pode mexer na última casa).
    expect(joao.areaHa).toBeCloseTo(soma('areaHa', ...doJoao), 0);
    expect(joao.horas).toBeCloseTo(soma('horas', ...doJoao), 0);
    expect(joao.paradoMin).toBeCloseTo(soma('paradoMin', ...doJoao), -1);
    expect(joao.rendimento).toBe(Math.round((joao.areaHa / joao.horas) * 10) / 10);
    // Marcha lenta só do dia de máquina que tem essa leitura.
    expect(joao).toMatchObject({ litrosOciosos: 30, parteOciosaPct: 30 });

    const pedro = r.porOperador.find((o) => o.operador === 'Pedro')!;
    expect(pedro).toMatchObject({ dias: 1, maquinas: ['Trator 8R 410'], litrosOciosos: null, parteOciosaPct: null });
    expect(pedro.areaHa).toBe(de(dia9, 'm-8r410').areaHa);
    expect(r.porOperador.some((o) => o.operador === 'Marcos')).toBe(false);
    expect(r.foraDosOperadores.diasDivididos).toBe(1);
    expect(r.foraDosOperadores.diasSemEscala).toBeGreaterThan(0);
  });

  it('o filtro de máquinas e a fazenda valem aqui também', async () => {
    const so = await service.montar('org-demo', 'semana', '2026-11-09', AGORA, ['m-8r410']);
    expect(so.porOperador.map((o) => o.operador)).toEqual(['Pedro']);
    expect(await escala.noPeriodo('org-outra', '2026-11-01', '2026-11-30')).toEqual([]);
  });
});

describe('o relatório por turno', () => {
  it('soma os dias de máquina que têm o caminho separado por turno; dia sem essa separação não entra', async () => {
    const provedor = new FakeProvedor(() => AGORA);
    const turno = (t: 'manha' | 'tarde' | 'noite', trabalhandoH: number, ociosoH: number, areaHa: number) => ({ turno: t, trabalhandoH, ociosoH, transporteH: 0, areaHa });
    (provedor as unknown as ProvedorMaquinas).usoPorTurnoNoDia = async (_org, maquinaId, dia) => {
      if (dia !== '2026-11-09') return null; // os outros dias foram fechados antes de os turnos existirem
      if (maquinaId === 'm-7r330') return [turno('manha', 4, 1, 30), turno('tarde', 2, 2, 10)];
      if (maquinaId === 'm-8r410') return [turno('manha', 3, 0, 20), turno('noite', 0, 0, 0)];
      return [];
    };
    const modulo = await Test.createTestingModule({
      providers: [RelatoriosService, PlanosRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: provedor }],
    }).compile();
    const service = modulo.get(RelatoriosService);

    const r = RelatorioSchema.parse(await service.montar('org-demo', 'semana', '2026-11-09', AGORA));
    expect(r.porTurno).toEqual([
      { turno: 'manha', diasDeMaquina: 2, trabalhandoH: 7, ociosoH: 1, transporteH: 0, areaHa: 50, rendimento: 7.1, parteOciosaPct: 13 },
      { turno: 'tarde', diasDeMaquina: 1, trabalhandoH: 2, ociosoH: 2, transporteH: 0, areaHa: 10, rendimento: 5, parteOciosaPct: 50 },
    ]);
    // Só uma máquina: só os turnos dela.
    const so = await service.montar('org-demo', 'semana', '2026-11-09', AGORA, ['m-8r410']);
    expect(so.porTurno).toEqual([{ turno: 'manha', diasDeMaquina: 1, trabalhandoH: 3, ociosoH: 0, transporteH: 0, areaHa: 20, rendimento: 6.7, parteOciosaPct: 0 }]);
    // Período sem nenhum dia com turnos guardados: lista vazia, não zeros.
    expect((await service.montar('org-demo', 'dia', '2026-11-05', AGORA)).porTurno).toEqual([]);
  });
});

describe('a cobertura dos talhões no relatório', () => {
  it('une o chão coberto no período, por talhão, só das máquinas do relatório', async () => {
    const provedor = new FakeProvedor(() => AGORA);
    const talhao = (await provedor.listarTalhoes())[0]!;
    // Grade de 4 x 2 células, todas do talhão. Um bit por célula.
    const grade = { talhaoId: talhao.id, nome: talhao.nome, celM: 3, colunas: 4, linhas: 2, lng0: -52, lat0: -31, celulas: 8, larguraM: 12 };
    const mapa = (bits: number) => Buffer.from([bits]).toString('base64');
    (provedor as unknown as ProvedorMaquinas).coberturaNoPeriodo = async (_org, de, ate) =>
      [
        { ...grade, maquinaId: 'm-7r330', dia: '2026-11-08', cobertas: 2, repassadas: 1, mapa: mapa(0b00000011) },
        { ...grade, maquinaId: 'm-7r330', dia: '2026-11-09', cobertas: 2, repassadas: 0, mapa: mapa(0b00000110) }, // uma célula já coberta na véspera
        { ...grade, maquinaId: 'm-8r410', dia: '2026-11-09', cobertas: 1, repassadas: 0, mapa: mapa(0b10000000) },
        { ...grade, talhaoId: 'apagado', nome: 'Apagado', maquinaId: 'm-7r330', dia: '2026-11-09', cobertas: 1, repassadas: 0, mapa: mapa(1) },
      ].filter((c) => c.dia >= de && c.dia <= ate);
    const modulo = await Test.createTestingModule({
      providers: [RelatoriosService, PlanosRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: provedor }],
    }).compile();
    const service = modulo.get(RelatoriosService);
    const um = (v: number) => Math.round(v * 10) / 10;

    const r = RelatorioSchema.parse(await service.montar('org-demo', 'semana', '2026-11-09', AGORA));
    // 4 das 8 células cobertas (3 de uma máquina em dois dias + 1 da outra); 1 repassada. Talhão que não existe mais fica de fora.
    expect(r.coberturaDosTalhoes).toEqual([
      { talhaoId: talhao.id, nome: talhao.nome, areaHa: um(talhao.areaHa), cobertaHa: um(talhao.areaHa * 0.5), cobertaPct: 50, semPassadaHa: um(talhao.areaHa * 0.5), repassadaHa: um(talhao.areaHa / 8), repassadaPct: 25, diasDeMaquina: 3 },
    ]);

    // Planejado contra realizado. Plano de plantio no talhão com a 7R desde o dia 8; plano mais novo (dia 9) com a 8R.
    const planos = modulo.get(PlanosRepository);
    const base = { cultura: null, culturaDeere: null, profundidadeCm: null, variedade: null, sementesPorHa: null, espacamentoCm: null, produto: null, doseProduto: null, recado: null };
    const velho = await planos.salvar('org-demo', { ...base, talhaoIds: [talhao.id], operacao: 'adubacao', dataInicio: '2026-11-08', maquinaIds: ['m-7r330'] });
    const novo = await planos.salvar('org-demo', { ...base, talhaoIds: [talhao.id], operacao: 'pulverizacao', dataInicio: '2026-11-09', maquinaIds: ['m-8r410'] });
    await planos.salvar('org-demo', { ...base, talhaoIds: [talhao.id], operacao: 'colheita', dataInicio: '2026-11-20', maquinaIds: ['m-7r330'] }); // ainda não começou: fora
    await planos.salvar('org-outra', { ...base, talhaoIds: [talhao.id], operacao: 'colheita', dataInicio: '2026-11-08', maquinaIds: ['m-7r330'] }).catch(() => undefined); // outra fazenda
    // Relatório só do dia 9: o plano do dia 8 conta desde o começo DELE (3 células em dois dias), não só o dia do relatório.
    const comPlanos = RelatorioSchema.parse(await service.montar('org-demo', 'dia', '2026-11-09', new Date('2026-11-09T15:00:00.000Z')));
    const feito = (id: string) => comPlanos.andamentoDosPlanos.find((p) => p.planoId === id)!;
    expect(comPlanos.andamentoDosPlanos.map((p) => p.planoId)).toEqual([novo.id, velho.id]);
    expect(feito(velho.id)).toMatchObject({ operacao: 'adubacao', talhoes: [talhao.nome], planejadaHa: um(talhao.areaHa), feitaHa: um((talhao.areaHa * 3) / 8), feitoPct: 38, faltamHa: um((talhao.areaHa * 5) / 8), diasTrabalhados: 2, primeiroDia: '2026-11-08', ultimoDia: '2026-11-09', ritmoDiarioHa: um((talhao.areaHa * 3) / 16) });
    // Faltam 5/8 a 3/16 por dia = 3,33 -> 4 dias depois de hoje (9/11).
    expect(feito(velho.id).previsaoDeTermino).toBe('2026-11-13');
    expect(feito(novo.id)).toMatchObject({ feitoPct: 13, diasTrabalhados: 1, primeiroDia: '2026-11-09' });
    // Período que já passou não tem previsão; relatório só de uma máquina só traz os planos dela.
    const passado = await service.montar('org-demo', 'dia', '2026-11-09', AGORA, ['m-7r330']);
    expect(passado.andamentoDosPlanos).toMatchObject([{ planoId: velho.id, feitoPct: 38, previsaoDeTermino: null }]);
    // Antes de qualquer passada do plano: feito nulo, não zero.
    const [semPassada] = (await service.montar('org-demo', 'dia', '2026-11-08', AGORA, ['m-8r410'])).andamentoDosPlanos;
    expect(semPassada).toBeUndefined(); // no dia 8 o plano da 8R ainda não tinha começado

    // Preparo do solo (operação nova): vem em campos à parte, para app antigo (lista fechada de operações) não quebrar.
    const preparo = await planos.salvar('org-demo', { ...base, talhaoIds: [talhao.id], operacao: 'preparo', profundidadeCm: 20, dataInicio: '2026-11-09', maquinaIds: ['m-8r410'] });
    // Só a 8R: pedido diferente dos anteriores (o serviço junta pedidos iguais por 10 s).
    const comPreparo = RelatorioSchema.parse(await service.montar('org-demo', 'dia', '2026-11-09', new Date('2026-11-09T15:00:00.000Z'), ['m-8r410']));
    expect(comPreparo.andamentoDoPreparo).toMatchObject([{ planoId: preparo.id, operacao: 'preparo', feitoPct: 13 }]);
    expect(comPreparo.andamentoDosPlanos.every((p) => (p.operacao as string) !== 'preparo')).toBe(true);
    expect(comPreparo.porOperacao.filter((o) => o.tipo === 'preparo')).toMatchObject([{ operacao: null, tipo: 'preparo' }]);
    expect(comPreparo.porOperacao.filter((o) => o.operacao !== null).every((o) => o.tipo === o.operacao)).toBe(true);
    expect(comPreparo.resumo).toContain('preparo do solo');
    await planos.apagar('org-demo', preparo.id);

    const so = await service.montar('org-demo', 'semana', '2026-11-09', AGORA, ['m-8r410']);
    expect(so.coberturaDosTalhoes).toMatchObject([{ cobertaPct: 13, repassadaHa: 0, diasDeMaquina: 1 }]);
    // Só o dia 9: a véspera não entra.
    expect((await service.montar('org-demo', 'dia', '2026-11-09', AGORA)).coberturaDosTalhoes).toMatchObject([{ cobertaPct: 38, repassadaPct: 0, diasDeMaquina: 2 }]);
    expect((await service.montar('org-demo', 'dia', '2026-11-05', AGORA)).coberturaDosTalhoes).toEqual([]);
  });

  it('guarda a cobertura fora do fechamento, troca a do dia inteira e não mistura fazendas', async () => {
    const banco = await criarBancoDeTeste();
    await banco.insert(organizacoes).values([{ id: 'org-a', nome: 'A' }, { id: 'org-b', nome: 'B' }]).onConflictDoNothing();
    const repo = new UsoDiarioRepository(banco);
    const uso = { trabalhandoH: 2, ociosoH: 0, transporteH: 0, areaHa: 3, areaForaHa: 0, paradas: 0, porTalhao: [], pontos: 10, combustivelL: null, porTurno: [] };
    const c = (talhaoId: string) => ({ talhaoId, nome: talhaoId, celM: 3, colunas: 4, linhas: 2, lng0: -52, lat0: -31, celulas: 8, cobertas: 2, repassadas: 0, larguraM: 12, mapa: 'Aw==' });
    await repo.guardar('org-a', 'm1', '2026-11-08', { ...uso, cobertura: [c('t1'), c('t2')] });
    await repo.guardar('org-a', 'm1', '2026-11-09', { ...uso, cobertura: [c('t1')] });
    await repo.guardar('org-b', 'm1', '2026-11-09', { ...uso, cobertura: [c('t9')] });
    expect((await repo.coberturas('org-a', '2026-11-01', '2026-11-30')).map((x) => `${x.dia} ${x.maquinaId} ${x.talhaoId}`)).toEqual(['2026-11-08 m1 t1', '2026-11-08 m1 t2', '2026-11-09 m1 t1']);
    expect(await repo.coberturas('org-a', '2026-11-09', '2026-11-09')).toMatchObject([{ talhaoId: 't1', mapa: 'Aw==', celulas: 8 }]);
    // Fechar o mesmo dia de novo troca a cobertura inteira; o mapa fica na tabela própria.
    await repo.guardar('org-a', 'm1', '2026-11-08', { ...uso, cobertura: [c('t3')] });
    expect((await repo.coberturas('org-a', '2026-11-08', '2026-11-08')).map((x) => x.talhaoId)).toEqual(['t3']);
    // Com turnos guardados não há o que completar (a linha do caminho só é cobrada dos últimos 45 dias: ver caminho.spec).
    expect((await repo.incompletos('org-a', Date.parse('2027-06-01T12:00:00Z'))).size).toBe(0);
    await repo.limpar('org-a', Date.parse('2026-11-20T12:00:00Z'));
    expect(await repo.coberturas('org-a', '2026-11-01', '2026-11-30')).toEqual([]);
    expect(await repo.coberturas('org-b', '2026-11-01', '2026-11-30')).toHaveLength(1);
  });
});

describe('os destaques do relatório', () => {
  const vazio = {
    indicadores: { marchaLenta: { litrosOciosos: null, horasOciosas: null, parteDoConsumoPct: null, litrosOciososAnterior: null }, custo: { diesel: null, porHectare: null, marchaLenta: null }, rendimento: { valor: 6, anterior: 6.2 }, consumoLPorHa: { valor: 7, anterior: 7.1 } },
    porMaquina: [],
    porTurno: [],
    coberturaDosTalhoes: [],
    andamentoDosPlanos: [],
  } as unknown as Parameters<typeof escolherDestaques>[0];

  it('nada acima dos cortes: nenhum destaque', () => {
    expect(escolherDestaques(vazio)).toEqual([]);
  });

  it('escolhe no máximo três, na ordem de importância, só com números do relatório', () => {
    const turno = (t: 'manha' | 'tarde', parteOciosaPct: number) => ({ turno: t, diasDeMaquina: 4, trabalhandoH: 20, ociosoH: 5, transporteH: 0, areaHa: 100, rendimento: 5, parteOciosaPct });
    const cheio = {
      ...vazio,
      indicadores: { ...vazio.indicadores, marchaLenta: { litrosOciosos: 120, horasOciosas: 9, parteDoConsumoPct: 18, litrosOciososAnterior: null }, custo: { diesel: null, porHectare: null, marchaLenta: 744 }, rendimento: { valor: 5, anterior: 6.5 } },
      porMaquina: [{ nome: '7R 330', litrosOciosos: 80 }, { nome: '8R 410', litrosOciosos: 40 }],
      porTurno: [turno('manha', 10), turno('tarde', 30)],
      coberturaDosTalhoes: [{ nome: 'Sede', repassadaHa: 6.4, repassadaPct: 12 }, { nome: 'Várzea', repassadaHa: 0.4, repassadaPct: 30 }],
      andamentoDosPlanos: [{ operacao: 'plantio', talhoes: ['Sede'], feitoPct: 62, faltamHa: 45.6, previsaoDeTermino: '2026-11-13' }],
    } as unknown as Parameters<typeof escolherDestaques>[0];
    const d = escolherDestaques(cheio);
    expect(d.map((x) => x.tipo)).toEqual(['marcha-lenta', 'repasse', 'turno']);
    expect(d[0]!.texto).toBe('Marcha lenta: 120 L de diesel com a máquina ligada e parada (18% do diesel que o motor detalhou), R$\u00a0744. Quem mais ficou assim: 7R 330 (80 L).');
    expect(d[1]!.texto).toBe('Repasse: no talhão Sede, 6,4 ha foram cobertos de novo pela mesma máquina no mesmo dia (12% do coberto).');
    expect(d[2]!.texto).toBe('Turnos: à tarde as máquinas ficaram 30% do tempo ligadas e paradas; de manhã, 10%.');
    // Sem os de desperdício, entram a mudança contra o período anterior e o plano.
    const outros = escolherDestaques({ ...cheio, indicadores: { ...cheio.indicadores, marchaLenta: vazio.indicadores.marchaLenta }, coberturaDosTalhoes: [], porTurno: [turno('manha', 10), turno('tarde', 20)] });
    expect(outros).toEqual([
      { tipo: 'rendimento', tom: 'atencao', texto: 'Rendimento: 5 ha por hora de máquina, 23% a menos que no período anterior (6,5).' },
      { tipo: 'plano', tom: 'info', texto: 'Plantio em Sede: 62% feito, faltam 45,6 ha. Nesse ritmo, trabalhando todo dia, termina em 13 de novembro.' },
    ]);
  });
});

