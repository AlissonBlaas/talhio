/** Para comparar o que a pessoa digita com um nome: sem acento, sem caixa, espaços juntos. */
export const semAcento = (texto: string): string => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s_]+/g, ' ').trim();

/**
 * Filtra uma lista pelo que foi digitado, como num campo de autocompletar. Compara sem acento e sem caixa com cada
 * texto de `textosDe(item)` (o nome mostrado e, se houver, outros nomes). Ordem: os que COMEÇAM pelo texto, depois os
 * que têm uma palavra começando por ele, depois os que o contêm; empate fica na ordem em que vieram. Texto vazio
 * devolve o começo da lista como veio. Pura: não guarda nada.
 */
export function filtrarPorTexto<T>(itens: readonly T[], digitado: string, textosDe: (item: T) => readonly (string | null | undefined)[], limite = 50): T[] {
  const procurado = semAcento(digitado);
  if (!procurado) return itens.slice(0, limite);
  const comNota: { item: T; nota: number; ordem: number }[] = [];
  itens.forEach((item, ordem) => {
    let nota = 0;
    for (const bruto of textosDe(item)) {
      if (!bruto) continue;
      const texto = semAcento(bruto);
      if (texto.startsWith(procurado)) nota = Math.max(nota, 3);
      else if (texto.includes(` ${procurado}`)) nota = Math.max(nota, 2);
      else if (texto.includes(procurado)) nota = Math.max(nota, 1);
    }
    if (nota > 0) comNota.push({ item, nota, ordem });
  });
  return comNota.sort((a, b) => b.nota - a.nota || a.ordem - b.ordem).slice(0, limite).map((c) => c.item);
}
