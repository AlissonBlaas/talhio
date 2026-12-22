import type { Notificacao } from '@talhio/shared';
import type { Href } from 'expo-router';

import { useNotificacoes } from './useNotificacoes';

const UM_DIA_MS = 24 * 60 * 60_000;
const ORDEM = { alta: 0, media: 1, baixa: 2 } as const;

/** Para onde o aviso leva: a tela da máquina ou a do estoque. Nulo = nenhum lugar além da própria lista. */
export function rotaDoAviso(n: Notificacao): Href | null {
  if (n.maquinaId) return { pathname: '/maquina/[id]', params: { id: n.maquinaId } };
  return n.destino === 'estoque' ? '/gestao/estoque' : null;
}

/**
 * O que ainda está acontecendo e pede alguém: máquina parada, combustível baixo, falha, manutenção e insumo acabando,
 * do mais grave para o mais leve. Falha de máquina não tem "passou", então aviso de máquina vale por um dia; insumo
 * vale até o estoque voltar. "Sem sinal" fica de fora: é comum e a pessoa não tem o que fazer.
 */
export function avisosAbertos(itens: Notificacao[], agora = Date.now()): Notificacao[] {
  return itens
    .filter((n) => n.resolvidaEm === null && n.tipo !== 'sem-sinal' && (n.destino === 'estoque' || agora - Date.parse(n.criadaEm) < UM_DIA_MS))
    .sort((a, b) => ORDEM[a.severidade] - ORDEM[b.severidade] || Date.parse(b.criadaEm) - Date.parse(a.criadaEm));
}

/** Os avisos abertos desta pessoa (os tipos que ela desligou e os que ela limpou não vêm). Usa a consulta da aba. */
export const useAvisosAbertos = (): Notificacao[] => avisosAbertos(useNotificacoes().itens);
