import { lerDbf } from './exportacao';
import { areaHa, fechar, type FazendaImportada } from './gen4';
import type { TalhaoExterno } from './tipos';

/**
 * Leitor de Shapefile de talhões (o formato em que o Operations Center e a maioria dos programas de agricultura de
 * precisão exportam os limites): cada polígono do .shp vira um talhão, com o nome tirado do .dbf.
 *
 * Só polígonos (tipos 5, 15 e 25). Anel de fora de cada parte vira um talhão; buraco é ignorado. As coordenadas têm
 * que estar em graus (WGS84), como no KML: arquivo em metros (projeção UTM e parecidas) é recusado, porque converter
 * errado poria o talhão no lugar errado sem ninguém perceber. Função pura: recebe os bytes; quem abre o zip é quem chama.
 */
export class ShapefileInvalido extends Error {
  constructor(readonly motivo: 'nao-e-shapefile' | 'sem-poligonos' | 'em-metros') {
    super(motivo);
  }
}

/** Colunas do .dbf em que o nome do talhão costuma estar, na ordem de preferência. */
const COLUNAS_DO_NOME = ['FIELD_NAME', 'FIELDNAME', 'FIELD', 'TALHAO', 'NOME', 'NAME', 'NOME_TALHA', 'LABEL', 'DESCRICAO', 'ID'];
const COLUNAS_DA_FAZENDA = ['FARM_NAME', 'FARMNAME', 'FARM', 'FAZENDA', 'CLIENT_NAM', 'CLIENT', 'CLIENTE'];

/** Área com sinal num plano simples: negativa = sentido horário (no Shapefile, o anel de fora). */
function sentido(anel: [number, number][]): number {
  let soma = 0;
  for (let i = 0; i < anel.length; i++) {
    const [x1, y1] = anel[i]!;
    const [x2, y2] = anel[(i + 1) % anel.length]!;
    soma += x1 * y2 - x2 * y1;
  }
  return soma;
}

function idDe(nome: string, contorno: [number, number][]): string {
  let h = 2166136261;
  for (const c of `${nome}|${contorno[0]?.join(',') ?? ''}|${contorno.length}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return `shp-${h.toString(36)}`;
}

export function lerShapefile(shp: Uint8Array, dbf?: Uint8Array | null, prj?: string | null): FazendaImportada {
  const v = new DataView(shp.buffer, shp.byteOffset, shp.byteLength);
  if (shp.byteLength < 100 || v.getInt32(0, false) !== 9994) throw new ShapefileInvalido('nao-e-shapefile');
  // Projeção declarada em metros: não é para adivinhar a conversão.
  if (prj && /PROJCS\s*\[/i.test(prj)) throw new ShapefileInvalido('em-metros');

  let linhas: Record<string, string>[] = [];
  try {
    if (dbf) linhas = lerDbf(dbf);
  } catch {
    linhas = [];
  }
  const colunaDoNome = COLUNAS_DO_NOME.find((c) => linhas.some((l) => (l[c] ?? '') !== ''));
  const colunaDaFazenda = COLUNAS_DA_FAZENDA.find((c) => linhas.some((l) => (l[c] ?? '') !== ''));

  const talhoes: TalhaoExterno[] = [];
  let registro = 0;
  let p = 100;
  while (p + 12 <= shp.byteLength) {
    const bytes = v.getInt32(p + 4, false) * 2; // o tamanho vem em palavras de 16 bits
    const inicio = p + 8;
    const fim = inicio + bytes;
    p = fim;
    const linha = linhas[registro];
    registro++;
    if (bytes < 4 || fim > shp.byteLength) break;
    const tipo = v.getInt32(inicio, true);
    if (tipo !== 5 && tipo !== 15 && tipo !== 25) continue; // 0 = vazio; ponto e linha não são talhão
    if (bytes < 44) continue;
    const partes = v.getInt32(inicio + 36, true);
    const pontos = v.getInt32(inicio + 40, true);
    const iniPartes = inicio + 44;
    const iniPontos = iniPartes + partes * 4;
    if (partes <= 0 || pontos <= 0 || iniPontos + pontos * 16 > fim) continue;

    const aneis: [number, number][][] = [];
    for (let i = 0; i < partes; i++) {
      const de = v.getInt32(iniPartes + i * 4, true);
      const ate = i + 1 < partes ? v.getInt32(iniPartes + (i + 1) * 4, true) : pontos;
      const anel: [number, number][] = [];
      for (let k = de; k < ate && k < pontos; k++) anel.push([v.getFloat64(iniPontos + k * 16, true), v.getFloat64(iniPontos + k * 16 + 8, true)]);
      aneis.push(anel);
    }
    if (aneis.some((a) => a.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 180 || Math.abs(y) > 90))) throw new ShapefileInvalido('em-metros');

    // Anel de fora = sentido horário. Arquivo que não segue a regra: fica o maior anel.
    let fora = aneis.filter((a) => sentido(a) < 0);
    if (fora.length === 0) fora = [...aneis].sort((a, b) => Math.abs(sentido(b)) - Math.abs(sentido(a))).slice(0, 1);

    const base = (colunaDoNome ? linha?.[colunaDoNome] : '') || `Talhão ${registro}`;
    let parte = 0;
    for (const anel of fora) {
      const cantos = anel.length > 1 && anel[0]![0] === anel.at(-1)![0] && anel[0]![1] === anel.at(-1)![1] ? anel.slice(0, -1) : anel;
      if (cantos.length < 3) continue;
      const contorno = fechar(cantos);
      const area = Math.round(areaHa(contorno) * 10) / 10;
      if (area <= 0) continue;
      parte++;
      const nome = fora.length > 1 ? `${base} (${parte})` : base;
      talhoes.push({ id: idDe(nome, contorno), nome, cultura: null, areaHa: area, contorno });
    }
  }
  if (talhoes.length === 0) throw new ShapefileInvalido('sem-poligonos');
  const cliente = (colunaDaFazenda && linhas.find((l) => (l[colunaDaFazenda] ?? '') !== '')?.[colunaDaFazenda]) || 'Fazenda';
  return { cliente, talhoes, linhas: [] };
}
