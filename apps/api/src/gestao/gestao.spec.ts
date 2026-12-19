import type { ProvedorMaquinas } from '@talhio/deere';
import { NovaEntradaSchema } from '@talhio/shared';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import type { Banco } from '../banco/banco.js';
import { usuarios } from '../banco/schema.js';
import { ManejosDaDeereRepository } from '../integracoes/deere/manejos-da-deere.repository.js';
import { PlanosRepository } from '../planos/planos.repository.js';
import type { TalhoesService } from '../talhoes/talhoes.service.js';
import { GestaoRepository } from './gestao.repository.js';
import { GestaoService, safraDe } from './gestao.service.js';

const ORG = 'org-demo';
/** 18/12/2026, 15h em Brasília. */
const AGORA = Date.parse('2026-12-18T18:00:00Z');

/** Um dia de cobertura de 100 células com as `n` primeiras cobertas. */
function dia(talhaoId: string, maquinaId: string, data: string, n: number) {
  const bits = new Uint8Array(13);
  for (let i = 0; i < n; i++) bits[i >> 3]! |= 1 << (i & 7);
  return { talhaoId, nome: talhaoId, celM: 3, colunas: 10, linhas: 10, lng0: 0, lat0: 0, celulas: 100, cobertas: n, repassadas: 0, larguraM: 24, mapa: Buffer.from(bits).toString('base64'), maquinaId, dia: data };
}

