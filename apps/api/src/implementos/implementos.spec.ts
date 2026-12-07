import { Test } from '@nestjs/testing';
import { FakeProvedor, type ProvedorMaquinas } from '@talhio/deere';
import { larguraDoModeloDaPlataforma, NovoImplementoSchema } from '@talhio/shared';
import { BANCO } from '../banco/banco.module.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { LarguraImplementoRepository } from '../integracoes/deere/largura-implemento.repository.js';
import { operacaoDaPassada } from '../talhoes/talhoes.service.js';
import { ImplementosRepository, operacaoNoDia, type TrocaDeImplemento } from './implementos.repository.js';
import { ImplementosService } from './implementos.service.js';

const ORG = 'org-demo';
const DIA = (dia: string) => new Date(`${dia}T15:00:00.000Z`); // meio-dia em Brasília

describe('ImplementosService', () => {
  let service: ImplementosService;
  let repositorio: ImplementosRepository;
  let larguras: LarguraImplementoRepository;
  let refeitos = 0;
  let maquinaIds: string[];

  beforeAll(async () => {
    const provedor = new FakeProvedor();
    (provedor as { larguraMudou?: (org: string) => Promise<void> }).larguraMudou = async () => void refeitos++;
    const modulo = await Test.createTestingModule({
      providers: [ImplementosService, ImplementosRepository, LarguraImplementoRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: provedor }],
    }).compile();
    service = modulo.get(ImplementosService);
    repositorio = modulo.get(ImplementosRepository);
    larguras = modulo.get(LarguraImplementoRepository);
    maquinaIds = (await (provedor as ProvedorMaquinas).listarMaquinas(ORG)).map((m) => m.id);
  });

  const novo = (dados: object) => NovoImplementoSchema.parse(dados);

  it('cadastra com ou sem largura; a largura não é obrigatória', async () => {
    const plantadeira = await service.criar(ORG, novo({ nome: 'Plantadeira 24 linhas', operacao: 'plantio', larguraM: 12 }));
    const grade = await service.criar(ORG, novo({ nome: 'Grade niveladora', operacao: 'preparo' }));
    expect(plantadeira).toMatchObject({ nome: 'Plantadeira 24 linhas', operacao: 'plantio', larguraM: 12, maquinaIds: [] });
    expect(grade.larguraM).toBeNull();
    expect((await service.listar(ORG)).map((i) => i.nome)).toEqual(['Plantadeira 24 linhas', 'Grade niveladora']);
    expect(NovoImplementoSchema.safeParse({ nome: '', operacao: 'plantio' }).success).toBe(false);
    expect(NovoImplementoSchema.safeParse({ nome: 'X', operacao: 'aração' }).success).toBe(false);
  });

  it('cria também na John Deere: guarda o id de lá, usa no plano e não duplica ao trazer de novo', async () => {
    const criados: string[] = [];
    const provedor = new FakeProvedor();
    (provedor as { criarImplemento?: (org: string, d: { nome: string }) => Promise<string | null> }).criarImplemento = async (_org, d) => (criados.push(d.nome), d.nome.startsWith('Sem') ? null : '777');
    const modulo = await Test.createTestingModule({
      providers: [ImplementosService, ImplementosRepository, LarguraImplementoRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: provedor }],
    }).compile();
    const servico = modulo.get(ImplementosService);
    const repo = modulo.get(ImplementosRepository);
    const [trator] = (await (provedor as ProvedorMaquinas).listarMaquinas(ORG)).map((m) => m.id);

    const planta = await servico.criar(ORG, novo({ nome: 'Plantadeira nova', operacao: 'plantio' }));
    expect(await repo.externoId(ORG, planta.id)).toBe('777');
    // Sem criar na John Deere (recusa): o cadastro do Talhio segue, e o plano tenta de novo no envio.
    const sem = await servico.criar(ORG, novo({ nome: 'Sem par', operacao: 'preparo' }));
    expect(await repo.externoId(ORG, sem.id)).toBeNull();

    await servico.colocarNaMaquina(ORG, trator!, planta.id, DIA('2026-12-07'));
    expect(await servico.paraOPlano(ORG, [trator!])).toEqual({ [trator!]: { id: '777', nome: 'Plantadeira nova' } });
    expect(criados).toEqual(['Plantadeira nova', 'Sem par']); // o que já está lá não é criado de novo

    await servico.colocarNaMaquina(ORG, trator!, sem.id, DIA('2026-12-08'));
    expect(await servico.paraOPlano(ORG, [trator!])).toEqual({ [trator!]: { id: null, nome: 'Sem par' } });
    expect(criados).toEqual(['Plantadeira nova', 'Sem par', 'Sem par']); // tenta de novo no envio do plano
  });

  it('pôr na máquina: a largura do cadastro vira a da máquina e a operação vale daquele dia em diante; o passado não muda', async () => {
    const [plantadeira, grade] = await service.listar(ORG);
    const [trator] = maquinaIds;
    refeitos = 0;
    await service.colocarNaMaquina(ORG, trator!, plantadeira!.id, DIA('2026-11-10'));
    expect((await larguras.todas(ORG)).get(trator!)).toBe(12);
    expect(refeitos).toBe(1);
    // Troca para a grade (sem largura no cadastro): a máquina segue com a largura que tinha e nada é refeito.
    const lista = await service.colocarNaMaquina(ORG, trator!, grade!.id, DIA('2026-12-01'));
    expect(lista.find((i) => i.id === grade!.id)?.maquinaIds).toEqual([trator]);
    expect(lista.find((i) => i.id === plantadeira!.id)?.maquinaIds).toEqual([]);
    expect((await larguras.todas(ORG)).get(trator!)).toBe(12);
    expect(refeitos).toBe(1);

    const trocas = await repositorio.trocas(ORG);
    expect(operacaoNoDia(trocas, trator!, '2026-11-09')).toBeUndefined(); // antes da primeira troca: o Talhio não sabe
    expect(operacaoNoDia(trocas, trator!, '2026-11-10')).toBe('plantio');
    expect(operacaoNoDia(trocas, trator!, '2026-11-30')).toBe('plantio');
    expect(operacaoNoDia(trocas, trator!, '2026-12-01')).toBe('preparo');
    expect(operacaoNoDia(trocas, trator!, '2026-12-07')).toBe('preparo');
  });

  it('um implemento só fica numa máquina por vez; tirar deixa a máquina sem implemento', async () => {
    const [, grade] = await service.listar(ORG);
    const [trator, outra] = maquinaIds;
    await service.colocarNaMaquina(ORG, outra!, grade!.id, DIA('2026-12-02'));
    expect((await service.listar(ORG)).find((i) => i.id === grade!.id)?.maquinaIds).toEqual([outra]);
    expect(operacaoNoDia(await repositorio.trocas(ORG), trator!, '2026-12-02')).toBeNull();
    await service.colocarNaMaquina(ORG, outra!, null, DIA('2026-12-03'));
    expect((await service.listar(ORG)).every((i) => i.maquinaIds.length === 0)).toBe(true);
    await expect(service.colocarNaMaquina(ORG, 'nao-existe', grade!.id)).rejects.toMatchObject({ response: { codigo: 'MAQUINA_NAO_ENCONTRADA' } });
    await expect(service.colocarNaMaquina(ORG, trator!, 'imp-nao-existe')).rejects.toMatchObject({ response: { codigo: 'IMPLEMENTO_NAO_ENCONTRADO' } });
  });

  it('editar muda a largura das máquinas que estão com ele e a operação de hoje em diante; apagar solta as máquinas', async () => {
    const [plantadeira] = await service.listar(ORG);
    const [trator] = maquinaIds;
    await service.colocarNaMaquina(ORG, trator!, plantadeira!.id, DIA('2026-12-04'));
    refeitos = 0;
    const editado = await service.editar(ORG, plantadeira!.id, novo({ nome: 'Plantadeira 30 linhas', operacao: 'adubacao', larguraM: 15 }), DIA('2026-12-06'));
    expect(editado).toMatchObject({ nome: 'Plantadeira 30 linhas', operacao: 'adubacao', larguraM: 15, maquinaIds: [trator] });
    expect((await larguras.todas(ORG)).get(trator!)).toBe(15);
    expect(refeitos).toBe(1);
    const trocas = await repositorio.trocas(ORG);
    expect(operacaoNoDia(trocas, trator!, '2026-12-05')).toBe('plantio');
    expect(operacaoNoDia(trocas, trator!, '2026-12-06')).toBe('adubacao');

    await service.apagar(ORG, plantadeira!.id, DIA('2026-12-07'));
    expect((await service.listar(ORG)).map((i) => i.nome)).toEqual(['Grade niveladora']);
    expect(operacaoNoDia(await repositorio.trocas(ORG), trator!, '2026-12-07')).toBeNull();
    await expect(service.apagar(ORG, plantadeira!.id)).rejects.toMatchObject({ response: { codigo: 'IMPLEMENTO_NAO_ENCONTRADO' } });
  });

  it('só enxerga os implementos da própria fazenda', async () => {
    expect(await service.listar('outra-org')).toEqual([]);
  });
});

