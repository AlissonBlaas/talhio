import { DeereProvedor, manejoDaOperacao, paraBase, produtividadeKgHa, tipoDoManejo } from '@talhio/deere';
import { criarBancoDeTeste } from '../../banco/banco-de-teste.js';
import { organizacoes } from '../../banco/schema.js';
import { ManejosDaDeereRepository } from './manejos-da-deere.repository.js';
import { inicioDaSafra } from './manejos-da-deere.service.js';

/*
 * As respostas abaixo seguem os exemplos da documentação da John Deere (Field Operations API, 18/12/2026). Nenhuma foi
 * conferida com uma conta real: trocar por respostas de verdade quando uma fazenda documentar no Operations Center.
 */

const BASE = 'https://sandboxapi.deere.com/platform';

const plantio = {
  id: 'OP-PLANTIO',
  fieldOperationType: 'SEEDING',
  cropSeason: '2026',
  cropName: 'SOYBEANS',
  startDate: '2026-11-10T11:00:00.000Z',
  endDate: '2026-11-10T21:00:00.000Z',
  modifiedTime: '2026-11-11T08:00:00.000Z',
  varieties: [{ name: 'TMG 7063', productType: 'SEED' }],
  fieldOperationMachines: [{ machineId: 637795, operators: [{ name: 'João' }] }],
};
const medicaoDoPlantio = {
  measurementName: 'SeedingVarietiesResult',
  measurementCategory: 'Result',
  area: { value: 40, unitId: 'ha' },
  varietyTotals: [{ name: 'TMG 7063', area: { value: 40, unitId: 'ha' }, totalMaterial: { value: 12_000_000, unitId: 'seeds' }, averageMaterial: { value: 300_000, unitId: 'seeds1ha-1' } }],
};

const caldaComAgua = {
  id: 'OP-CALDA',
  fieldOperationType: 'APPLICATION',
  startDate: '2026-12-01T12:00:00.000Z',
  endDate: '2026-12-01T18:00:00.000Z',
  modifiedTime: '2026-12-01T19:00:00.000Z',
  products: {
    name: 'Calda fungicida',
    tankMix: true,
    carrier: { name: 'Água', rate: { value: 100, unitId: 'l1ha-1' } },
    components: [
      { name: 'Fox Xpro', rate: { value: 0.5, unitId: 'l1ha-1' }, productType: 'CHEMICAL' },
      { name: 'Áureo', rate: { value: 0.25, unitId: 'l1ha-1' }, productType: 'CHEMICAL' },
    ],
  },
  fieldOperationMachines: [{ machineId: 700 }],
};
const medicaoDaCalda = {
  measurementName: 'ApplicationRateResult',
  applicationProductTotals: [
    {
      name: 'Calda fungicida',
      area: { value: 80, unitId: 'ha' },
      appliedArea: { value: 80, unitId: 'ha' },
      totalMaterial: { value: 8060, unitId: 'l' },
      averageMaterial: { value: 100.75, unitId: 'l1ha-1' },
      productTotals: [
        { name: 'Água', carrier: true, totalMaterial: { value: 8000, unitId: 'l' }, averageMaterial: { value: 100, unitId: 'l1ha-1' } },
        { name: 'Fox Xpro', totalMaterial: { value: 40, unitId: 'l' }, averageMaterial: { value: 0.5, unitId: 'l1ha-1' } },
        { name: 'Áureo', totalMaterial: { value: 20, unitId: 'l' }, averageMaterial: { value: 0.25, unitId: 'l1ha-1' } },
      ],
    },
  ],
};

