import { StyleSheet, Switch, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import { usePermissaoDaIa } from '../permissao';

/** O interruptor da permissão em Minha conta: desligar faz o assistente parar de enviar e perguntar de novo. */
export function PermissaoDaIa() {
  const { permitida, permitir, retirar } = usePermissaoDaIa();
  return (
    <View style={styles.linha}>
      <View style={styles.textos}>
        <Text style={styles.titulo}>Usar a IA</Text>
        <Text style={styles.texto}>Envia as suas perguntas e os números da fazenda para a Anthropic, que escreve as respostas.</Text>
      </View>
      <Switch
        accessibilityLabel="Usar a IA"
        value={permitida}
        onValueChange={(liga) => (liga ? permitir() : retirar())}
        trackColor={{ true: cores.folha, false: cores.bordaForte }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  linha: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  textos: { flex: 1, gap: 2 },
  titulo: { fontFamily: fontes.rotuloLeve, fontSize: 15, color: cores.texto },
  texto: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave },
});