describe('operacaoDaPassada: de qual operação é a passada de uma máquina num dia', () => {
  const trocas: TrocaDeImplemento[] = [
    { maquinaId: 'trator', desde: '2026-10-01', implementoId: 'imp-1', operacao: 'plantio' },
    { maquinaId: 'trator', desde: '2026-11-20', implementoId: 'imp-2', operacao: 'preparo' },
    { maquinaId: 'trator', desde: '2026-12-01', implementoId: 'imp-3', operacao: 'adubacao' },
    { maquinaId: 'trator', desde: '2026-12-05', implementoId: null, operacao: null },
  ];

  it('vale o implemento do dia: grade e adubadora não contam como plantio', () => {
    expect(operacaoDaPassada(trocas, 'tractor', 'trator', '2026-10-15')).toBe('plantio');
    expect(operacaoDaPassada(trocas, 'tractor', 'trator', '2026-11-25')).toBeNull();
    expect(operacaoDaPassada(trocas, 'tractor', 'trator', '2026-12-02')).toBeNull();
  });

  it('sem implemento conhecido no dia, vale o tipo da máquina', () => {
    expect(operacaoDaPassada(trocas, 'tractor', 'trator', '2026-09-30')).toBe('plantio');
    expect(operacaoDaPassada(trocas, 'tractor', 'trator', '2026-12-06')).toBe('plantio');
    expect(operacaoDaPassada([], 'sprayer', 'pulverizador', '2026-12-06')).toBe('pulverizacao');
    expect(operacaoDaPassada([], 'combine', 'colheitadeira', '2026-12-06')).toBe('colheita');
    expect(operacaoDaPassada([], undefined, 'desconhecida', '2026-12-06')).toBe('plantio');
  });
});

