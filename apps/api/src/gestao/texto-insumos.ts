import { emFalta, type InsumoDoEstoque } from '@talhio/shared';

const numero = (valor: number) => valor.toLocaleString('pt-BR', { maximumFractionDigits: valor >= 100 ? 0 : 1 });

/**
 * O estoque de insumos em texto para o grupo do WhatsApp, mandado logo depois do relatório. Só entra insumo com compra
 * lançada (sem compra o Talhio não sabe quanto tem: decisão do Alisson, 18/12). Uso do período = saídas com o dia
 * entre `inicio` e `fim`; o que é estimativa pelo plano leva "≈". Sem nenhum insumo com compra, devolve nulo (nada vai).
 */
export function textoDosInsumosParaWhatsapp(estoque: InsumoDoEstoque[], inicio: string, fim: string): string | null {
  const comCompra = estoque.filter((i) => i.saldo !== null);
  if (!comCompra.length) return null;
  const faltando = comCompra.filter(emFalta);
  const ordenados = [...faltando, ...comCompra.filter((i) => !emFalta(i))];
  const linhas = ordenados.map((i) => {
    const saidas = i.movimentos.filter((m) => m.tipo === 'saida' && m.dia >= inicio && m.dia <= fim);
    const usado = saidas.reduce((s, m) => s + m.quantidade, 0);
    const aproximado = saidas.some((m) => m.estimado) ? '≈ ' : '';
    const partes = [`usado no período: ${usado > 0 ? `${aproximado}${numero(usado)} ${i.unidade}` : 'nada'}`, `saldo: ${numero(i.saldo!)} ${i.unidade}`];
    if (i.previsto > 0) partes.push(`os planos ainda vão usar ${numero(i.previsto)} ${i.unidade}`);
    const falta = i.saldo! - i.previsto;
    const aviso = falta < 0 ? ` ⚠️ faltam ${numero(-falta)} ${i.unidade}` : emFalta(i) ? ' ⚠️ abaixo do mínimo' : '';
    return `• *${i.nome}*: ${partes.join(' · ')}${aviso}`;
  });
  return [
    '📦 *Insumos*',
    ...(faltando.length ? [`⚠️ ${faltando.length === 1 ? '1 insumo vai faltar' : `${faltando.length} insumos vão faltar`} para o que está planejado.`] : []),
    '',
    ...linhas,
    '',
    '_Só os insumos com compra lançada. "≈" é estimativa pela dose do plano e a área feita._',
  ].join('\n');
}
