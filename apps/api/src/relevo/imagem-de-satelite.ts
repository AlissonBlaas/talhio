import type { Poligono } from '@talhio/shared';
import { fromUrl } from 'geotiff';

import { pontoNoPoligono } from '../shared/geo.js';
import { grausParaUtm, quadradoDoSatelite, zonaUtm } from './utm.js';

export const IMAGENS_DE_SATELITE = Symbol('IMAGENS_DE_SATELITE');

/** Uma passagem do satélite: o dia e onde estão os arquivos dela. `fonte` só vem no que não é Sentinel-2 (`landsat`). */
export type Passagem = { dia: string; pasta: string; fonte?: string };
/** Um retângulo de pontos: `oeste`/`norte` é o canto, e cada ponto tem `passoLng` x `passoLat` graus. */
export type Quadro = { oeste: number; norte: number; passoLng: number; passoLat: number; colunas: number; linhas: number };
/** As leituras de uma passagem que o Talhio usa. `SCL` é a classe de cada ponto (nuvem, sombra...); `TCI` é a foto. */
export type Leitura = 'SCL' | 'TCI' | 'B03' | 'B04' | 'B08' | 'B11';

type Arquivo = { ox: number; oy: number; rx: number; ry: number; largura: number; altura: number; zona: number };
/** Coluna e linha do arquivo em cada ponto do quadro (coluna -1 = fora), e o retângulo que as contém. */
type Posicoes = { onde: Int32Array; x0: number; y0: number; x1: number; y1: number };

/** De onde vêm as imagens do dia. `ler` devolve uma camada por cor, com zero no ponto que a passagem não cobre. */
export interface ImagensDeSatelite {
  /** As passagens entre os dois dias (inclusive), da mais nova à mais velha. */
  passagens(lng: number, lat: number, de: string, ate: string): Promise<Passagem[]>;
  ler(passagem: Passagem, leitura: Leitura, quadro: Quadro): Promise<Uint16Array[]>;
  /** Falso quando a ficha da passagem já diz que não vale abrir: quase tudo nuvem ou sem pegar a caixa. Na dúvida, verdadeiro. */
  promete(passagem: Passagem, caixa: { oeste: number; sul: number; leste: number; norte: number }): Promise<boolean>;
}

const PRAZO_MS = 30_000;
/** Parte de nuvem no quadrado inteiro (110 km) a partir da qual a fazenda não deve aparecer. */
const NUVEM_DEMAIS = 90;
const BALDE = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com';

/**
 * Sentinel-2 L2A, aberto e sem chave (bucket público da AWS): pontos de 10 m (20 m em `SCL` e `B11`), uma passagem a
 * cada poucos dias. Só vem o pedaço do arquivo que cobre a fazenda.
 */
export class SentinelNaAws implements ImagensDeSatelite {
  /** Onde cada ponto do quadro cai no arquivo: a conta mais pesada, igual para todas as passagens do mesmo lugar. */
  private readonly posicoes = new Map<string, Posicoes>();

  async promete({ pasta }: Passagem, { oeste, sul, leste, norte }: { oeste: number; sul: number; leste: number; norte: number }): Promise<boolean> {
    try {
      const resposta = await fetch(`${BALDE}/${pasta}/${pasta.split('/').pop()}.json`, { signal: AbortSignal.timeout(PRAZO_MS) });
      if (!resposta.ok) return true;
      const ficha = (await resposta.json()) as { geometry?: Poligono; properties?: Record<string, unknown> };
      if (Number(ficha.properties?.['eo:cloud_cover']) > NUVEM_DEMAIS) return false;
      if (ficha.geometry?.type !== 'Polygon') return true;
      return [[oeste, sul], [oeste, norte], [leste, sul], [leste, norte], [(oeste + leste) / 2, (sul + norte) / 2]].some(([lng, lat]) => pontoNoPoligono({ lng: lng!, lat: lat! }, ficha.geometry!));
    } catch {
      return true;
    }
  }

  async passagens(lng: number, lat: number, de: string, ate: string): Promise<Passagem[]> {
    const zona = zonaUtm(lng);
    const daZona = await this.doQuadrado(quadradoDoSatelite(lng, lat, zona), de, ate);
    // Na divisa de duas zonas o quadrado às vezes só é publicado na zona vizinha.
    return daZona.length > 0 ? daZona : this.doQuadrado(quadradoDoSatelite(lng, lat, lng < zona * 6 - 183 ? zona - 1 : zona + 1), de, ate);
  }

