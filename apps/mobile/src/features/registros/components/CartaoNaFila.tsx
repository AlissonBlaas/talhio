import { NOME_DA_CATEGORIA } from '@talhio/shared';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import { filaDeRegistros, useFilaDeRegistros, type RegistroNaFila } from '../fila';
import { quando } from '../textos';

/** Um registro que ainda está só neste celular: esperando sinal, sendo enviado ou recusado pelo servidor. */
export function CartaoNaFila({ registro }: { registro: RegistroNaFila }) {
  const enviando = useFilaDeRegistros().enviandoId === registro.id;
  const confirmarDescartar = () =>
    Alert.alert('Descartar este registro?', 'Ele ainda não foi enviado: o texto e as fotos somem deste celular. Não tem volta.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => filaDeRegistros.descartar(registro.id) },
    ]);
  const fotos = registro.qtdFotos === 0 ? '' : registro.qtdFotos === 1 ? ' · 1 foto' : ` · ${registro.qtdFotos} fotos`;
  return (
    <View style={styles.cartao}>
      <Text style={styles.estado}>{enviando ? 'Enviando…' : registro.recusa ? `Não foi aceito: ${registro.recusa}` : 'Guardado neste celular. Vai sozinho quando houver sinal.'}</Text>
      <Text style={styles.categoria}>{NOME_DA_CATEGORIA[registro.categoria]}</Text>
      <Text style={styles.texto}>{registro.texto}</Text>
      <Text style={styles.assinatura}>{quando(registro.criadoEm)}{fotos}</Text>
      {enviando ? null : (
        <View style={styles.acoes}>
          <Pressable accessibilityRole="button" onPress={() => filaDeRegistros.tentarDeNovo()} style={styles.acao}>
            <Text style={styles.acaoTexto}>Tentar agora</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={confirmarDescartar} style={styles.acao}>
            <Text style={[styles.acaoTexto, styles.descartar]}>Descartar</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.alertaFundo, borderRadius: 24, padding: 18, gap: 6 },
  estado: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 19, color: cores.alerta },
  categoria: { fontFamily: fontes.rotulo, fontSize: 16, lineHeight: 20, color: cores.texto },
  texto: { fontFamily: fontes.regular, fontSize: 15, lineHeight: 21, color: cores.texto },
  assinatura: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  acoes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  acao: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: cores.alerta, alignItems: 'center', justifyContent: 'center' },
  acaoTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
  descartar: { color: cores.perigoTexto },
});
