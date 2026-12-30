import { Logger } from '@nestjs/common';
import type { Poligono } from '@talhio/shared';
import { fromUrl } from 'geotiff';

import { pontoNoPoligono } from '../shared/geo.js';
import type { ImagensDeSatelite, Leitura, Passagem, Quadro } from './imagem-de-satelite.js';
import { grausParaUtm } from './utm.js';

type Caixa = { oeste: number; sul: number; leste: number; norte: number };
type Ficha = { nuvem: number; contorno?: Poligono };
type Posicoes = { onde: Int32Array; x0: number; y0: number; x1: number; y1: number };

const PRAZO_MS = 30_000;
const CATALOGO = 'https://planetarycomputer.microsoft.com/api/stac/v1/search';
const PASSE = 'https://planetarycomputer.microsoft.com/api/sas/v1/token/landsat-c2-l2';
/** Parte de nuvem na cena inteira (185 km) a partir da qual a fazenda não deve aparecer. */
const NUVEM_DEMAIS = 90;
const FICHAS_GUARDADAS = 400;
/** O arquivo de cada leitura. A foto são três: vermelho, verde e azul. */
const ARQUIVOS: Record<Leitura, string[]> = { SCL: ['QA_PIXEL'], B03: ['SR_B3'], B04: ['SR_B4'], B08: ['SR_B5'], B11: ['SR_B6'], TCI: ['SR_B4', 'SR_B3', 'SR_B2'] };

/** O número do arquivo do Landsat virado refletância na escala do Sentinel-2 (0,1 = 1000); zero continua "sem leitura". */
export const naEscalaDoSentinel = (n: number) => (n === 0 ? 0 : Math.max(1, Math.min(65_535, Math.round((n * 0.0000275 - 0.2) * 10_000))));

/** A cor da foto, de 0 a 255, como a foto pronta do Sentinel-2 (0,36 de refletância = branco). */
export const corDaFoto = (n: number) => (n === 0 ? 0 : Math.max(1, Math.min(255, Math.round(((n * 0.0000275 - 0.2) / 0.36) * 255))));

/**
 * A marca de qualidade de cada ponto do Landsat, nas classes que a leitura da água conhece (as do Sentinel-2): 0 sem
 * leitura, 3 sombra de nuvem, 9 nuvem, 10 nuvem fina e alta, 4 o resto.
 */
export function classeDoPonto(marca: number): number {
  if (marca === 0 || marca & 1) return 0;
  if (marca & 0b1000) return 9;
  if (marca & 0b100) return 10;
  return marca & 0b10000 ? 3 : 4;
}

/**
 * Landsat 8 e 9 (Collection 2, nível 2), abertos e sem chave pelo Planetary Computer: pontos de 30 m, os dois satélites
 * juntos passam a cada 8 dias, em dias diferentes do Sentinel-2. É imagem a mais para o mesmo mapa da água: as leituras
 * saem com os nomes e a escala do Sentinel-2.
 */
export class LandsatNoPlanetary implements ImagensDeSatelite {
  private readonly fichas = new Map<string, Ficha>();
  private readonly posicoes = new Map<string, Posicoes>();
  private passe?: { ate: number; valor: Promise<string> };

