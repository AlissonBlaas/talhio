import { aguaNoTempo, aguaNoTempoPorExtenso, AguaSchema, fichaDaAgua, HistoricoDaAguaSchema, ondeAAguaMaisAparece, type Talhao } from '@talhio/shared';

import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import type { TalhoesService } from '../talhoes/talhoes.service.js';
import { AguaService, imagemDeCadaTalhao } from './agua.service.js';
import { HistoricoDaAguaRepository } from './historico-da-agua.repository.js';
import { HistoricoDaAguaService } from './historico-da-agua.service.js';
import type { ImagensDeSatelite, Passagem } from './imagem-de-satelite.js';
import { png } from './relevo-pdf.js';
import { RelevoPdfService } from './relevo-pdf.service.js';
import { RelevoService } from './relevo.service.js';

const quadrado = (id: string, lng: number, lat = -33, lado = 0.01) =>
  ({ id, nome: `POTREIRO 1 - ${id}`, areaHa: 100, contorno: { type: 'Polygon', coordinates: [[[lng, lat], [lng + lado, lat], [lng + lado, lat + lado], [lng, lat + lado], [lng, lat]]] } }) as unknown as Talhao;
const HOJE = new Date('2026-12-29T15:00:00Z');
const [A, B] = [quadrado('a', -53), quadrado('b', -52.95)];

/** Cada dia diz o que há no lado oeste (talhão a) e no leste (b). */
type Ceu = Record<string, [oeste: 'agua' | 'seco' | 'nuvem', leste: 'agua' | 'seco' | 'nuvem']>;
const LEITURAS = { agua: { B03: 900, B04: 700, B08: 500, B11: 200 }, seco: { B03: 900, B04: 1500, B08: 2200, B11: 3000 }, nuvem: { B03: 9000, B04: 9000, B08: 9000, B11: 9000 } };
const satelite = (ceu: Ceu) => {
  const lidas: string[] = [];
  const imagens: ImagensDeSatelite = {
    promete: async () => true,
    passagens: async (_lng, _lat, de, ate) => Object.keys(ceu).filter((d) => d >= de && d <= ate).sort().reverse().map((dia): Passagem => ({ dia, pasta: dia })),
    ler: async ({ dia }, leitura, q) => {
      lidas.push(`${dia} ${leitura}`);
      const camada = (valor: (v: 'agua' | 'seco' | 'nuvem') => number) => Uint16Array.from({ length: q.colunas * q.linhas }, (_, i) => valor(ceu[dia]![q.oeste + (i % q.colunas) * q.passoLng < -52.97 ? 0 : 1]));
      if (leitura === 'SCL') return [camada((v) => (v === 'nuvem' ? 9 : 5))];
      if (leitura === 'TCI') return [camada(() => Number(dia.slice(8))), camada(() => 50), camada(() => 90)];
      return [camada((v) => LEITURAS[v][leitura])];
    },
  };
  return { imagens, lidas };
};
const montar = (talhoes: Talhao[], imagens: ImagensDeSatelite) => {
  const daFazenda = { listar: async () => talhoes } as unknown as TalhoesService;
  const relevo = new RelevoService(daFazenda, { ler: async (p) => Float32Array.from({ length: p.colunas * p.linhas }, (_, i) => 5 + (i % p.colunas) / 50) });
  const agua = new AguaService(imagens);
  return { daFazenda, agua, pdf: new RelevoPdfService(daFazenda, relevo, agua, { ler: async (c) => [{ foto: png(new Uint8Array(12), 2, 2), ...c }] }) };
};

