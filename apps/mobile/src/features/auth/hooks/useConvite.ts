import { useMutation } from '@tanstack/react-query';

import { sessao } from '@/shared/lib/sessao';

import { authApi } from '../api/authApi';

/** Entrar numa fazenda por convite: primeiro confere o código (mostra a fazenda), depois cria a conta e já entra. */
export function useConvite() {
  const consulta = useMutation({ mutationFn: authApi.consultarConvite });
  const aceite = useMutation({ mutationFn: authApi.aceitarConvite, onSuccess: (nova) => sessao.definir(nova) });
  return {
    consultar: consulta.mutate,
    consultando: consulta.isPending,
    /** O convite conferido: fazenda, e-mail e acesso. */
    convite: consulta.data,
    trocarCodigo: () => {
      consulta.reset();
      aceite.reset();
    },
    aceitar: aceite.mutate,
    aceitando: aceite.isPending,
    erro: aceite.error ?? consulta.error,
    limparErro: () => {
      if (aceite.error) aceite.reset();
      else if (consulta.error) consulta.reset();
    },
  };
}
