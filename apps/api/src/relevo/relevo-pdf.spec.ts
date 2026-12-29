import { abrirPontosDaAgua, AguaSchema, PONTO_DA_AGUA, textoDaAgua, type Talhao } from '@talhio/shared';

import type { TalhoesService } from '../talhoes/talhoes.service.js';
import { AGUA, AguaService, classificar, ESCONDIDO, FECHADO, MOLHADO, pontosEscondidos, SECO } from './agua.service.js';
import type { ImagensDeSatelite, Passagem } from './imagem-de-satelite.js';
import { molduraDoMapa, png } from './relevo-pdf.js';
import { RelevoPdfService } from './relevo-pdf.service.js';
import { RelevoService } from './relevo.service.js';
import { grausParaUtm, quadradoDoSatelite } from './utm.js';

const quadrado = (id: string, lng: number, lat = -33, lado = 0.01) =>
  ({ id, nome: `POTREIRO 1 - ${id}`, areaHa: 100, contorno: { type: 'Polygon', coordinates: [[[lng, lat], [lng + lado, lat], [lng + lado, lat + lado], [lng, lat + lado], [lng, lat]]] } }) as unknown as Talhao;
const HOJE = new Date('2026-12-29T15:00:00Z');
const caixa = { oeste: -53.01, sul: -33.01, leste: -52.97, norte: -32.98 };
const [A, B] = [quadrado('a', -53), quadrado('b', -52.985)];

/** Metade oeste (talhão a) com água, metade leste (b) com planta fechada. `nublados` = dias em que tudo é nuvem. */
const satelite = (dias: string[], nublados: string[] = []) => {
  const lidas: string[] = [];
  const imagens: ImagensDeSatelite = {
    passagens: async (_lng, _lat, de, ate) => dias.filter((d) => d >= de && d <= ate).map((dia): Passagem => ({ dia, pasta: dia })),
    ler: async ({ dia }, leitura, q) => {
      lidas.push(`${dia} ${leitura}`);
      const camada = (oeste: number, leste: number) => Uint16Array.from({ length: q.colunas * q.linhas }, (_, i) => (q.oeste + (i % q.colunas) * q.passoLng < -52.988 ? oeste : leste));
      if (leitura === 'SCL') return [nublados.includes(dia) ? camada(9, 9) : camada(6, 4)];
      if (leitura === 'TCI') return [camada(30, 60), camada(50, 120), camada(90, 40)];
      return [{ B03: camada(900, 700), B04: camada(700, 300), B08: camada(500, 4000), B11: camada(200, 1500) }[leitura]];
    },
  };
  return { imagens, lidas };
};

describe('água na imagem de satélite', () => {
  it('escolhe a imagem mais nova sem nuvem e diz quanto de cada talhão tem água', async () => {
    const { imagens, lidas } = satelite(['2026-12-28', '2026-12-26', '2026-12-20'], ['2026-12-28']);
    const servico = new AguaService(imagens);
    const agua = await servico.daRegiao([A, B], caixa, HOJE);
    expect(agua!.dia).toBe('2026-12-26');
    expect(agua!.vistoPct).toBe(100);
    expect(agua!.porTalhao.get('a')).toEqual({ aguaPct: 100, molhadoPct: 0, fechadoPct: 0 });
    expect(agua!.porTalhao.get('b')).toEqual({ aguaPct: 0, molhadoPct: 0, fechadoPct: 100 });
    expect(lidas.some((l) => l.startsWith('2026-12-20'))).toBe(false);
    const antes = lidas.length;
    await servico.daRegiao([A, B], caixa, HOJE);
    expect(lidas).toHaveLength(antes);
  });

  it('só nuvem nos últimos dias: nulo, nunca "sem água"', async () => {
    expect(await new AguaService(satelite(['2026-12-28'], ['2026-12-28']).imagens).daRegiao([A], caixa, HOJE)).toBeNull();
  });

  it('separa água, solo molhado, planta fechada e seco', () => {
    expect(classificar(900, 700, 500, 200)).toBe(AGUA);
    expect(classificar(700, 800, 1200, 1000)).toBe(MOLHADO);
    expect(classificar(700, 300, 4000, 1500)).toBe(FECHADO);
    expect(classificar(900, 1500, 2200, 3000)).toBe(SECO);
  });

  it('sombra longe de nuvem é lavoura alagada, e sem leitura é escondido', () => {
    const classes = new Uint16Array(100).fill(3);
    classes[0] = 0;
    const escondidos = pontosEscondidos(classes, 10, 10);
    expect([escondidos[0], escondidos[55]]).toEqual([1, 0]);
    expect(ESCONDIDO).toBe(3);
  });
});

