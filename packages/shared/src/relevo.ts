import { z } from 'zod';

/**
 * Relevo da fazenda: a altitude do terreno, para o mapa em 3D e para a camada de cores (azul = baixo, vermelho = alto).
 * Vem do modelo de altitude Copernicus GLO-30: um ponto a cada 30 m, com erro de alguns metros, e mato fechado ou
 * construção conta como terreno. Serve para comparar partes altas e baixas; NÃO serve para taipa nem nivelamento.
 */

/** Um pedaço de terreno com talhões vizinhos (fazenda com áreas distantes tem mais de um). */
export const RegiaoDoRelevoSchema = z.object({
  /** O primeiro ponto da grade (canto noroeste), em graus. */
  oeste: z.number(),
  norte: z.number(),
  /** Distância entre pontos, em graus. As linhas descem para o sul. */
  passoLng: z.number().positive(),
  passoLat: z.number().positive(),
  colunas: z.number().int().min(2),
  linhas: z.number().int().min(2),
  /** Altitude típica do pedaço: na borda da grade o relevo se desfaz até ela, sem degrau. */
  baseM: z.number(),
  /** Altitudes em DECÍMETROS, linha por linha, cada uma como a diferença para a anterior (comprime muito melhor). */
  diferencas: z.array(z.number().int()),
});
export type RegiaoDoRelevo = z.infer<typeof RegiaoDoRelevoSchema>;

export const RelevoDoTalhaoSchema = z.object({ talhaoId: z.string(), mediaM: z.number(), minM: z.number(), maxM: z.number() });
export type RelevoDoTalhao = z.infer<typeof RelevoDoTalhaoSchema>;

export const RelevoSchema = z.object({
  regioes: z.array(RegiaoDoRelevoSchema),
  /** Altitude de cada talhão (média, menor e maior). Talhão fora daqui não tem leitura. */
  talhoes: z.array(RelevoDoTalhaoSchema),
  /** As pontas da escala de cores, em metros: as altitudes dos talhões, sem os extremos (2% de cada lado). */
  escala: z.object({ baixoM: z.number(), altoM: z.number() }),
});
export type Relevo = z.infer<typeof RelevoSchema>;

/** O crédito que a licença do Copernicus DEM pede em tudo que mostra o relevo. */
export const CREDITO_DO_RELEVO = 'Relevo: produzido com Copernicus WorldDEM-30 © DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018, fornecido pelo COPERNICUS da União Europeia e da ESA';

/** Uma região pronta para consulta: as altitudes em metros, já sem a compressão. */
export type GradeDeAltitude = Omit<RegiaoDoRelevo, 'diferencas'> & { alturas: Float32Array };

export function abrirRegiao({ diferencas, ...regiao }: RegiaoDoRelevo): GradeDeAltitude {
  const alturas = new Float32Array(regiao.colunas * regiao.linhas);
  let soma = 0;
  for (let i = 0; i < alturas.length; i++) {
    soma += diferencas[i] ?? 0;
    alturas[i] = soma / 10;
  }
  return { ...regiao, alturas };
}

export function fecharRegiao({ alturas, ...regiao }: GradeDeAltitude): RegiaoDoRelevo {
  let anterior = 0;
  const diferencas = Array.from(alturas, (altura) => {
    const dm = Math.round(altura * 10);
    const diferenca = dm - anterior;
    anterior = dm;
    return diferenca;
  });
  return { ...regiao, diferencas };
}

/** Altitude num ponto, interpolada entre os quatro pontos em volta. Nulo fora da grade. */
export function altitudeEm(grade: GradeDeAltitude, lng: number, lat: number): number | null {
  const x = (lng - grade.oeste) / grade.passoLng;
  const y = (grade.norte - lat) / grade.passoLat;
  if (!(x >= 0 && y >= 0 && x <= grade.colunas - 1 && y <= grade.linhas - 1)) return null;
  const c = Math.min(Math.floor(x), grade.colunas - 2);
  const l = Math.min(Math.floor(y), grade.linhas - 2);
  const fx = x - c;
  const fy = y - l;
  const i = l * grade.colunas + c;
  const a = grade.alturas;
  return (a[i]! * (1 - fx) + a[i + 1]! * fx) * (1 - fy) + (a[i + grade.colunas]! * (1 - fx) + a[i + grade.colunas + 1]! * fx) * fy;
}

/** Quanto o relevo vale num ponto: 1 no miolo, caindo suave até 0 na borda da grade (`faixa` = parte da borda, em graus). */
export function pesoNaBorda(grade: GradeDeAltitude, lng: number, lat: number, faixa: number): number {
  const dentro = Math.min(lng - grade.oeste, grade.oeste + (grade.colunas - 1) * grade.passoLng - lng, grade.norte - lat, lat - (grade.norte - (grade.linhas - 1) * grade.passoLat));
  const t = Math.max(0, Math.min(1, dentro / faixa));
  return t * t * (3 - 2 * t);
}

/** As cores da escala, do mais baixo ao mais alto. */
export const CORES_DO_RELEVO: [number, number, number][] = [
  [33, 71, 199],
  [51, 173, 219],
  [107, 199, 107],
  [247, 217, 77],
  [214, 41, 33],
];

/** A cor de uma altitude dentro da escala (fora dela, a cor da ponta). */
export function corDaAltitude(altitudeM: number, escala: Relevo['escala']): [number, number, number] {
  const t = Math.max(0, Math.min(1, (altitudeM - escala.baixoM) / (escala.altoM - escala.baixoM))) * (CORES_DO_RELEVO.length - 1);
  const i = Math.min(Math.floor(t), CORES_DO_RELEVO.length - 2);
  const a = CORES_DO_RELEVO[i]!;
  const b = CORES_DO_RELEVO[i + 1]!;
  return [0, 1, 2].map((k) => Math.round(a[k]! + (b[k]! - a[k]!) * (t - i))) as [number, number, number];
}

const AUMENTOS = [1, 2, 3, 5, 10, 15, 20, 30];

/**
 * Quantas vezes aumentar a altura no 3D para o relevo aparecer: fazenda quase plana (12 m de diferença em 20 km) some
 * no tamanho real; em terreno de coxilha não precisa de quase nada. Mira num relevo de uns 2% do tamanho da fazenda.
 */
export function aumentoSugerido(relevo: Pick<Relevo, 'regioes' | 'escala'>): number {
  const ladoM = Math.max(0, ...relevo.regioes.map((r) => Math.max(r.colunas * r.passoLng * 111_320 * Math.cos((r.norte * Math.PI) / 180), r.linhas * r.passoLat * 111_320)));
  const ideal = (ladoM * 0.018) / Math.max(1, relevo.escala.altoM - relevo.escala.baixoM);
  return AUMENTOS.reduce((melhor, a) => (Math.abs(a - ideal) < Math.abs(melhor - ideal) ? a : melhor));
}
