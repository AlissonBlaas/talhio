import { areaHa, fechar, type FazendaImportada } from './gen4';
import type { TalhaoExterno } from './tipos';

/**
 * Lê talhões de um arquivo DXF (o formato de troca do AutoCAD e dos outros programas de CAD; o DWG é fechado e não é
 * lido: no CAD, "Salvar como" DXF). Cada linha FECHADA do desenho (LWPOLYLINE ou POLYLINE) vira um talhão; o nome é o
 * texto escrito dentro dela (TEXT ou MTEXT) e, sem texto, o nome da camada com um número.
 *
 * Coordenadas: levantamento topográfico vem em metros (UTM). O arquivo não diz em qual zona, então quem chama informa
 * (`zona` e hemisfério), tirados de onde a fazenda já está. Desenho que já está em graus (longitude, latitude) é
 * usado como está. Elipsoide GRS80, o do SIRGAS 2000 e praticamente o do WGS84: a diferença é de milímetros.
 *
 * O que NÃO é lido: arcos (o trecho curvo de uma polilinha entra como reta entre os dois pontos), blocos inseridos
 * (INSERT), hachuras e linhas soltas que só parecem fechar.
 */

export class DxfInvalido extends Error {
  constructor(readonly motivo: 'nao-e-dxf' | 'sem-poligonos' | 'sem-zona') {
    super(motivo);
  }
}

export interface OpcoesDoDxf {
  /** Zona UTM de 1 a 60 (o Rio Grande do Sul fica nas zonas 21 e 22). Só é usada se o desenho estiver em metros. */
  zona?: number;
  /** Hemisfério sul (o padrão, para o Brasil). */
  sul?: boolean;
}

type Ponto = [number, number];
interface Anel {
  pontos: Ponto[];
  camada: string;
}

/** Os pares (código, valor) do arquivo: o DXF em texto é uma linha com o código e a seguinte com o valor. */
function pares(texto: string): [number, string][] {
  const linhas = texto.split(/\r\n|\r|\n/);
  const lidos: [number, string][] = [];
  for (let i = 0; i + 1 < linhas.length; i += 2) {
    const codigo = Number(linhas[i]!.trim());
    if (!Number.isInteger(codigo)) throw new DxfInvalido('nao-e-dxf');
    lidos.push([codigo, linhas[i + 1]!.trim()]);
  }
  return lidos;
}

/** Tira os códigos de formatação do MTEXT (`\P` quebra de linha, `{\fArial|b0;...}`, `\H2.5;`...) e fica com o texto. */
const semFormatacao = (texto: string) =>
  texto
    .replace(/\\P/gi, ' ')
    .replace(/\\[A-Za-z][^;\\{}]*;/g, '')
    .replace(/\\[LlOoKk]/g, '')
    .replace(/[{}]/g, '')
    .replace(/%%[A-Za-z]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function dentro([x, y]: Ponto, anel: Ponto[]): boolean {
  let sim = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i]!;
    const [xj, yj] = anel[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) sim = !sim;
  }
  return sim;
}

/** Área do anel nas unidades do desenho (metros quadrados se o desenho está em metros). */
function areaPlana(anel: Ponto[]): number {
  let soma = 0;
  for (let i = 0; i < anel.length; i++) {
    const [x1, y1] = anel[i]!;
    const [x2, y2] = anel[(i + 1) % anel.length]!;
    soma += x1 * y2 - x2 * y1;
  }
  return Math.abs(soma) / 2;
}

/**
 * Área real, em m², de um anel desenhado em UTM. A projeção encolhe ou estica um pouco o desenho conforme a distância
 * do meridiano central (fator de escala `k`, de 0,9996 no meio da zona a cerca de 1,001 na borda): a área no chão é a
 * do desenho dividida por k².
 */
function areaNoChao(anel: Ponto[]): number {
  const leste = anel.reduce((s, p) => s + p[0], 0) / anel.length;
  const k = 0.9996 * (1 + (leste - 500_000) ** 2 / (2 * 0.9996 ** 2 * 6_371_000 ** 2));
  return areaPlana(anel) / k ** 2;
}