describe('contas do mapa', () => {
  it('acha o quadrado do satélite e as coordenadas em metros', () => {
    expect(quadradoDoSatelite(-52.95, -33)).toBe('22/H/CJ');
    expect(quadradoDoSatelite(-47.5, -15.8)).toBe('23/L/KC');
    // Brasília fica na zona 23, mas a imagem dela é publicada na 22.
    expect(quadradoDoSatelite(-47.9, -15.8, 22)).toBe('22/L/HH');
    const [leste, norte] = grausParaUtm(-51, 0, 22);
    expect([leste, norte]).toEqual([500_000, 0]);
    // Conferido com o PROJ (EPSG:32722).
    const [l, n] = grausParaUtm(-52.95, -33, 22);
    expect(l).toBeCloseTo(317824.71, 0);
    expect(n).toBeCloseTo(6347024.24, 0);
  });

  it('a folha acompanha a fazenda e os talhões cabem dentro dela', () => {
    const larga = molduraDoMapa([quadrado('a', -53), quadrado('b', -52.5)]);
    const alta = molduraDoMapa([quadrado('a', -53), quadrado('b', -53, -32.5)]);
    expect(larga.papel[1]).toBeLessThan(alta.papel[1]);
    expect(larga.caixa.oeste).toBeLessThan(-53);
    expect(larga.caixa.leste).toBeGreaterThan(-52.49);
    expect(alta.caixa.norte).toBeGreaterThan(-32.49);
  });
});

describe('PDF do relevo e da água', () => {
  const montar = (talhoes: Talhao[], imagens: ImagensDeSatelite, foto: () => Promise<Buffer> = async () => png(new Uint8Array(12), 2, 2)) => {
    const daFazenda = { listar: async () => talhoes } as unknown as TalhoesService;
    const relevo = new RelevoService(daFazenda, { ler: async (p) => Float32Array.from({ length: p.colunas * p.linhas }, (_, i) => 5 + (i % p.colunas) / 50) });
    return new RelevoPdfService(daFazenda, relevo, new AguaService(imagens), { ler: async (c) => [{ foto: await foto(), ...c }] });
  };

  it('sai com o relevo, a água e as duas listas; sem a imagem da água, sai sem o mapa dela', async () => {
    const paginas = (b: Buffer) => b.toString('latin1').match(/\/Type \/Page\b(?!s)/g)!.length;
    const completo = await montar([A, B], satelite(['2026-12-26']).imagens).gerar('org', HOJE);
    expect(completo.subarray(0, 5).toString()).toBe('%PDF-');
    expect(paginas(completo)).toBe(3);
    const fora: ImagensDeSatelite = { passagens: () => Promise.reject(new Error('fora')), ler: () => Promise.reject(new Error('fora')) };
    expect(paginas(await montar([A, B], fora).gerar('org', HOJE))).toBe(2);
  });

  it('a camada da água leva só os pontos dentro dos talhões e os mesmos números do PDF', async () => {
    const agua = AguaSchema.parse(await montar([A, B], satelite(['2026-12-26']).imagens).agua('org', HOJE));
    const [regiao] = agua.regioes;
    expect(regiao!.dia).toBe('2026-12-26');
    const pontos = abrirPontosDaAgua(regiao!);
    expect(new Set(pontos)).toEqual(new Set([PONTO_DA_AGUA.FORA, PONTO_DA_AGUA.AGUA, PONTO_DA_AGUA.FECHADO]));
    expect(pontos[0]).toBe(PONTO_DA_AGUA.FORA);
    expect(agua.talhoes.map((t) => [t.talhaoId, textoDaAgua(t.agua)])).toEqual([['a', '100%'], ['b', 'fechada']]);
    expect((await montar([A], satelite([]).imagens).agua('org', HOJE)).regioes).toEqual([]);
    const fora: ImagensDeSatelite = { passagens: () => Promise.reject(new Error('fora')), ler: () => Promise.reject(new Error('fora')) };
    await expect(montar([A], fora).agua('org', HOJE)).rejects.toMatchObject({ response: { codigo: 'AGUA_INDISPONIVEL' } });
  });

  it('sem talhão e sem a foto de fundo responde com o motivo', async () => {
    await expect(montar([], satelite([]).imagens).gerar('org', HOJE)).rejects.toMatchObject({ response: { codigo: 'SEM_TALHOES' } });
    await expect(montar([A], satelite([]).imagens, () => Promise.reject(new Error('fora'))).gerar('org', HOJE)).rejects.toMatchObject({ response: { codigo: 'FOTO_INDISPONIVEL' } });
  });
});
