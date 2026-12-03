import { distanciaM } from "@talhio/shared";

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
    const [lat, lng] = gms.map((m) => (Number(m[1]) + Number(m[2]) / 60 + numero(m[3]!) / 3600) * ("SOW".includes(m[4]!) ? -1 : 1));
    return dentroDoMundo(lat!, lng!);
  }

  // Graus decimais. A letra do lado, se vier, só decide o sinal.
  const negativos = [...limpo.matchAll(/[NSLEOW]/g)].map((m) => "SOW".includes(m[0]));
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
