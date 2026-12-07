import { Test } from '@nestjs/testing';
import { LarguraImplementoRepository } from '../integracoes/deere/largura-implemento.repository.js';
import { DeereErro, FakeProvedor } from '@talhio/deere';
import { NovoPlanoSchema, PlanoSchema } from '@talhio/shared';
import { BANCO } from '../banco/banco.module.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { EscalaRepository } from '../escala/escala.repository.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { MaquinasService } from '../maquinas/maquinas.service.js';
import { TalhoesRepository } from '../talhoes/talhoes.repository.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { ImplementosRepository } from '../implementos/implementos.repository.js';
import { ImplementosService } from '../implementos/implementos.service.js';
import { LinhasRepository } from '../linhas/linhas.repository.js';
import { PlanosRepository } from './planos.repository.js';
import { instrucoesDoPlano, linhaDoPlano, operadoresDoPlano, PlanosService } from './planos.service.js';

// Meio-dia em Brasília de 10/11/2026.
const AGORA = new Date('2026-11-10T15:00:00.000Z');
const ORG = 'org-demo';

describe('PlanosService', () => {
  let service: PlanosService;
  let escalas: EscalaRepository;
  let talhaoIds: string[];

  let modulo: Awaited<ReturnType<ReturnType<typeof Test.createTestingModule>['compile']>>;

  beforeAll(async () => {
    modulo = await Test.createTestingModule({
      providers: [PlanosService, ImplementosService, ImplementosRepository, PlanosRepository, EscalaRepository, LinhasRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor(() => AGORA) }],
    }).compile();
    service = modulo.get(PlanosService);
    escalas = modulo.get(EscalaRepository);
    talhaoIds = (await modulo.get(TalhoesService).listar(ORG)).map((t) => t.id);
  });

  const plantio = (extra: object = {}) =>
    NovoPlanoSchema.parse({ talhaoIds: [talhaoIds[0]], operacao: 'plantio', cultura: 'Soja', variedade: 'Híbrido de teste', sementesPorHa: 65000, dataInicio: '2026-11-10', maquinaIds: ['m-8r410'], ...extra });

  it('culturas: sem cadastro do fornecedor vale a lista padrão; com ele, a lista de lá; erro nunca derruba', async () => {
    expect(await service.culturas(ORG)).toEqual({ origem: 'padrao', culturas: [{ nome: null, rotulo: 'Soja', ativa: false }, { nome: null, rotulo: 'Milho', ativa: false }, { nome: null, rotulo: 'Trigo', ativa: false }, { nome: null, rotulo: 'Feijão', ativa: false }, { nome: null, rotulo: 'Arroz', ativa: false }] });
    const provedor = modulo.get<{ culturas?: (org: string) => Promise<unknown> }>(PROVEDOR_MAQUINAS);
    provedor.culturas = async () => [{ nome: 'CORN_WET', rotulo: 'Milho', ativa: true }];
    expect(await service.culturas(ORG)).toEqual({ origem: 'fornecedor', culturas: [{ nome: 'CORN_WET', rotulo: 'Milho', ativa: true }] });
    provedor.culturas = async () => {
      throw new Error('fora do ar');
    };
    expect((await service.culturas(ORG)).origem).toBe('padrao');
    delete provedor.culturas;
  });

  it('opções do plano: o cadastro da John Deere primeiro, depois o que a fazenda já usou, sem repetir; e os números já usados', async () => {
    expect(await service.opcoes(ORG)).toEqual({ variedades: [], defensivos: [], fertilizantes: [], valores: { sementesPorHa: [], espacamentoCm: [], doseDefensivo: [], doseFertilizante: [], profundidadeCm: [] } });
    const criados = [
      await service.criar(ORG, plantio({ variedade: 'BMX Zeus', sementesPorHa: 300000, espacamentoCm: 45 }), AGORA),
      await service.criar(ORG, plantio({ variedade: 'bmx zeus', sementesPorHa: 280000 }), AGORA),
      await service.criar(ORG, NovoPlanoSchema.parse({ talhaoIds: [talhaoIds[0]], operacao: 'pulverizacao', produto: 'Glifosato', doseProduto: 2.5, dataInicio: '2026-11-10', maquinaIds: ['m-8r410'] }), AGORA),
    ];
    const provedor = modulo.get<{ insumos?: (org: string) => Promise<unknown> }>(PROVEDOR_MAQUINAS);
    provedor.insumos = async () => ({ variedades: ['NS 5959'], defensivos: ['Glifosato'], fertilizantes: [] });
    const opcoes = await service.opcoes(ORG);
    expect(opcoes.variedades).toHaveLength(2);
    expect(opcoes.variedades[0]).toEqual({ nome: 'NS 5959', doCadastro: true });
    expect(opcoes.variedades[1]).toMatchObject({ doCadastro: false });
    expect(opcoes.variedades[1]!.nome.toLowerCase()).toBe('bmx zeus');
    expect(opcoes.defensivos).toEqual([{ nome: 'Glifosato', doCadastro: true }]);
    expect(opcoes.fertilizantes).toEqual([]);
    expect([...opcoes.valores.sementesPorHa].sort()).toEqual([280000, 300000]);
    expect(opcoes.valores.espacamentoCm).toEqual([45]);
    expect(opcoes.valores.doseDefensivo).toEqual([2.5]);
    // O cadastro de lá fora do ar: fica só o histórico da fazenda.
    provedor.insumos = async () => {
      throw new Error('fora do ar');
    };
    expect((await service.opcoes(ORG)).variedades).toHaveLength(1);
    delete provedor.insumos;
    for (const p of criados) await modulo.get(PlanosRepository).apagar(ORG, p.id);
  });

  it('o plano guarda o nome técnico da cultura escolhida; plano de app antigo fica sem ele', async () => {
    const novo = await service.criar(ORG, plantio({ culturaDeere: 'SOYBEANS_DE_LA' }), AGORA);
    expect(novo).toMatchObject({ cultura: 'Soja', culturaDeere: 'SOYBEANS_DE_LA' });
    const antigo = await service.criar(ORG, plantio(), AGORA);
    expect(antigo.culturaDeere).toBeNull();
    for (const p of [novo, antigo]) await modulo.get(PlanosRepository).apagar(ORG, p.id);
  });

  it('preparo do solo: não pede cultura, guarda a profundidade, vira tarefa na escala e só aparece na lista para quem pede', async () => {
    const dados = NovoPlanoSchema.parse({ talhaoIds: [talhaoIds[0]], operacao: 'preparo', profundidadeCm: 20, dataInicio: '2026-11-12', maquinaIds: ['m-8r410'] });
    const plano = await service.criar(ORG, dados, AGORA);
    expect(plano).toMatchObject({ operacao: 'preparo', profundidadeCm: 20, cultura: null });
    expect(instrucoesDoPlano({ ...dados })).toBe('Preparo do solo. Profundidade 20 cm');
    // App antigo (sem `comPreparo`) valida a operação com a lista fechada: não recebe o plano de preparo.
    expect((await service.listar(ORG, false)).some((p) => p.id === plano.id)).toBe(false);
    expect((await service.listar(ORG, true)).some((p) => p.id === plano.id)).toBe(true);
    await modulo.get(PlanosRepository).apagar(ORG, plano.id);
  });

  it('plantio exige cultura, variedade e taxa; as outras operações não', () => {
    const base = { talhaoIds: ['t'], dataInicio: '2026-11-10', maquinaIds: ['m'] };
    const semDados = NovoPlanoSchema.safeParse({ ...base, operacao: 'plantio' });
    expect(semDados.success ? [] : semDados.error.issues.map((i) => i.path[0])).toEqual(['cultura', 'variedade', 'sementesPorHa']);
    expect(NovoPlanoSchema.safeParse({ ...base, operacao: 'pulverizacao' }).success).toBe(true);
    expect(NovoPlanoSchema.safeParse({ ...base, operacao: 'colheita', maquinaIds: [] }).success).toBe(false);
  });

  it('salva o plano, avisa que o envio aguarda a John Deere e põe a tarefa na escala de hoje', async () => {
    const plano = PlanoSchema.parse(await service.criar(ORG, plantio(), AGORA));
    expect(plano).toMatchObject({ operacao: 'plantio', cultura: 'Soja', dataInicio: '2026-11-10' });
    expect(plano.talhoes).toHaveLength(1);
    expect(plano.maquinas).toEqual([{ id: 'm-8r410', nome: 'Trator 8R 410', envio: 'aguardando-liberacao' }]);
    expect(await escalas.doDia(ORG, '2026-11-10')).toMatchObject([{ maquinaId: 'm-8r410', operador: 'João', tarefa: 'Plantio de soja', talhaoId: talhaoIds[0] }]);
    expect(await service.listar(ORG)).toHaveLength(1);
  });

  it('editar: muda o plano salvo e refaz a tarefa na escala; plano já enviado à John Deere não muda', async () => {
    const plano = await service.criar(ORG, plantio(), AGORA);
    const antes = (await service.listar(ORG)).length;
    const editado = await service.editar(ORG, plano.id, plantio({ cultura: 'Milho', recado: 'Começar pela cabeceira' }), AGORA);
    expect(editado).toMatchObject({ id: plano.id, cultura: 'Milho', recado: 'Começar pela cabeceira' });
    // Editar não cria outro plano (o banco é o mesmo dos outros testes: conta o que havia antes).
    expect(await service.listar(ORG)).toHaveLength(antes);
    expect(await escalas.doDia(ORG, '2026-11-10')).toMatchObject([{ maquinaId: 'm-8r410', tarefa: 'Plantio de milho' }]);
    await expect(service.editar(ORG, 'nao-existe', plantio(), AGORA)).rejects.toMatchObject({ response: { codigo: 'PLANO_NAO_ENCONTRADO' } });
    await modulo.get(PlanosRepository).gravarEnvio(ORG, { planoId: plano.id, talhaoId: talhaoIds[0]!, estado: 'enviado', situacao: 'PLANNED', aviso: null, enviadoEm: new Date(), erid: 'erid-1' });
    await expect(service.editar(ORG, plano.id, plantio({ cultura: 'Soja' }), AGORA)).rejects.toMatchObject({ response: { codigo: 'PLANO_JA_ENVIADO' } });
  });

  it('plano para outro dia não mexe na escala de hoje', async () => {
    await service.criar(ORG, plantio({ dataInicio: '2026-11-12', maquinaIds: ['m-7r330'] }), AGORA);
    expect((await escalas.doDia(ORG, '2026-11-10')).map((e) => e.maquinaId)).toEqual(['m-8r410']);
    expect(await escalas.doDia(ORG, '2026-11-12')).toEqual([]);
  });

  it('recusa talhão ou máquina que não existem, e não mostra plano de outra fazenda', async () => {
    await expect(service.criar(ORG, plantio({ talhaoIds: ['nao-existe'] }), AGORA)).rejects.toMatchObject({ status: 422, response: { codigo: 'TALHAO_NAO_ENCONTRADO' } });
    await expect(service.criar(ORG, plantio({ maquinaIds: ['nao-existe'] }), AGORA)).rejects.toMatchObject({ status: 422, response: { codigo: 'MAQUINA_NAO_ENCONTRADA' } });
    expect(await service.listar('outra-org')).toEqual([]);
    const [plano] = await service.listar(ORG);
    expect((await service.buscar(ORG, plano!.id)).id).toBe(plano!.id);
    await expect(service.buscar('outra-org', plano!.id)).rejects.toMatchObject({ status: 404, response: { codigo: 'PLANO_NAO_ENCONTRADO' } });
  });

  describe('envio à John Deere (Work Planner)', () => {
    let provedor: FakeProvedor;
    let talhoes: TalhoesService;
    beforeAll(() => {
      provedor = modulo.get(PROVEDOR_MAQUINAS);
      talhoes = modulo.get(TalhoesService);
    });

    it('as instruções levam por extenso o que não vai como dado: variedade, taxa, produto, dose e recado (até 255 caracteres)', () => {
      const base = { operacao: 'plantio' as const, cultura: 'Soja', variedade: 'BMX Zeus', sementesPorHa: 300000, espacamentoCm: 45, produto: null, doseProduto: null, recado: 'Começar pela cabeceira norte' };
      expect(instrucoesDoPlano(base)).toBe('Plantio de soja. Variedade BMX Zeus. 300.000 sementes/ha. Espaçamento 45 cm. Começar pela cabeceira norte');
      expect(instrucoesDoPlano({ ...base, operacao: 'pulverizacao', cultura: null, variedade: null, sementesPorHa: null, espacamentoCm: null, produto: 'Glifosato', doseProduto: 2.5, recado: null })).toBe('Pulverização. Glifosato 2,5 L/ha');
      expect(instrucoesDoPlano({ ...base, recado: 'x'.repeat(300) })).toHaveLength(255);
    });

    it('o operador escalado no dia do plano vai nas instruções, antes do recado; sem escala gravada não vai nada', () => {
      const maquinas = [{ id: 'a', nome: 'Trator 24' }, { id: 'b', nome: 'Trator 29' }];
      expect(operadoresDoPlano(['a'], [], maquinas)).toBeNull();
      expect(operadoresDoPlano(['a'], [{ maquinaId: 'a', operador: 'João' }, { maquinaId: 'b', operador: 'Outro' }], maquinas)).toBe('Operador: João');
      expect(operadoresDoPlano(['a'], [{ maquinaId: 'a', operador: 'João' }, { maquinaId: 'a', operador: 'Ana' }, { maquinaId: 'a', operador: 'João' }], maquinas)).toBe('Operadores: João e Ana');
      expect(operadoresDoPlano(['a', 'b'], [{ maquinaId: 'a', operador: 'João' }, { maquinaId: 'b', operador: 'Pedro' }], maquinas)).toBe('Operadores: João (Trator 24), Pedro (Trator 29)');
      expect(operadoresDoPlano(['a', 'b'], [{ maquinaId: 'b', operador: 'Pedro' }], maquinas)).toBe('Operador: Pedro (Trator 29)');
      const base = { operacao: 'colheita' as const, cultura: 'Soja', variedade: null, sementesPorHa: null, espacamentoCm: null, produto: null, doseProduto: null, recado: 'Cuidado com a sanga' };
      expect(instrucoesDoPlano(base, 'Operador: João')).toBe('Colheita de soja. Operador: João. Cuidado com a sanga');
    });

    it('o envio leva o produto, a dose e UM operador por máquina (dia todo ou o primeiro turno da escala do dia)', async () => {
      const plano = await service.criar(ORG, { ...plantio({ talhaoIds: [talhaoIds[0]], dataInicio: '2026-11-18', maquinaIds: ['m-7r330'] }), operacao: 'adubacao', produto: 'NPK 05-20-20', doseProduto: 300 }, AGORA);
      await escalas.definir(ORG, '2026-11-18', 'm-7r330', { operador: 'Ana', tarefa: null, talhaoId: null, turno: 'tarde' });
      await escalas.definir(ORG, '2026-11-18', 'm-7r330', { operador: 'João', tarefa: null, talhaoId: null, turno: 'manha' });
      const original = provedor.enviarPlano.bind(provedor);
      const enviados: any[] = [];
      provedor.enviarPlano = async (org, p, chave) => {
        enviados.push(p);
        return original(org, p, chave);
      };
      await service.enviar(ORG, plano.id);
      provedor.enviarPlano = original;
      expect(enviados[0]).toMatchObject({ operacao: 'adubacao', produto: 'NPK 05-20-20', doseProduto: 300, operadores: { 'm-7r330': 'João' } });
      expect(enviados[0].instrucoes).toContain('Operadores: João e Ana');
    });

    it('cria um plano por talhão, com o erid guardado; repetir o envio não cria outro', async () => {
      const plano = await service.criar(ORG, plantio({ talhaoIds: [talhaoIds[0], talhaoIds[1]], dataInicio: '2026-11-15', maquinaIds: ['m-7r330'], recado: 'Cuidado com a sanga' }), AGORA);
      expect(plano.envioDeere).toBeNull();
      const antes = provedor.planosEnviados.size;

      const enviado = PlanoSchema.parse(await service.enviar(ORG, plano.id));
      expect(enviado.envioDeere!.talhoes).toMatchObject([
        { talhaoId: talhaoIds[0], estado: 'enviado', situacao: 'PLANNED', aviso: null },
        { talhaoId: talhaoIds[1], estado: 'enviado', situacao: 'PLANNED', aviso: null },
      ]);
      expect(enviado.envioDeere!.enviadoEm).not.toBeNull();
      expect(enviado.maquinas).toEqual([{ id: 'm-7r330', nome: 'Trator 7R 330', envio: 'na-fila' }]);
      expect(provedor.planosEnviados.size).toBe(antes + 2);
      const [, mandado] = [...provedor.planosEnviados].at(-1)!;
      expect(mandado).toMatchObject({ talhaoId: talhaoIds[1], maquinaIds: ['m-7r330'], operacao: 'plantio', ano: 2026, ordemDeServico: 'Talhio · Plantio de soja · 15/11/2026' });
      expect(mandado.instrucoes).toContain('Cuidado com a sanga');

      await service.enviar(ORG, plano.id);
      expect(provedor.planosEnviados.size).toBe(antes + 2);
      // A lista e a consulta do plano trazem o envio; outra fazenda não enxerga nem envia.
      expect((await service.listar(ORG)).find((p) => p.id === plano.id)!.envioDeere!.talhoes).toHaveLength(2);
      expect((await service.buscar(ORG, plano.id)).maquinas[0]!.envio).toBe('na-fila');
      await expect(service.enviar('outra-org', plano.id)).rejects.toMatchObject({ status: 404 });
    });

    it('talhão que só existe no Talhio é criado na John Deere na hora de mandar o plano', async () => {
      const doApp = await talhoes.criar(ORG, { nome: 'Só no Talhio', cultura: null, enviarParaDeere: false, contorno: { type: 'Polygon', coordinates: [[[-52.6, -31.6], [-52.59, -31.6], [-52.59, -31.59], [-52.6, -31.59], [-52.6, -31.6]]] } });
      expect((await talhoes.listar(ORG)).find((t) => t.id === doApp.id)!.naDeere).toBe(false);
      const plano = await service.criar(ORG, plantio({ talhaoIds: [doApp.id], dataInicio: '2026-11-16', maquinaIds: ['m-7r330'] }), AGORA);
      const enviado = await service.enviar(ORG, plano.id);
      expect(enviado.envioDeere!.talhoes).toMatchObject([{ talhaoId: doApp.id, estado: 'enviado' }]);
      expect((await talhoes.listar(ORG)).find((t) => t.id === doApp.id)!.naDeere).toBe(true);
    });

    it('se a John Deere não aceita criar o talhão, o plano dele não vai; recusa do plano fica anotada e a nova tentativa usa o MESMO erid', async () => {
      const criarTalhao = provedor.enviarTalhao.bind(provedor);
      provedor.enviarTalhao = async () => {
        throw new DeereErro('DEERE_SEM_ACESSO', 'negado', 403, '/organizations/*/fields', 'no write');
      };
      const doApp = await talhoes.criar(ORG, { nome: 'Teste do plano', cultura: null, enviarParaDeere: false, contorno: { type: 'Polygon', coordinates: [[[-52.5, -31.5], [-52.49, -31.5], [-52.49, -31.49], [-52.5, -31.49], [-52.5, -31.5]]] } });
      const plano = await service.criar(ORG, plantio({ talhaoIds: [doApp.id, talhaoIds[2]], dataInicio: '2026-11-16', maquinaIds: ['m-7r330'] }), AGORA);

      const original = provedor.enviarPlano.bind(provedor);
      const chaves: string[] = [];
      provedor.enviarPlano = async (_org, _plano, chave) => {
        chaves.push(chave);
        throw new DeereErro('DEERE_SEM_ACESSO', 'negado', 403, '/organizations/*/workPlans', 'missing scope work2');
      };
      const recusado = await service.enviar(ORG, plano.id);
      expect(recusado.envioDeere!.talhoes).toMatchObject([
        { talhaoId: doApp.id, estado: 'sem-talhao-na-deere', situacao: null },
        { talhaoId: talhaoIds[2], estado: 'recusado', situacao: null },
      ]);
      expect(recusado.envioDeere!.talhoes[1]!.aviso).toContain('conecte a John Deere de novo');
      // O texto técnico da John Deere não vai para o aplicativo.
      expect(JSON.stringify(recusado)).not.toContain('missing scope');
      expect(recusado.maquinas[0]!.envio).toBe('aguardando-liberacao');
      expect(recusado.envioDeere!.enviadoEm).toBeNull();

      provedor.enviarPlano = async (org, p, chave) => {
        chaves.push(chave);
        return { ...(await original(org, p, chave)), aviso: 'A John Deere não aceitou a máquina neste plano.' };
      };
      const depois = await service.enviar(ORG, plano.id);
      provedor.enviarPlano = original;
      expect(chaves).toHaveLength(2);
      expect(chaves[1]).toBe(chaves[0]);
      expect(depois.envioDeere!.talhoes[1]).toMatchObject({ estado: 'enviado', situacao: 'PLANNED', aviso: 'A John Deere não aceitou a máquina neste plano.' });
      expect(depois.envioDeere!.talhoes[0]).toMatchObject({ estado: 'sem-talhao-na-deere' });
      provedor.enviarTalhao = criarTalhao;
    });

    it('a situação é relida ao abrir o plano: em execução vira "recebido"; apagado lá perde a situação', async () => {
      const plano = await service.criar(ORG, plantio({ talhaoIds: [talhaoIds[0]], dataInicio: '2026-11-17', maquinaIds: ['m-7r330'] }), AGORA);
      await service.enviar(ORG, plano.id);
      const original = provedor.situacaoDoPlano.bind(provedor);
      provedor.situacaoDoPlano = async () => 'IN_PROGRESS';
      const emExecucao = await service.buscar(ORG, plano.id);
      expect(emExecucao.envioDeere!.talhoes[0]).toMatchObject({ estado: 'enviado', situacao: 'IN_PROGRESS' });
      expect(emExecucao.maquinas[0]!.envio).toBe('recebido');
      // Sem resposta da John Deere, vale o que estava guardado.
      provedor.situacaoDoPlano = async () => {
        throw new Error('fora do ar');
      };
      expect((await service.buscar(ORG, plano.id)).envioDeere!.talhoes[0]!.situacao).toBe('IN_PROGRESS');
      provedor.situacaoDoPlano = async () => null;
      const apagado = await service.buscar(ORG, plano.id);
      expect(apagado.envioDeere!.talhoes[0]).toMatchObject({ estado: 'enviado', situacao: null });
      expect(apagado.envioDeere!.talhoes[0]!.aviso).toContain('apagado lá');
      expect(apagado.maquinas[0]!.envio).toBe('aguardando-liberacao');
      provedor.situacaoDoPlano = original;
    });

    it('apagar: sai do Talhio; na John Deere só sai o que o Talhio criou e ainda está planejado, e só quando pedido', async () => {
      const novo = async (dia: string) => {
        const plano = await service.criar(ORG, plantio({ talhaoIds: [talhaoIds[0], talhaoIds[1]], dataInicio: dia, maquinaIds: ['m-7r330'] }), AGORA);
        return service.enviar(ORG, plano.id);
      };
      // Sem pedir: os planos ficam no Work Planner.
      const mantido = await novo('2026-11-18');
      const antes = provedor.planosEnviados.size;
      expect(await service.apagar(ORG, mantido.id, false)).toEqual({ naDeere: 'mantido' });
      expect(provedor.planosEnviados.size).toBe(antes);
      await expect(service.buscar(ORG, mantido.id)).rejects.toMatchObject({ status: 404 });

      // Pedindo: os dois planejados saem de lá.
      const apagado = await novo('2026-11-19');
      expect(provedor.planosEnviados.size).toBe(antes + 2);
      expect(await service.apagar(ORG, apagado.id, true)).toEqual({ naDeere: 'apagado' });
      expect(provedor.planosEnviados.size).toBe(antes);

      // Um dos talhões já está em execução: esse fica lá (é histórico); o outro sai.
      const emUso = await novo('2026-11-20');
      const original = provedor.situacaoDoPlano.bind(provedor);
      const eridEmExecucao = [...provedor.planosEnviados.keys()].at(-1)!;
      provedor.situacaoDoPlano = async (_o, _t, erid) => (erid === eridEmExecucao ? 'IN_PROGRESS' : 'PLANNED');
      expect(await service.apagar(ORG, emUso.id, true)).toEqual({ naDeere: 'parcial' });
      provedor.situacaoDoPlano = original;
      expect(provedor.planosEnviados.has(eridEmExecucao)).toBe(true);
      expect(provedor.planosEnviados.size).toBe(antes + 1);

      // Plano nunca enviado, e plano de outra fazenda.
      const soAqui = await service.criar(ORG, plantio({ dataInicio: '2026-11-21', maquinaIds: ['m-7r330'] }), AGORA);
      await expect(service.apagar('outra-org', soAqui.id, true)).rejects.toMatchObject({ status: 404 });
      expect(await service.apagar(ORG, soAqui.id, true)).toEqual({ naDeere: 'nao-tinha' });
      expect((await service.listar(ORG)).some((p) => p.id === soAqui.id)).toBe(false);
    });
  });
});

