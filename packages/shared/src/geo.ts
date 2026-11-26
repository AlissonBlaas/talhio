import { z } from 'zod';

/** Ponto geográfico em graus decimais (WGS84). */
export const PosicaoSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type Posicao = z.infer<typeof PosicaoSchema>;

/** Polígono GeoJSON: coordinates[anel][ponto] = [lng, lat]. */
export const PoligonoSchema = z.object({
  type: z.literal('Polygon'),
  coordinates: z.array(z.array(z.tuple([z.number(), z.number()]))),
});
export type Poligono = z.infer<typeof PoligonoSchema>;

const RAIO_TERRA_M = 6_378_137;
const rad = (graus: number) => (graus * Math.PI) / 180;

/** Área de um anel [lng, lat][] sobre a esfera, em metros quadrados (com sinal). */
function areaDoAnel(anel: [number, number][]): number {
  const n = anel.length;
  if (n < 3) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const p1 = anel[i]!;
    const p2 = anel[(i + 1) % n]!;
    const p3 = anel[(i + 2) % n]!;
    total += (rad(p3[0]) - rad(p1[0])) * Math.sin(rad(p2[1]));
  }
  return (total * RAIO_TERRA_M * RAIO_TERRA_M) / 2;
}

/**
 * Área do polígono em hectares, considerando a curvatura da Terra.
 * Mesmo cálculo no app (prévia ao desenhar) e no backend (valor salvo).
 * Com PostGIS, o valor salvo passa a vir de ST_Area(contorno::geography).
 */
export function areaHaDoPoligono(poligono: Poligono): number {
  const [externo, ...buracos] = poligono.coordinates;
  if (!externo) return 0;
  const semFecho = (anel: [number, number][]) => {
    const a = anel[0];
    const z = anel[anel.length - 1];
    return a && z && a[0] === z[0] && a[1] === z[1] ? anel.slice(0, -1) : anel;
  };
  const area = Math.abs(areaDoAnel(semFecho(externo))) - buracos.reduce((s, b) => s + Math.abs(areaDoAnel(semFecho(b))), 0);
  return Math.max(0, area) / 10_000;
}

/**
 * O contorno cruza a si mesmo? Um talhão é uma borda só, que não se atravessa: quando dois lados não vizinhos se
 * cortam (ou o desenho passa duas vezes pelo mesmo lugar), a área e tudo que depende dela (hectares, porcentagem
 * feita) saem errados. Acontece quando um arquivo de LINHAS é lido como contorno, ou quando os cantos são tocados
 * fora de ordem ao desenhar. Aceita o anel fechado (último ponto igual ao primeiro) ou aberto.
 */
export function contornoSeCruza(anel: [number, number][]): boolean {
  const a0 = anel[0];
  const z = anel[anel.length - 1];
  const aberto = a0 && z && anel.length > 1 && a0[0] === z[0] && a0[1] === z[1] ? anel.slice(0, -1) : anel;
  // Ponto repetido em seguida (comum em arquivo exportado) é um canto só, não um lado de comprimento zero.
  const pontos = aberto.filter((p, i) => i === 0 || p[0] !== aberto[i - 1]![0] || p[1] !== aberto[i - 1]![1]);
  const n = pontos.length;
  if (n < 4) return false;
  // De que lado de AB fica C: positivo, negativo ou zero (em cima da reta).
  const lado = (a: [number, number], b: [number, number], c: [number, number]) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const entre = (a: [number, number], b: [number, number], c: [number, number]) =>
    Math.min(a[0], b[0]) <= c[0] && c[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= c[1] && c[1] <= Math.max(a[1], b[1]);
  for (let i = 0; i < n; i++) {
    const a = pontos[i]!;
    const b = pontos[(i + 1) % n]!;
    for (let j = i + 1; j < n; j++) {
      // Lados vizinhos dividem um canto: isso não é cruzar.
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      const c = pontos[j]!;
      const d = pontos[(j + 1) % n]!;
      const d1 = lado(a, b, c);
      const d2 = lado(a, b, d);
      const d3 = lado(c, d, a);
      const d4 = lado(c, d, b);
      if (d1 !== d2 && d3 !== d4 && d1 !== 0 && d2 !== 0 && d3 !== 0 && d4 !== 0) return true;
      // Um canto encostado no meio de outro lado, ou dois lados um por cima do outro.
      if ((d1 === 0 && entre(a, b, c)) || (d2 === 0 && entre(a, b, d)) || (d3 === 0 && entre(c, d, a)) || (d4 === 0 && entre(c, d, b))) return true;
    }
  }
  return false;
}
