import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { Icone } from '@/shared/components/Icone';
import { cores, fontes } from '@/shared/theme/tokens';

import { useFilaDeRegistros } from '../fila';
import { resumoDaFila } from '../textos';

/** Pílula com os registros que ainda estão só neste celular. Não aparece quando tudo já foi entregue. */
export function RegistrosNaFila() {
  const router = useRouter();
  const { itens, enviandoId } = useFilaDeRegistros();
  if (itens.length === 0) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Abre os registros de campo" onPress={() => router.navigate('/registros')} style={styles.pilula}>
      <Icone nome="enviar" cor={cores.alerta} tamanho={16} espessura={2.2} />
      <Text style={styles.texto}>{resumoDaFila(itens, enviandoId !== null)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pilula: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 22, backgroundColor: cores.alertaFundo },
  texto: { flexShrink: 1, fontFamily: fontes.semi, fontSize: 14, lineHeight: 18, color: cores.alerta },
});
