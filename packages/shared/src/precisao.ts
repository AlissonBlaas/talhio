import { distanciaM } from './linhas';

/**
 * Precisão ao desenhar um talhão, igual no aplicativo e na web: ler e escrever coordenada, empurrar um canto em
 * metros, medir lados e encaixar um ponto no talhão vizinho. Tudo puro, sem mapa.
 */

/** [longitude, latitude], a ordem do GeoJSON. */
type Ponto = [lng: number, lat: number];

const METROS_POR_GRAU = 111_320;
const entre = (a: Ponto, b: Ponto) => distanciaM({ lat: a[1], lng: a[0] }, { lat: b[1], lng: b[0] });

/**
 * Lê uma coordenada escrita por gente, sempre LATITUDE primeiro (como o Google Maps e o Field Area Measure copiam):
 * "-31.765432, -52.345678", "-31,765432 -52,345678" (vírgula decimal), "31.7654 S 52.3456 O" e graus, minutos e
 * segundos ("31°45'55.4\"S 52°20'44.2\"W"). Nulo = não é uma coordenada (ou cai fora do mundo).
 */
export function lerCoordenada(texto: string): Ponto | null {
  const limpo = texto.trim().toUpperCase();
  if (!limpo) return null;
  const dentroDoMundo = (lat: number, lng: number): Ponto | null => (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lng, lat] : null);
  const numero = (pedaco: string) => Number(pedaco.replace(",", "."));

  // Graus, minutos e segundos, com a letra do lado (S e O/W são negativos).
  const gms = [...limpo.matchAll(/(\d{1,3})\s*[°º]\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:"|″|”|'')?\s*([NSLEOW])/g)];
  if (gms.length === 2) {
    const [lat, lng] = gms.map((m) => (Number(m[1]) + Number(m[2]) / 60 + numero(m[3]!) / 3600) * ('SOW'.includes(m[4]!) ? -1 : 1));
    return dentroDoMundo(lat!, lng!);
  }

  // Graus decimais. A letra do lado, se vier, só decide o sinal.
  const negativos = [...limpo.matchAll(/[NSLEOW]/g)].map((m) => 'SOW'.includes(m[0]));
  const semLetras = limpo.replace(/[NSLEOW°º]/g, " ").trim();
  let pedacos = semLetras.split(/[;\s]+/).filter(Boolean).map((p) => p.replace(/,$/, ""));
  if (pedacos.length === 1) {
    const partes = pedacos[0]!.split(",");
    // "-31.76,-52.34" (ponto decimal) ou "-31,76,-52,34" (vírgula decimal, colado).
    if (partes.length === 2) pedacos = partes;
    else if (partes.length === 4) pedacos = [`${partes[0]}.${partes[1]}`, `${partes[2]}.${partes[3]}`];
  }
  if (pedacos.length !== 2 || !pedacos.every((p) => /^[+-]?\d+(?:[.,]\d+)?$/.test(p))) return null;
  let [lat, lng] = pedacos.map(numero) as [number, number];
  if (negativos.length === 2) [lat, lng] = [Math.abs(lat) * (negativos[0] ? -1 : 1), Math.abs(lng) * (negativos[1] ? -1 : 1)];
  return dentroDoMundo(lat, lng);
}

/** Seis casas: cerca de 10 cm, mais fino que qualquer foto de satélite. */
export const escreverCoordenada = (ponto: Ponto) => `${ponto[1].toFixed(6)}, ${ponto[0].toFixed(6)}`;

/** O ponto que fica `lesteM` metros a leste e `norteM` a norte deste. */
export function empurrado(ponto: Ponto, lesteM: number, norteM: number): Ponto {
  return [ponto[0] + lesteM / (METROS_POR_GRAU * Math.cos((ponto[1] * Math.PI) / 180)), ponto[1] + norteM / METROS_POR_GRAU];
}

/** Comprimento de cada lado, em metros, na ordem dos cantos. Com dois cantos há um lado; com três ou mais, o contorno fecha. */
export function ladosEmMetros(cantos: Ponto[]): number[] {
  if (cantos.length < 2) return [];
  const quantos = cantos.length >= 3 ? cantos.length : cantos.length - 1;
  return Array.from({ length: quantos }, (_, i) => entre(cantos[i]!, cantos[(i + 1) % cantos.length]!));
}

/** Comprimento de uma linha aberta (a régua), em metros. */
export const comprimentoEmMetros = (pontos: Ponto[]) => pontos.slice(1).reduce((soma, p, i) => soma + entre(pontos[i]!, p), 0);

/**
 * Onde o ponto encaixa nos contornos vizinhos: no canto mais perto (até `alcanceDoCantoM`) ou, sem canto perto, no
 * ponto mais próximo de uma borda (até `alcanceDaBordaM`). Os alcances vêm em METROS: quem chama converte do tamanho
 * do dedo na tela para o chão, para o alcance ser o mesmo em qualquer zoom. Cada anel vem SEM repetir o primeiro
 * ponto no fim. Nulo = não encaixa em nada.
 */
export function encaixarNoVizinho(ponto: Ponto, aneis: Ponto[][], alcanceDoCantoM: number, alcanceDaBordaM: number): Ponto | null {
  const porLat = METROS_POR_GRAU;
  const porLng = METROS_POR_GRAU * Math.cos((ponto[1] * Math.PI) / 180);
  /** O ponto em metros, com o ponto procurado na origem. */
  const local = (p: Ponto): [number, number] => [(p[0] - ponto[0]) * porLng, (p[1] - ponto[1]) * porLat];
  const maior = Math.max(alcanceDoCantoM, alcanceDaBordaM);
  let canto: { d: number; em: Ponto } | null = null;
  let borda: { d: number; x: number; y: number } | null = null;
  for (const anel of aneis) {
    if (anel.length < 2) continue;
    const m = anel.map(local);
    for (let i = 0; i < m.length; i++) {
      const [ax, ay] = m[i]!;
      const [bx, by] = m[(i + 1) % m.length]!;
      // Lado inteiro longe do ponto: nem faz a conta.
      if (Math.min(ax, bx) > maior || Math.max(ax, bx) < -maior || Math.min(ay, by) > maior || Math.max(ay, by) < -maior) continue;
      const dCanto = Math.hypot(ax, ay);
      if (dCanto <= alcanceDoCantoM && (!canto || dCanto < canto.d)) canto = { d: dCanto, em: anel[i]! };
      const [vx, vy] = [bx - ax, by - ay];
      const tamanho2 = vx * vx + vy * vy;
      if (tamanho2 === 0) continue;
      const t = Math.max(0, Math.min(1, (-ax * vx - ay * vy) / tamanho2));
      const [x, y] = [ax + t * vx, ay + t * vy];
      const dBorda = Math.hypot(x, y);
      if (dBorda <= alcanceDaBordaM && (!borda || dBorda < borda.d)) borda = { d: dBorda, x, y };
    }
  }
  if (canto) return canto.em;
  return borda ? [ponto[0] + borda.x / porLng, ponto[1] + borda.y / porLat] : null;
}

/** Tira de um anel de GeoJSON o ponto de fechamento repetido (o último igual ao primeiro). */
export function anelAberto(anel: number[][]): Ponto[] {
  const pontos = anel.map((p) => [p[0]!, p[1]!] as Ponto);
  const [primeiro, ultimo] = [pontos[0], pontos[pontos.length - 1]];
  if (pontos.length > 1 && primeiro && ultimo && primeiro[0] === ultimo[0] && primeiro[1] === ultimo[1]) pontos.pop();
  return pontos;
}
