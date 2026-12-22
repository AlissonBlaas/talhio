import type { Plano, Talhao } from '@talhio/shared';

/**
 * O plano que preenche o formulário ao REPETIR outro: a mesma operação, produto, dose e máquinas, começando hoje.
 * Se o talhão escolhido já era do plano, os outros talhões dele vêm junto (o mesmo serviço de novo); em outro talhão,
 * o plano vale só para ele. O recado fica de fora: costuma falar do lugar e do dia do plano antigo.
 */
export function paraRepetir(plano: Plano, talhaoId: string, talhoes: Pick<Talhao, 'id'>[], hoje: string): Plano {
  const doMesmoLugar = plano.talhoes.some((t) => t.id === talhaoId);
  return { ...plano, dataInicio: hoje, recado: null, talhoes: doMesmoLugar ? plano.talhoes.filter((p) => talhoes.some((t) => t.id === p.id)) : [] };
}
