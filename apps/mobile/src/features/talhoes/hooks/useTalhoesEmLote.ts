import type { Talhao } from '@talhio/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { talhoesApi } from '../api/talhoesApi';
import { talhoesKeys } from '../talhoes.keys';

export type AcaoEmLote = 'enviar' | 'arquivar' | 'apagar';

export interface AndamentoDoLote {
  acao: AcaoEmLote;
  feitos: number;
  total: number;
  /** Os que não deram certo, com o motivo que o servidor (ou a John Deere) deu. */
  falhas: { nome: string; motivo: string }[];
  terminou: boolean;
}

/**
 * A mesma ação em vários talhões, UM POR VEZ (a John Deere não aguenta rajada, e um talhão recusado não para os
 * outros). Roda no aparelho: se a pessoa fechar o app no meio, o que já foi feito fica feito e o resto não. No fim,
 * todas as consultas vencem (mapa, linhas e planos dependem dos talhões).
 */
export function useTalhoesEmLote() {
  const queryClient = useQueryClient();
  const [andamento, setAndamento] = useState<AndamentoDoLote | null>(null);
  const rodando = useRef(false);

  const rodar = useCallback(
    async (acao: AcaoEmLote, talhoes: Talhao[]) => {
      if (rodando.current || talhoes.length === 0) return;
      rodando.current = true;
      const falhas: AndamentoDoLote['falhas'] = [];
      setAndamento({ acao, feitos: 0, total: talhoes.length, falhas, terminou: false });
      for (const [i, talhao] of talhoes.entries()) {
        try {
          if (acao === 'enviar') await talhoesApi.criarNaDeere(talhao.id);
          else if (acao === 'arquivar') await talhoesApi.arquivar(talhao.id);
          else {
            const { naDeere } = await talhoesApi.apagar({ id: talhao.id, naDeere: true });
            if (naDeere === 'recusado') falhas.push({ nome: talhao.nome, motivo: 'Saiu do Talhio, mas a John Deere não deixou apagar a cópia de lá.' });
          }
        } catch (e) {
          falhas.push({ nome: talhao.nome, motivo: e instanceof Error ? e.message : 'Não deu certo.' });
        }
        setAndamento({ acao, feitos: i + 1, total: talhoes.length, falhas: [...falhas], terminou: false });
      }
      await queryClient.invalidateQueries();
      setAndamento({ acao, feitos: talhoes.length, total: talhoes.length, falhas: [...falhas], terminou: true });
      rodando.current = false;
    },
    [queryClient],
  );

  /** Agrupar é uma chamada só para todos (não passa pela John Deere). Devolve a mensagem do erro, ou nulo se deu certo. */
  const agrupar = useCallback(
    async (talhoes: Talhao[], grupo: string | null): Promise<string | null> => {
      try {
        await talhoesApi.agrupar({ ids: talhoes.map((t) => t.id), grupo });
        await queryClient.invalidateQueries({ queryKey: talhoesKeys.todas });
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : 'Não deu para agrupar.';
      }
    },
    [queryClient],
  );

  return { andamento, rodando: andamento !== null && !andamento.terminou, rodar, agrupar, fechar: () => setAndamento(null) };
}
