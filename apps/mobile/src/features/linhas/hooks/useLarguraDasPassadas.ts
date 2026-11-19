import { useMemo, useState } from 'react';

import { useMaquinas } from '@/features/maquinas';

/** Largura usada quando nenhuma máquina tem a largura do implemento informada. */
export const LARGURA_PADRAO_M = 12;

export type LarguraDasPassadas = {
  larguraM: number;
  /** Máquinas que têm essa largura informada. Vazio = nenhuma máquina tem largura: vale a padrão. */
  maquinas: string[];
  /** Passa para a próxima largura informada; nulo quando só existe uma. */
  trocar: (() => void) | null;
};

/**
 * Com que largura desenhar as passadas de uma linha AB. O número vem de UM lugar só: a largura do implemento
 * informada em cada máquina. Larguras iguais viram uma opção; a primeira é a de quem está trabalhando agora.
 * Sem nenhuma largura informada, vale a padrão (e a tela avisa).
 */
export function useLarguraDasPassadas(): LarguraDasPassadas {
  const { maquinas } = useMaquinas();
  const [escolhida, setEscolhida] = useState<number | null>(null);
  const opcoes = useMemo(() => {
    const porLargura = new Map<number, { nomes: string[]; trabalhando: boolean }>();
    for (const m of maquinas) {
      if (m.larguraImplementoM === null || m.larguraImplementoM <= 0) continue;
      const atual = porLargura.get(m.larguraImplementoM) ?? { nomes: [], trabalhando: false };
      porLargura.set(m.larguraImplementoM, { nomes: [...atual.nomes, m.nome], trabalhando: atual.trabalhando || m.status === 'trabalhando' });
    }
    return [...porLargura].map(([larguraM, o]) => ({ larguraM, ...o })).sort((a, b) => Number(b.trabalhando) - Number(a.trabalhando) || b.nomes.length - a.nomes.length || a.larguraM - b.larguraM);
  }, [maquinas]);

  if (opcoes.length === 0) return { larguraM: LARGURA_PADRAO_M, maquinas: [], trocar: null };
  const indice = Math.max(0, opcoes.findIndex((o) => o.larguraM === escolhida));
  const atual = opcoes[indice]!;
  return { larguraM: atual.larguraM, maquinas: atual.nomes, trocar: opcoes.length > 1 ? () => setEscolhida(opcoes[(indice + 1) % opcoes.length]!.larguraM) : null };
}
