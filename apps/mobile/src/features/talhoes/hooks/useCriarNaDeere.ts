import type { Talhao } from '@talhio/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useConexaoDeere } from '@/features/conexao';
import { useSessao } from '@/shared/lib/sessao';

import { talhoesApi } from '../api/talhoesApi';

/**
 * Criar na John Deere um talhão que só existe no Talhio. `cabe` diz se o botão faz sentido: talhão do app ou de
 * arquivo, ainda sem cópia lá, para o administrador e com a John Deere conectada. Muda o que as outras telas mostram
 * (linha, plano), então todas as consultas vencem.
 */
export function useCriarNaDeere(talhao: Talhao) {
  const queryClient = useQueryClient();
  const sessao = useSessao();
  const { conexao } = useConexaoDeere();
  const criacao = useMutation({ mutationFn: () => talhoesApi.criarNaDeere(talhao.id), onSuccess: () => queryClient.invalidateQueries() });
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const conectada = conexao?.modo === 'deere' && conexao.estado === 'pronto';
  return {
    cabe: (talhao.doApp === true || talhao.deArquivo === true) && !talhao.naDeere && admin && conectada,
    criar: () => criacao.mutate(),
    criando: criacao.isPending,
    erro: criacao.error,
  };
}
