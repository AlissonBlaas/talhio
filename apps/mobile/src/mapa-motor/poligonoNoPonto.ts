import type { LngLat } from './tipos';

/** O ponto está dentro do anel? Conta de cruzamentos (raio para a direita); o anel pode vir fechado ou não. */
function dentroDoAnel(anel: GeoJSON.Position[], [x, y]: LngLat): boolean {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i] as [number, number];
    const [xj, yj] = anel[j] as [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/**
 * Qual polígono da coleção contém o ponto tocado (o `id` das propriedades), ou nulo. Conta feita aqui, com o
 * mesmo GeoJSON que a camada desenha: o toque no MEIO de um talhão sem cor de operação (preenchimento transparente)
 * não chega como toque na camada, chega como toque no fundo do mapa, e só a borda e a etiqueta respondiam.
 * Com polígonos sobrepostos, vale o menor (o de dentro).
 */
export function idDoPoligonoNoPonto(geo: GeoJSON.FeatureCollection<GeoJSON.Polygon>, ponto: LngLat): string | null {
  let achado: { id: string; tamanho: number } | null = null;
  for (const feature of geo.features) {
    const [fora, ...buracos] = feature.geometry.coordinates;
    const id = feature.properties?.id;
    if (!fora || typeof id !== 'string') continue;
    if (!dentroDoAnel(fora, ponto) || buracos.some((buraco) => dentroDoAnel(buraco, ponto))) continue;
    const xs = fora.map((p) => p[0] as number);
    const ys = fora.map((p) => p[1] as number);
    const tamanho = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    if (!achado || tamanho < achado.tamanho) achado = { id, tamanho };
  }
  return achado?.id ?? null;
}
