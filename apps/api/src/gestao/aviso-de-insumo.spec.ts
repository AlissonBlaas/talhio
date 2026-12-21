import type { ProvedorMaquinas } from '@talhio/deere';
import { NovaEntradaSchema, type InsumoDoEstoque } from '@talhio/shared';
import type { AjustesRepository } from '../ajustes/ajustes.repository.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import type { Banco } from '../banco/banco.js';
import type { Config } from '../core/config.js';
import type { DemonstracaoService } from '../demonstracao/demonstracao.service.js';
import { NotificacoesRepository, type NovaNotificacao } from '../notificacoes/notificacoes.repository.js';
import type { NotificacoesService } from '../notificacoes/notificacoes.service.js';
import { PlanosRepository } from '../planos/planos.repository.js';
import type { TalhoesService } from '../talhoes/talhoes.service.js';
import type { WhatsappService } from '../whatsapp/whatsapp.service.js';
import { avisoDoInsumo, textoDoAvisoDeInsumo } from './aviso-de-insumo.js';
import { AvisoDeInsumoService } from './aviso-de-insumo.service.js';
import { GestaoRepository } from './gestao.repository.js';
import { GestaoService } from './gestao.service.js';

const ORG = 'org-demo';
/** 18/12/2026, 15h em Brasília. */
const AGORA = new Date('2026-12-18T18:00:00Z');
const HORA = 3_600_000;

const insumo = (campos: Partial<InsumoDoEstoque>): InsumoDoEstoque => ({
  id: 'i1', nome: 'Fox Xpro', grupo: 'defensivo', unidade: 'L', saldo: 100, minimo: null, precoMedio: null, sementesPorUnidade: null, usadoNaSafra: 0, estimadoNaSafra: 0, previsto: 0, movimentos: [], ...campos,
});

describe('Aviso de insumo acabando: textos', () => {
  it('diz o que falta, o que acabou e o que está abaixo do mínimo', () => {
    expect(avisoDoInsumo(insumo({ saldo: 70, previsto: 120 }))).toEqual({ titulo: 'Vai faltar: Fox Xpro', texto: 'Tem 70 L e os planos ainda vão usar 120 L. Faltam 50 L.', severidade: 'alta' });
    expect(avisoDoInsumo(insumo({ saldo: 0 }))).toMatchObject({ titulo: 'Acabou: Fox Xpro', severidade: 'alta' });
    expect(avisoDoInsumo(insumo({ saldo: 30, minimo: 80 }))).toEqual({ titulo: 'Estoque baixo: Fox Xpro', texto: 'Tem 30 L, abaixo do mínimo de 80 L.', severidade: 'media' });
  });

  it('a mensagem do grupo só lista quem está em falta', () => {
    expect(textoDoAvisoDeInsumo([insumo({ saldo: 500 })])).toBeNull();
    const texto = textoDoAvisoDeInsumo([insumo({ saldo: 70, previsto: 120 }), insumo({ id: 'i2', nome: 'Glifosato', saldo: 500 })])!;
    expect(texto).toContain('📦 *Insumo acabando*');
    expect(texto).toContain('• *Fox Xpro*: saldo: 70 L · os planos ainda vão usar 120 L ⚠️ faltam 50 L');
    expect(texto).not.toContain('Glifosato');
  });
});

