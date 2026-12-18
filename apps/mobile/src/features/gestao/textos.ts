import type { GrupoDeInsumo, InsumoDoEstoque, TipoDeManejo } from '@talhio/shared';

import { cores } from '@/shared/theme/tokens';

/** "R$ 12.480" (sem centavos: custo de lavoura não precisa deles). */
export const reais = (v: number) => `R$ ${Math.round(v).toLocaleString('pt-BR')}`;
/** "R$ 41,30" para valores pequenos, como custo por saca e preço unitário. */
export const reaisComCentavos = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const quantidade = (v: number, unidade: string) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: v < 10 ? 2 : 0 })} ${unidade}`;
/** "28 out." */
export const diaCurto = (dia: string) => new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });

/** Cor de cada manejo na linha do tempo (as mesmas do mapa onde existem). */
export const COR_DO_MANEJO: Record<TipoDeManejo, string> = {
  preparo: '#8A6A3C',
  plantio: cores.plantio,
  adubacao: cores.folha,
  pulverizacao: cores.pulverizacao,
  colheita: '#2F9E5B',
  observacao: cores.milho,
};

export const COR_DO_GRUPO: Record<GrupoDeInsumo, string> = { semente: cores.plantio, fertilizante: cores.folha, defensivo: cores.pulverizacao, combustivel: cores.neutro, outro: cores.bordaForte };

/** Insumo que já está abaixo do mínimo, ou que não dá para o que está planejado. Sem compra lançada (saldo nulo), nunca. */
export const emFalta = (i: Pick<InsumoDoEstoque, 'saldo' | 'minimo' | 'previsto'>) => i.saldo !== null && (i.saldo - i.previsto < 0 || (i.minimo !== null && i.saldo < i.minimo));