  async passagens(lng: number, lat: number, de: string, ate: string): Promise<Passagem[]> {
    const resposta = await fetch(CATALOGO, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ collections: ['landsat-c2-l2'], intersects: { type: 'Point', coordinates: [lng, lat] }, datetime: `${de}T00:00:00Z/${ate}T23:59:59Z`, query: { platform: { in: ['landsat-8', 'landsat-9'] } }, limit: 250 }),
      signal: AbortSignal.timeout(PRAZO_MS),
    });
    if (!resposta.ok) throw new Error(`a lista de imagens do Landsat respondeu HTTP ${resposta.status}`);
    const { features = [] } = (await resposta.json()) as { features?: { geometry?: Poligono; properties?: Record<string, unknown>; assets?: Record<string, { href?: string }> }[] };
    const passagens: Passagem[] = [];
    for (const f of features) {
      const verde = f.assets?.green?.href;
      const dia = String(f.properties?.datetime ?? '').slice(0, 10);
      if (!verde?.endsWith('_SR_B3.TIF') || dia.length !== 10) continue;
      const pasta = verde.slice(0, -'_SR_B3.TIF'.length);
      if (this.fichas.size >= FICHAS_GUARDADAS) this.fichas.delete(this.fichas.keys().next().value!);
      this.fichas.set(pasta, { nuvem: Number(f.properties?.['eo:cloud_cover']), contorno: f.geometry?.type === 'Polygon' ? f.geometry : undefined });
      passagens.push({ dia, pasta, fonte: 'landsat' });
    }
    return passagens.sort((a, b) => b.dia.localeCompare(a.dia) || b.pasta.localeCompare(a.pasta));
  }

  async promete({ pasta }: Passagem, { oeste, sul, leste, norte }: Caixa): Promise<boolean> {
    const ficha = this.fichas.get(pasta);
    if (!ficha) return true;
    if (ficha.nuvem > NUVEM_DEMAIS) return false;
    if (!ficha.contorno) return true;
    return [[oeste, sul], [oeste, norte], [leste, sul], [leste, norte], [(oeste + leste) / 2, (sul + norte) / 2]].some(([lng, lat]) => pontoNoPoligono({ lng: lng!, lat: lat! }, ficha.contorno!));
  }

  async ler({ pasta }: Passagem, leitura: Leitura, q: Quadro): Promise<Uint16Array[]> {
    const passe = await this.passeDeLeitura();
    const converter = leitura === 'SCL' ? classeDoPonto : leitura === 'TCI' ? corDaFoto : naEscalaDoSentinel;
    return Promise.all(
      ARQUIVOS[leitura].map(async (arquivo) => {
        const imagem = await (await fromUrl(`${pasta}_${arquivo}.TIF?${passe}`, {}, AbortSignal.timeout(PRAZO_MS))).getImage();
        const [ox, oy] = imagem.getOrigin() as [number, number];
        const [rx, ry] = imagem.getResolution() as [number, number];
        const projecao = Number((imagem.getGeoKeys() as { ProjectedCSTypeGeoKey?: number } | null)?.ProjectedCSTypeGeoKey);
        if (!(projecao > 32600 && projecao <= 32760)) throw new Error(`imagem do Landsat numa projeção que o Talhio não lê (${projecao})`);
        const { onde, x0, y0, x1, y1 } = this.posicoesDe(q, { ox, oy, rx, ry, largura: imagem.getWidth(), altura: imagem.getHeight(), projecao });
        const camada = new Uint16Array(q.colunas * q.linhas);
        if (x1 <= x0 || y1 <= y0) return camada;
        const [lidos] = (await imagem.readRasters({ window: [x0, y0, x1, y1], signal: AbortSignal.timeout(PRAZO_MS) })) as unknown as ArrayLike<number>[];
        for (let i = 0; i < camada.length; i++) if (onde[i * 2]! >= 0) camada[i] = converter(lidos![(onde[i * 2 + 1]! - y0) * (x1 - x0) + onde[i * 2]! - x0]!);
        return camada;
      }),
    );
  }

  /** Os arquivos são públicos, mas só abrem com um passe temporário, que o mesmo serviço dá sem conta nem chave. */
  private passeDeLeitura(): Promise<string> {
    if (this.passe && this.passe.ate > Date.now()) return this.passe.valor;
    const valor = (async () => {
      const resposta = await fetch(PASSE, { signal: AbortSignal.timeout(PRAZO_MS) });
      if (!resposta.ok) throw new Error(`o passe das imagens do Landsat respondeu HTTP ${resposta.status}`);
      const { token } = (await resposta.json()) as { token?: string };
      if (!token) throw new Error('o passe das imagens do Landsat veio vazio');
      return token;
    })();
    valor.catch(() => (this.passe = undefined));
    // O passe vale cerca de uma hora.
    this.passe = { ate: Date.now() + 30 * 60_000, valor };
    return valor;
  }

  /** O arquivo está em metros, na zona da cena e sempre contado a partir do equador (no sul, o norte é negativo). */
  private posicoesDe(q: Quadro, arquivo: { ox: number; oy: number; rx: number; ry: number; largura: number; altura: number; projecao: number }): Posicoes {
    const chave = JSON.stringify([q, arquivo]);
    const guardadas = this.posicoes.get(chave);
    if (guardadas) return guardadas;
    const { ox, oy, rx, ry, largura, altura, projecao } = arquivo;
    const [zona, doSul] = projecao > 32700 ? [projecao - 32700, true] : [projecao - 32600, false];
    const onde = new Int32Array(q.colunas * q.linhas * 2);
    let [x0, y0, x1, y1] = [largura, altura, 0, 0];
    for (let l = 0; l < q.linhas; l++)
      for (let c = 0; c < q.colunas; c++) {
        const lat = q.norte - (l + 0.5) * q.passoLat;
        const [leste, norteDoSul] = grausParaUtm(q.oeste + (c + 0.5) * q.passoLng, lat, zona);
        const norte = lat < 0 && !doSul ? norteDoSul - 10_000_000 : lat >= 0 && doSul ? norteDoSul + 10_000_000 : norteDoSul;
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
    // Uma por caminho do satélite sobre o lugar (costumam ser dois) e por quadro pedido.
    if (this.posicoes.size >= 4) this.posicoes.delete(this.posicoes.keys().next().value!);
    this.posicoes.set(chave, posicoes);
    return posicoes;
  }
}

