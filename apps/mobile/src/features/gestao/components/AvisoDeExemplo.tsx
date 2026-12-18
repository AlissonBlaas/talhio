import { StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

/** Faixa que deixa claro que os números são inventados (versão de teste). */
export function AvisoDeExemplo() {
  return (
    <View style={styles.faixa} accessibilityRole="text">
      <Text style={styles.texto}>
        <Text style={styles.forte}>Versão de teste. </Text>
        Fazenda e números de exemplo, não são os seus. O que você lançar vale até fechar o app.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  faixa: { backgroundColor: cores.alertaFundo, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12 },
  texto: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.alerta },
  forte: { fontFamily: fontes.semi },
});
