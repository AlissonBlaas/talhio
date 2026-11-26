/**
 * O caminho de uma máquina num dia, reduzido para guardar e desenhar: é a linha que o Operations Center mostra em
 * "Histórico de Localização". A John Deere só devolve o caminho de uns 45 dias; guardado aqui, fica para sempre.
 *
 * Cada trecho é uma lista corrida de números, quatro por ponto: segundos desde 1970, longitude, latitude e km/h.
 * Um trecho acaba onde a máquina ficou mais de 5 min sem mandar posição (não se liga um ponto ao outro por cima do
 * buraco). Dentro do trecho saem os pontos que não mudam o desenho (Douglas-Peucker, 3 m): uma passada reta de 800 m
 * vira dois pontos, a curva da cabeceira fica inteira.
 */
export type TrechoDoCaminho = number[];

const BURACO_MS = 5 * 60_000;
const TOLERANCIA_M = 3;
const METROS_POR_GRAU = 111_320;

type Ponto = { t: number; lng: number; lat: number; kmh: number };

function reduzir(pontos: Ponto[]): Ponto[] {
  if (pontos.length <= 2) return pontos;
  const porLng = METROS_POR_GRAU * Math.cos((pontos[0]!.lat * Math.PI) / 180);
  const x = pontos.map((p) => p.lng * porLng);
  const y = pontos.map((p) => p.lat * METROS_POR_GRAU);
  const fica = new Uint8Array(pontos.length);
  fica[0] = 1;
  fica[pontos.length - 1] = 1;
  // Sem recursão: um dia de trabalho passa de 5 mil pontos.
  const pilha: [number, number][] = [[0, pontos.length - 1]];
  while (pilha.length) {
    const [a, b] = pilha.pop()!;
    const dx = x[b]! - x[a]!;
    const dy = y[b]! - y[a]!;
    const comprimento = Math.hypot(dx, dy);
    let maior = 0;
    let onde = -1;
    for (let i = a + 1; i < b; i++) {
      const d = comprimento === 0 ? Math.hypot(x[i]! - x[a]!, y[i]! - y[a]!) : Math.abs(dy * (x[i]! - x[a]!) - dx * (y[i]! - y[a]!)) / comprimento;
      if (d > maior) {
        maior = d;
        onde = i;
      }
    }
    if (onde > 0 && maior > TOLERANCIA_M) {
      fica[onde] = 1;
      pilha.push([a, onde], [onde, b]);
    }
  }
  return pontos.filter((_, i) => fica[i] === 1);
}

/** Reduz o caminho do dia a trechos para guardar. Pontos fora de ordem são ordenados; trecho de um ponto só sai. */
export function simplificarCaminho(pontos: Ponto[]): TrechoDoCaminho[] {
  const emOrdem = [...pontos].sort((a, b) => a.t - b.t);
  const trechos: Ponto[][] = [];
  let atual: Ponto[] = [];
  for (const p of emOrdem) {
    const anterior = atual[atual.length - 1];
    if (anterior && p.t - anterior.t > BURACO_MS) {
      trechos.push(atual);
      atual = [];
    }
    atual.push(p);
  }
  trechos.push(atual);
  return trechos
    .filter((t) => t.length >= 2)
    .map((t) => reduzir(t).flatMap((p) => [Math.round(p.t / 1000), Math.round(p.lng * 1e6) / 1e6, Math.round(p.lat * 1e6) / 1e6, Math.round(p.kmh * 10) / 10]));
}