describe('ImplementosService: trazer da John Deere', () => {
  it('traz uma vez só, com a operação pelo tipo; pula o que já existe pelo nome e o que não sabe o que faz', async () => {
    const provedor = new FakeProvedor();
    (provedor as ProvedorMaquinas).implementosExternos = async () => [
      { id: '11', nome: '730D', tipo: 'Platform', modelo: '730FD' },
      { id: '12', nome: 'DB 24 linhas', tipo: 'Planter', modelo: 'DB50' },
      { id: '13', nome: 'Grade da frente', tipo: null, modelo: null },
      { id: '14', nome: 'Carreta', tipo: 'Cart', modelo: null },
      { id: '15', nome: 'Plataforma velha', tipo: 'Platform', modelo: '622' },
    ];
    const modulo = await Test.createTestingModule({
      providers: [ImplementosService, ImplementosRepository, LarguraImplementoRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: provedor }],
    }).compile();
    const service = modulo.get(ImplementosService);
    await service.criar(ORG, NovoImplementoSchema.parse({ nome: 'plataforma velha', operacao: 'colheita', larguraM: 6.7 }));

    const primeira = await service.trazerDoFornecedor(ORG);
    expect(primeira).toMatchObject({ trazidos: 3, jaExistiam: 1, semOperacao: ['Carreta'] });
    const porNome = new Map(primeira.implementos.map((i) => [i.nome, i]));
    // Plataforma John Deere: a largura sai do modelo (730FD = 30 pés = 9,1 m). Plantadeira e grade: em branco.
    expect(porNome.get('730D')).toMatchObject({ id: 'imp-deere-11', operacao: 'colheita', larguraM: 9.1 });
    expect(porNome.get('DB 24 linhas')?.larguraM).toBeNull();
    expect(porNome.get('DB 24 linhas')?.operacao).toBe('plantio');
    expect(porNome.get('Grade da frente')?.operacao).toBe('preparo');
    expect(primeira.implementos).toHaveLength(4);

    // Mudou aqui (nome e largura) e trouxe de novo: nada duplica e a mudança fica.
    await service.editar(ORG, 'imp-deere-11', NovoImplementoSchema.parse({ nome: 'Plataforma 730 flex', operacao: 'colheita', larguraM: 9.1 }));
    const segunda = await service.trazerDoFornecedor(ORG);
    expect(segunda).toMatchObject({ trazidos: 0, jaExistiam: 4, semOperacao: ['Carreta'] });
    expect(segunda.implementos.find((i) => i.id === 'imp-deere-11')).toMatchObject({ nome: 'Plataforma 730 flex', larguraM: 9.1 });
  });

  it('abrir a lista já traz da John Deere, uma vez a cada 12 h; se a leitura falha, responde com o cadastro e tenta de novo em 5 min', async () => {
    const provedor = new FakeProvedor();
    let leituras = 0;
    let fora = true;
    (provedor as ProvedorMaquinas).implementosExternos = async () => {
      leituras += 1;
      if (fora) throw new Error('fora do ar');
      return [{ id: '21', nome: '625F - 01', tipo: 'Platform', modelo: '625F' }];
    };
    const modulo = await Test.createTestingModule({
      providers: [ImplementosService, ImplementosRepository, LarguraImplementoRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: provedor }],
    }).compile();
    const service = modulo.get(ImplementosService);
    const T0 = Date.UTC(2026, 11, 7, 12);
    expect(await service.listarTrazendo(ORG, T0)).toEqual([]);
    expect(await service.listarTrazendo(ORG, T0 + 60_000)).toEqual([]); // ainda dentro dos 5 min: não lê de novo
    expect(leituras).toBe(1);
    fora = false;
    expect((await service.listarTrazendo(ORG, T0 + 6 * 60_000)).map((i) => i.nome)).toEqual(['625F - 01']);
    await service.listarTrazendo(ORG, T0 + 3_600_000);
    expect(leituras).toBe(2);
    await service.listarTrazendo(ORG, T0 + 13 * 3_600_000);
    expect(leituras).toBe(3);
  });

  it('sem fornecedor que liste implementos, não traz nada e não quebra', async () => {
    const modulo = await Test.createTestingModule({
      providers: [ImplementosService, ImplementosRepository, LarguraImplementoRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor() }],
    }).compile();
    expect(await modulo.get(ImplementosService).trazerDoFornecedor(ORG)).toEqual({ implementos: [], trazidos: 0, jaExistiam: 0, semOperacao: [] });
  });
});

describe('largura da plataforma pelo modelo', () => {
  it('os dois últimos algarismos são pés; só plataforma; modelo que não diz, nulo', () => {
    expect(larguraDoModeloDaPlataforma('Platform', '730FD')).toBe(9.1);
    expect(larguraDoModeloDaPlataforma('Platform', '725D')).toBe(7.6);
    expect(larguraDoModeloDaPlataforma('Platform', '625F')).toBe(7.6);
    expect(larguraDoModeloDaPlataforma('Draper Head', '622')).toBe(6.7);
    expect(larguraDoModeloDaPlataforma('Platform', '608C')).toBeNull();
    expect(larguraDoModeloDaPlataforma('Planter', '1725')).toBeNull();
    expect(larguraDoModeloDaPlataforma('Platform', null)).toBeNull();
    expect(larguraDoModeloDaPlataforma(null, '730FD')).toBeNull();
  });
});
