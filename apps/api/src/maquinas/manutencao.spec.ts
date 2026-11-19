import { Test } from '@nestjs/testing';
import { FakeProvedor } from '@talhio/deere';
import { BANCO } from '../banco/banco.module.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { EscalaRepository } from '../escala/escala.repository.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { LarguraImplementoRepository } from '../integracoes/deere/largura-implemento.repository.js';
import { TalhoesRepository } from '../talhoes/talhoes.repository.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { MaquinasService } from './maquinas.service.js';
import { ManutencaoRepository } from './manutencao.repository.js';

describe('manutenção por horas de motor', () => {
  let maquinas: MaquinasService;
  const ID = 'm-7r330';

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      providers: [MaquinasService, ManutencaoRepository, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor(() => new Date('2026-11-10T15:00:00.000Z')) }],
    }).compile();
    maquinas = modulo.get(MaquinasService);
  });

  it('sem cadastro, a máquina sai sem manutenção', async () => {
    expect((await maquinas.buscar('org-demo', ID)).manutencao).toBeNull();
  });

  it('"fiz agora": a última vale no horímetro atual e a próxima é ele mais o intervalo', async () => {
    const antes = await maquinas.buscar('org-demo', ID);
    const m = await maquinas.definirManutencao('org-demo', ID, { intervaloH: 250 });
    expect(m.manutencao).toEqual({ intervaloH: 250, feitaComH: antes.horimetro, proximaComH: antes.horimetro! + 250, faltamH: 250 });
  });

  it('com o horímetro da última informado, calcula quanto falta (negativo = vencida)', async () => {
    const { horimetro } = await maquinas.buscar('org-demo', ID);
    const quase = await maquinas.definirManutencao('org-demo', ID, { intervaloH: 500, feitaComH: horimetro! - 480 });
    expect(quase.manutencao).toMatchObject({ proximaComH: horimetro! + 20, faltamH: 20 });
    const vencida = await maquinas.definirManutencao('org-demo', ID, { intervaloH: 500, feitaComH: horimetro! - 530 });
    expect(vencida.manutencao?.faltamH).toBe(-30);
    // As outras máquinas e as outras fazendas não ganham cadastro.
    expect((await maquinas.listar('org-demo')).filter((x) => x.manutencao).map((x) => x.id)).toEqual([ID]);
    expect((await maquinas.listar('org-outra')).every((x) => x.manutencao === null)).toBe(true);
  });

  it('intervalo nulo apaga, e máquina de fora não é achada', async () => {
    expect((await maquinas.definirManutencao('org-demo', ID, { intervaloH: null })).manutencao).toBeNull();
    await expect(maquinas.definirManutencao('org-demo', 'nao-existe', { intervaloH: 250 })).rejects.toMatchObject({ response: { codigo: 'MAQUINA_NAO_ENCONTRADA' } });
  });
});
