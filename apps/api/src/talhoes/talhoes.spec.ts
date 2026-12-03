import { Test } from '@nestjs/testing';
import { FakeProvedor } from '@talhio/deere';
import { EditarTalhaoSchema, NovoTalhaoSchema } from '@talhio/shared';
import { BANCO } from '../banco/banco.module.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { LinhasRepository } from '../linhas/linhas.repository.js';
import { LinhasService } from '../linhas/linhas.service.js';
import { ImportacoesRepository } from '../importacoes/importacoes.repository.js';
import { TalhoesRepository } from './talhoes.repository.js';
import { TalhoesService } from './talhoes.service.js';

const ORG = 'org-demo';
const G = 1 / 111_320;
const quadrado = (x: number) => ({ type: 'Polygon' as const, coordinates: [[[x, 0], [x + 200 * G, 0], [x + 200 * G, 200 * G], [x, 200 * G], [x, 0]] as [number, number][]] });

describe('talhão desenhado no app e a John Deere', () => {
  let talhoes: TalhoesService;
  let linhas: LinhasService;
  let provedor: FakeProvedor;
  let importadas: ImportacoesRepository;
  const linhasEnviadas = () => [...(provedor as unknown as { linhasEnviadas: Map<string, { talhaoId: string | null }> }).linhasEnviadas.values()];

  beforeAll(async () => {
    provedor = new FakeProvedor();
    const modulo = await Test.createTestingModule({
      providers: [TalhoesService, TalhoesRepository, ImportacoesRepository, LinhasService, LinhasRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: provedor }],
    }).compile();
    talhoes = modulo.get(TalhoesService);
    linhas = modulo.get(LinhasService);
    importadas = modulo.get(ImportacoesRepository);
  });

  it('sem pedir, o talhão fica só no Talhio e a linha dele não é enviada', async () => {
    const talhao = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Só aqui', contorno: quadrado(10) }));
    expect(talhao.envioDeere).toBe('nao-pedido');
    expect(provedor.talhoesEnviados).toHaveLength(0);
    const linha = await linhas.criar(ORG, { nome: 'L1', talhaoId: talhao.id, a: { lat: 0, lng: 10 }, b: { lat: 100 * G, lng: 10 }, padraoDaFazenda: false });
    expect(linha.envio).toBe('so-no-talhio');
    expect(linhasEnviadas()).toHaveLength(0);
  });

  it('pedindo, o talhão é criado lá e a linha vai para o id dele NA John Deere', async () => {
    const talhao = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Vai para a Deere', contorno: quadrado(20), enviarParaDeere: true }));
    expect(talhao.envioDeere).toBe('enviado');
    expect(provedor.talhoesEnviados).toEqual([{ id: 'campo-1', nome: 'Vai para a Deere' }]);
    expect(await talhoes.idNaDeere(ORG, talhao.id)).toBe('campo-1');
    const linha = await linhas.criar(ORG, { nome: 'L2', talhaoId: talhao.id, a: { lat: 0, lng: 20 }, b: { lat: 100 * G, lng: 20 }, padraoDaFazenda: false });
    expect(linha.envio).toBe('enviada');
    expect(linhasEnviadas().map((l) => l.talhaoId)).toEqual(['campo-1']);
    // Na lista, o talhão aparece uma vez só, com o id do Talhio.
    expect((await talhoes.listar(ORG)).filter((t) => t.nome === 'Vai para a Deere').map((t) => t.id)).toEqual([talhao.id]);
  });

  it('criar na John Deere depois: talhão do app que estava só no Talhio ganha a cópia, e repetir não cria outra', async () => {
    const talhao = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Depois', contorno: quadrado(30) }));
    expect(await talhoes.idNaDeere(ORG, talhao.id)).toBeNull();
    const antes = provedor.talhoesEnviados.length;
    expect(await talhoes.criarNaDeere(ORG, talhao.id)).toMatchObject({ id: talhao.id, naDeere: true });
    expect(provedor.talhoesEnviados).toHaveLength(antes + 1);
    expect(await talhoes.idNaDeere(ORG, talhao.id)).toBe(provedor.talhoesEnviados.at(-1)!.id);
    await talhoes.criarNaDeere(ORG, talhao.id);
    expect(provedor.talhoesEnviados).toHaveLength(antes + 1);
    await expect(talhoes.criarNaDeere(ORG, 'nao-existe')).rejects.toMatchObject({ status: 404 });
    await expect(talhoes.criarNaDeere('outra-org', talhao.id)).rejects.toMatchObject({ status: 404 });
    // Talhão que já veio da John Deere não é criado de novo.
    const daDeere = (await talhoes.listar(ORG)).find((t) => !t.doApp && !t.deArquivo)!;
    await expect(talhoes.criarNaDeere(ORG, daDeere.id)).rejects.toMatchObject({ status: 409, response: { codigo: 'TALHAO_JA_NA_DEERE' } });
  });

  it('talhão de arquivo: sem cópia não tem para onde mandar; criado lá, segue com o id do Talhio mesmo quando o provedor passa a entregar só o de lá', async () => {
    const original = provedor.listarTalhoes.bind(provedor);
    const doArquivo = { id: 'kml-varzea', nome: 'Várzea', areaHa: 4, cultura: null, contorno: quadrado(50).coordinates[0]!, deArquivo: true };
    provedor.listarTalhoes = async () => [...(await original()), doArquivo];
    expect((await talhoes.listar(ORG)).find((t) => t.id === 'kml-varzea')).toMatchObject({ deArquivo: true, naDeere: false });
    expect(await talhoes.idNaDeere(ORG, 'kml-varzea')).toBeNull();

    expect(await talhoes.criarNaDeere(ORG, 'kml-varzea')).toMatchObject({ id: 'kml-varzea', naDeere: true });
    const deereId = provedor.talhoesEnviados.at(-1)!.id;
    expect(await talhoes.idNaDeere(ORG, 'kml-varzea')).toBe(deereId);
    // Enquanto o provedor entrega os dois (o do arquivo e a cópia de lá), a cópia fica escondida.
    provedor.listarTalhoes = async () => [...(await original()), doArquivo, { ...doArquivo, id: deereId, deArquivo: undefined }];
    let lista = await talhoes.listar(ORG);
    expect(lista.filter((t) => t.nome === 'Várzea')).toMatchObject([{ id: 'kml-varzea', deArquivo: true, naDeere: true }]);
    // Quando o de lá ganha contorno, o provedor entrega só ele (mesmo nome): continua aparecendo como o do Talhio.
    provedor.listarTalhoes = async () => [...(await original()), { ...doArquivo, id: deereId, deArquivo: undefined }];
    lista = await talhoes.listar(ORG);
    expect(lista.filter((t) => t.nome === 'Várzea')).toMatchObject([{ id: 'kml-varzea', deArquivo: true, naDeere: true }]);
    expect(await talhoes.idNaDeere(ORG, 'kml-varzea')).toBe(deereId);
    // A linha AB desse talhão agora vai para o id de lá.
    const linha = await linhas.criar(ORG, { nome: 'L-varzea', talhaoId: 'kml-varzea', a: { lat: 0, lng: 50 }, b: { lat: 100 * G, lng: 50 }, padraoDaFazenda: false });
    expect(linha.envio).toBe('enviada');
    expect(linhasEnviadas().at(-1)!.talhaoId).toBe(deereId);
    provedor.listarTalhoes = original;
  });

  it('envio em lote: cria na John Deere todos os que só existem no Talhio, um recusado não para os outros, e não roda dois ao mesmo tempo', async () => {
    const original = provedor.listarTalhoes.bind(provedor);
    const doArquivo = (id: string, nome: string, x: number) => ({ id, nome, areaHa: 4, cultura: null, contorno: quadrado(x).coordinates[0]!, deArquivo: true });
    provedor.listarTalhoes = async () => [...(await original()), doArquivo('kml-a', 'Lote A', 200), doArquivo('kml-b', 'Lote B', 300), doArquivo('kml-c', 'Lote C', 400)];
    const enviar = provedor.enviarTalhao!.bind(provedor);
    provedor.enviarTalhao = async (org, t) => {
      if (t.nome === 'Lote B') throw new Error('400');
      return enviar(org, t);
    };
    const antes = await talhoes.situacaoNaDeere(ORG);
    expect(antes).toMatchObject({ emAndamento: false, criados: 0, recusados: 0 });
    expect(antes.faltam).toBeGreaterThanOrEqual(3);

    const comeco = await talhoes.criarOsQueFaltamNaDeere(ORG);
    expect(comeco).toMatchObject({ faltam: antes.faltam, emAndamento: true });
    // Pedir de novo com o envio rodando não começa outro.
    await talhoes.criarOsQueFaltamNaDeere(ORG);
    await vi.waitFor(async () => expect((await talhoes.situacaoNaDeere(ORG)).emAndamento).toBe(false));
    const fim = await talhoes.situacaoNaDeere(ORG);
    expect(fim).toMatchObject({ faltam: 1, recusados: 1, criados: antes.faltam - 1 });
    expect(await talhoes.idNaDeere(ORG, 'kml-a')).not.toBeNull();
    expect(await talhoes.idNaDeere(ORG, 'kml-b')).toBeNull();
    provedor.enviarTalhao = enviar;
    provedor.listarTalhoes = original;
  });

  it('apagar talhão de ARQUIVO: sai da fazenda importada com as linhas dele, e a cópia criada na John Deere é apagada junto', async () => {
    const original = provedor.listarTalhoes.bind(provedor);
    const importar = provedor.importarFazenda.bind(provedor);
    const doArquivo = (id: string, nome: string, x: number) => ({ id, nome, areaHa: 4, cultura: null, contorno: quadrado(x).coordinates[0]! });
    let fazenda = { cliente: 'Granja', talhoes: [doArquivo('kml-x', 'Apagar X', 500), doArquivo('kml-y', 'Fica Y', 600)], linhas: [] as never[] };
    await importadas.salvar(ORG, fazenda);
    provedor.listarTalhoes = async () => [...(await original()), ...fazenda.talhoes.map((t) => ({ ...t, deArquivo: true }))];
    provedor.importarFazenda = async (_org, nova) => {
      fazenda = nova as typeof fazenda;
    };
    await talhoes.criarNaDeere(ORG, 'kml-x');
    const copia = (await talhoes.idNaDeere(ORG, 'kml-x'))!;
    await linhas.criar(ORG, { nome: 'L-x', talhaoId: 'kml-x', a: { lat: 0, lng: 500 }, b: { lat: 100 * G, lng: 500 }, padraoDaFazenda: false });

    expect(await talhoes.apagar(ORG, 'kml-x', true)).toEqual({ naDeere: 'arquivado' });
    expect(provedor.talhoesApagados).toContain(copia);
    expect((await talhoes.listar(ORG)).map((t) => t.id)).not.toContain('kml-x');
    expect((await importadas.buscar(ORG))!.talhoes.map((t) => t.id)).toEqual(['kml-y']);
    expect((await linhas.listar(ORG)).some((l) => l.talhaoId === 'kml-x')).toBe(false);
    // Sem cópia na John Deere: só sai do Talhio.
    expect(await talhoes.apagar(ORG, 'kml-y', true)).toEqual({ naDeere: 'nao-tinha' });
    expect((await importadas.buscar(ORG))!.talhoes).toEqual([]);
    provedor.listarTalhoes = original;
    provedor.importarFazenda = importar;
  });

  it('apagar talhão que veio da JOHN DEERE: só confirmando que sai de lá; apaga na conta e confere que saiu', async () => {
    const original = provedor.listarTalhoes.bind(provedor);
    const arquivar = provedor.apagarTalhao!.bind(provedor);
    const apagados = new Set<string>();
    provedor.listarTalhoes = async () => (await original()).filter((t) => !apagados.has(t.id));
    const daDeere = (await talhoes.listar(ORG)).find((t) => !t.doApp && !t.deArquivo)!;
    await expect(talhoes.apagar(ORG, daDeere.id, false)).rejects.toMatchObject({ status: 409, response: { codigo: 'TALHAO_DE_FORA' } });
    // A John Deere "apagou" mas o talhão continua na lista (outra organização da conta, recusa calada): o pedido falha.
    provedor.apagarTalhao = async () => undefined;
    await expect(talhoes.apagar(ORG, daDeere.id, true)).rejects.toMatchObject({ status: 502, response: { codigo: 'TALHAO_NAO_APAGADO' } });
    expect((await talhoes.listar(ORG)).map((t) => t.id)).toContain(daDeere.id);

    provedor.apagarTalhao = async (_org, id) => {
      apagados.add(id);
    };
    expect(await talhoes.apagar(ORG, daDeere.id, true)).toEqual({ naDeere: 'arquivado' });
    expect((await talhoes.listar(ORG)).map((t) => t.id)).not.toContain(daDeere.id);
    await expect(talhoes.apagar(ORG, 'nao-existe', true)).rejects.toMatchObject({ status: 404 });
    provedor.apagarTalhao = arquivar;
    provedor.listarTalhoes = original;
  });

  it('arquivar: some da lista e vai para os arquivados; restaurar traz de volta; nas duas vezes a cópia na John Deere acompanha', async () => {
    const talhao = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Arquivar A', contorno: quadrado(700), enviarParaDeere: true }));
    const copia = (await talhoes.idNaDeere(ORG, talhao.id))!;
    const soAqui = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Arquivar B', contorno: quadrado(800) }));
    provedor.talhoesArquivados.length = 0;

    expect(await talhoes.arquivar(ORG, talhao.id)).toEqual({ naDeere: 'feito' });
    expect(await talhoes.arquivar(ORG, soAqui.id)).toEqual({ naDeere: 'nao-tinha' });
    expect(provedor.talhoesArquivados).toEqual([{ id: copia, arquivado: true }]);
    expect((await talhoes.listar(ORG)).map((t) => t.id)).not.toEqual(expect.arrayContaining([talhao.id, soAqui.id]));
    // Arquivado não entra no envio em lote dos que faltam na John Deere.
    expect((await talhoes.situacaoNaDeere(ORG)).faltam).toBe((await talhoes.listar(ORG)).filter((t) => (t.doApp || t.deArquivo) && !t.naDeere).length);
    const lista = await talhoes.arquivados(ORG);
    expect(lista.filter((a) => a.nome.startsWith('Arquivar')).map((a) => ({ id: a.id, origem: a.origem, naDeere: a.naDeere }))).toEqual(
      expect.arrayContaining([{ id: talhao.id, origem: 'app', naDeere: true }, { id: soAqui.id, origem: 'app', naDeere: false }]),
    );
    await expect(talhoes.arquivar('org-outra', talhao.id)).rejects.toMatchObject({ status: 404 });

    expect(await talhoes.restaurar(ORG, talhao.id)).toEqual({ naDeere: 'feito' });
    expect(provedor.talhoesArquivados.at(-1)).toEqual({ id: copia, arquivado: false });
    expect((await talhoes.listar(ORG)).map((t) => t.id)).toContain(talhao.id);
    await expect(talhoes.restaurar(ORG, talhao.id)).rejects.toMatchObject({ status: 404 });

    // Apagar de vez a partir dos arquivados: sai da lista de arquivados também.
    expect(await talhoes.apagar(ORG, soAqui.id, true)).toEqual({ naDeere: 'nao-tinha' });
    expect((await talhoes.arquivados(ORG)).map((a) => a.id)).not.toContain(soAqui.id);
  });

  it('arquivar talhão da JOHN DEERE: arquiva lá; só volta se ela desarquivar; apagar de vez funciona com ele já fora da lista dela', async () => {
    const original = provedor.listarTalhoes.bind(provedor);
    const arquivar = provedor.arquivarTalhao.bind(provedor);
    const apagar = provedor.apagarTalhao!.bind(provedor);
    const escondidos = new Set<string>();
    provedor.listarTalhoes = async () => (await original()).filter((t) => !escondidos.has(t.id));
    provedor.arquivarTalhao = async (_org, id, arquivado = true) => {
      if (arquivado) escondidos.add(id);
      else escondidos.delete(id);
    };
    const daDeere = (await talhoes.listar(ORG)).find((t) => !t.doApp && !t.deArquivo)!;
    expect(await talhoes.arquivar(ORG, daDeere.id)).toEqual({ naDeere: 'feito' });
    expect((await talhoes.listar(ORG)).map((t) => t.id)).not.toContain(daDeere.id);
    expect((await talhoes.arquivados(ORG)).find((a) => a.id === daDeere.id)).toMatchObject({ nome: daDeere.nome, origem: 'deere', naDeere: true });

    // A John Deere não desarquiva: continua arquivado, e o pedido diz isso.
    provedor.arquivarTalhao = async () => {
      throw new Error('503');
    };
    await expect(talhoes.restaurar(ORG, daDeere.id)).rejects.toMatchObject({ status: 502, response: { codigo: 'TALHAO_NAO_RESTAURADO' } });
    expect((await talhoes.arquivados(ORG)).map((a) => a.id)).toContain(daDeere.id);

    // Apagar de vez o arquivado: ele já não vem na lista da John Deere, mas é apagado de lá.
    const apagados: string[] = [];
    provedor.apagarTalhao = async (_org, id) => {
      apagados.push(id);
    };
    await expect(talhoes.apagar(ORG, daDeere.id, false)).rejects.toMatchObject({ status: 409 });
    expect(await talhoes.apagar(ORG, daDeere.id, true)).toEqual({ naDeere: 'arquivado' });
    expect(apagados).toEqual([daDeere.id]);
    expect((await talhoes.arquivados(ORG)).map((a) => a.id)).not.toContain(daDeere.id);
    provedor.apagarTalhao = apagar;
    provedor.arquivarTalhao = arquivar;
    provedor.listarTalhoes = original;
    // O provedor de teste continua tendo o talhão: some da lista só enquanto está em `escondidos`.
    escondidos.clear();
  });

  it('grupos: põe vários talhões num grupo, troca, tira; id de fora é ignorado e o resto fica sem grupo', async () => {
    const ids = (await talhoes.listar(ORG)).slice(0, 3).map((t) => t.id);
    expect(ids).toHaveLength(3);
    expect(await talhoes.agrupar(ORG, [ids[0]!, ids[1]!, 'nao-existe'], 'Quarteirão 3')).toEqual({ mudados: 2 });
    const grupoDe = async (org = ORG) => new Map((await talhoes.listar(org)).map((t) => [t.id, t.grupo]));
    expect((await grupoDe()).get(ids[0]!)).toBe('Quarteirão 3');
    expect((await grupoDe()).get(ids[2]!)).toBeNull();
    await talhoes.agrupar(ORG, [ids[1]!, ids[2]!], 'Quarteirão 4');
    expect([...(await grupoDe()).entries()].filter(([id]) => ids.includes(id)).map(([, g]) => g)).toEqual(['Quarteirão 3', 'Quarteirão 4', 'Quarteirão 4']);
    await talhoes.agrupar(ORG, [ids[0]!], null);
    expect((await grupoDe()).get(ids[0]!)).toBeNull();
  });

  it('se a John Deere recusa, o talhão continua salvo', async () => {
    provedor.enviarTalhao = async () => {
      throw new Error('403');
    };
    const talhao = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Recusado', contorno: quadrado(30), enviarParaDeere: true }));
    expect(talhao.envioDeere).toBe('recusado');
    expect((await talhoes.listar(ORG)).some((t) => t.id === talhao.id)).toBe(true);
    expect(await talhoes.idNaDeere(ORG, talhao.id)).toBeNull();
  });
});

