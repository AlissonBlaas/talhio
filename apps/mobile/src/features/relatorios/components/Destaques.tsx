import type { Relatorio } from '@talhio/shared';
import { StyleSheet, Text, View } from 'react-native';

import { Surgir } from '@/shared/components/animacoes';
import { cores, fontes } from '@/shared/theme/tokens';

const COR_DO_TOM = { atencao: cores.milho, bom: cores.folha, info: cores.semSinal } as const;

/** O que vale olhar primeiro: até três frases que o servidor escolhe e escreve. Sem nenhuma, não desenha. */
export function Destaques({ relatorio }: { relatorio: Relatorio }) {
  if (relatorio.destaques.length === 0) return null;
  return (
    <Surgir ordem={1} style={styles.cartao}>
      <Text style={styles.titulo}>Para olhar primeiro</Text>
      {relatorio.destaques.map((d) => (
        <View key={d.tipo} style={styles.linha}>
          <View style={[styles.marca, { backgroundColor: COR_DO_TOM[d.tom] }]} />
          <Text style={styles.texto}>{d.texto}</Text>
        </View>
      ))}
    </Surgir>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 26, paddingVertical: 16, paddingHorizontal: 18, gap: 12 },
  titulo: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 24, color: cores.texto },
  linha: { flexDirection: 'row', gap: 12 },
  marca: { width: 5, borderRadius: 3, marginVertical: 2 },
  texto: { flex: 1, fontFamily: fontes.regular, fontSize: 15, lineHeight: 22, color: cores.texto },
});
