import { createHash } from 'node:crypto';
import type { TrechoDoCaminho } from './caminho';
import type { TalhaoExterno } from './tipos';

/**
 * Muda quando a CONTA de `refazerPeloCaminho` muda de um jeito que altera o resultado (aí todos os dias são refeitos
 * uma vez na subida seguinte). Mudança só de desempenho não mexe aqui.
 */
export const VERSAO_DA_CONTA = 1;

/** Caixa envolvente: [menor lng, menor lat, maior lng, maior lat]. */
export type CaixaDoTalhao = [number, number, number, number];

/**
 * A marca do que as contas dos dias passados dependem: os talhões (id, nome, área e contorno, na ordem em que vêm) e
 * as larguras (das passadas de cada talhão e a informada para cada máquina). Guardada por fazenda depois de cada
 * `refazerPeloCaminho`: enquanto a marca de agora for igual à guardada, não há o que refazer (nem ao subir a API).
 * A marca e a caixa de CADA talhão servem para refazer só os dias que passaram perto do talhão que mudou.
 */
export interface MarcaDoRefeito {
  versao: number;
  /** Tudo junto: é o que se compara para saber se algo mudou. */
  resumo: string;
  /** Só as larguras. Largura diferente muda os hectares de qualquer dia. */
  larguras: string;
  talhoes: { id: string; marca: string; caixa: CaixaDoTalhao | null }[];
}

const sha = (texto: string) => createHash('sha256').update(texto).digest('hex');

function caixaDe(contorno: [number, number][]): CaixaDoTalhao | null {
  if (contorno.length === 0) return null;
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of contorno) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLng, minLat, maxLng, maxLat].every(Number.isFinite) ? [minLng, minLat, maxLng, maxLat] : null;
}

export function marcaDoRefeito(talhoes: TalhaoExterno[], larguras: Map<string, number>, larguraPorMaquina: Map<string, number>): MarcaDoRefeito {
  const dosTalhoes = talhoes.map((t) => ({ id: t.id, marca: sha(JSON.stringify([t.id, t.nome, t.areaHa, t.contorno])), caixa: caixaDe(t.contorno) }));
  // As larguras das passadas vão na ordem em que vêm (a média delas é somada nessa ordem); as das máquinas, por id.
  const dasLarguras = sha(JSON.stringify([[...larguras], [...larguraPorMaquina].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))]));
  return { versao: VERSAO_DA_CONTA, resumo: sha(JSON.stringify([VERSAO_DA_CONTA, dasLarguras, dosTalhoes.map((t) => t.marca)])), larguras: dasLarguras, talhoes: dosTalhoes };
}

/**
 * O que mudou entre a marca guardada e a de agora. Nulo = refazer TODOS os dias (primeira vez, conta de outra versão,
 * largura diferente, talhões em outra ordem ou marca guardada que não dá para ler). Senão, as caixas dos talhões que
 * entraram, saíram ou mudaram (a de antes e a de agora): só o dia cujo caminho passa perto de uma delas pode dar
 * resultado diferente. Lista vazia = nada mudou.
 *
 * Por que a ordem importa: onde dois talhões se sobrepõem, o ponto conta no PRIMEIRO da lista. Tirar ou pôr um
 * talhão não troca a ordem dos outros; se os que ficaram trocaram de lugar entre si, refaz tudo.
 */
export function oQueMudou(anterior: MarcaDoRefeito | null | undefined, atual: MarcaDoRefeito): CaixaDoTalhao[] | null {
  if (!anterior || anterior.versao !== atual.versao || anterior.larguras !== atual.larguras || !Array.isArray(anterior.talhoes)) return null;
  const antes = new Map(anterior.talhoes.map((t) => [t.id, t]));
  const agora = new Map(atual.talhoes.map((t) => [t.id, t]));
  // Id repetido na lista: não dá para comparar um a um.
  if (antes.size !== anterior.talhoes.length || agora.size !== atual.talhoes.length) return null;
  const ficaramAntes = anterior.talhoes.filter((t) => agora.has(t.id)).map((t) => t.id);
  const ficaramAgora = atual.talhoes.filter((t) => antes.has(t.id)).map((t) => t.id);
  if (ficaramAntes.some((id, i) => id !== ficaramAgora[i])) return null;
  const caixas: CaixaDoTalhao[] = [];
  const caixaValida = (c: unknown): c is CaixaDoTalhao => Array.isArray(c) && c.length === 4 && c.every((n) => typeof n === 'number' && Number.isFinite(n));
  for (const t of anterior.talhoes) {
    if (agora.get(t.id)?.marca === t.marca) continue;
    // Talhão que saiu ou mudou e não tem a caixa de antes guardada: não dá para saber por onde ele passava.
    if (t.caixa !== null && !caixaValida(t.caixa)) return null;
    if (t.caixa) caixas.push(t.caixa);
  }
  for (const t of atual.talhoes) if (antes.get(t.id)?.marca !== t.marca && t.caixa) caixas.push(t.caixa);
  return caixas;
}

const M_POR_GRAU = 111_320;

/**
 * O caminho guardado de um dia passa a menos de `margemM` de alguma das caixas? A conta é pela caixa de cada pedaço
 * de reta entre dois pontos guardados (inclusive o salto entre dois trechos), então erra só para o lado de refazer um
 * dia a mais, nunca a menos: todo ponto que as contas do dia usam fica numa dessas retas.
 */
export function passaPerto(trechos: TrechoDoCaminho[], caixas: CaixaDoTalhao[], margemM: number): boolean {
  if (caixas.length === 0) return false;
  const alargadas = caixas.map(([minLng, minLat, maxLng, maxLat]) => {
    const dLat = margemM / M_POR_GRAU;
    // O grau de longitude encolhe longe do equador: usa a latitude da caixa mais distante dele (a maior margem em graus).
    const cos = Math.max(0.01, Math.cos((Math.max(Math.abs(minLat), Math.abs(maxLat)) * Math.PI) / 180));
    const dLng = margemM / (M_POR_GRAU * cos);
    return [minLng - dLng, minLat - dLat, maxLng + dLng, maxLat + dLat] as const;
  });
  let lngAntes: number | null = null;
  let latAntes = 0;
  for (const trecho of trechos) {
    for (let i = 0; i + 3 < trecho.length; i += 4) {
      const lng = trecho[i + 1]!;
      const lat = trecho[i + 2]!;
      const lngA = lngAntes ?? lng;
      const latA = lngAntes === null ? lat : latAntes;
      const [x0, x1] = lngA < lng ? [lngA, lng] : [lng, lngA];
      const [y0, y1] = latA < lat ? [latA, lat] : [lat, latA];
      for (const c of alargadas) if (x1 >= c[0] && x0 <= c[2] && y1 >= c[1] && y0 <= c[3]) return true;
      lngAntes = lng;
      latAntes = lat;
    }
  }
  return false;
}
