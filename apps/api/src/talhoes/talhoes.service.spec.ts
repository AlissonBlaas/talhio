import { Test } from '@nestjs/testing';
import { FakeProvedor } from '@talhio/deere';
import { areaHaDoPoligono, NovoTalhaoSchema } from '@talhio/shared';
import { BANCO } from '../banco/banco.module.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { TalhoesRepository } from './talhoes.repository.js';
import { TalhoesService } from './talhoes.service.js';

// Quadrado de 1 km de lado no equador: 100 ha.
const LADO = 1000 / 111_319.49;
const quadrado = (lado: number) => ({
  type: 'Polygon' as const,
  coordinates: [[[0, 0], [lado, 0], [lado, lado], [0, lado], [0, 0]] as [number, number][]],
});

describe('areaHaDoPoligono', () => {
  it('1 km x 1 km no equador dá cerca de 100 ha', () => {
    expect(areaHaDoPoligono(quadrado(LADO))).toBeCloseTo(100, 0);
  });
  it('dá o mesmo resultado com o anel aberto ou fechado, em qualquer sentido', () => {
    const fechado = quadrado(LADO);
    const aberto = { type: 'Polygon' as const, coordinates: [fechado.coordinates[0]!.slice(0, -1)] };
    const invertido = { type: 'Polygon' as const, coordinates: [[...fechado.coordinates[0]!].reverse()] };
    expect(areaHaDoPoligono(aberto)).toBeCloseTo(areaHaDoPoligono(fechado), 6);
    expect(areaHaDoPoligono(invertido)).toBeCloseTo(areaHaDoPoligono(fechado), 6);
  });
});

describe('TalhoesService.criar', () => {
  let service: TalhoesService;
  const novo = (dados: unknown) => NovoTalhaoSchema.parse(dados);

  beforeEach(async () => {
    const modulo = await Test.createTestingModule({
      providers: [TalhoesService, TalhoesRepository, { provide: BANCO, useValue: await criarBancoDeTeste('org') }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor() }],
    }).compile();
    service = modulo.get(TalhoesService);
  });

  it('calcula a área, fecha o contorno e passa a listar o talhão', async () => {
    const aberto = { type: 'Polygon', coordinates: [quadrado(LADO).coordinates[0]!.slice(0, -1)] };
    const criado = await service.criar('org', novo({ nome: 'Baixada', contorno: { ...aberto, coordinates: [[...aberto.coordinates[0]!, [0, 0.00001]]] } }));
    expect(criado.areaHa).toBeGreaterThan(90);
    const anel = criado.contorno.coordinates[0]!;
    expect(anel[anel.length - 1]).toEqual(anel[0]);
    expect((await service.listar('org')).map((t) => t.nome)).toContain('Baixada');
  });

  it('recusa nome repetido, inclusive de talhão importado', async () => {
    await expect(service.criar('org', novo({ nome: 'talhão 7', contorno: quadrado(LADO) }))).rejects.toMatchObject({
      response: { codigo: 'TALHAO_NOME_REPETIDO' },
    });
  });

  it('recusa contorno pequeno demais', async () => {
    await expect(service.criar('org', novo({ nome: 'Ponto', contorno: quadrado(LADO / 100) }))).rejects.toMatchObject({
      response: { codigo: 'TALHAO_MUITO_PEQUENO' },
    });
  });
});

