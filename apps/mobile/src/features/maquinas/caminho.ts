import type { CaminhoDaMaquina } from '@talhio/shared';

/** Um ponto do caminho: quando a máquina esteve ali e a que velocidade. */
export type PontoDoCaminho = { dia: string; quando: number; lng: number; lat: number; kmh: number };

export type GeoDoCaminho = GeoJSON.FeatureCollection<GeoJSON.MultiLineString, { id: string }>;
export const SEM_CAMINHO: GeoDoCaminho = { type: 'FeatureCollection', features: [] };

const METROS_POR_GRAU = 111_320;

/** As linhas do período: uma por dia (o `id` é o dia, para destacar o dia tocado). */
export function geoDoCaminho(dias: CaminhoDaMaquina['dias']): GeoDoCaminho {
  const features = dias.map((d) => ({
    type: 'Feature' as const,
    properties: { id: d.dia },
    geometry: {
      type: 'MultiLineString' as const,
      coordinates: d.trechos.map((t) => {
        const linha: [number, number][] = [];
        for (let i = 0; i + 3 < t.length; i += 4) linha.push([t[i + 1]!, t[i + 2]!]);
        return linha;
      }),
    },
  }));
  return features.length ? { type: 'FeatureCollection', features } : SEM_CAMINHO;
}

/** [oeste, sul, leste, norte] de tudo que a máquina andou no período, ou nulo sem caminho. */
export function limitesDoCaminho(dias: CaminhoDaMaquina['dias']): [number, number, number, number] | null {
  let oeste = Infinity;
  let sul = Infinity;
  let leste = -Infinity;
  let norte = -Infinity;
  for (const d of dias)
    for (const t of d.trechos)
      for (let i = 0; i + 3 < t.length; i += 4) {
        oeste = Math.min(oeste, t[i + 1]!);
        leste = Math.max(leste, t[i + 1]!);
        sul = Math.min(sul, t[i + 2]!);
        norte = Math.max(norte, t[i + 2]!);
      }
  return Number.isFinite(oeste) ? [oeste, sul, leste, norte] : null;
}

/**
 * O lugar do caminho mais perto do toque, com a hora e a velocidade DAQUELE lugar. O caminho guardado só tem as pontas
 * das retas, então o toque no meio de uma passada cai entre dois pontos: a hora e a velocidade saem na proporção do
 * trecho andado entre eles. Nulo se o toque ficou a mais de `alcanceM` de qualquer linha.
 */
export function pontoMaisPerto(dias: CaminhoDaMaquina['dias'], lng: number, lat: number, alcanceM: number): PontoDoCaminho | null {
  const porLng = METROS_POR_GRAU * Math.cos((lat * Math.PI) / 180);
  let melhor: PontoDoCaminho | null = null;
  let menor = alcanceM;
  for (const d of dias)
    for (const t of d.trechos)
      for (let i = 0; i + 7 < t.length; i += 4) {
        const ax = (t[i + 1]! - lng) * porLng;
        const ay = (t[i + 2]! - lat) * METROS_POR_GRAU;
        const bx = (t[i + 5]! - lng) * porLng;
        const by = (t[i + 6]! - lat) * METROS_POR_GRAU;
        const dx = bx - ax;
        const dy = by - ay;
        const comprimento2 = dx * dx + dy * dy;
        // Onde, entre A (0) e B (1), fica o ponto da reta mais perto do toque (que está na origem).
        const f = comprimento2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / comprimento2));
        const distancia = Math.hypot(ax + f * dx, ay + f * dy);
        if (distancia < menor) {
          menor = distancia;
          melhor = {
            dia: d.dia,
            quando: (t[i]! + f * (t[i + 4]! - t[i]!)) * 1000,
            lng: t[i + 1]! + f * (t[i + 5]! - t[i + 1]!),
            lat: t[i + 2]! + f * (t[i + 6]! - t[i + 2]!),
            kmh: Math.round((t[i + 3]! + f * (t[i + 7]! - t[i + 3]!)) * 10) / 10,
          };
        }
      }
  return melhor;
}