describe('manejos das operações de campo: tradução', () => {
  it('converte as unidades da John Deere para L, kg e sementes por hectare', () => {
    expect(paraBase(0.5, 'l1ha-1')).toEqual({ valor: 0.5, base: 'L', porHa: true });
    expect(paraBase(1, 'gal1ac-1')!.valor).toBeCloseTo(9.354, 3);
    expect(paraBase(100, 'lb1ac-1')!.valor).toBeCloseTo(112.085, 2);
    expect(paraBase(2, 'Mg')).toEqual({ valor: 2000, base: 'kg', porHa: false });
    expect(paraBase(130, 'ksds1ac-1')!.valor).toBeCloseTo(321_237, 0);
    expect(paraBase(3, 'parsecs1ha-1')).toBeNull();
  });

  it('classifica o tipo: aplicação de fertilizante é adubação, o resto é pulverização', () => {
    expect(tipoDoManejo({ fieldOperationType: 'SEEDING' })).toBe('plantio');
    expect(tipoDoManejo({ fieldOperationType: 'HARVEST' })).toBe('colheita');
    expect(tipoDoManejo({ fieldOperationType: 'TILLAGE' })).toBe('preparo');
    expect(tipoDoManejo({ fieldOperationType: 'CARTING' })).toBeNull();
    expect(tipoDoManejo(caldaComAgua)).toBe('pulverizacao');
    expect(tipoDoManejo({ fieldOperationType: 'APPLICATION', products: { name: 'MAP', productType: 'FERTILIZER', rate: { value: 200, unitId: 'kg1ha-1' } } })).toBe('adubacao');
    // Sem o tipo do produto: dose em massa conta como adubo (suposição).
    expect(tipoDoManejo({ fieldOperationType: 'APPLICATION', products: [{ name: 'Cloreto', rate: { value: 150, unitId: 'kg1ha-1' } }] })).toBe('adubacao');
  });

  it('plantio: variedade com a dose média e o total de sementes medidos pelo monitor', () => {
    expect(manejoDaOperacao(plantio, 'T1', medicaoDoPlantio)).toEqual({
      operacaoId: 'OP-PLANTIO',
      talhaoDeereId: 'T1',
      tipo: 'plantio',
      inicio: plantio.startDate,
      fim: plantio.endDate,
      modificadoEm: plantio.modifiedTime,
      cultura: 'Soja',
      areaHa: 40,
      insumos: [{ nome: 'TMG 7063', grupo: 'semente', dose: 300_000, total: 12_000_000, base: 'sementes' }],
      produtividadeKgHa: null,
      umidadePct: null,
      maquinaIds: ['637795'],
      operadores: ['João'],
      comTotais: true,
    });
  });

  it('calda: um insumo por componente, sem a água', () => {
    const m = manejoDaOperacao(caldaComAgua, 'T1', medicaoDaCalda)!;
    expect(m).toMatchObject({ tipo: 'pulverizacao', areaHa: 80, comTotais: true });
    expect(m.insumos).toEqual([
      { nome: 'Fox Xpro', grupo: 'defensivo', dose: 0.5, total: 40, base: 'L' },
      { nome: 'Áureo', grupo: 'defensivo', dose: 0.25, total: 20, base: 'L' },
    ]);
  });

  it('sem a medição: o produto e a taxa da lista, sem área nem total', () => {
    const m = manejoDaOperacao(caldaComAgua, 'T1', null)!;
    expect(m).toMatchObject({ areaHa: null, comTotais: false });
    expect(m.insumos).toEqual([
      { nome: 'Fox Xpro', grupo: 'defensivo', dose: 0.5, total: null, base: 'L' },
      { nome: 'Áureo', grupo: 'defensivo', dose: 0.25, total: null, base: 'L' },
    ]);
    expect(manejoDaOperacao(plantio, 'T1', null)!.insumos).toEqual([{ nome: 'TMG 7063', grupo: 'semente', dose: null, total: null, base: 'sementes' }]);
  });

  it('colheita: produtividade em kg/ha (massa direto; bushel pelo peso da cultura) e umidade', () => {
    const colheita = { id: 'OP-COLHEITA', fieldOperationType: 'HARVEST', cropName: 'SOYBEANS', startDate: '2027-03-01T12:00:00.000Z' };
    expect(manejoDaOperacao(colheita, 'T1', { area: { value: 50, unitId: 'ha' }, averageYield: { value: 3600, unitId: 'kg1ha-1' }, averageMoisture: { value: 13.2, unitId: 'prcnt' } })).toMatchObject({
      tipo: 'colheita',
      cultura: 'Soja',
      areaHa: 50,
      produtividadeKgHa: 3600,
      umidadePct: 13.2,
      insumos: [],
    });
    // 60 bu/ac de soja = 60 x 27,2155 kg / 0,404686 ha.
    expect(produtividadeKgHa({ value: 60, unitId: 'bu1ac-1' }, 'SOYBEANS')).toBeCloseTo(4035.1, 0);
    expect(produtividadeKgHa({ value: 60, unitId: 'bu1ac-1' }, 'CANOLA')).toBeNull();
  });
});

