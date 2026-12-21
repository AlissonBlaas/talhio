import { emFalta, type InsumoDoEstoque, type Severidade } from '@talhio/shared';

const numero = (valor: number) => valor.toLocaleString('pt-BR', { maximumFractionDigits: valor >= 100 ? 0 : 1 });

/** O aviso (aba e push) de um insumo que vai faltar. Só para insumo em falta: com compra lançada e `emFalta`. */
export function avisoDoInsumo(i: InsumoDoEstoque): { titulo: string; texto: string; severidade: Severidade } {
  const saldo = i.saldo ?? 0;
  const un = i.unidade;
  const planos = i.previsto > 0 ? ` Os planos ainda vão usar ${numero(i.previsto)} ${un}.` : '';
  if (saldo <= 0) return { titulo: `Acabou: ${i.nome}`, texto: `O estoque de ${i.nome} chegou a zero.${planos}`, severidade: 'alta' };
  const falta = saldo - i.previsto;
  if (falta < 0) {
    return { titulo: `Vai faltar: ${i.nome}`, texto: `Tem ${numero(saldo)} ${un} e os planos ainda vão usar ${numero(i.previsto)} ${un}. Faltam ${numero(-falta)} ${un}.`, severidade: 'alta' };
  }
  return { titulo: `Estoque baixo: ${i.nome}`, texto: `Tem ${numero(saldo)} ${un}, abaixo do mínimo de ${numero(i.minimo ?? 0)} ${un}.${planos}`, severidade: 'media' };
}

/** A mensagem do grupo do WhatsApp com os insumos que acabaram de entrar em falta. Nulo se a lista não tem nenhum em falta. */
export function textoDoAvisoDeInsumo(insumos: InsumoDoEstoque[]): string | null {
  const faltando = insumos.filter(emFalta);
  if (!faltando.length) return null;
  const linhas = faltando.map((i) => {
    const saldo = i.saldo ?? 0;
    const partes = [`saldo: ${numero(Math.max(0, saldo))} ${i.unidade}`];
    if (i.previsto > 0) partes.push(`os planos ainda vão usar ${numero(i.previsto)} ${i.unidade}`);
    const falta = saldo - i.previsto;
    const fim = falta < 0 ? ` ⚠️ faltam ${numero(-falta)} ${i.unidade}` : saldo <= 0 ? ' ⚠️ acabou' : ` ⚠️ abaixo do mínimo de ${numero(i.minimo ?? 0)} ${i.unidade}`;
    return `• *${i.nome}*: ${partes.join(' · ')}${fim}`;
  });
  return [
    faltando.length === 1 ? '📦 *Insumo acabando*' : `📦 *${faltando.length} insumos acabando*`,
    '',
    ...linhas,
    '',
    '_Aviso automático do Talhio, pelas compras lançadas e pelo que os planos ainda vão usar. Para desligar: Configurações > Relatórios, no aplicativo._',
  ].join('\n');
}
