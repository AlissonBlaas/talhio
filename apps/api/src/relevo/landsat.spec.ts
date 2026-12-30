import { describe, expect, it, vi } from 'vitest';

import type { ImagensDeSatelite, Passagem, Quadro } from './imagem-de-satelite.js';
import { classeDoPonto, corDaFoto, naEscalaDoSentinel, VariosSatelites } from './landsat.js';

const quadro: Quadro = { oeste: -53, norte: -32, passoLng: 0.001, passoLat: 0.001, colunas: 1, linhas: 1 };
const caixa = { oeste: -53, sul: -33, leste: -52, norte: -32 };

function fonte(passagens: Passagem[] | Error, valor = 1): ImagensDeSatelite {
  return {
    passagens: vi.fn(async () => {
      if (passagens instanceof Error) throw passagens;
      return passagens;
    }),
    ler: vi.fn(async () => [new Uint16Array([valor])]),
    promete: vi.fn(async () => valor === 1),
  };
}

describe('Landsat na escala do Sentinel-2', () => {
  it('converte o número do arquivo para refletância x 10.000 e mantém zero como "sem dado"', () => {
    expect(naEscalaDoSentinel(0)).toBe(0);
    expect(naEscalaDoSentinel(10_000)).toBe(750); // 10.000 x 0,0000275 - 0,2 = 0,075
    expect(naEscalaDoSentinel(7_000)).toBe(1); // refletância negativa não vira "sem dado"
  });

  it('a foto vai de 1 a 255 e zero continua sendo "sem dado"', () => {
    expect(corDaFoto(0)).toBe(0);
    expect(corDaFoto(7_000)).toBe(1);
    expect(corDaFoto(65_535)).toBe(255);
  });

  it('traduz as marcas de qualidade para as classes que a água já conhece', () => {
    expect(classeDoPonto(1)).toBe(0); // sem dado
    expect(classeDoPonto(1 << 3)).toBe(9); // nuvem
    expect(classeDoPonto(1 << 2)).toBe(10); // cirro
    expect(classeDoPonto(1 << 4)).toBe(3); // sombra
    expect(classeDoPonto(1 << 6)).toBe(4); // limpo
  });
});

describe('VariosSatelites', () => {
  it('junta as passagens da mais nova à mais velha, com a principal na frente no mesmo dia', async () => {
    const juntas = new VariosSatelites(fonte([{ dia: '2026-12-07', pasta: 's2' }, { dia: '2026-12-02', pasta: 's1' }]), {
      landsat: fonte([{ dia: '2026-12-08', pasta: 'l2', fonte: 'landsat' }, { dia: '2026-12-07', pasta: 'l1', fonte: 'landsat' }]),
    });
    expect((await juntas.passagens(-53, -32, '2026-12-01', '2026-12-08')).map((p) => p.pasta)).toEqual(['l2', 's2', 'l1', 's1']);
  });

  it('a outra fonte fora do ar não tira as passagens da principal', async () => {
    const juntas = new VariosSatelites(fonte([{ dia: '2026-12-07', pasta: 's2' }]), { landsat: fonte(new Error('fora do ar')) });
    expect(await juntas.passagens(-53, -32, '2026-12-01', '2026-12-08')).toEqual([{ dia: '2026-12-07', pasta: 's2' }]);
  });

  it('a principal fora do ar continua sendo erro', async () => {
    const juntas = new VariosSatelites(fonte(new Error('fora do ar')), { landsat: fonte([]) });
    await expect(juntas.passagens(-53, -32, '2026-12-01', '2026-12-08')).rejects.toThrow('fora do ar');
  });

  it('lê e pergunta a quem publicou a passagem', async () => {
    const principal = fonte([], 1);
    const landsat = fonte([], 2);
    const juntas = new VariosSatelites(principal, { landsat });
    expect((await juntas.ler({ dia: '2026-12-08', pasta: 'l', fonte: 'landsat' }, 'B03', quadro))[0]![0]).toBe(2);
    expect((await juntas.ler({ dia: '2026-12-07', pasta: 's' }, 'B03', quadro))[0]![0]).toBe(1);
    expect(await juntas.promete({ dia: '2026-12-08', pasta: 'l', fonte: 'landsat' }, caixa)).toBe(false);
    expect(principal.promete).not.toHaveBeenCalled();
  });
});