describe('a imagem mais nova de cada talhão', () => {
  it('cada talhão sai do dia mais novo em que ele se vê, e o mapa ganha uma região por dia', async () => {
    const { imagens } = satelite({ '2026-12-27': ['nuvem', 'agua'], '2026-12-17': ['agua', 'seco'], '2026-12-07': ['seco', 'seco'] });
    const { pdf, agua: servico } = montar([A, B], imagens);
    const agua = AguaSchema.parse(await pdf.agua('org', HOJE));
    expect(agua.regioes.map((r) => [r.dia, r.vistoPct])).toEqual([['2026-12-27', 100], ['2026-12-17', 100]]);
    expect(agua.talhoes.map((t) => [t.talhaoId, t.dia, t.agua!.aguaPct])).toEqual([['a', '2026-12-17', 100], ['b', '2026-12-27', 100]]);
    expect(fichaDaAgua(agua, 'a')).toEqual([{ rotulo: 'Água em 17/12', valor: '100% do talhão' }]);
    // A foto de cada talhão também é a do dia dele.
    const { partes } = await pdf.areas('org');
    const lida = (await servico.daRegiao([A, B], partes[0]!.moldura.caixa, { agora: HOJE }))!;
    expect([lida.foto[0]![lida.celulas.get('a')![0]!], lida.foto[0]![lida.celulas.get('b')![0]!]]).toEqual([17, 27]);
    expect((await pdf.gerar('org', HOJE)).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('não procura imagem mais velha quando todos já apareceram, e o talhão sempre com nuvem fica sem número', async () => {
    const dias: Ceu = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`2026-12-${String(28 - i).padStart(2, '0')}`, ['seco', 'seco']]));
    const limpo = satelite(dias);
    await montar([A, B], limpo.imagens).pdf.agua('org', HOJE);
    expect(limpo.lidas.filter((l) => l.endsWith('SCL')).length).toBeLessThan(12);
    const agua = await montar([A, B], satelite({ '2026-12-27': ['seco', 'nuvem'] }).imagens).pdf.agua('org', HOJE);
    expect(agua.talhoes.find((t) => t.talhaoId === 'b')).toEqual({ talhaoId: 'b', agua: null, dia: undefined });
    expect(agua.regioes).toHaveLength(1);
  });

  it('com imagens demais ficam as que servem a mais área, e o resto usa uma delas', () => {
    const imagem = (dia: string, vistos: Record<string, number>) => ({ dia, vistos: new Map(Object.entries(vistos)) });
    const conferidas = [imagem('27', { a: 1, b: 0.2, c: 0 }), imagem('22', { a: 1, b: 0, c: 0.9 }), imagem('17', { a: 1, b: 1, c: 1 })];
    const pesos = new Map([['a', 100], ['b', 80], ['c', 10], ['d', 5]]);
    const dias = (limite: number) => Object.fromEntries([...imagemDeCadaTalhao(conferidas, pesos, limite)].map(([id, c]) => [id, c.dia]));
    expect(dias(5)).toEqual({ a: '27', b: '17', c: '22' });
    expect(dias(2)).toEqual({ a: '27', b: '17', c: '17' });
  });
});

describe('histórico da água', () => {
  it('lê cada imagem uma vez, guarda por talhão e refaz só o talhão redesenhado', async () => {
    const { imagens, lidas } = satelite({ '2026-12-28': ['nuvem', 'nuvem'], '2026-12-17': ['agua', 'nuvem'], '2026-12-07': ['agua', 'seco'], '2026-11-02': ['seco', 'seco'] });
    const talhoes = [A, B];
    const { daFazenda, agua, pdf } = montar(talhoes, imagens);
    const repo = new HistoricoDaAguaRepository(await criarBancoDeTeste('org'));
    const servico = new HistoricoDaAguaService({} as never, {} as never, daFazenda, pdf, agua, repo);
    await servico.fazenda('org', HOJE);
    const historico = HistoricoDaAguaSchema.parse(await servico.daFazenda('org'));
    expect(historico.talhoes.find((t) => t.talhaoId === 'a')!.leituras).toEqual([['2026-12-17', 100, 0, 0], ['2026-12-07', 100, 0, 0], ['2026-11-02', 0, 0, 0]]);
    expect(historico.talhoes.find((t) => t.talhaoId === 'b')!.leituras.map((l) => l[0])).toEqual(['2026-12-07', '2026-11-02']);
    expect(aguaNoTempoPorExtenso(aguaNoTempo(historico, 'a')!)).toBe('Em 2 de 3 imagens, a última em 17/12');
    expect(aguaNoTempoPorExtenso(aguaNoTempo(historico, 'b')!)).toBe('Nenhuma vez em 2 imagens');
    expect(aguaNoTempo(historico, 'outro')).toBeNull();
    expect(ondeAAguaMaisAparece(historico, talhoes).map((o) => o.talhao.id)).toEqual(['a']);

    // Só a imagem de ontem, que ainda pode mudar, é conferida de novo.
    lidas.length = 0;
    await servico.fazenda('org', HOJE);
    expect(lidas).toEqual(['2026-12-28 SCL']);

    talhoes[1] = quadrado('b', -52.95, -33, 0.011);
    expect((await servico.daFazenda('org')).talhoes.map((t) => t.talhaoId)).toEqual(['a']);
    await servico.fazenda('org', HOJE);
    expect((await servico.daFazenda('org')).talhoes.find((t) => t.talhaoId === 'b')!.leituras).toHaveLength(2);
    expect((await repo.daFazenda('outra')).length).toBe(0);
  });

  it('lavoura fechada não conta como imagem sem água', () => {
    const historico = { talhoes: [{ talhaoId: 'a', leituras: [['2026-12-27', 0, 0, 100], ['2026-11-02', 40, 10, 0]] as [string, number, number, number][] }] };
    expect(aguaNoTempo(historico, 'a')).toMatchObject({ vistas: 1, comAgua: 1, ultima: '2026-11-02' });
  });
});
