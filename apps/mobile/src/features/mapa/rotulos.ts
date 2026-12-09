/** Um nome de talhão com o lugar dele na tela, em pontos. */
export interface RotuloNaTela<T> {
  rotulo: T;
  x: number;
  y: number;
  /** Largura aproximada da etiqueta desenhada. */
  largura: number;
}

const ALTURA = 24;
const FOLGA = 6;
/** Mesmo com espaço, mais que isto vira ruído (e cada etiqueta é um componente em cima do mapa). */
export const MAXIMO_DE_ROTULOS = 24;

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
export const larguraDoRotulo = (texto: string) => Math.max(34, Math.min(130, 16 + texto.length * 6.4));

/**
 * O nome que o mapa mostra no talhão. Dentro de um grupo ("POTREIRO 12 - Q9" no grupo "POTREIRO 12") só o que
 * muda de um talhão para o outro ("Q9"): o resto já está no rótulo do grupo e na ficha do talhão. Sem grupo, ou
 * quando o nome não começa pelo grupo, o nome inteiro.
 */
export function nomeCurtoDoTalhao(nome: string, grupo?: string | null): string {
  const g = grupoDoTalhao(nome, grupo);
  if (!g) return nome;
  const resto = nome.trim().slice(g.length).replace(/^\s*[-–—:·]\s*/, '');
  return nome.trim().toLowerCase().startsWith(g.toLowerCase()) && resto.length > 0 ? resto : nome;
}

/**
 * O grupo do talhão: o que o administrador definiu ou, sem ele (talhões importados de arquivo não têm), o que vem
 * antes do último " - " do nome ("POTREIRO 12 - Q9" -> "POTREIRO 12"). Nulo = nome sem esse padrão.
 */
export function grupoDoTalhao(nome: string, grupo?: string | null): string | null {
  const definido = grupo?.trim();
  if (definido) return definido;
  const partes = nome.trim().split(/\s[-–—]\s/);
  return partes.length > 1 && partes.every((p) => p.trim().length > 0) ? partes.slice(0, -1).join(' - ').trim() : null;
}

/**
 * O nome só aparece quando cabe DENTRO do talhão (com uma folga): de longe os quarteirões são pontos e os nomes
 * viram uma pilha de texto; aproximando, cada nome surge no talhão dele. `pontos` é o tamanho do talhão na tela.
 */
export function cabeNoTalhao(larguraDoNome: number, pontos: { largura: number; altura: number }): boolean {
  return pontos.largura >= larguraDoNome + 8 && pontos.altura >= ALTURA + 8;
}

/** Abaixo disto (pontos por 0,01° de longitude) o mapa está afastado: mostra um nome por grupo em vez de um por talhão. */
export const ESCALA_DOS_GRUPOS = 90;