describe('Aviso de insumo acabando', () => {
  let db: Banco;
  let grupo: { id: string; nome: string } | null;
  let avisoNoGrupo: boolean;
  const enviados: string[] = [];
  const emitidos: NovaNotificacao[] = [];

  async function montar() {
    db = await criarBancoDeTeste();
    const talhoes = { listar: async () => [{ id: 'q1', nome: 'Q1', grupo: null, areaHa: 100 }], coberturaPorDia: async () => [], copiasNaDeere: async () => new Map() } as unknown as TalhoesService;
    const provedor = { listarMaquinas: async () => [] } as unknown as ProvedorMaquinas;
    const repositorio = new GestaoRepository(db);
    const planos = new PlanosRepository(db);
    const gestao = new GestaoService(repositorio, planos, talhoes, provedor);
    const notificacoes = new NotificacoesRepository(db);
    const servico = { emitir: async (orgId: string, n: NovaNotificacao) => (await notificacoes.criar(orgId, n)) && (emitidos.push(n), true) } as unknown as NotificacoesService;
    const whatsapp = { estado: async () => ({ grupo }), notificarGrupo: async (_org: string, texto: string) => void enviados.push(texto) } as unknown as WhatsappService;
    const ajustes = { ler: async () => ({ avisoDeInsumoNoGrupo: avisoNoGrupo }) } as unknown as AjustesRepository;
    const demonstracao = { ehDemo: () => false } as unknown as DemonstracaoService;
    const aviso = new AvisoDeInsumoService({} as Config, gestao, repositorio, notificacoes, servico, whatsapp, ajustes, demonstracao);
    return { gestao, planos, notificacoes, aviso };
  }

  beforeEach(() => {
    grupo = { id: 'g', nome: 'Granja' };
    avisoNoGrupo = true;
    enviados.length = 0;
    emitidos.length = 0;
  });

  async function comFalta() {
    const m = await montar();
    await m.planos.salvar(ORG, { talhaoIds: ['q1'], operacao: 'pulverizacao', produto: 'Fox Xpro', doseProduto: 1.2, dataInicio: '2026-12-20', maquinaIds: [] } as never);
    const [fox] = await m.gestao.estoque(ORG, AGORA.getTime());
    await m.gestao.comprar(ORG, NovaEntradaSchema.parse({ insumoId: fox!.id, quantidade: 70, precoUnitario: null, descricao: null }), AGORA.getTime());
    return { ...m, foxId: fox!.id };
  }

  it('avisa uma vez por push e no grupo, e fecha o aviso quando a compra cobre', async () => {
    const { aviso, gestao, notificacoes, foxId } = await comFalta();
    const novos = await aviso.verificar(ORG, AGORA);
    expect(novos.map((i) => i.nome)).toEqual(['Fox Xpro']);
    expect(emitidos[0]).toMatchObject({ chave: `insumo:${foxId}`, tipo: 'combustivel-baixo', destino: 'estoque', titulo: 'Vai faltar: Fox Xpro', texto: 'Tem 70 L e os planos ainda vão usar 120 L. Faltam 50 L.' });
    expect(enviados).toHaveLength(1);
    const [lista] = await notificacoes.listar(ORG, 10);
    expect(lista).toMatchObject({ destino: 'estoque', resolvidaEm: null, maquinaId: null });

    // Rodada seguinte: continua em falta, mas já avisou.
    expect(await aviso.verificar(ORG, new Date(AGORA.getTime() + HORA))).toEqual([]);
    expect(emitidos).toHaveLength(1);

    await gestao.comprar(ORG, NovaEntradaSchema.parse({ insumoId: foxId, quantidade: 100, precoUnitario: null, descricao: null }), AGORA.getTime());
    await aviso.verificar(ORG, new Date(AGORA.getTime() + 2 * HORA));
    expect((await notificacoes.listar(ORG, 10))[0]!.resolvidaEm).not.toBeNull();
  });

  it('sem grupo ou com o ajuste desligado, só a notificação', async () => {
    const { aviso } = await comFalta();
    avisoNoGrupo = false;
    expect(await aviso.verificar(ORG, AGORA)).toHaveLength(1);
    expect(enviados).toEqual([]);
  });

  it('as categorias desligadas separam insumo de combustível', async () => {
    const { aviso, notificacoes } = await comFalta();
    await aviso.verificar(ORG, AGORA);
    await notificacoes.criar(ORG, { id: 'c1', chave: 'combustivel-baixo:m1', tipo: 'combustivel-baixo', severidade: 'media', maquinaId: 'm1', maquinaNome: 'T1', titulo: 'Combustível baixo: T1', texto: 'x' });
    expect((await notificacoes.listar(ORG, 10, null, ['insumo'])).map((n) => n.id)).toEqual(['c1']);
    expect((await notificacoes.listar(ORG, 10, null, ['combustivel-baixo'])).map((n) => n.titulo)).toEqual(['Vai faltar: Fox Xpro']);
  });

  it('não roda de madrugada', async () => {
    const { aviso } = await comFalta();
    await aviso.rodar(new Date('2026-12-18T05:00:00Z')); // 2h em Brasília
    expect(emitidos).toEqual([]);
    await aviso.rodar(AGORA);
    expect(emitidos).toHaveLength(1);
  });
});
