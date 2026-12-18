import type { ConexaoDeere } from '@talhio/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';

/**
 * Quando a ligação com a John Deere fica pronta (acabou de conectar, escolheu as organizações ou liberou o acesso),
 * tudo o que o app tinha guardado é de antes: é jogado fora como velho e abre a tela que mostra a importação até os
 * dados novos chegarem.
 */
export function useAbrirImportacao() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return (estado: ConexaoDeere | undefined) => {
    if (estado?.estado !== 'pronto' || estado.modo === 'demonstracao') return;
    void queryClient.invalidateQueries();
    router.push('/importando');
  };
}
