/** Um nome de talhão com o lugar dele na tela, em pontos. */
export interface RotuloNaTela<T> {
  rotulo: T;
  x: number;
  y: number;
  /** Largura aproximada da etiqueta desenhada. */
  largura: number;
}

const ALTURA = 30;
const FOLGA = 6;
/** Mesmo com espaço, mais que isto vira ruído (e cada etiqueta é um componente em cima do mapa). */
export const MAXIMO_DE_ROTULOS = 40;

/**
 * Das etiquetas candidatas, as que cabem na tela sem ficar uma em cima da outra. A ordem de chegada é a prioridade
 * (a selecionada primeiro, depois os talhões maiores): quem chega depois e bate em alguém já aceito fica de fora.
 * De longe sobram poucas; aproximando, aparecem as outras. Conta pura, para testar sem mapa.
 */
export function rotulosQueCabem<T>(candidatos: RotuloNaTela<T>[], tela: { largura: number; altura: number }, maximo = MAXIMO_DE_ROTULOS): T[] {
  const aceitos: RotuloNaTela<T>[] = [];
  for (const c of candidatos) {
    if (aceitos.length >= maximo) break;
    if (c.x < 0 || c.y < 0 || c.x > tela.largura || c.y > tela.altura) continue;
    const bate = aceitos.some((a) => Math.abs(a.x - c.x) < (a.largura + c.largura) / 2 + FOLGA && Math.abs(a.y - c.y) < ALTURA + FOLGA);
    if (!bate) aceitos.push(c);
  }
  return aceitos.map((a) => a.rotulo);
}

/** Largura da etiqueta pelo tamanho do texto (a mesma conta do estilo: mínimo 44, máximo 170). */
export const larguraDoRotulo = (texto: string) => Math.max(44, Math.min(170, 20 + texto.length * 7.5));
