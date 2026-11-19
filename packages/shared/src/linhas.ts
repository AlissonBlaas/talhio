import { z } from 'zod';
import { PosicaoSchema, type Poligono, type Posicao } from './geo';

/** Linha de guia (linha AB) do piloto automático. */
export const LinhaSchema = z.object({
  id: z.string().min(1),
  nome: z.string().min(1),
  /** Talhão a que a linha pertence. Nulo para linha padrão da fazenda vinda de fora. */
  talhaoId: z.string().nullable(),
  a: PosicaoSchema,
  b: PosicaoSchema,
  /** Direção da linha em graus, de 0 a 180 (0 = norte-sul, 90 = leste-oeste). */
  direcaoGraus: z.number().min(0).max(180),
  /** Linha salva como padrão da fazenda, para reaproveitar em outros talhões. */
  padraoDaFazenda: z.boolean(),
  /** reta = linha AB; curva = passadas prontas, ponto a ponto (vêm de arquivo ou do Operations Center). */
  tipo: z.enum(['reta', 'curva']),
  /** Só na curva: cada passada como lista de [lng, lat]. Nulo na reta (as passadas são calculadas). */
  passadas: z.array(z.array(z.tuple([z.number(), z.number()]))).nullable(),
  /**
   * Só na resposta de criar: a linha foi para o Operations Center (`enviada`) ou ficou só no Talhio (`so-no-talhio`:
   * talhão desenhado ou importado no app, que a John Deere não conhece, ou envio recusado). Nos dois casos está salva.
   */
  envio: z.enum(['enviada', 'so-no-talhio']).optional(),
});
export type Linha = z.infer<typeof LinhaSchema>;
export const ListaLinhasSchema = z.array(LinhaSchema);

export const NovaLinhaSchema = z.object({
  nome: z.string().trim().min(1, 'Dê um nome à linha').max(60),
  talhaoId: z.string().min(1),
  a: PosicaoSchema,
  b: PosicaoSchema,
  padraoDaFazenda: z.boolean().default(false),
});
export type NovaLinha = z.input<typeof NovaLinhaSchema>;

const M_POR_GRAU = 111_320;
type XY = { x: number; y: number };

/** Posição -> metros em relação a uma origem (plano local; bom para a escala de um talhão). */
function paraMetros(origem: Posicao, p: Posicao): XY {
  return {
    x: (p.lng - origem.lng) * M_POR_GRAU * Math.cos((origem.lat * Math.PI) / 180),
    y: (p.lat - origem.lat) * M_POR_GRAU,
  };
}

function deMetros(origem: Posicao, { x, y }: XY): Posicao {
  return {
    lat: origem.lat + y / M_POR_GRAU,
    lng: origem.lng + x / (M_POR_GRAU * Math.cos((origem.lat * Math.PI) / 180)),
  };
}

export function distanciaM(a: Posicao, b: Posicao): number {
  const d = paraMetros(a, b);
  return Math.hypot(d.x, d.y);
}

/** Direção da linha A-B, de 0 a 180 graus (0 = norte-sul, 90 = leste-oeste). */
export function direcaoGraus(a: Posicao, b: Posicao): number {
  const d = paraMetros(a, b);
  const graus = (Math.atan2(d.x, d.y) * 180) / Math.PI;
  return Math.round((((graus % 180) + 180) % 180) * 10) / 10;
}

/** Linha com a direção dada, passando pelo centro, com o comprimento informado. */
export function linhaPelaDirecao(centro: Posicao, graus: number, comprimentoM = 400): { a: Posicao; b: Posicao } {
  const r = (graus * Math.PI) / 180;
  const meio = comprimentoM / 2;
  const d = { x: Math.sin(r) * meio, y: Math.cos(r) * meio };
  return { a: deMetros(centro, { x: -d.x, y: -d.y }), b: deMetros(centro, d) };
}

/** Ponto médio dos cantos do contorno. */
export function centroDoPoligono(poligono: Poligono): Posicao {
  const anel = (poligono.coordinates[0] ?? []).slice(0, -1);
  const n = anel.length || 1;
  return { lng: anel.reduce((s, p) => s + p[0], 0) / n, lat: anel.reduce((s, p) => s + p[1], 0) / n };
}

/** Limite de passadas geradas, para um toque errado não travar o aparelho. */
const MAXIMO_PASSADAS = 1500;

/**
 * Passadas paralelas à linha A-B, espaçadas pela largura do implemento e recortadas no contorno.
 * Cada passada é um trecho [início, fim] dentro do talhão.
 */