/**
 * De UTM (metros leste e norte) para longitude e latitude em graus, pela série de Krüger (precisão de milímetros
 * dentro da zona). Elipsoide GRS80.
 */
export function utmParaGraus(leste: number, norte: number, zona: number, sul = true): Ponto {
  const a = 6378137;
  const f = 1 / 298.257222101;
  const k0 = 0.9996;
  const n = f / (2 - f);
  const A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const beta = [n / 2 - (2 * n ** 2) / 3 + (37 * n ** 3) / 96, n ** 2 / 48 + n ** 3 / 15, (17 * n ** 3) / 480];
  const delta = [2 * n - (2 * n ** 2) / 3 - 2 * n ** 3, (7 * n ** 2) / 3 - (8 * n ** 3) / 5, (56 * n ** 3) / 15];
  const xi = (norte - (sul ? 10_000_000 : 0)) / (k0 * A);
  const eta = (leste - 500_000) / (k0 * A);
  let xiL = xi;
  let etaL = eta;
  for (let j = 1; j <= 3; j++) {
    xiL -= beta[j - 1]! * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    etaL -= beta[j - 1]! * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }
  const chi = Math.asin(Math.sin(xiL) / Math.cosh(etaL));
  let lat = chi;
  for (let j = 1; j <= 3; j++) lat += delta[j - 1]! * Math.sin(2 * j * chi);
  const lng = Math.atan2(Math.sinh(etaL), Math.cos(xiL));
  const graus = 180 / Math.PI;
  return [(zona * 6 - 183) + lng * graus, lat * graus];
}

/** A zona UTM de uma longitude em graus. */
export const zonaUtmDe = (lng: number) => Math.min(60, Math.max(1, Math.floor((lng + 180) / 6) + 1));