describe('manejos das operações de campo: leitura na John Deere', () => {
  function rede(rotas: Record<string, unknown>) {
    const pedidos: { url: string; cabecalhos: Record<string, string> }[] = [];
    const http = (async (url: string, init?: RequestInit) => {
      pedidos.push({ url, cabecalhos: Object.fromEntries(new Headers(init?.headers).entries()) });
      const resposta = rotas[url.replace(BASE, '')];
      if (resposta === undefined) return new Response('{}', { status: 404 });
      if (resposta instanceof Response) return resposta.clone();
      return new Response(JSON.stringify(resposta), { status: 200 });
    }) as unknown as typeof fetch;
    const provedor = new DeereProvedor({ clientId: 'a', clientSecret: 'b', baseUrl: BASE, obterToken: async () => 'tok', obterOrganizacao: async () => '111', http, esperar: async () => undefined });
    return { provedor, pedidos };
  }
  const daSafraPassada = { ...plantio, id: 'OP-VELHA', startDate: '2026-03-01T12:00:00.000Z' };
  const rotas = {
    '/organizations/111/fields?embed=boundaries&itemLimit=100': { values: [{ id: 'T1', name: 'Talhão 1' }] },
    '/organizations/111/fields/T1/fieldOperations': { values: [plantio, caldaComAgua, daSafraPassada] },
    '/fieldOperations/OP-PLANTIO/measurementTypes/SeedingVarietiesResult': medicaoDoPlantio,
    '/fieldOperations/OP-CALDA/measurementTypes/ApplicationRateResult': medicaoDaCalda,
  };

  it('lê uma medição por operação nova da safra, em unidades métricas, e não relê a que não mudou', async () => {
    const { provedor, pedidos } = rede(rotas);
    const primeira = await provedor.manejosDasOperacoes('org', '2026-07-01', new Map());
    expect(primeira).toMatchObject({ medicoesLidas: 2, falhas: 0, faltam: 0, existentes: ['OP-PLANTIO', 'OP-CALDA'] });
    expect(primeira.manejos.map((m) => [m.operacaoId, m.comTotais])).toEqual([['OP-PLANTIO', true], ['OP-CALDA', true]]);
    const medicoes = pedidos.filter((p) => p.url.includes('/measurementTypes/'));
    expect(medicoes).toHaveLength(2);
    expect(medicoes.every((p) => p.cabecalhos['accept-uom-system'] === 'METRIC')).toBe(true);

    pedidos.length = 0;
    const jaLidos = new Map([['OP-PLANTIO', plantio.modifiedTime], ['OP-CALDA', 'outra versão']]);
    const segunda = await provedor.manejosDasOperacoes('org', '2026-07-01', jaLidos);
    // Só a calda mudou; a lista de operações vem do que já estava guardado (nenhuma chamada a mais para ela).
    expect(segunda.manejos.map((m) => m.operacaoId)).toEqual(['OP-CALDA']);
    expect(pedidos.map((p) => p.url.replace(BASE, ''))).toEqual(['/fieldOperations/OP-CALDA/measurementTypes/ApplicationRateResult']);
  });

  it('medição que não existe (404) vira manejo sem totais; erro de outra natureza fica para a próxima rodada', async () => {
    const { provedor } = rede({ ...rotas, '/fieldOperations/OP-CALDA/measurementTypes/ApplicationRateResult': new Response('{}', { status: 500 }) });
    const r = await provedor.manejosDasOperacoes('org', '2026-07-01', new Map());
    expect(r.falhas).toBe(1);
    expect(r.manejos.map((m) => m.operacaoId)).toEqual(['OP-PLANTIO']);
    expect(r.existentes).toContain('OP-CALDA');

    const { provedor: semMedicao } = rede({ ...rotas, '/fieldOperations/OP-CALDA/measurementTypes/ApplicationRateResult': undefined });
    const s = await semMedicao.manejosDasOperacoes('org', '2026-07-01', new Map());
    expect(s.falhas).toBe(0);
    expect(s.manejos.find((m) => m.operacaoId === 'OP-CALDA')).toMatchObject({ comTotais: false, areaHa: null });
  });
});

describe('manejos das operações de campo: banco', () => {
  it('grava, troca a operação mudada e apaga a que a John Deere não tem mais, só da safra e só da fazenda', async () => {
    const db = await criarBancoDeTeste();
    await db.insert(organizacoes).values([{ id: 'org-a', nome: 'A' }, { id: 'org-b', nome: 'B' }]);
    const repo = new ManejosDaDeereRepository(db);
    const p = manejoDaOperacao(plantio, 'T1', medicaoDoPlantio)!;
    const c = manejoDaOperacao(caldaComAgua, 'T1', null)!;
    const velha = manejoDaOperacao(daSafraPassadaDe(), 'T1', null)!;
    await repo.gravar('org-a', '2026-07-01', [p, c, velha], ['OP-PLANTIO', 'OP-CALDA', 'OP-VELHA']);
    await repo.gravar('org-b', '2026-07-01', [p], ['OP-PLANTIO']);
    expect(await repo.lidos('org-a', '2026-07-01')).toEqual(new Map([['OP-PLANTIO', plantio.modifiedTime], ['OP-CALDA', caldaComAgua.modifiedTime]]));

    // A calda foi apagada lá e o plantio mudou: o da safra passada e o da outra fazenda ficam.
    const mudado = { ...p, modificadoEm: '2026-11-20T00:00:00.000Z', areaHa: 41 };
    expect(await repo.gravar('org-a', '2026-07-01', [mudado], ['OP-PLANTIO'])).toEqual({ gravados: 1, apagados: 1 });
    expect((await repo.doPeriodo('org-a', '2026-07-01', '2027-06-30')).map((m) => [m.operacaoId, m.areaHa, m.dia])).toEqual([['OP-PLANTIO', 41, '2026-11-10']]);
    expect(await repo.doPeriodo('org-a', '2025-07-01', '2026-06-30')).toHaveLength(1);
    expect(await repo.doPeriodo('org-b', '2026-07-01', '2027-06-30')).toHaveLength(1);
  });

  it('a safra começa em 1º de julho', () => {
    expect(inicioDaSafra('2026-12-18')).toBe('2026-07-01');
    expect(inicioDaSafra('2027-03-02')).toBe('2026-07-01');
    expect(inicioDaSafra('2027-07-01')).toBe('2027-07-01');
  });
});

function daSafraPassadaDe() {
  return { ...plantio, id: 'OP-VELHA', startDate: '2026-03-01T12:00:00.000Z' };
}