export function gerarPassadas(contorno: Poligono, a: Posicao, b: Posicao, larguraM: number): [Posicao, Posicao][] {
  const anel = contorno.coordinates[0] ?? [];
  const ab = paraMetros(a, b);
  const comprimento = Math.hypot(ab.x, ab.y);
  if (anel.length < 4 || comprimento < 1 || larguraM <= 0) return [];

  // Eixos da linha: t ao longo dela, s perpendicular a ela.
  const d = { x: ab.x / comprimento, y: ab.y / comprimento };
  const n = { x: -d.y, y: d.x };
  const cantos = anel.map(([lng, lat]) => {
    const p = paraMetros(a, { lat, lng });
    return { t: p.x * d.x + p.y * d.y, s: p.x * n.x + p.y * n.y };
  });

  const ss = cantos.map((c) => c.s);
  const primeira = Math.ceil(Math.min(...ss) / larguraM);
  const ultima = Math.floor(Math.max(...ss) / larguraM);
  if (ultima - primeira > MAXIMO_PASSADAS) return [];

  const passadas: [Posicao, Posicao][] = [];
  for (let k = primeira; k <= ultima; k++) {
    const s = k * larguraM;
    const cortes: number[] = [];
    for (let i = 0; i < cantos.length - 1; i++) {
      const p = cantos[i]!;
      const q = cantos[i + 1]!;
      // Regra meio-aberta: cada cruzamento conta uma vez, mesmo passando por um canto.
      if ((p.s <= s && q.s > s) || (q.s <= s && p.s > s)) {
        cortes.push(p.t + ((s - p.s) / (q.s - p.s)) * (q.t - p.t));
      }
    }
    cortes.sort((x, y) => x - y);
    for (let i = 0; i + 1 < cortes.length; i += 2) {
      const ponto = (t: number) => deMetros(a, { x: d.x * t + n.x * s, y: d.y * t + n.y * s });
      passadas.push([ponto(cortes[i]!), ponto(cortes[i + 1]!)]);
    }
  }
  return passadas;
}

/**
 * A direção de linha reta que cobre o talhão com MENOS passadas (logo, menos manobras de cabeceira), para a largura
 * dada. Testa de grau em grau, de 0 a 179, com a mesma conta de `gerarPassadas`; no empate fica a de passadas mais
 * compridas no total. É só geometria do contorno: não leva em conta declive, curva de nível nem o sentido do plantio
 * anterior. Nulo se o contorno não fecha ou nenhuma direção gera passada.
 */
export function melhorDirecao(contorno: Poligono, larguraM: number): { graus: number; passadas: number } | null {
  if ((contorno.coordinates[0] ?? []).length < 4 || larguraM <= 0) return null;
  const centro = centroDoPoligono(contorno);
  let melhor: { graus: number; passadas: number; metros: number } | null = null;
  for (let graus = 0; graus < 180; graus++) {
    const { a, b } = linhaPelaDirecao(centro, graus);
    const passadas = gerarPassadas(contorno, a, b, larguraM);
    if (passadas.length === 0) continue;
    const metros = passadas.reduce((s, [p, q]) => s + distanciaM(p, q), 0);
    if (!melhor || passadas.length < melhor.passadas || (passadas.length === melhor.passadas && metros > melhor.metros)) melhor = { graus, passadas: passadas.length, metros };
  }
  return melhor ? { graus: melhor.graus, passadas: melhor.passadas } : null;
}

/**
 * A ordem de visitar os pontos que soma MENOS deslocamento, saindo do primeiro (que fica onde está) e sem voltar a
 * ele. Distância em LINHA RETA entre os pontos: não conhece estrada, porteira nem ponte. Até 9 pontos testa todas as
 * ordens (resposta exata); acima disso vai sempre ao mais perto e depois melhora trocando trechos (boa, não garantida).
 */
export function ordemComMenosDeslocamento<T extends { posicao: Posicao }>(pontos: T[]): { ordem: T[]; metros: number } {
  const n = pontos.length;
  const d = pontos.map((p) => pontos.map((q) => distanciaM(p.posicao, q.posicao)));
  const total = (ordem: number[]) => ordem.reduce((s, atual, i) => (i === 0 ? 0 : s + d[ordem[i - 1]!]![atual]!), 0);
  let melhor = pontos.map((_, i) => i);
  if (n > 2 && n <= 9) {
    let menor = total(melhor);
    const trocar = (ordem: number[], k: number) => {
      if (k === n) {
        const t = total(ordem);
        if (t < menor - 1e-6) {
          menor = t;
          melhor = [...ordem];
        }
        return;
      }
      for (let i = k; i < n; i++) {
        [ordem[k], ordem[i]] = [ordem[i]!, ordem[k]!];
        trocar(ordem, k + 1);
        [ordem[k], ordem[i]] = [ordem[i]!, ordem[k]!];
      }
    };
    trocar([...melhor], 1);
  } else if (n > 9) {
    const falta = new Set(melhor.slice(1));
    const ordem = [0];
    while (falta.size) {
      const ultimo = ordem[ordem.length - 1]!;
      const proximo = [...falta].reduce((a, b) => (d[ultimo]![b]! < d[ultimo]![a]! ? b : a));
      falta.delete(proximo);
      ordem.push(proximo);
    }
    for (let melhorou = true; melhorou; ) {
      melhorou = false;
      for (let i = 1; i < n - 1; i++) {
        for (let j = i + 1; j < n; j++) {
          const candidata = [...ordem.slice(0, i), ...ordem.slice(i, j + 1).reverse(), ...ordem.slice(j + 1)];
          if (total(candidata) < total(ordem) - 1e-6) {
            ordem.splice(0, n, ...candidata);
            melhorou = true;
          }
        }
      }
    }
    melhor = ordem;
  }
  return { ordem: melhor.map((i) => pontos[i]!), metros: Math.round(total(melhor)) };
}