function idDe(nome: string, contorno: Ponto[]): string {
  let h = 2166136261;
  for (const c of `${nome}|${contorno[0]?.join(',') ?? ''}|${contorno.length}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return `dxf-${h.toString(36)}`;
}

export function lerDxf(texto: string, opcoes: OpcoesDoDxf = {}): FazendaImportada {
  if (!/\bSECTION\b/.test(texto.slice(0, 4000)) && !/\bENTITIES\b/.test(texto)) throw new DxfInvalido('nao-e-dxf');
  const todos = pares(texto);
  // Só a seção ENTITIES: os blocos (peças reusadas) têm polilinhas que não estão no lugar do desenho.
  const inicio = todos.findIndex(([c, v], i) => c === 2 && v === 'ENTITIES' && todos[i - 1]?.[0] === 0 && todos[i - 1]?.[1] === 'SECTION');
  if (inicio < 0) throw new DxfInvalido('nao-e-dxf');
  const fim = todos.findIndex(([c, v], i) => i > inicio && c === 0 && v === 'ENDSEC');
  const entidades = todos.slice(inicio + 1, fim < 0 ? undefined : fim);

  const aneis: Anel[] = [];
  const textos: { ponto: Ponto; texto: string }[] = [];
  let polilinha: { anel: Anel; fechada: boolean } | null = null;
  const guardar = (anel: Anel, fechada: boolean) => {
    const p = anel.pontos;
    const repete = p.length > 1 && Math.abs(p[0]![0] - p.at(-1)![0]) < 1e-9 && Math.abs(p[0]![1] - p.at(-1)![1]) < 1e-9;
    if (!fechada && !repete) return;
    const cantos = repete ? p.slice(0, -1) : p;
    if (cantos.length >= 3) aneis.push({ pontos: cantos, camada: anel.camada });
  };

  for (let i = 0; i < entidades.length; i++) {
    if (entidades[i]![0] !== 0) continue;
    const tipo = entidades[i]![1];
    let j = i + 1;
    while (j < entidades.length && entidades[j]![0] !== 0) j++;
    const campos = entidades.slice(i + 1, j);
    const um = (codigo: number) => campos.find(([c]) => c === codigo)?.[1];
    const camada = um(8) ?? '';
    if (tipo === 'LWPOLYLINE') {
      const pontos: Ponto[] = [];
      let x: number | null = null;
      for (const [c, v] of campos) {
        if (c === 10) x = Number(v);
        else if (c === 20 && x !== null) {
          pontos.push([x, Number(v)]);
          x = null;
        }
      }
      guardar({ pontos, camada }, (Number(um(70) ?? 0) & 1) === 1);
    } else if (tipo === 'POLYLINE') {
      polilinha = { anel: { pontos: [], camada }, fechada: (Number(um(70) ?? 0) & 1) === 1 };
    } else if (tipo === 'VERTEX' && polilinha) {
      const x = Number(um(10));
      const y = Number(um(20));
      if (Number.isFinite(x) && Number.isFinite(y)) polilinha.anel.pontos.push([x, y]);
    } else if (tipo === 'SEQEND' && polilinha) {
      guardar(polilinha.anel, polilinha.fechada);
      polilinha = null;
    } else if (tipo === 'TEXT' || tipo === 'MTEXT') {
      const x = Number(um(10));
      const y = Number(um(20));
      // No MTEXT comprido o texto vem em pedaços: os códigos 3 primeiro, o 1 por último.
      const escrito = semFormatacao([...campos.filter(([c]) => c === 3).map(([, v]) => v), um(1) ?? ''].join(''));
      if (Number.isFinite(x) && Number.isFinite(y) && escrito) textos.push({ ponto: [x, y], texto: escrito });
    }
    i = j - 1;
  }
  const validos = aneis.filter((a) => a.pontos.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  if (validos.length === 0) throw new DxfInvalido('sem-poligonos');

  // Desenho em graus (longitude, latitude) ou em metros (UTM)? Em graus, nenhum número passa de 180.
  const emGraus = validos.every((a) => a.pontos.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90));
  if (!emGraus && !opcoes.zona) throw new DxfInvalido('sem-zona');
  const paraGraus = (p: Ponto): Ponto => (emGraus ? p : utmParaGraus(p[0], p[1], opcoes.zona!, opcoes.sul ?? true));

  // Cada texto dá nome ao MENOR contorno que o contém (um quarteirão desenhado em volta dos talhões não rouba o nome).
  const nomes = new Map<Anel, string>();
  const porArea = [...validos].sort((a, b) => areaPlana(a.pontos) - areaPlana(b.pontos));
  for (const t of textos) {
    const dono = porArea.find((a) => !nomes.has(a) && dentro(t.ponto, a.pontos));
    if (dono) nomes.set(dono, t.texto);
  }

  const talhoes: TalhaoExterno[] = [];
  const contagem = new Map<string, number>();
  const usados = new Set<string>();
  for (const anel of validos) {
    const cantos = anel.pontos.map(paraGraus).map(([lng, lat]) => [Math.round(lng * 1e7) / 1e7, Math.round(lat * 1e7) / 1e7] as Ponto);
    const contorno = fechar(cantos);
    // Em metros, a área sai do próprio desenho (é a que o CAD mostra), corrigida pela escala da projeção UTM naquele
    // lugar; em graus, vale a mesma conta dos outros arquivos.
    const area = Math.round((emGraus ? areaHa(contorno) : areaNoChao(anel.pontos) / 10_000) * 10) / 10;
    // Menos de 0,1 ha não é talhão: é símbolo, legenda ou moldura de texto do desenho.
    if (area < 0.1) continue;
    const camada = anel.camada && anel.camada !== '0' ? anel.camada : 'Talhão';
    let nome = nomes.get(anel);
    if (!nome) {
      const n = (contagem.get(camada) ?? 0) + 1;
      contagem.set(camada, n);
      nome = `${camada} ${n}`;
    }
    // Dois contornos com o mesmo texto: o segundo ganha um número, senão um trocaria o outro na importação.
    let unico = nome;
    for (let n = 2; usados.has(unico.toLowerCase()); n++) unico = `${nome} (${n})`;
    usados.add(unico.toLowerCase());
    talhoes.push({ id: idDe(unico, contorno), nome: unico, cultura: null, areaHa: area, contorno });
  }
  if (talhoes.length === 0) throw new DxfInvalido('sem-poligonos');
  return { cliente: 'Fazenda', talhoes, linhas: [] };
}
