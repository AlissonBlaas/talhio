import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Poligono } from '@talhio/shared';

import { pontoNoPoligono } from '../shared/geo.js';
import { IMAGENS_DE_SATELITE, type ImagensDeSatelite, type Passagem, type Quadro } from './imagem-de-satelite.js';

/** O que se vê em cada ponto. `ESCONDIDO` = nuvem, sombra de nuvem ou fora da imagem. */
export const SECO = 0;
export const MOLHADO = 1;
export const AGUA = 2;
export const ESCONDIDO = 3;
/** Planta fechada: o satélite não vê o chão, e pode haver água embaixo. */
export const FECHADO = 4;

export type AguaDoTalhao = { /** Partes do que se viu do talhão, de 0 a 100. */ aguaPct: number; molhadoPct: number; fechadoPct: number };
export type AguaDaRegiao = {
  dia: string;
  quadro: Quadro;
  pontos: Uint8Array;
  /** A foto daquele dia, uma camada por cor, no mesmo quadro. */
  foto: Uint16Array[];
  /** Nulo = a nuvem escondeu metade do talhão ou mais. */
  porTalhao: Map<string, AguaDoTalhao | null>;
  /** Parte da área dos talhões que a nuvem não escondeu, de 0 a 100. */
  vistoPct: number;
};

type Entrada = { id: string; contorno: Poligono };
type Caixa = { oeste: number; sul: number; leste: number; norte: number };

/** Lado de cada ponto: o da leitura que enxerga a água (infravermelho de ondas curtas, 20 m). */
const PASSO_M = 20;
const LADO_MAXIMO = 1500;
const DIAS_PARA_TRAS = 45;
const PASSAGENS_CONFERIDAS = 10;
/** Imagem que mostra isto dos talhões já serve: não procura outra mais limpa e mais velha. */
const BOM = 0.8;
const MINIMO = 0.25;
const VALE_POR_MS = 3 * 3_600_000;
const GUARDADAS = 12;

const vizinhos = (origem: Uint8Array, w: number, h: number, raio: number): Uint8Array => {
  // Engrossa a marca em `raio` pontos, primeiro na linha e depois na coluna.
  let atual = origem;
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
    const nova = new Uint8Array(atual.length);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (!atual[y * w + x]) continue;
        for (let r = -raio; r <= raio; r++) {
          const [nx, ny] = [x + r * dx, y + r * dy];
          if (nx >= 0 && ny >= 0 && nx < w && ny < h) nova[ny * w + nx] = 1;
        }
      }
    atual = nova;
  }
  return atual;
};

/**
 * Os pontos escondidos, pela classe que a própria imagem traz: nuvem com uma folga em volta e sem leitura. Sombra só
 * conta perto de nuvem: lavoura alagada também é escura e sai na mesma classe.
 */
export function pontosEscondidos(classes: Uint16Array, w: number, h: number): Uint8Array {
  const nuvem = Uint8Array.from(classes, (c) => (c === 8 || c === 9 || c === 10 ? 1 : 0));
  // Ponto solto no meio do limpo é telhado ou areia clara, não nuvem.
  const firme = nuvem.map((v, i) => (v && (nuvem[i - 1] ?? 0) + (nuvem[i + 1] ?? 0) + (nuvem[i - w] ?? 0) + (nuvem[i + w] ?? 0) >= 3 ? 1 : 0));
  const folga = vizinhos(firme, w, h, 5);
  const perto = vizinhos(firme, w, h, 40);
  return folga.map((v, i) => (v || classes[i] === 0 || classes[i] === 1 || (classes[i] === 3 && perto[i]) ? 1 : 0));
}

/** Água à vista, chão molhado com pouca planta, planta fechada (que esconde o chão) ou seco. */
export function classificar(verde: number, vermelho: number, infra: number, curta: number): number {
  if (verde > curta) return AGUA;
  const planta = (infra - vermelho) / (infra + vermelho + 1);
  const umidade = (infra - curta) / (infra + curta + 1);
  if (planta >= 0.6) return FECHADO;
  return planta < 0.42 && umidade > 0.02 ? MOLHADO : SECO;
}

/** Ponto sozinho no meio de outros (menos de 3 iguais entre os vizinhos) vira o que mais há em volta. */
function semChuvisco(pontos: Uint8Array, w: number, h: number): Uint8Array {
  const saida = pontos.slice();
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const vezes = [0, 0, 0, 0, 0];
      for (let k = 0; k < 9; k++) vezes[pontos[(y - 1 + Math.floor(k / 3)) * w + x - 1 + (k % 3)]!]!++;
      if (vezes[pontos[y * w + x]!]! < 4) saida[y * w + x] = vezes.indexOf(Math.max(...vezes));
    }
  return saida;
}

/** Os pontos do quadro que caem dentro de cada talhão. */
function pontosDosTalhoes(talhoes: Entrada[], q: Quadro): Map<string, number[]> {
  return new Map(
    talhoes.map((t) => {
      const anel = t.contorno.coordinates[0] ?? [];
      const lngs = anel.map((p) => p[0]);
      const lats = anel.map((p) => p[1]);
      const c0 = Math.max(0, Math.floor((Math.min(...lngs) - q.oeste) / q.passoLng));
      const c1 = Math.min(q.colunas - 1, Math.floor((Math.max(...lngs) - q.oeste) / q.passoLng));
      const l0 = Math.max(0, Math.floor((q.norte - Math.max(...lats)) / q.passoLat));
      const l1 = Math.min(q.linhas - 1, Math.floor((q.norte - Math.min(...lats)) / q.passoLat));
      const dentro: number[] = [];
      for (let l = l0; l <= l1; l++) for (let c = c0; c <= c1; c++) if (pontoNoPoligono({ lng: q.oeste + (c + 0.5) * q.passoLng, lat: q.norte - (l + 0.5) * q.passoLat }, t.contorno)) dentro.push(l * q.colunas + c);
      return [t.id, dentro];
    }),
  );
}

