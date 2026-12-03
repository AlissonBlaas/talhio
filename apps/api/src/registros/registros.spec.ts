import { NovoRegistroSchema } from '@talhio/shared';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { usuarios } from '../banco/schema.js';
import type { TalhoesService } from '../talhoes/talhoes.service.js';
import { RegistrosRepository } from './registros.repository.js';
import { RegistrosService } from './registros.service.js';

const ORG = 'org-demo';
const quadrado = { type: 'Polygon' as const, coordinates: [[[-52.31, -31.71], [-52.3, -31.71], [-52.3, -31.7], [-52.31, -31.7], [-52.31, -31.71]]] };

describe('Registros de campo', () => {
  async function montar() {
    const db = await criarBancoDeTeste();
    await db.insert(usuarios).values([
      { id: 'u1', orgId: ORG, nome: 'Maurício', email: 'mauricio@x.com', senhaHash: 'x' },
      { id: 'u2', orgId: ORG, nome: 'Ana', email: 'ana@x.com', senhaHash: 'x' },
    ]);
    const talhoes = { listar: async () => [{ id: 't7', nome: 'Talhão 7', contorno: quadrado }] } as unknown as TalhoesService;
    return new RegistrosService(new RegistrosRepository(db), talhoes);
  }
  const novo = (extra: object = {}) => NovoRegistroSchema.parse({ categoria: 'daninha', texto: 'Buva em 3 reboleiras perto da cerca', lat: -31.705, lng: -52.305, precisaoM: 6, ...extra });

  it('descobre o talhão pelo ponto, guarda quem registrou e todos da fazenda veem', async () => {
    const servico = await montar();
    const criado = await servico.criar(ORG, 'u1', novo());
    expect(criado).toMatchObject({ categoria: 'daninha', talhaoId: 't7', talhaoNome: 'Talhão 7', autorNome: 'Maurício', meu: true, precisaoM: 6 });
    const fora = await servico.criar(ORG, 'u1', novo({ lat: -31.6, texto: 'Erosão na estrada' }));
    expect(fora).toMatchObject({ talhaoId: null, talhaoNome: null });
    const deOutra = await servico.listar(ORG, 'u2');
    expect(deOutra.map((r) => r.meu)).toEqual([false, false]);
    expect(await servico.listar('org-b', 'u2')).toEqual([]);
  });

  it('observação curta demais é recusada no contrato', () => {
    expect(NovoRegistroSchema.safeParse({ categoria: 'praga', texto: ' a ', lat: 0, lng: 0 }).success).toBe(false);
  });

  it('só quem registrou ou o administrador apaga', async () => {
    const servico = await montar();
    const { id } = await servico.criar(ORG, 'u1', novo());
    await expect(servico.apagar(ORG, 'u2', 'leitura', id)).rejects.toMatchObject({ response: { codigo: 'REGISTRO_DE_OUTRA_PESSOA' } });
    await servico.apagar(ORG, 'u2', 'admin', id);
    expect(await servico.listar(ORG, 'u1')).toEqual([]);
    await expect(servico.apagar(ORG, 'u1', 'leitura', id)).rejects.toMatchObject({ response: { codigo: 'REGISTRO_NAO_ENCONTRADO' } });
  });

  it('para a IA: o texto como foi escrito, quem, quando e o talhão, sem coordenadas; filtra por período e talhão', async () => {
    const servico = await montar();
    await servico.criar(ORG, 'u1', novo());
    await servico.criar(ORG, 'u2', novo({ lat: -31.6, categoria: 'praga', texto: 'Lagarta na beira da estrada' }));
    const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const tudo = await servico.paraAIa(ORG, hoje, hoje);
    expect(tudo.registros).toHaveLength(2);
    expect(JSON.stringify(tudo)).not.toMatch(/-31\.|-52\./);
    const doTalhao = await servico.paraAIa(ORG, hoje, hoje, 'talhão 7');
    expect(doTalhao.registros).toMatchObject([{ tipo: 'Planta daninha', ondeFoi: 'Talhão 7', quemRegistrou: 'Maurício', observacao: 'Buva em 3 reboleiras perto da cerca', dia: hoje }]);
    expect((await servico.paraAIa(ORG, '2020-01-01', '2020-01-31')).registros).toEqual([]);
  });
});
