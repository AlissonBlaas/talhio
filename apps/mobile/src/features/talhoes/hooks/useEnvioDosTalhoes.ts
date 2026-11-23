import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';

import { useConexaoDeere } from '@/features/conexao';
import { useSessao } from '@/shared/lib/sessao';

import { talhoesApi } from '../api/talhoesApi';
import { talhoesKeys } from '../talhoes.keys';

/**
 * Envio em lote, para a John Deere, dos talhões que só existem no Talhio. O servidor cria um por vez, por trás; aqui
 * a situação é consultada a cada 3 s enquanto ele trabalha e, quando termina, tudo que depende dos talhões é buscado
 * de novo. `cabe` = administrador com a John Deere conectada (para os outros o bloco não aparece).
 */
export function useEnvioDosTalhoes() {
  const queryClient = useQueryClient();
  const sessao = useSessao();
  const { conexao } = useConexaoDeere();
  const cabe = sessao.status === 'logado' && sessao.usuario.papel === 'admin' && conexao?.modo === 'deere' && conexao.estado === 'pronto';
  const situacao = useQuery({
    queryKey: talhoesKeys.envioParaDeere(),
    queryFn: talhoesApi.envioParaDeere,
    enabled: cabe,
    refetchInterval: (consulta) => (consulta.state.data?.emAndamento ? 3000 : false),
  });
  const inicio = useMutation({
    mutationFn: talhoesApi.enviarTodosParaDeere,
    onSuccess: (dados) => queryClient.setQueryData(talhoesKeys.envioParaDeere(), dados),
  });

  // Terminou: o mapa, as linhas e os planos passam a enxergar os talhões como criados lá.
  const emAndamento = situacao.data?.emAndamento === true;
  const estavaEnviando = useRef(false);
  useEffect(() => {
    if (estavaEnviando.current && !emAndamento) void queryClient.invalidateQueries();
    estavaEnviando.current = emAndamento;
  }, [emAndamento, queryClient]);

  // Estável entre desenhos: o bloco usa num efeito (o envio que começa sozinho depois de importar).
  const comecar = inicio.mutate;
  const enviar = useCallback(() => comecar(), [comecar]);

  return {
    cabe,
    situacao: situacao.data ?? null,
    enviando: emAndamento || inicio.isPending,
    enviar,
    erro: inicio.error,
  };
}
