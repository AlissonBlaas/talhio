import { aguaNoTempoPorExtenso, textoDaAgua, type AguaNoTempo } from '@talhio/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { minusculaInicial } from '@/shared/lib/format';
import { cores, fontes } from '@/shared/theme/tokens';

/** As leituras que aparecem ao abrir: o painel fica por cima do mapa e não pode crescer demais. */
const MAIS_RECENTES = 8;
const diaEMes = (dia: string) => dia.slice(5).split('-').reverse().join('/');

/** Em quantas imagens o talhão teve água; tocar mostra o que se viu nas mais recentes. */
export function HistoricoDaAgua({ tempo }: { tempo: AguaNoTempo }) {
  const [aberto, setAberto] = useState(false);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: aberto }} onPress={() => setAberto((a) => !a)} style={styles.linha}>
        <Text style={styles.resumo}>Água nas imagens: {minusculaInicial(aguaNoTempoPorExtenso(tempo))}</Text>
        <Text style={styles.acao}>{aberto ? 'Fechar' : 'Ver dias'}</Text>
      </Pressable>
      {aberto ? (
        <View style={styles.dias}>
          {tempo.leituras.slice(0, MAIS_RECENTES).map(({ dia, agua }) => (
            <Text key={dia} style={styles.dia}>
              {diaEMes(dia)} <Text style={styles.valor}>{textoDaAgua(agua)}</Text>
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  linha: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  resumo: { flex: 1, fontFamily: fontes.regular, fontSize: 14, color: cores.texto },
  acao: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.mata },
  dias: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 6, paddingBottom: 6 },
  dia: { fontFamily: fontes.regular, fontSize: 14, color: cores.texto },
  valor: { fontFamily: fontes.semi },
});