describe('linhaDoPlano: a linha de guia que vai no plano é a que o aplicativo mostra no talhão', () => {
  const quadrado = { type: 'Polygon' as const, coordinates: [[[-52.31, -31.71], [-52.3, -31.71], [-52.3, -31.7], [-52.31, -31.7], [-52.31, -31.71]] as [number, number][]] };
  const talhao = { id: 't-1', contorno: quadrado };
  const linha = (dados: Partial<import('@talhio/shared').Linha>) => ({ id: 'l-1', nome: 'Reta', talhaoId: 't-1', a: { lng: -52.31, lat: -31.71 }, b: { lng: -52.31, lat: -31.7 }, direcaoGraus: 0, padraoDaFazenda: false, tipo: 'reta' as const, passadas: null, ...dados });

  it('linha criada no Talhio para o talhão (a mais nova) vai com os pontos, para ser criada na John Deere se faltar', () => {
    expect(linhaDoPlano(talhao, 'F1', [linha({ nome: 'Velha' }), linha({ id: 'l-2', nome: 'Nova' }), linha({ id: 'l-3', talhaoId: 't-2', nome: 'De outro' })], [])).toEqual({ linha: { nome: 'Nova', a: [-52.31, -31.71], b: [-52.31, -31.7] } });
  });

  it('sem linha do Talhio: a que o talhão já tem na John Deere (reta com os pontos, curva só pelo nome)', () => {
    const reta = { id: 'G1', nome: 'AB de lá', talhaoId: 'F1', a: [-52.3, -31.7] as [number, number], b: [-52.3, -31.69] as [number, number], padrao: false };
    expect(linhaDoPlano(talhao, 'F1', [], [reta])).toEqual({ linha: { nome: 'AB de lá', a: [-52.3, -31.7], b: [-52.3, -31.69] } });
    expect(linhaDoPlano(talhao, 'F1', [], [{ ...reta, nome: 'Curva', passadas: [[[-52.3, -31.7], [-52.3, -31.69]]] }])).toEqual({ linhaNome: 'Curva' });
  });

  it('sem nenhuma: a padrão da fazenda, com a direção dela passando pelo centro do talhão; sem padrão, plano sem linha', () => {
    const padrao = linha({ id: 'l-9', nome: 'Padrão', talhaoId: 't-9', padraoDaFazenda: true, direcaoGraus: 90 });
    const escolhida = linhaDoPlano(talhao, 'F1', [padrao], []);
    expect(escolhida.linha?.nome).toBe('Padrão');
    // Leste-oeste: A e B na mesma latitude (a do centro), um de cada lado.
    expect(escolhida.linha!.a[1]).toBeCloseTo(-31.705, 6);
    expect(escolhida.linha!.b[1]).toBeCloseTo(-31.705, 6);
    expect(escolhida.linha!.a[0]).toBeLessThan(-52.305);
    expect(escolhida.linha!.b[0]).toBeGreaterThan(-52.305);
    expect(linhaDoPlano(talhao, 'F1', [], [])).toEqual({ linhaNome: null });
  });
});
