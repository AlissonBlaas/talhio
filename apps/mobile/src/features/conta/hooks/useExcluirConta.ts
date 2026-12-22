import { useMutation } from '@tanstack/react-query';

import { esquecerPermissaoDaIa } from '@/features/assistente';
import { useSair } from '@/features/auth';
import { apagarFilaDeRegistros } from '@/features/registros';
import { ApiErro } from '@/shared/lib/apiClient';

import { contaApi } from '../api/contaApi';

/** Exclui a conta de quem está logado e tira deste celular tudo que era dela. Não tem volta. */
export function useExcluirConta() {
  const sair = useSair();
  const mutacao = useMutation({
    mutationFn: contaApi.excluir,
    onSuccess: () => {
      // Antes de sair: depois disso o aplicativo não sabe mais de quem eram estes arquivos.
      apagarFilaDeRegistros();
      esquecerPermissaoDaIa();
      sair();
    },
  });
  return {
    excluir: mutacao.mutate,
    excluindo: mutacao.isPending,
    erro: mutacao.error,
    limparErro: mutacao.reset,
    /** O servidor diz que a pessoa é a dona, mesmo que este celular ainda não saiba (recebeu a fazenda há pouco). */
    donoLevaAFazenda: mutacao.error instanceof ApiErro && mutacao.error.codigo === 'DONO_LEVA_A_FAZENDA',
  };
}
