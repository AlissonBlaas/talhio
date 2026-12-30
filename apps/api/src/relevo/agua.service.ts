import { createHash } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { PONTO_DA_AGUA, PONTO_DA_COMPARACAO, type AguaDoTalhao, type MudancaDaAgua, type Poligono } from '@talhio/shared';

import { pontoNoPoligono } from '../shared/geo.js';
import { IMAGENS_DE_SATELITE, type ImagensDeSatelite, type Passagem, type Quadro } from './imagem-de-satelite.js';

/** O que se vê em cada ponto. `ESCONDIDO` = nuvem, sombra de nuvem ou fora da imagem. */
export const { SECO, MOLHADO, AGUA, ESCONDIDO, FECHADO } = PONTO_DA_AGUA;

export type AguaDaRegiao = {
  dia: string;
  quadro: Quadro;
  pontos: Uint8Array;
  /** 1 nos pontos dentro de algum talhão. */
  dentro: Uint8Array;
  /** Os pontos de cada talhão. */
  celulas: Map<string, number[]>;
  /** A foto daquele dia, uma camada por cor, no mesmo quadro; vazia na leitura de um dia escolhido. */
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
/** Quanto para trás se procura imagem para escolher: pega o plantio, antes de a lavoura fechar. */
const DIAS_DAS_DATAS = 120;
/** Um dia que mostra menos que isto dos talhões não entra na lista. */
const MINIMO_NA_LISTA = 0.5;
const DE_CADA_VEZ = 4;
const VISTOS_GUARDADOS = 2000;
const VALE_POR_MS = 3 * 3_600_000;
const GUARDADAS = 16;

const vizinhos = (origem: Uint8Array, w: number, h: number, raio: number): Uint8Array => {
  // Engrossa a marca em `raio` pontos, primeiro na linha e depois na coluna: cada linha é andada nos dois sentidos,
  // contando quantos pontos ainda valem depois da última marca.
  let atual = origem;
  for (const [passo, comprimento, salto, quantas] of [[1, w, w, h], [w, h, 1, w]] as const) {
    const nova = new Uint8Array(atual.length);
    for (let n = 0; n < quantas; n++) {
      const comeco = n * salto;
      for (const [de, sentido] of [[comeco, passo], [comeco + (comprimento - 1) * passo, -passo]] as const)
        for (let k = 0, i = de, valem = 0; k < comprimento; k++, i += sentido) {
          valem = atual[i] ? raio + 1 : valem - 1;
          if (valem > 0) nova[i] = 1;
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

const parteVista = (escondidos: Uint8Array, pontos: number[]) => pontos.filter((i) => !escondidos[i]).length / pontos.length;

type Quando = { /** Só a imagem deste dia. Sem ele, a mais nova que dá para ver. */ dia?: string; agora?: Date };
type Grade = { quadro: Quadro; dentro: Map<string, number[]>; todos: number[]; meio: { lng: number; lat: number } };

function gradeDa(talhoes: Entrada[], { oeste, sul, leste, norte }: Caixa): Grade {
  const meio = { lng: (oeste + leste) / 2, lat: (sul + norte) / 2 };
  const latPorM = 1 / 111_320;
  const lngPorM = latPorM / Math.cos((meio.lat * Math.PI) / 180);
  const passo = Math.max(PASSO_M, (leste - oeste) / lngPorM / LADO_MAXIMO, (norte - sul) / latPorM / LADO_MAXIMO);
  const quadro: Quadro = { oeste, norte, passoLng: passo * lngPorM, passoLat: passo * latPorM, colunas: Math.max(3, Math.ceil((leste - oeste) / (passo * lngPorM))), linhas: Math.max(3, Math.ceil((norte - sul) / (passo * latPorM))) };
  const dentro = pontosDosTalhoes(talhoes, quadro);
  return { quadro, dentro, todos: [...new Set([...dentro.values()].flat())], meio };
}

/** Curta: ela se repete em cada passagem guardada. */
const chaveDa = (talhoes: Entrada[], caixa: Caixa) => createHash('sha1').update(JSON.stringify([caixa, talhoes.map((t) => [t.id, t.contorno.coordinates[0]?.length, t.contorno.coordinates[0]?.[0], t.contorno.coordinates[0]?.[1]])])).digest('base64');
const diaDe = (d: Date) => d.toISOString().slice(0, 10);
const diasAntes = (agora: Date, dias: number) => diaDe(new Date(agora.getTime() - dias * 86_400_000));

/**
 * O que mudou entre duas leituras do mesmo lugar. Só compara o ponto que se vê nas duas: nuvem ou planta fechada em
 * qualquer uma delas não vira água que entrou nem que saiu. Água é a água à vista, sem o solo molhado.
 */
export function compararAgua(antes: AguaDaRegiao, depois: AguaDaRegiao, areaHa: Map<string, number>) {
  const C = PONTO_DA_COMPARACAO;
  const naoSeVe = (v: number) => v === ESCONDIDO || v === FECHADO;
  const pontos = depois.pontos.map((agora, i) => {
    const era = antes.pontos[i]!;
    if (naoSeVe(agora) || naoSeVe(era)) return C.SEM_COMPARAR;
    return agora === AGUA ? (era === AGUA ? C.FICOU : C.ENTROU) : era === AGUA ? C.SAIU : C.SEM_AGUA;
  });
  const total: MudancaDaAgua = { entrouHa: 0, saiuHa: 0, ficouHa: 0, comparadoHa: 0 };
  const porTalhao = new Map(
    [...depois.celulas].map(([id, celulas]): [string, MudancaDaAgua | null] => {
      const vezes = [0, 0, 0, 0, 0, 0];
      for (const i of celulas) vezes[pontos[i]!]!++;
      const porPonto = (areaHa.get(id) ?? 0) / Math.max(1, celulas.length);
      const mudou: MudancaDaAgua = { entrouHa: vezes[C.ENTROU]! * porPonto, saiuHa: vezes[C.SAIU]! * porPonto, ficouHa: vezes[C.FICOU]! * porPonto, comparadoHa: (celulas.length - vezes[C.SEM_COMPARAR]!) * porPonto };
      for (const k of ['entrouHa', 'saiuHa', 'ficouHa', 'comparadoHa'] as const) total[k] += mudou[k];
      return [id, celulas.length === 0 || vezes[C.SEM_COMPARAR]! > celulas.length / 2 ? null : mudou];
    }),
  );
  return { pontos, porTalhao, total };
}

/**
 * Onde havia água nos talhões na imagem de satélite mais recente que dá para ver, ou na de um dia escolhido. É o que o
 * satélite viu num dia: não enxerga embaixo de nuvem nem de lavoura fechada, e pode ser chuva ou irrigação.
 */
@Injectable()
export class AguaService {
  private readonly log = new Logger('Agua');
  private readonly guardadas = new Map<string, { ate: number; valor: Promise<unknown> }>();
  /** Quanto dos talhões cada passagem mostra: imagem publicada não muda, então vale enquanto o servidor estiver de pé. */
  private readonly vistos = new Map<string, number>();

  constructor(@Inject(IMAGENS_DE_SATELITE) private readonly imagens: ImagensDeSatelite) {}

  /** Nulo = nenhuma imagem dos últimos 45 dias (ou do dia pedido) mostra os talhões. Lança se não conseguir ler. A foto só vem sem `dia`. */
  daRegiao(talhoes: Entrada[], caixa: Caixa, { dia, agora = new Date() }: Quando = {}): Promise<AguaDaRegiao | null> {
    return this.guardar(`${dia ?? 'ultima'} ${chaveDa(talhoes, caixa)}`, agora, () => this.procurar(talhoes, caixa, dia, agora));
  }

  /** Os dias dos últimos meses em que se vê pelo menos metade dos talhões, do mais novo ao mais velho. */
  datas(talhoes: Entrada[], caixa: Caixa, agora: Date = new Date()): Promise<{ dia: string; vistoPct: number }[]> {
    return this.guardar(`datas ${chaveDa(talhoes, caixa)}`, agora, () => this.procurarDatas(talhoes, caixa, agora));
  }

  private guardar<T>(chave: string, agora: Date, ler: () => Promise<T>): Promise<T> {
    const guardada = this.guardadas.get(chave);
    if (guardada && guardada.ate > agora.getTime()) return guardada.valor as Promise<T>;
    const valor = ler();
    valor.catch(() => this.guardadas.delete(chave));
    this.guardadas.delete(chave);
    if (this.guardadas.size >= GUARDADAS) this.guardadas.delete(this.guardadas.keys().next().value!);
    this.guardadas.set(chave, { ate: agora.getTime() + VALE_POR_MS, valor });
    return valor;
  }

  private async procurarDatas(talhoes: Entrada[], caixa: Caixa, agora: Date) {
    const inicio = Date.now();
    const { quadro, todos, meio } = gradeDa(talhoes, caixa);
    if (todos.length === 0) return [];
    const passagens = await this.imagens.passagens(meio.lng, meio.lat, diasAntes(agora, DIAS_DAS_DATAS), diaDe(agora));
    const lugar = chaveDa(talhoes, caixa);
    const porDia = new Map<string, number>();
    let abertas = 0;
    let falha: unknown = null;
    const fila = [...passagens];
    const conferir = async () => {
      for (let p = fila.shift(); p; p = fila.shift()) {
        const chave = `${p.pasta} ${lugar}`;
        let visto = this.vistos.get(chave);
        if (visto === undefined) {
          try {
            visto = 0;
            if (await this.imagens.promete(p, caixa)) {
              abertas++;
              const [classes] = await this.imagens.ler(p, 'SCL', quadro);
              visto = parteVista(pontosEscondidos(classes!, quadro.colunas, quadro.linhas), todos);
            }
          } catch (erro) {
            falha = erro;
            continue;
          }
          if (this.vistos.size >= VISTOS_GUARDADOS) this.vistos.delete(this.vistos.keys().next().value!);
          this.vistos.set(chave, visto);
        }
        porDia.set(p.dia, Math.max(visto, porDia.get(p.dia) ?? 0));
      }
    };
    await Promise.all(Array.from({ length: DE_CADA_VEZ }, conferir));
    const datas = [...porDia].filter(([, visto]) => visto >= MINIMO_NA_LISTA).sort(([a], [b]) => b.localeCompare(a)).map(([dia, visto]) => ({ dia, vistoPct: visto * 100 }));
    // Uma passagem que não respondeu não derruba a lista, mas ela é procurada de novo na próxima vez.
    if (falha) {
      if (datas.length === 0) throw falha;
      this.guardadas.delete(`datas ${lugar}`);
    }
    this.log.log(`${datas.length} dias com imagem boa em ${passagens.length} passagens, ${abertas} abertas, em ${Date.now() - inicio} ms`);
    return datas;
  }

  private async procurar(talhoes: Entrada[], caixa: Caixa, dia: string | undefined, agora: Date): Promise<AguaDaRegiao | null> {
    const inicio = Date.now();
    const { quadro, dentro, todos, meio } = gradeDa(talhoes, caixa);
    const { colunas: w, linhas: h } = quadro;
    if (todos.length === 0) return null;

    const passagens = await this.imagens.passagens(meio.lng, meio.lat, dia ?? diasAntes(agora, DIAS_PARA_TRAS), dia ?? diaDe(agora));
    let melhor: { passagem: Passagem; escondidos: Uint8Array; visto: number } | null = null;
    for (const passagem of passagens.slice(0, PASSAGENS_CONFERIDAS)) {
      const [classes] = await this.imagens.ler(passagem, 'SCL', quadro);
      const escondidos = pontosEscondidos(classes!, w, h);
      const visto = parteVista(escondidos, todos);
      if (visto > (melhor?.visto ?? MINIMO)) melhor = { passagem, escondidos, visto };
      if (visto >= BOM) break;
    }
    if (!melhor) {
      this.log.log(`nenhuma das ${passagens.length} imagens mostra os talhões (${Date.now() - inicio} ms)`);
      return null;
    }
    const { passagem, escondidos, visto } = melhor;
    const [[verde], [vermelho], [infra], [curta]] = (await Promise.all((['B03', 'B04', 'B08', 'B11'] as const).map((b) => this.imagens.ler(passagem, b, quadro)))) as [Uint16Array[], Uint16Array[], Uint16Array[], Uint16Array[]];
    // A foto é o fundo da página do PDF, que é sempre da última imagem: a do dia escolhido só vai para o mapa.
    const foto = dia ? [] : await this.imagens.ler(passagem, 'TCI', quadro);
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
    const nosTalhoes = new Uint8Array(w * h);
    for (const i of todos) nosTalhoes[i] = 1;
    return { dia: passagem.dia, quadro, pontos, dentro: nosTalhoes, celulas: dentro, foto, porTalhao, vistoPct: visto * 100 };
  }
}
