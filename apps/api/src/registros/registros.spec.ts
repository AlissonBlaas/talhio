import { NovoRegistroSchema } from '@talhio/shared';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { usuarios } from '../banco/schema.js';
import type { TalhoesService } from '../talhoes/talhoes.service.js';
import { ArmazemEmMemoria, SemArmazem, type ArmazemDeFotos } from './armazem-de-fotos.js';
import { RegistrosRepository } from './registros.repository.js';
import { RegistrosService } from './registros.service.js';

const ORG = 'org-demo';
const quadrado = { type: 'Polygon' as const, coordinates: [[[-52.31, -31.71], [-52.3, -31.71], [-52.3, -31.7], [-52.31, -31.7], [-52.31, -31.71]]] };

describe('Registros de campo', () => {
  async function montar(fotos: ArmazemDeFotos = new ArmazemEmMemoria()) {
    const db = await criarBancoDeTeste();
    await db.insert(usuarios).values([
      { id: 'u1', orgId: ORG, nome: 'Maurício', email: 'mauricio@x.com', senhaHash: 'x' },
      { id: 'u2', orgId: ORG, nome: 'Ana', email: 'ana@x.com', senhaHash: 'x' },
    ]);
    const talhoes = { listar: async () => [{ id: 't7', nome: 'Talhão 7', contorno: quadrado }] } as unknown as TalhoesService;
    return new RegistrosService(new RegistrosRepository(db), talhoes, fotos);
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
  it('fitotoxidade: o aplicativo antigo recebe "outro" em categoria, o novo lê o tipo', async () => {
    const servico = await montar();
    const criado = await servico.criar(ORG, 'u1', novo({ categoria: 'fitotoxidade', texto: 'Folha amarelada depois da aplicação' }));
    expect(criado).toMatchObject({ categoria: 'outro', tipo: 'fitotoxidade', temFoto: false });
    const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    expect((await servico.paraAIa(ORG, hoje, hoje)).registros[0]).toMatchObject({ tipo: 'Fitotoxidade' });
  });

  describe('foto', () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
    const comFoto = (bytes: Buffer = jpeg) => novo({ foto: bytes.toString('base64') });

    it('guarda fora do banco, devolve só à fazenda dona e apaga junto com o registro', async () => {
      const fotos = new ArmazemEmMemoria();
      const servico = await montar(fotos);
      const criado = await servico.criar(ORG, 'u1', comFoto());
      expect(criado.temFoto).toBe(true);
      expect([...fotos.fotos.keys()]).toEqual([`${ORG}/${criado.id}.jpg`]);
      expect(Buffer.from(await servico.foto(ORG, criado.id)).equals(jpeg)).toBe(true);
      await expect(servico.foto('org-b', criado.id)).rejects.toMatchObject({ response: { codigo: 'FOTO_NAO_ENCONTRADA' } });
      expect((await servico.listar(ORG, 'u2'))[0]).toMatchObject({ temFoto: true });
      await servico.apagar(ORG, 'u1', 'leitura', criado.id);
      expect(fotos.fotos.size).toBe(0);
    });

    it('várias fotos do mesmo problema: guarda cada uma, devolve por índice e apaga todas junto', async () => {
      const fotos = new ArmazemEmMemoria();
      const servico = await montar(fotos);
      const outra = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 9)]);
      const criado = await servico.criar(ORG, 'u1', novo({ fotos: [jpeg.toString('base64'), outra.toString('base64'), jpeg.toString('base64')] }));
      expect(criado).toMatchObject({ temFoto: true, qtdFotos: 3 });
      expect([...fotos.fotos.keys()].sort()).toEqual([`${ORG}/${criado.id}-1.jpg`, `${ORG}/${criado.id}-2.jpg`, `${ORG}/${criado.id}.jpg`].sort());
      expect(Buffer.from(await servico.foto(ORG, criado.id, 1)).equals(outra)).toBe(true);
      await expect(servico.foto(ORG, criado.id, 3)).rejects.toMatchObject({ response: { codigo: 'FOTO_NAO_ENCONTRADA' } });
      expect((await servico.listar(ORG, 'u2'))[0]).toMatchObject({ qtdFotos: 3 });
      await servico.apagar(ORG, 'u1', 'leitura', criado.id);
      expect(fotos.fotos.size).toBe(0);
    });

    it('uma foto ruim entre várias recusa o registro inteiro, sem gravar nada', async () => {
      const fotos = new ArmazemEmMemoria();
      const servico = await montar(fotos);
      await expect(servico.criar(ORG, 'u1', novo({ fotos: [jpeg.toString('base64'), Buffer.alloc(300, 1).toString('base64')] }))).rejects.toMatchObject({ response: { codigo: 'FOTO_INVALIDA' } });
      expect(await servico.listar(ORG, 'u1')).toEqual([]);
      expect(fotos.fotos.size).toBe(0);
    });

    it('registro sem foto não tem o que devolver', async () => {
      const servico = await montar();
      const { id } = await servico.criar(ORG, 'u1', novo());
      await expect(servico.foto(ORG, id)).rejects.toMatchObject({ response: { codigo: 'FOTO_NAO_ENCONTRADA' } });
    });

    it('recusa o que não é JPEG e o que passa do tamanho, sem gravar registro', async () => {
      const servico = await montar();
      await expect(servico.criar(ORG, 'u1', comFoto(Buffer.alloc(300, 1)))).rejects.toMatchObject({ response: { codigo: 'FOTO_INVALIDA' } });
      const grande = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(3 * 1024 * 1024)]);
      await expect(servico.criar(ORG, 'u1', { ...novo(), foto: grande.toString('base64') })).rejects.toMatchObject({ response: { codigo: 'FOTO_GRANDE_DEMAIS' } });
      expect(await servico.listar(ORG, 'u1')).toEqual([]);
    });

    it('servidor sem armazém: avisa que não tem foto e recusa a foto; registro sem foto segue normal', async () => {
      const servico = await montar(new SemArmazem());
      expect(servico.fotosDisponiveis()).toBe(false);
      await expect(servico.criar(ORG, 'u1', comFoto())).rejects.toMatchObject({ response: { codigo: 'FOTOS_INDISPONIVEIS' } });
      expect(await servico.criar(ORG, 'u1', novo())).toMatchObject({ temFoto: false });
    });

    it('armazém que falha: o registro é desfeito e a pessoa fica sabendo', async () => {
      const fotos = new ArmazemEmMemoria();
      fotos.guardar = async () => {
        throw new Error('bucket fora do ar');
      };
      const servico = await montar(fotos);
      await expect(servico.criar(ORG, 'u1', comFoto())).rejects.toMatchObject({ response: { codigo: 'FOTO_NAO_GUARDADA' } });
      expect(await servico.listar(ORG, 'u1')).toEqual([]);
    });
  });
});
