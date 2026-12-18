import type { ProvedorMaquinas } from '@talhio/deere';
import { NovaEntradaSchema } from '@talhio/shared';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import type { Banco } from '../banco/banco.js';
import { usuarios } from '../banco/schema.js';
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
    } as unknown as TalhoesService;
    const provedor = { listarMaquinas: async () => [{ id: 'pulv', nome: 'Pulverizador 4730' }, { id: 'tr', nome: 'Trator 8270R' }] } as unknown as ProvedorMaquinas;
    const planos = new PlanosRepository(db);
    return { servico: new GestaoService(new GestaoRepository(db), planos, talhoes, provedor), planos };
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
    // 320 mil x 48 ha / 5 milhões por saco = 3,1 sacos.
    expect(caderno.manejos[0]).toMatchObject({ origem: 'manual', planoId: plano.id, autor: 'Maurício', titulo: 'Soja TMG 7063' });
    expect(caderno.manejos[0]!.insumos[0]).toMatchObject({ total: 3.1, estimado: false, custo: 775 });
    await expect(servico.lancar(ORG, 'u1', { talhaoId: 'q2', tipo: 'plantio', dia: '2026-11-11', areaHa: null, insumos: [], observacao: null, planoId: plano.id }, AGORA)).rejects.toMatchObject({ response: { codigo: 'PLANO_JA_CONFIRMADO' } });
  });

  it('área feita do dia vem da cobertura; sem passada, nula', async () => {
    const { servico } = await montar();
    cobertura = [dia('q1', 'pulv', '2026-12-18', 25)];
    expect(await servico.areaFeita(ORG, 'q1', '2026-12-18')).toEqual({ talhaoId: 'q1', dia: '2026-12-18', areaHa: 25, areaDoTalhaoHa: 100, maquinas: ['Pulverizador 4730'] });
    expect((await servico.areaFeita(ORG, 'q2', '2026-12-18')).areaHa).toBeNull();
    await expect(servico.lancar(ORG, 'u1', { talhaoId: 'q1', tipo: 'observacao', dia: '2026-12-25', areaHa: null, insumos: [], observacao: 'Percevejo' }, AGORA)).rejects.toMatchObject({ response: { codigo: 'MANEJO_NO_FUTURO' } });
  });
});
