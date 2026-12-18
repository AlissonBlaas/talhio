import { filtrarPorTexto, type TalhaoDaSafra } from '@talhio/shared';
import { useMemo, useState } from 'react';

/** Quantos talhões por página na lista da safra (a Mangueira tem uns 230). */
export const TALHOES_POR_PAGINA = 20;

/**
 * Pesquisa e páginas da lista de talhões da safra. A busca olha nome, grupo, cultura e variedade (sem acento nem
 * maiúscula); mudar a busca volta à primeira página. Sem busca, a ordem é a do servidor.
 */
export function useTalhoesDaSafra(talhoes: readonly TalhaoDaSafra[]) {
  const [busca, setBuscaBruta] = useState('');
  const [pagina, setPagina] = useState(0);
  const achados = useMemo(() => filtrarPorTexto(talhoes, busca, (t) => [t.nome, t.grupo, t.cultura, t.variedade], talhoes.length), [talhoes, busca]);
  const paginas = Math.max(1, Math.ceil(achados.length / TALHOES_POR_PAGINA));
  const atual = Math.min(pagina, paginas - 1);
  return {
    busca,
    setBusca: (texto: string) => {
      setBuscaBruta(texto);
      setPagina(0);
    },
    lista: achados.slice(atual * TALHOES_POR_PAGINA, (atual + 1) * TALHOES_POR_PAGINA),
    total: achados.length,
    pagina: atual,
    paginas,
    /** "21 a 40 de 230". */
    faixa: achados.length ? `${atual * TALHOES_POR_PAGINA + 1} a ${Math.min(achados.length, (atual + 1) * TALHOES_POR_PAGINA)} de ${achados.length}` : '',
    anterior: atual > 0 ? () => setPagina(atual - 1) : undefined,
    proxima: atual < paginas - 1 ? () => setPagina(atual + 1) : undefined,
  };
}