describe('TalhoesService.cobertura', () => {
  const hoje = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  const ontem = new Date(Date.now() - 27 * 3_600_000).toISOString().slice(0, 10);
  // Grade de 8 x 2 células: ontem a máquina cobriu as 4 primeiras, hoje a 5ª e a 6ª.
  const dia = (talhaoId: string, quando: string, byte: number) => ({ talhaoId, nome: 'x', celM: 3, colunas: 8, linhas: 2, lng0: 0, lat0: 0, celulas: 16, cobertas: 0, repassadas: 0, larguraM: 12, mapa: Buffer.from([byte, 0]).toString('base64'), maquinaId: 'm1', dia: quando });

  const montar = async (dias: (talhaoId: string) => ReturnType<typeof dia>[], categorias: Record<string, string> = {}) => {
    const provedor = new FakeProvedor();
    const talhaoId = (await provedor.listarTalhoes())[0]!.id;
    // Como o provedor de verdade: só os dias pedidos (o serviço lê os dias passados e hoje em duas consultas).
    Object.assign(provedor, { coberturaNoPeriodo: async (_org: string, de: string, ate: string, talhaoIds?: string[]) => dias(talhaoId).filter((d) => d.dia >= de && d.dia <= ate && (!talhaoIds || talhaoIds.includes(d.talhaoId))) });
    const maquinas = await provedor.listarMaquinas();
    Object.assign(provedor, { listarMaquinas: async () => [...maquinas, ...Object.entries(categorias).map(([id, categoria]) => ({ ...maquinas[0]!, id, categoria }))] });
    const modulo = await Test.createTestingModule({
      providers: [TalhoesService, TalhoesRepository, { provide: BANCO, useValue: await criarBancoDeTeste('org') }, { provide: PROVEDOR_MAQUINAS, useValue: provedor }],
    }).compile();
    return { service: modulo.get(TalhoesService), talhaoId };
  };

  it('talhão sem largura de implemento: não tem área nem porcentagem, mas devolve o desenho de por onde a máquina passou', async () => {
    const { service, talhaoId } = await montar((id) => [{ ...dia(id, ontem, 0b0000_1111), larguraM: 0 }]);
    const cobertura = await service.cobertura('org', talhaoId);
    expect(cobertura).toMatchObject({ medido: false, cobertaPct: 0, desde: ontem, ate: ontem, miniatura: { colunas: 8, linhas: 2 } });
    // O mapa que corta as passadas e dá a porcentagem fica vazio: rastro nunca vira hectare.
    expect([...Buffer.from(cobertura!.mapa, 'base64')]).toEqual([0, 0]);
    expect(cobertura!.porOperacao).toHaveLength(1);
    expect(cobertura!.porOperacao[0]).toMatchObject({ operacao: 'plantio', medido: false, cobertaPct: 0 });
    expect([...Buffer.from(cobertura!.porOperacao[0]!.desenho!, 'base64')]).toEqual([0b0000_1111, 0]);
  });

  it('junta os dias num mapa só: o que foi feito ontem continua valendo hoje', async () => {
    const { service, talhaoId } = await montar((id) => [dia(id, hoje, 0b0011_0000), dia(id, ontem, 0b0000_1111), dia('outro-talhao', hoje, 0b1111_1111)]);
    const cobertura = await service.cobertura('org', talhaoId);
    expect(cobertura).toMatchObject({ talhaoId, desde: ontem, ate: hoje, diasOlhados: 184, celM: 3, colunas: 8, linhas: 2, cobertaPct: 37.5 });
    expect([...Buffer.from(cobertura!.mapa, 'base64')]).toEqual([0b0011_1111, 0]);
    expect(cobertura!.mPorLng).toBeGreaterThan(0);
    // A máquina m1 não está na lista: conta como trator, e trator é plantio.
    expect(cobertura!.porOperacao).toEqual([{ operacao: 'plantio', medido: true, cobertaPct: 37.5, desde: ontem, ate: hoje, mapa: cobertura!.mapa, desenho: cobertura!.mapa }]);
  });

  it('separa as passadas por operação pelo tipo da máquina: trator, pulverizador e colheitadeira', async () => {
    const { service, talhaoId } = await montar(
      (id) => [
        { ...dia(id, ontem, 0b0000_0011), maquinaId: 'o-trator' },
        { ...dia(id, hoje, 0b0000_1100), maquinaId: 'o-pulverizador' },
        { ...dia(id, hoje, 0b1111_0000), maquinaId: 'a-colheitadeira' },
      ],
      { 'o-trator': 'tractor', 'o-pulverizador': 'sprayer', 'a-colheitadeira': 'combine' },
    );
    const cobertura = await service.cobertura('org', talhaoId);
    const mapaDe = (operacao: string) => [...Buffer.from(cobertura!.porOperacao.find((p) => p.operacao === operacao)!.mapa, 'base64')][0];
    expect(cobertura!.porOperacao.map((p) => p.operacao)).toEqual(['plantio', 'pulverizacao', 'colheita']);
    expect(mapaDe('plantio')).toBe(0b0000_0011);
    expect(mapaDe('pulverizacao')).toBe(0b0000_1100);
    expect(mapaDe('colheita')).toBe(0b1111_0000);
    expect([...Buffer.from(cobertura!.mapa, 'base64')][0]).toBe(0b1111_1111);
  });

  it('andamento da fazenda: a porcentagem de cada talhão por operação, somando os dias passados com hoje', async () => {
    const { service, talhaoId } = await montar(
      (id) => [
        { ...dia(id, ontem, 0b0000_0011), maquinaId: 'o-trator' },
        { ...dia(id, hoje, 0b0000_0110), maquinaId: 'o-trator' },
        { ...dia(id, hoje, 0b1111_0000), maquinaId: 'a-colheitadeira' },
      ],
      { 'o-trator': 'tractor', 'a-colheitadeira': 'combine' },
    );
    // Plantio: 2 células ontem + 2 hoje, uma repetida = 3 de 16. Colheita: 4 de 16. Talhão sem passada não vem.
    expect(await service.andamento('org')).toEqual([
      { talhaoId, porOperacao: [{ operacao: 'plantio', cobertaPct: 18.8, ate: hoje }, { operacao: 'colheita', cobertaPct: 25, ate: hoje }] },
    ]);
    // E bate com o que o mapa do talhão mostra.
    const cobertura = await service.cobertura('org', talhaoId);
    expect(cobertura!.porOperacao.map((p) => [p.operacao, p.cobertaPct])).toEqual([['plantio', 18.8], ['colheita', 25]]);
  });

  it('sem passada guardada no talhão devolve nulo, e talhão que não existe dá 404', async () => {
    const { service, talhaoId } = await montar(() => []);
    expect(await service.cobertura('org', talhaoId)).toBeNull();
    await expect(service.cobertura('org', 'nao-existe')).rejects.toMatchObject({ response: { codigo: 'TALHAO_NAO_ENCONTRADO' } });
  });
});