/**
 * Onde havia água nos talhões na imagem de satélite mais recente que dá para ver. É o que o satélite viu num dia: não
 * enxerga embaixo de nuvem nem de lavoura fechada, e pode ser chuva ou irrigação.
 */
@Injectable()
export class AguaService {
  private readonly log = new Logger('Agua');
  private readonly guardadas = new Map<string, { ate: number; agua: Promise<AguaDaRegiao | null> }>();

  constructor(@Inject(IMAGENS_DE_SATELITE) private readonly imagens: ImagensDeSatelite) {}

  /** Nulo = nenhuma imagem dos últimos 45 dias mostra os talhões. Lança se não conseguir ler. */
  daRegiao(talhoes: Entrada[], caixa: Caixa, agora: Date = new Date()): Promise<AguaDaRegiao | null> {
    const chave = JSON.stringify([caixa, talhoes.map((t) => [t.id, t.contorno.coordinates[0]?.length, t.contorno.coordinates[0]?.[0], t.contorno.coordinates[0]?.[1]])]);
    const guardada = this.guardadas.get(chave);
    if (guardada && guardada.ate > agora.getTime()) return guardada.agua;
    const agua = this.procurar(talhoes, caixa, agora);
    agua.catch(() => this.guardadas.delete(chave));
    this.guardadas.delete(chave);
    if (this.guardadas.size >= GUARDADAS) this.guardadas.delete(this.guardadas.keys().next().value!);
    this.guardadas.set(chave, { ate: agora.getTime() + VALE_POR_MS, agua });
    return agua;
  }

  private async procurar(talhoes: Entrada[], { oeste, sul, leste, norte }: Caixa, agora: Date): Promise<AguaDaRegiao | null> {
    const inicio = Date.now();
    const meio = (sul + norte) / 2;
    const latPorM = 1 / 111_320;
    const lngPorM = latPorM / Math.cos((meio * Math.PI) / 180);
    const passo = Math.max(PASSO_M, (leste - oeste) / lngPorM / LADO_MAXIMO, (norte - sul) / latPorM / LADO_MAXIMO);
    const quadro: Quadro = { oeste, norte, passoLng: passo * lngPorM, passoLat: passo * latPorM, colunas: Math.max(3, Math.ceil((leste - oeste) / (passo * lngPorM))), linhas: Math.max(3, Math.ceil((norte - sul) / (passo * latPorM))) };
    const { colunas: w, linhas: h } = quadro;
    const dentro = pontosDosTalhoes(talhoes, quadro);
    const todos = [...new Set([...dentro.values()].flat())];
    if (todos.length === 0) return null;

    const dia = (d: Date) => d.toISOString().slice(0, 10);
    const passagens = await this.imagens.passagens((oeste + leste) / 2, meio, dia(new Date(agora.getTime() - DIAS_PARA_TRAS * 86_400_000)), dia(agora));
    let melhor: { passagem: Passagem; escondidos: Uint8Array; visto: number } | null = null;
    for (const passagem of passagens.slice(0, PASSAGENS_CONFERIDAS)) {
      const [classes] = await this.imagens.ler(passagem, 'SCL', quadro);
      const escondidos = pontosEscondidos(classes!, w, h);
      const visto = todos.filter((i) => !escondidos[i]).length / todos.length;
      if (visto > (melhor?.visto ?? MINIMO)) melhor = { passagem, escondidos, visto };
      if (visto >= BOM) break;
    }
    if (!melhor) {
      this.log.log(`nenhuma das ${passagens.length} imagens mostra os talhões (${Date.now() - inicio} ms)`);
      return null;
    }
    const { passagem, escondidos, visto } = melhor;
    const [[verde], [vermelho], [infra], [curta], foto] = (await Promise.all((['B03', 'B04', 'B08', 'B11', 'TCI'] as const).map((b) => this.imagens.ler(passagem, b, quadro)))) as [Uint16Array[], Uint16Array[], Uint16Array[], Uint16Array[], Uint16Array[]];
    const lidos = semChuvisco(Uint8Array.from(verde!, (v, i) => classificar(v, vermelho![i]!, infra![i]!, curta![i]!)), w, h);
    const pontos = lidos.map((v, i) => (escondidos[i] ? ESCONDIDO : v));
    const porTalhao = new Map(
      [...dentro].map(([id, celulas]): [string, AguaDoTalhao | null] => {
        const vistas = celulas.filter((i) => pontos[i] !== ESCONDIDO);
        if (vistas.length === 0 || vistas.length < celulas.length / 2) return [id, null];
        const parte = (classe: number) => (100 * vistas.filter((i) => pontos[i] === classe).length) / vistas.length;
        return [id, { aguaPct: parte(AGUA), molhadoPct: parte(MOLHADO), fechadoPct: parte(FECHADO) }];
      }),
    );
    this.log.log(`imagem de ${passagem.dia}, ${Math.round(visto * 100)}% dos talhões à vista, lida em ${Date.now() - inicio} ms`);
    return { dia: passagem.dia, quadro, pontos, foto, porTalhao, vistoPct: visto * 100 };
  }
}