describe('Gestão da safra', () => {
  let db: Banco;
  let cobertura: ReturnType<typeof dia>[];

  async function montar() {
    db = await criarBancoDeTeste();
    await db.insert(usuarios).values({ id: 'u1', orgId: ORG, nome: 'Maurício', email: 'm@x.com', senhaHash: 'x' });
    const talhoes = {
      listar: async () => [
        { id: 'q1', nome: 'Q1', grupo: 'Sede', areaHa: 100 },
        { id: 'q2', nome: 'Q2', grupo: null, areaHa: 50 },
      ],
      coberturaPorDia: async (_org: string, de: string, ate: string) => cobertura.filter((c) => c.dia >= de && c.dia <= ate),
      // Q1 tem cópia na John Deere com outro id; Q2 veio de lá com o mesmo.
      copiasNaDeere: async () => new Map([['q1', 'D-Q1']]),
    } as unknown as TalhoesService;
    const provedor = { listarMaquinas: async () => [{ id: 'pulv', nome: 'Pulverizador 4730' }, { id: 'tr', nome: 'Trator 8270R' }] } as unknown as ProvedorMaquinas;
    const planos = new PlanosRepository(db);
    const daDeere = new ManejosDaDeereRepository(db);
    return { servico: new GestaoService(new GestaoRepository(db), planos, talhoes, provedor, undefined, undefined, daDeere), planos, daDeere };
  }

  beforeEach(() => {
    cobertura = [];
  });

  it('safra vai de julho a junho', () => {
    expect(safraDe('2026-12-18')).toEqual({ nome: '2026/27', inicio: '2026-07-01', fim: '2027-06-30' });
    expect(safraDe('2027-03-02')).toEqual({ nome: '2026/27', inicio: '2026-07-01', fim: '2027-06-30' });
  });

  it('plano em andamento estima o consumo pela área coberta; o produto vira insumo sem saldo até a compra', async () => {
    const { servico, planos } = await montar();
    await planos.salvar(ORG, { talhaoIds: ['q1', 'q2'], operacao: 'pulverizacao', produto: 'Fox Xpro', doseProduto: 0.5, dataInicio: '2026-12-17', maquinaIds: ['pulv'] } as never);
    cobertura = [dia('q1', 'pulv', '2026-12-17', 40), dia('q1', 'pulv', '2026-12-18', 60), dia('q1', 'tr', '2026-12-18', 100)];

    const caderno = await servico.caderno(ORG, 'q1', AGORA);
    const fungicida = caderno.manejos[0]!;
    // 60% das células, pela máquina do plano (o trator, que não está no plano, não conta): 60 de 100 ha.
    expect(fungicida).toMatchObject({ origem: 'plano', situacao: 'em-andamento', areaFeitaHa: 60, titulo: 'Fox Xpro', maquinas: ['Pulverizador 4730'], dia: '2026-12-17', diaFim: '2026-12-18' });
    expect(fungicida.insumos[0]).toMatchObject({ nome: 'Fox Xpro', grupo: 'defensivo', dose: 0.5, total: 30, unidade: 'L', estimado: true, custo: null });

    let estoque = await servico.estoque(ORG, AGORA);
    expect(estoque[0]).toMatchObject({ nome: 'Fox Xpro', saldo: null, usadoNaSafra: 30, estimadoNaSafra: 30, previsto: 45 });

    await servico.comprar(ORG, NovaEntradaSchema.parse({ insumoId: estoque[0]!.id, quantidade: 100, precoUnitario: 200, descricao: 'Nota 7710', minimo: 80 }), AGORA);
    estoque = await servico.estoque(ORG, AGORA);
    expect(estoque[0]).toMatchObject({ saldo: 70, precoMedio: 200, minimo: 80 });
    const resumo = await servico.resumo(ORG, AGORA);
    expect(resumo).toMatchObject({ safra: '2026/27', areaHa: 150, custoTotal: 6000, insumosEmFalta: 1, manejosAutomaticos: 2 });
  });

  it('confirmar o plano no talhão troca a estimativa pelo número lançado', async () => {
    const { servico, planos } = await montar();
    const plano = await planos.salvar(ORG, { talhaoIds: ['q2'], operacao: 'plantio', cultura: 'Soja', variedade: 'TMG 7063', sementesPorHa: 300_000, dataInicio: '2026-11-10', maquinaIds: ['tr'] } as never);
    cobertura = [dia('q2', 'tr', '2026-11-10', 100)];
    let caderno = await servico.caderno(ORG, 'q2', AGORA);
    expect(caderno.manejos[0]).toMatchObject({ situacao: 'feito', origem: 'plano', titulo: 'Soja TMG 7063' });
    // Semente sem "sementes por saco": aparece, mas não baixa do estoque.
    expect(caderno.manejos[0]!.insumos[0]).toMatchObject({ dose: 300_000, unidadeDose: 'sem/ha', total: null });
    expect(caderno.talhao).toMatchObject({ estagio: 'em-desenvolvimento', cultura: 'Soja', variedade: 'TMG 7063', plantioEm: '2026-11-10' });

    const [semente] = await servico.estoque(ORG, AGORA);
    await servico.comprar(ORG, NovaEntradaSchema.parse({ insumoId: semente!.id, quantidade: 400, precoUnitario: 250, descricao: null, sementesPorUnidade: 5_000_000 }), AGORA);
    await servico.lancar(ORG, 'u1', { talhaoId: 'q2', tipo: 'plantio', dia: '2026-11-11', areaHa: 48, insumos: [{ insumoId: semente!.id, dose: 320_000 }], observacao: null, planoId: plano.id }, AGORA);
    caderno = await servico.caderno(ORG, 'q2', AGORA);
    expect(caderno.manejos).toHaveLength(1);
    // 320 mil x 48 ha / 5 milhões por saco = 3,07 sacos.
    expect(caderno.manejos[0]).toMatchObject({ origem: 'manual', planoId: plano.id, autor: 'Maurício', titulo: 'Soja TMG 7063' });
    expect(caderno.manejos[0]!.insumos[0]).toMatchObject({ total: 3.07, estimado: false, custo: 768 });
    await expect(servico.lancar(ORG, 'u1', { talhaoId: 'q2', tipo: 'plantio', dia: '2026-11-11', areaHa: null, insumos: [], observacao: null, planoId: plano.id }, AGORA)).rejects.toMatchObject({ response: { codigo: 'PLANO_JA_CONFIRMADO' } });
  });

  it('área feita do dia vem da cobertura; sem passada, nula', async () => {
    const { servico } = await montar();
    cobertura = [dia('q1', 'pulv', '2026-12-18', 25)];
    expect(await servico.areaFeita(ORG, 'q1', '2026-12-18')).toEqual({ talhaoId: 'q1', dia: '2026-12-18', areaHa: 25, areaDoTalhaoHa: 100, maquinas: ['Pulverizador 4730'] });
    expect((await servico.areaFeita(ORG, 'q2', '2026-12-18')).areaHa).toBeNull();
    await expect(servico.lancar(ORG, 'u1', { talhaoId: 'q1', tipo: 'observacao', dia: '2026-12-25', areaHa: null, insumos: [], observacao: 'Percevejo' }, AGORA)).rejects.toMatchObject({ response: { codigo: 'MANEJO_NO_FUTURO' } });
  });

  it('adubo: a dose do plano (kg/ha) é convertida para a unidade do estoque (t direto; saco só com o peso do saco)', async () => {
    const { servico, planos } = await montar();
    await planos.salvar(ORG, { talhaoIds: ['q1'], operacao: 'adubacao', produto: 'MAP', doseProduto: 300, dataInicio: '2026-12-17', maquinaIds: ['tr'] } as never);
    cobertura = [dia('q1', 'tr', '2026-12-18', 50)];
    let [map] = await servico.estoque(ORG, AGORA);
    // Criado pelo plano em kg: 300 kg x 50 ha.
    expect(map).toMatchObject({ unidade: 'kg', usadoNaSafra: 15_000, unidadeDaDose: 'kg', semConversao: false });

    // Mesmo nome cadastrado de novo em toneladas: recusado (seria lido em kg).
    await expect(servico.comprar(ORG, NovaEntradaSchema.parse({ insumoId: null, novo: { nome: 'map', grupo: 'fertilizante', unidade: 't' }, quantidade: 10, precoUnitario: null, descricao: null }), AGORA)).rejects.toMatchObject({ response: { codigo: 'INSUMO_JA_EXISTE' } });

    // Para toneladas: sem compra nem lançamento não precisa de fator; a baixa passa a sair em t.
    await servico.editarInsumo(ORG, map!.id, { nome: 'MAP', grupo: 'fertilizante', unidade: 't', minimo: null, sementesPorUnidade: null, dosePorUnidade: null });
    [map] = await servico.estoque(ORG, AGORA);
    expect(map).toMatchObject({ unidade: 't', usadoNaSafra: 15 });
    const caderno = await servico.caderno(ORG, 'q1', AGORA);
    expect(caderno.manejos[0]!.insumos[0]).toMatchObject({ dose: 300, unidadeDose: 'kg/ha', total: 15, unidade: 't', doseNoEstoque: 0.3 });

    // Compra de 20 t e depois troca para sacos de 50 kg: precisa do fator, e tudo é convertido junto.
    await servico.comprar(ORG, NovaEntradaSchema.parse({ insumoId: map!.id, quantidade: 20, precoUnitario: 4000, descricao: null }), AGORA);
    await expect(servico.editarInsumo(ORG, map!.id, { nome: 'MAP', grupo: 'fertilizante', unidade: 'sc', minimo: null, sementesPorUnidade: null, dosePorUnidade: null })).rejects.toMatchObject({ response: { codigo: 'UNIDADE_PRECISA_DE_CONVERSAO' } });
    await servico.editarInsumo(ORG, map!.id, { nome: 'MAP', grupo: 'fertilizante', unidade: 'sc', fator: 20, minimo: null, sementesPorUnidade: null, dosePorUnidade: null });
    [map] = await servico.estoque(ORG, AGORA);
    // Sem o peso do saco o plano não dá baixa (nunca chuta): avisa.
    expect(map).toMatchObject({ unidade: 'sc', saldo: 400, precoMedio: 200, usadoNaSafra: 0, semConversao: true });
    await servico.editarInsumo(ORG, map!.id, { nome: 'MAP', grupo: 'fertilizante', unidade: 'sc', minimo: null, sementesPorUnidade: null, dosePorUnidade: 50 });
    [map] = await servico.estoque(ORG, AGORA);
    expect(map).toMatchObject({ saldo: 100, usadoNaSafra: 300, semConversao: false });
  });

  it('compra pode ser corrigida e apagada; insumo renomeado continua achado pelo plano', async () => {
    const { servico, planos } = await montar();
    await planos.salvar(ORG, { talhaoIds: ['q1'], operacao: 'pulverizacao', produto: 'Fox Xpro', doseProduto: 0.5, dataInicio: '2026-12-17', maquinaIds: ['pulv'] } as never);
    let [fox] = await servico.estoque(ORG, AGORA);
    await servico.comprar(ORG, NovaEntradaSchema.parse({ insumoId: fox!.id, quantidade: 1000, precoUnitario: 200, descricao: 'zero a mais' }), AGORA);
    [fox] = await servico.estoque(ORG, AGORA);
    const compra = fox!.movimentos.find((m) => m.tipo === 'entrada')!;
    expect(compra).toMatchObject({ quantidade: 1000, precoUnitario: 200 });
    await servico.editarCompra(ORG, compra.id, { dia: '2026-12-10', quantidade: 100, precoUnitario: 210, descricao: 'Nota 7710' }, AGORA);
    [fox] = await servico.estoque(ORG, AGORA);
    expect(fox).toMatchObject({ saldo: 100, precoMedio: 210 });

    await servico.editarInsumo(ORG, fox!.id, { nome: 'Fox Xpro 1L', grupo: 'defensivo', unidade: 'L', minimo: 20, sementesPorUnidade: null, dosePorUnidade: null });
    const estoque = await servico.estoque(ORG, AGORA);
    // Não criou outro "Fox Xpro": o nome antigo virou apelido.
    expect(estoque.map((i) => i.nome)).toEqual(['Fox Xpro 1L']);
    expect(estoque[0]).toMatchObject({ minimo: 20, previsto: 50 });

    await servico.apagarCompra(ORG, compra.id);
    expect((await servico.estoque(ORG, AGORA))[0]).toMatchObject({ saldo: null });
    await expect(servico.apagarCompra(ORG, compra.id)).rejects.toMatchObject({ response: { codigo: 'COMPRA_NAO_ENCONTRADA' } });
  });

  it('confirmação corrigida e confirmações ao mesmo tempo gravam uma só', async () => {
    const { servico, planos } = await montar();
    const plano = await planos.salvar(ORG, { talhaoIds: ['q1'], operacao: 'pulverizacao', produto: 'Fox Xpro', doseProduto: 0.5, dataInicio: '2026-12-17', maquinaIds: ['pulv'] } as never);
    const [fox] = await servico.estoque(ORG, AGORA);
    const confirmar = () => servico.lancar(ORG, 'u1', { talhaoId: 'q1', tipo: 'pulverizacao', dia: '2026-12-17', areaHa: 90, insumos: [{ insumoId: fox!.id, dose: 0.5 }], observacao: null, planoId: plano.id }, AGORA);
    const resultados = await Promise.allSettled([confirmar(), confirmar()]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    let caderno = await servico.caderno(ORG, 'q1', AGORA);
    expect(caderno.manejos).toHaveLength(1);
    const confirmacao = caderno.manejos[0]!;
    expect(confirmacao.insumos[0]).toMatchObject({ total: 45 });

    await servico.editarManejo(ORG, confirmacao.id, { talhaoId: 'q1', tipo: 'pulverizacao', dia: '2026-12-17', areaHa: 100, insumos: [{ insumoId: fox!.id, dose: 0.6 }], observacao: 'corrigido' }, AGORA);
    caderno = await servico.caderno(ORG, 'q1', AGORA);
    expect(caderno.manejos[0]).toMatchObject({ planoId: plano.id, observacao: 'corrigido' });
    expect(caderno.manejos[0]!.insumos[0]).toMatchObject({ total: 60 });
    await expect(servico.editarManejo(ORG, confirmacao.id, { talhaoId: 'q2', tipo: 'pulverizacao', dia: '2026-12-17', areaHa: 1, insumos: [], observacao: null }, AGORA)).rejects.toMatchObject({ response: { codigo: 'MANEJO_DE_OUTRO_TALHAO' } });
  });

  it('plano mais velho que a cobertura e sem medida não dá baixa nem conta custo', async () => {
    const { servico, planos } = await montar();
    // 2 de janeiro de 2027: o plano de julho passou dos 184 dias.
    const depois = Date.parse('2027-01-10T18:00:00Z');
    await planos.salvar(ORG, { talhaoIds: ['q1'], operacao: 'pulverizacao', produto: 'Fox Xpro', doseProduto: 0.5, dataInicio: '2026-07-02', maquinaIds: ['pulv'] } as never);
    const caderno = await servico.caderno(ORG, 'q1', depois);
    expect(caderno.manejos[0]).toMatchObject({ situacao: 'feito', areaFeitaHa: null });
    expect(caderno.manejos[0]!.insumos[0]).toMatchObject({ total: null });
    expect((await servico.estoque(ORG, depois))[0]).toMatchObject({ usadoNaSafra: 0, previsto: 0 });
  });

  describe('operações documentadas na John Deere', () => {
    const fungicida = {
      operacaoId: 'OP1',
      talhaoDeereId: 'D-Q1',
      tipo: 'pulverizacao' as const,
      inicio: '2026-12-17T12:00:00.000Z',
      fim: '2026-12-17T20:00:00.000Z',
      modificadoEm: '2026-12-17T21:00:00.000Z',
      cultura: null,
      areaHa: 80,
      insumos: [{ nome: 'Fox Xpro', grupo: 'defensivo' as const, dose: 0.48, total: 38.4, base: 'L' as const }],
      produtividadeKgHa: null,
      umidadePct: null,
      maquinaIds: ['pulv'],
      operadores: ['João'],
      comTotais: true,
    };

    it('a operação entra no caderno com a dose real e toma o lugar da estimativa do plano do mesmo serviço', async () => {
      const { servico, planos, daDeere } = await montar();
      await planos.salvar(ORG, { talhaoIds: ['q1', 'q2'], operacao: 'pulverizacao', produto: 'Fox Xpro', doseProduto: 0.5, dataInicio: '2026-12-16', maquinaIds: ['pulv'] } as never);
      cobertura = [dia('q1', 'pulv', '2026-12-17', 60)];
      await daDeere.gravar(ORG, '2026-07-01', [fungicida], ['OP1']);

      const caderno = await servico.caderno(ORG, 'q1', AGORA);
      expect(caderno.manejos).toHaveLength(1);
      expect(caderno.manejos[0]).toMatchObject({ origem: 'john-deere', situacao: 'feito', areaHa: 80, dia: '2026-12-17', maquinas: ['Pulverizador 4730'] });
      expect(caderno.manejos[0]!.insumos[0]).toMatchObject({ nome: 'Fox Xpro', dose: 0.48, total: 38.4, unidade: 'L', estimado: false });

      // Q2 segue com a estimativa do plano (nada documentado lá); no estoque, a baixa de Q1 é o total medido.
      expect((await servico.caderno(ORG, 'q2', AGORA)).manejos[0]).toMatchObject({ origem: 'plano' });
      const [fox] = await servico.estoque(ORG, AGORA);
      expect(fox).toMatchObject({ nome: 'Fox Xpro', usadoNaSafra: 38.4, estimadoNaSafra: 0 });
      expect((await servico.resumo(ORG, AGORA)).manejosDaJohnDeere).toBe(1);
    });

    it('plano já confirmado à mão no talhão: a operação aparece, mas não baixa o estoque de novo', async () => {
      const { servico, planos, daDeere } = await montar();
      const plano = await planos.salvar(ORG, { talhaoIds: ['q1'], operacao: 'pulverizacao', produto: 'Fox Xpro', doseProduto: 0.5, dataInicio: '2026-12-16', maquinaIds: ['pulv'] } as never);
      cobertura = [dia('q1', 'pulv', '2026-12-17', 100)];
      const [fox] = await servico.estoque(ORG, AGORA);
      await servico.lancar(ORG, 'u1', { talhaoId: 'q1', tipo: 'pulverizacao', dia: '2026-12-17', areaHa: 100, insumos: [{ insumoId: fox!.id, dose: 0.5 }], observacao: null, planoId: plano.id }, AGORA);
      await daDeere.gravar(ORG, '2026-07-01', [fungicida], ['OP1']);

      const caderno = await servico.caderno(ORG, 'q1', AGORA);
      expect(caderno.manejos.map((m) => m.origem).sort()).toEqual(['john-deere', 'manual']);
      expect((await servico.estoque(ORG, AGORA))[0]).toMatchObject({ usadoNaSafra: 50 });
    });
  });
});
