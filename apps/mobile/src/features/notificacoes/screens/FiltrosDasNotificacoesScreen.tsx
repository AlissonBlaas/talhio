import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { cores, MARGEM_TELA } from '@/shared/theme/tokens';

import { AvisosQueRecebo } from '../components/AvisosQueRecebo';

/** Os filtros das notificações: a pessoa escolhe, só para si, quais tipos de aviso quer receber. Aberta pelo botão "Filtros" da tela de notificações. */
export function FiltrosDasNotificacoesScreen() {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={styles.tela}>
      <ScrollView contentContainerStyle={{ paddingBottom: Math.max(bottom, 16) + 16 }} showsVerticalScrollIndicator={false}>
        <CabecalhoTela voltar titulo="Filtros" subtitulo="Quais avisos você quer receber" />
        <View style={styles.corpo}>
          <View style={styles.cartao}>
            <AvisosQueRecebo />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16 },
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 24, padding: 18 },
});
