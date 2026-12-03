/** [longitude, latitude] */
export type LngLat = [number, number];
/** [oeste, sul, leste, norte] */
export type Limites = [number, number, number, number];
export type Margem = { top: number; right: number; bottom: number; left: number };
/** Ponto na tela, em pontos de layout: [x, y]. */
export type PontoTela = [number, number];

/** Comandos do mapa, usados pela tela por meio de `ref`. */
export interface MapaControle {
  /** Aproxima (passo positivo) ou afasta (negativo). */
  aproximar(passo: number): void;
  /** Leva o centro até o ponto, aproximando até `zoomMinimo` se estiver mais longe que isso. */
  irPara(centro: LngLat, opcoes?: { zoomMinimo?: number; margem?: Margem; duracaoMs?: number }): void;
  /** Enquadra a área. */
  enquadrar(limites: Limites, opcoes?: { margem?: Margem; duracaoMs?: number }): void;
  /** Onde um ponto do mapa está na tela agora. */
  projetar(posicao: LngLat): Promise<PontoTela | null>;
  /** O caminho de volta: que ponto do mapa está nesse lugar da tela agora. */
  desprojetar(ponto: PontoTela): Promise<LngLat | null>;
  /** Gira o mapa até esse rumo (graus no sentido do relógio; 0 = norte para cima), sem sair do lugar. */
  girarPara(rumo: number): void;
  /** Avisa o rumo do mapa cada vez que a câmera PARA (nunca durante o gesto). Devolve como parar de ouvir. */
  ouvirRumo(ouvinte: (rumo: number) => void): () => void;
}