describe('editar e apagar talhão desenhado no app', () => {
  let talhoes: TalhoesService;
  let linhas: LinhasService;
  let provedor: FakeProvedor;
  let importadas: ImportacoesRepository;
  const editar = (id: string, dados: unknown) => talhoes.editar(ORG, id, EditarTalhaoSchema.parse(dados));

  beforeEach(async () => {
    provedor = new FakeProvedor();
    const modulo = await Test.createTestingModule({
      providers: [TalhoesService, TalhoesRepository, ImportacoesRepository, LinhasService, LinhasRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: provedor }],
    }).compile();
    talhoes = modulo.get(TalhoesService);
    linhas = modulo.get(LinhasService);
    importadas = modulo.get(ImportacoesRepository);
  });

  it('a lista marca o que é do app e o que tem cópia na John Deere', async () => {
    const so = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Só aqui', contorno: quadrado(10) }));
    const la = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Lá também', contorno: quadrado(20), enviarParaDeere: true }));
    const lista = await talhoes.listar(ORG);
    expect(lista.find((t) => t.id === so.id)).toMatchObject({ doApp: true, naDeere: false });
    expect(lista.find((t) => t.id === la.id)).toMatchObject({ doApp: true, naDeere: true });
    // Os que vêm do provedor não levam a marca: o app não oferece editar nem apagar.
    expect(lista.filter((t) => t.id !== so.id && t.id !== la.id).every((t) => t.doApp === undefined)).toBe(true);
  });

  it('editar muda nome e contorno, recalcula a área e mantém o id', async () => {
    const talhao = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Teste', contorno: quadrado(10) }));
    const maior = { type: 'Polygon' as const, coordinates: [[[10, 0], [10 + 400 * G, 0], [10 + 400 * G, 200 * G], [10, 200 * G]] as [number, number][]] };
    const editado = await editar(talhao.id, { nome: 'Baixada', contorno: maior });
    expect(editado).toMatchObject({ id: talhao.id, nome: 'Baixada', envioDeere: 'nao-pedido' });
    expect(editado.areaHa).toBeCloseTo(talhao.areaHa * 2, 0);
    // Salvo fechado, como na criação.
    expect(editado.contorno.coordinates[0]).toHaveLength(5);
    expect((await talhoes.listar(ORG)).find((t) => t.id === talhao.id)).toMatchObject({ nome: 'Baixada', areaHa: editado.areaHa });
    expect(provedor.talhoesEnviados).toHaveLength(0);
  });

  it('editar só o nome não mexe no contorno, e nome de outro talhão é recusado', async () => {
    const a = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'A', contorno: quadrado(10) }));
    await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'B', contorno: quadrado(20) }));
    await expect(editar(a.id, { nome: 'b' })).rejects.toMatchObject({ response: { codigo: 'TALHAO_NOME_REPETIDO' } });
    // O próprio nome (só mudando maiúsculas) passa.
    const mesmo = await editar(a.id, { nome: 'a' });
    expect(mesmo).toMatchObject({ nome: 'a', areaHa: a.areaHa, contorno: a.contorno });
  });

  it('contorno pequeno demais é recusado e o talhão fica como estava', async () => {
    const talhao = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Teste', contorno: quadrado(10) }));
    const minimo = { type: 'Polygon' as const, coordinates: [[[10, 0], [10 + 5 * G, 0], [10 + 5 * G, 5 * G], [10, 5 * G]] as [number, number][]] };
    await expect(editar(talhao.id, { contorno: minimo })).rejects.toMatchObject({ response: { codigo: 'TALHAO_MUITO_PEQUENO' } });
    expect((await talhoes.listar(ORG)).find((t) => t.id === talhao.id)?.areaHa).toBe(talhao.areaHa);
  });

  it('reenviar: talhão que já está na John Deere recebe o nome e o contorno novos, no mesmo id de lá', async () => {
    const talhao = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Teste', contorno: quadrado(10), enviarParaDeere: true }));
    const editado = await editar(talhao.id, { nome: 'Baixada', enviarParaDeere: true });
    expect(editado).toMatchObject({ envioDeere: 'enviado', naDeere: true });
    expect(provedor.talhoesAtualizados).toEqual([{ id: 'campo-1', nome: 'Baixada', cantos: 5 }]);
    expect(provedor.talhoesEnviados).toEqual([{ id: 'campo-1', nome: 'Baixada' }]);
    expect(await talhoes.idNaDeere(ORG, talhao.id)).toBe('campo-1');
  });

  it('reenviar: talhão que estava só no Talhio é criado na John Deere', async () => {
    const talhao = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Teste', contorno: quadrado(10) }));
    const editado = await editar(talhao.id, { enviarParaDeere: true });
    expect(editado.envioDeere).toBe('enviado');
    expect(provedor.talhoesEnviados).toEqual([{ id: 'campo-1', nome: 'Teste' }]);
    expect(provedor.talhoesAtualizados).toHaveLength(0);
    expect(await talhoes.idNaDeere(ORG, talhao.id)).toBe('campo-1');
  });

  it('a John Deere recusar a mudança não desfaz a edição', async () => {
    const talhao = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Teste', contorno: quadrado(10), enviarParaDeere: true }));
    provedor.atualizarTalhao = async () => {
      throw new Error('403');
    };
    const editado = await editar(talhao.id, { nome: 'Baixada', enviarParaDeere: true });
    expect(editado).toMatchObject({ nome: 'Baixada', envioDeere: 'recusado' });
    expect((await talhoes.listar(ORG)).find((t) => t.id === talhao.id)?.nome).toBe('Baixada');
  });

  it('apagar tira o talhão e as linhas dele; as de outro talhão ficam', async () => {
    const teste = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Teste', contorno: quadrado(10) }));
    const fica = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Fica', contorno: quadrado(20) }));
    await linhas.criar(ORG, { nome: 'Do teste', talhaoId: teste.id, a: { lat: 0, lng: 10 }, b: { lat: 100 * G, lng: 10 }, padraoDaFazenda: false });
    await linhas.criar(ORG, { nome: 'Do que fica', talhaoId: fica.id, a: { lat: 0, lng: 20 }, b: { lat: 100 * G, lng: 20 }, padraoDaFazenda: false });
    expect(await talhoes.apagar(ORG, teste.id, false)).toEqual({ naDeere: 'nao-tinha' });
    expect((await talhoes.listar(ORG)).map((t) => t.id)).not.toContain(teste.id);
    const nomes = (await linhas.listar(ORG)).map((l) => l.nome);
    expect(nomes).toContain('Do que fica');
    expect(nomes).not.toContain('Do teste');
    // Apagado: editar ou apagar de novo não acha.
    await expect(talhoes.apagar(ORG, teste.id, false)).rejects.toMatchObject({ response: { codigo: 'TALHAO_NAO_ENCONTRADO' } });
  });

  it('apagar só tira da John Deere quando pedido', async () => {
    const um = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Um', contorno: quadrado(10), enviarParaDeere: true }));
    const dois = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Dois', contorno: quadrado(20), enviarParaDeere: true }));
    expect(await talhoes.apagar(ORG, um.id, false)).toEqual({ naDeere: 'mantido' });
    expect(provedor.talhoesApagados).toEqual([]);
    expect(await talhoes.apagar(ORG, dois.id, true)).toEqual({ naDeere: 'arquivado' });
    expect(provedor.talhoesApagados).toEqual(['campo-2']);
  });

  it('a John Deere recusar apagar não traz o talhão de volta', async () => {
    const talhao = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Um', contorno: quadrado(10), enviarParaDeere: true }));
    provedor.apagarTalhao = async () => {
      throw new Error('403');
    };
    expect(await talhoes.apagar(ORG, talhao.id, true)).toEqual({ naDeere: 'recusado' });
    expect((await talhoes.listar(ORG)).map((t) => t.id)).not.toContain(talhao.id);
  });

  it('talhão que veio do provedor não é editado pelo app; apagar exige confirmar que sai da John Deere, e recusa dela não apaga nada', async () => {
    const [externo] = await provedor.listarTalhoes();
    await expect(editar(externo!.id, { nome: 'Outro' })).rejects.toMatchObject({ response: { codigo: 'TALHAO_DE_FORA' } });
    await expect(talhoes.apagar(ORG, externo!.id, false)).rejects.toMatchObject({ response: { codigo: 'TALHAO_DE_FORA' } });
    // O provedor de teste não conhece esse talhão na conta: é como a John Deere recusar.
    await expect(talhoes.apagar(ORG, externo!.id, true)).rejects.toMatchObject({ status: 502, response: { codigo: 'TALHAO_NAO_APAGADO' } });
    expect(provedor.talhoesApagados).toEqual([]);
    expect((await talhoes.listar(ORG)).map((t) => t.id)).toContain(externo!.id);
  });

  it('talhão de outra fazenda não é achado', async () => {
    const talhao = await talhoes.criar(ORG, NovoTalhaoSchema.parse({ nome: 'Teste', contorno: quadrado(10) }));
    await expect(talhoes.apagar('org-outra', talhao.id, false)).rejects.toMatchObject({ response: { codigo: expect.stringMatching(/TALHAO_/) } });
    expect((await talhoes.listar(ORG)).map((t) => t.id)).toContain(talhao.id);
  });
  describe('editar talhão importado de arquivo', () => {
    it('muda o contorno e o nome na fazenda importada, mantém o id e não cria nada na John Deere', async () => {
      const original = provedor.listarTalhoes.bind(provedor);
      let fazenda = { cliente: 'Granja', talhoes: [{ id: 'kml-varzea', nome: 'Várzea', areaHa: 4, cultura: null, contorno: quadrado(50).coordinates[0]! as [number, number][] }], linhas: [] };
      await importadas.salvar(ORG, fazenda as never);
      provedor.importarFazenda = (async (_org: string, nova: typeof fazenda) => void (fazenda = nova)) as never;
      provedor.listarTalhoes = async () => [...(await original()), ...fazenda.talhoes.map((t) => ({ ...t, deArquivo: true }))];
      const enviados: unknown[] = [];
      provedor.enviarTalhao = (async (...a: unknown[]) => (enviados.push(a), 'deere-1')) as never;

      const editado = await talhoes.editar(ORG, 'kml-varzea', EditarTalhaoSchema.parse({ nome: 'Várzea de baixo', contorno: quadrado(80), enviarParaDeere: true }));
      expect(editado).toMatchObject({ id: 'kml-varzea', nome: 'Várzea de baixo', deArquivo: true, envioDeere: 'nao-pedido' });
      expect(enviados).toHaveLength(0);
      const guardada = (await importadas.buscar(ORG))!.talhoes[0]!;
      expect(guardada).toMatchObject({ id: 'kml-varzea', nome: 'Várzea de baixo', areaHa: editado.areaHa });
      expect(guardada.contorno).toEqual(quadrado(80).coordinates[0]);
      expect((await talhoes.listar(ORG)).find((t) => t.id === 'kml-varzea')).toMatchObject({ nome: 'Várzea de baixo', areaHa: editado.areaHa });
      // Contorno cruzado continua recusado, e o talhão da própria John Deere continua sem edição.
      const daDeere = (await talhoes.listar(ORG)).find((t) => !t.doApp && !t.deArquivo)!;
      await expect(talhoes.editar(ORG, daDeere.id, EditarTalhaoSchema.parse({ nome: 'Outro' }))).rejects.toMatchObject({ response: { codigo: 'TALHAO_DE_FORA' } });
    });

    it('com cópia criada pelo Talhio na John Deere, a cópia recebe o contorno novo', async () => {
      const original = provedor.listarTalhoes.bind(provedor);
      let fazenda = { cliente: 'Granja', talhoes: [{ id: 'kml-coxilha', nome: 'Coxilha', areaHa: 4, cultura: null, contorno: quadrado(50).coordinates[0]! as [number, number][] }], linhas: [] };
      await importadas.salvar(ORG, fazenda as never);
      provedor.importarFazenda = (async (_org: string, nova: typeof fazenda) => void (fazenda = nova)) as never;
      provedor.listarTalhoes = async () => [...(await original()), ...fazenda.talhoes.map((t) => ({ ...t, deArquivo: true }))];
      provedor.enviarTalhao = (async () => 'deere-coxilha') as never;
      await talhoes.criarNaDeere(ORG, 'kml-coxilha');
      const atualizados: unknown[][] = [];
      provedor.atualizarTalhao = (async (...a: unknown[]) => void atualizados.push(a)) as never;
      const editado = await talhoes.editar(ORG, 'kml-coxilha', EditarTalhaoSchema.parse({ contorno: quadrado(80), enviarParaDeere: true }));
      expect(editado.envioDeere).toBe('enviado');
      expect(atualizados).toHaveLength(1);
      expect(atualizados[0]![1]).toBe('deere-coxilha');
    });
  });
});
