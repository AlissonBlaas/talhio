import { Redirect } from 'expo-router';
import { View } from 'react-native';

import { cores } from '@/shared/theme/tokens';

import { useJaViuOPassoAPasso } from '../hooks/usePassoAPasso';
import { GestaoScreen } from './GestaoScreen';

/**
 * Porta da gestão da safra: na primeira vez neste aparelho, abre o passo a passo no lugar (substitui, então
 * "voltar" de lá volta ao menu); depois, entra direto. Enquanto lê o cofre (instantes, só na primeira vez da
 * abertura do app), mostra o fundo da tela.
 */
export function EntradaDaGestaoScreen() {
  const visto = useJaViuOPassoAPasso();
  if (visto === null) return <View style={{ flex: 1, backgroundColor: cores.fundo }} />;
  if (!visto) return <Redirect href="/gestao/passo-a-passo" />;
  return <GestaoScreen />;
}