/**
 * Junta as imagens de mais de um satélite na mesma lista. A primeira fonte é a principal: se ela falha, falha tudo, como
 * antes. As outras só somam: fora do ar, o mapa da água segue com o que a principal tem. No mesmo dia a principal vem antes.
 */
export class VariosSatelites implements ImagensDeSatelite {
  private readonly log = new Logger('Satelites');
  private readonly fontes: Map<string | undefined, ImagensDeSatelite>;

  constructor(private readonly principal: ImagensDeSatelite, private readonly outras: Record<string, ImagensDeSatelite>) {
    this.fontes = new Map<string | undefined, ImagensDeSatelite>([[undefined, principal], ...Object.entries(outras)]);
  }

  async passagens(lng: number, lat: number, de: string, ate: string): Promise<Passagem[]> {
    const [daPrincipal, ...dasOutras] = await Promise.all([
      this.principal.passagens(lng, lat, de, ate),
      ...Object.entries(this.outras).map(([fonte, imagens]) =>
        imagens.passagens(lng, lat, de, ate).then(
          (lista) => lista.map((p) => ({ ...p, fonte })),
          (erro) => {
            this.log.warn(`${fonte} fora da lista desta vez: ${erro instanceof Error ? erro.message : String(erro)}`);
            return [] as Passagem[];
          },
        ),
      ),
    ]);
    // A ordenação mantém a ordem de quem empata: no mesmo dia, a principal primeiro.
    return [...daPrincipal, ...dasOutras.flat()].sort((a, b) => b.dia.localeCompare(a.dia));
  }

  ler(passagem: Passagem, leitura: Leitura, quadro: Quadro): Promise<Uint16Array[]> {
    return this.de(passagem).ler(passagem, leitura, quadro);
  }

  promete(passagem: Passagem, caixa: Caixa): Promise<boolean> {
    return this.de(passagem).promete(passagem, caixa);
  }

  private de({ fonte }: Passagem): ImagensDeSatelite {
    const imagens = this.fontes.get(fonte);
    if (!imagens) throw new Error(`imagem de uma fonte desconhecida (${fonte})`);
    return imagens;
  }
}
