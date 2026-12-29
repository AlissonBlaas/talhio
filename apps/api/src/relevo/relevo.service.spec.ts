import { abrirRegiao, altitudeEm, aumentoSugerido, corDaAltitude, pesoNaBorda, RelevoSchema, type Talhao } from '@talhio/shared';
import type { TalhoesService } from '../talhoes/talhoes.service.js';
import { arquivoDoCopernicus, type FonteDeRelevo, type PedidoDeAltitudes } from './fonte-de-relevo.js';
import { regioesDosTalhoes, RelevoService } from './relevo.service.js';

const quadrado = (id: string, lng: number, lat: number, lado = 0.01) =>
  ({ id, areaHa: 100, contorno: { type: 'Polygon', coordinates: [[[lng, lat], [lng + lado, lat], [lng + lado, lat + lado], [lng, lat + lado], [lng, lat]]] } }) as unknown as Talhao;

/** Um plano inclinado: 100 m na longitude -53 e 1 m a mais a cada 0,01 grau para leste. */
const RAMPA = (lng: number) => 100 + (lng + 53) * 100;
const rampa = () => {
  const pedidos: PedidoDeAltitudes[] = [];
  const fonte: FonteDeRelevo = {
    ler: async (p) => {
      pedidos.push(p);
      return Float32Array.from({ length: p.colunas * p.linhas }, (_, i) => RAMPA(p.oeste + (i % p.colunas) * p.passo));
    },
  };
  return { fonte, pedidos };
};
const servico = (talhoes: Talhao[], fonte: FonteDeRelevo) => new RelevoService({ listar: async () => talhoes } as unknown as TalhoesService, fonte);

describe('RelevoService', () => {
  it('dá a altitude média, a menor e a maior de cada talhão e uma grade que o aplicativo consegue abrir', async () => {
    const { fonte } = rampa();
    const relevo = RelevoSchema.parse(await servico([quadrado('a', -53, -33), quadrado('b', -52.95, -33)], fonte).daFazenda('org'));
    const [a, b] = relevo.talhoes;
    expect(a!.mediaM).toBeCloseTo(100.5, 0);
    expect(b!.mediaM).toBeCloseTo(105.5, 0);
    expect(a!.minM).toBeLessThan(a!.mediaM);
    expect(a!.maxM).toBeGreaterThan(a!.mediaM);
    expect(relevo.regioes).toHaveLength(1);
    expect(altitudeEm(abrirRegiao(relevo.regioes[0]!), -52.97, -32.995)).toBeCloseTo(103, 0);
    expect(relevo.escala.baixoM).toBeLessThanOrEqual(101);
    expect(relevo.escala.altoM).toBeGreaterThanOrEqual(105);
  });

  it('separa áreas distantes, junta as vizinhas e lê cada região uma vez só', async () => {
    const talhoes = [quadrado('a', -53, -33), quadrado('b', -52.96, -33), quadrado('longe', -51, -31)];
    expect(regioesDosTalhoes(talhoes)).toHaveLength(2);
    const { fonte, pedidos } = rampa();
    const relevo = servico(talhoes, fonte);
    await relevo.daFazenda('org');
    await relevo.daFazenda('org');
    expect(pedidos).toHaveLength(2);
  });

  it('talhão menor que a distância entre pontos usa a altitude do meio dele', async () => {
    const { fonte } = rampa();
    const relevo = await servico([quadrado('mini', -52.99501, -33.00001, 0.00005)], fonte).daFazenda('org');
    expect(relevo.talhoes[0]!.mediaM).toBeCloseTo(100.5, 1);
  });

  it('fazenda sem talhão devolve vazio; fonte fora do ar vira 503 e o pedido seguinte tenta de novo', async () => {
    expect((await servico([], rampa().fonte).daFazenda('org')).regioes).toEqual([]);
    let vezes = 0;
    const boa = rampa().fonte;
    const relevo = servico([quadrado('a', -53, -33)], { ler: (p) => (vezes++ === 0 ? Promise.reject(new Error('fora')) : boa.ler(p)) });
    await expect(relevo.daFazenda('org')).rejects.toMatchObject({ response: { codigo: 'RELEVO_INDISPONIVEL' } });
    expect((await relevo.daFazenda('org')).talhoes).toHaveLength(1);
  });
});

describe('contas do relevo', () => {
  it('o arquivo do Copernicus é o do canto sudoeste do quadrado', () => {
    expect(arquivoDoCopernicus(-34, -54)).toContain('S34_00_W054_00_DEM.tif');
    expect(arquivoDoCopernicus(5, 7)).toContain('N05_00_E007_00_DEM.tif');
  });

  it('baixo é azul, alto é vermelho e o relevo some na borda', () => {
    const escala = { baixoM: 3, altoM: 15 };
    expect(corDaAltitude(0, escala)).toEqual([33, 71, 199]);
    expect(corDaAltitude(99, escala)).toEqual([214, 41, 33]);
    const grade = { oeste: 0, norte: 1, passoLng: 0.01, passoLat: 0.01, colunas: 101, linhas: 101, baseM: 0, alturas: new Float32Array(101 * 101) };
    expect(pesoNaBorda(grade, 0.5, 0.5, 0.1)).toBe(1);
    expect(pesoNaBorda(grade, 0, 0.5, 0.1)).toBe(0);
  });

  it('fazenda plana é aumentada, coxilha quase não', () => {
    const regiao = { oeste: -53, norte: -33, passoLng: 1 / 3600, passoLat: 1 / 3600, colunas: 750, linhas: 600, baseM: 8, diferencas: [] };
    expect(aumentoSugerido({ regioes: [regiao], escala: { baixoM: 3, altoM: 15 } })).toBe(30);
    expect(aumentoSugerido({ regioes: [regiao], escala: { baixoM: 300, altoM: 480 } })).toBe(2);
  });
});