  private async doQuadrado(quadrado: string, de: string, ate: string): Promise<Passagem[]> {
    const meses: string[] = [];
    for (let [ano, mes] = [Number(de.slice(0, 4)), Number(de.slice(5, 7))]; ano * 12 + mes <= Number(ate.slice(0, 4)) * 12 + Number(ate.slice(5, 7)); mes === 12 ? ((ano += 1), (mes = 1)) : (mes += 1)) meses.push(`${ano}/${mes}`);
    const listas = await Promise.all(
      meses.map(async (mes) => {
        const resposta = await fetch(`${BALDE}/?list-type=2&delimiter=/&prefix=sentinel-s2-l2a-cogs/${quadrado}/${mes}/`, { signal: AbortSignal.timeout(PRAZO_MS) });
        if (!resposta.ok) throw new Error(`a lista de imagens respondeu HTTP ${resposta.status}`);
        return [...(await resposta.text()).matchAll(/<CommonPrefixes><Prefix>([^<]+_(\d{4})(\d{2})(\d{2})_\d+_L2A)\/<\/Prefix>/g)].map((m): Passagem => ({ pasta: m[1]!, dia: `${m[2]}-${m[3]}-${m[4]}` }));
      }),
    );
    return listas
      .flat()
      .filter((p) => p.dia >= de && p.dia <= ate)
      .sort((a, b) => b.dia.localeCompare(a.dia) || b.pasta.localeCompare(a.pasta));
  }

  async ler({ pasta }: Passagem, leitura: Leitura, q: Quadro): Promise<Uint16Array[]> {
    const imagem = await (await fromUrl(`${BALDE}/${pasta}/${leitura}.tif`, {}, AbortSignal.timeout(PRAZO_MS))).getImage();
    const [ox, oy] = imagem.getOrigin() as [number, number];
    const [rx, ry] = imagem.getResolution() as [number, number];
    const [largura, altura] = [imagem.getWidth(), imagem.getHeight()];
    const zona = Number(/\/(\d+)\/[A-Z]\//.exec(pasta)?.[1] ?? zonaUtm(q.oeste));
    const { onde, x0, y0, x1, y1 } = this.posicoesDe(q, { ox, oy, rx, ry, largura, altura, zona });
    const camadas = Array.from({ length: imagem.getSamplesPerPixel() }, () => new Uint16Array(q.colunas * q.linhas));
    if (x1 <= x0 || y1 <= y0) return camadas;
    const bandas = (await imagem.readRasters({ window: [x0, y0, x1, y1], signal: AbortSignal.timeout(PRAZO_MS) })) as unknown as ArrayLike<number>[];
    camadas.forEach((camada, b) => {
      for (let i = 0; i < camada.length; i++) if (onde[i * 2]! >= 0) camada[i] = bandas[b]![(onde[i * 2 + 1]! - y0) * (x1 - x0) + onde[i * 2]! - x0]!;
    });
    return camadas;
  }

  /** O arquivo está em metros, e não em graus. */
  private posicoesDe(q: Quadro, arquivo: Arquivo): Posicoes {
    const chave = JSON.stringify([q, arquivo]);
    const guardadas = this.posicoes.get(chave);
    if (guardadas) return guardadas;
    const { ox, oy, rx, ry, largura, altura, zona } = arquivo;
    const onde = new Int32Array(q.colunas * q.linhas * 2);
    let [x0, y0, x1, y1] = [largura, altura, 0, 0];
    for (let l = 0; l < q.linhas; l++)
      for (let c = 0; c < q.colunas; c++) {
        const [leste, norte] = grausParaUtm(q.oeste + (c + 0.5) * q.passoLng, q.norte - (l + 0.5) * q.passoLat, zona);
        const x = Math.floor((leste - ox) / rx);
        const y = Math.floor((norte - oy) / ry);
        const i = (l * q.colunas + c) * 2;
        if (x < 0 || y < 0 || x >= largura || y >= altura) {
          onde[i] = -1;
          continue;
        }
        onde[i] = x;
        onde[i + 1] = y;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + 1);
      }
    const posicoes = { onde, x0, y0, x1, y1 };
    // Duas: a dos arquivos de 10 m e a dos de 20 m.
    if (this.posicoes.size >= 2) this.posicoes.delete(this.posicoes.keys().next().value!);
    this.posicoes.set(chave, posicoes);
    return posicoes;
  }
}
