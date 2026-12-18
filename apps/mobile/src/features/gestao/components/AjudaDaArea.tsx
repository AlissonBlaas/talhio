import type { AreaFeitaNoTalhao } from '@talhio/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

type Props = { medida?: AreaFeitaNoTalhao; medindo: boolean; daMedida: boolean; aoUsarMedida: () => void };

const ha = (n: number) => `${n.toLocaleString('pt-BR')} ha`;

/** Diz de onde veio a área feita: medida pelo caminho das máquinas, corrigida à mão, ou sem medida no dia. */
export function AjudaDaArea({ medida, medindo, daMedida, aoUsarMedida }: Props) {
  if (medindo && !medida) return <Text style={styles.texto}>Procurando o que as máquinas fizeram nesse talhão nesse dia…</Text>;
  if (!medida) return null;
  if (medida.areaHa === null) {
    return (
      <View style={styles.caixa}>
        <Text style={styles.texto}>
          Nenhuma máquina com sinal trabalhou neste talhão nesse dia. <Text style={styles.forte}>Veio a área do talhão inteiro: {ha(medida.areaDoTalhaoHa)}.</Text>
          {daMedida ? ' Corrija se foi só uma parte.' : ''}
        </Text>
        {!daMedida ? (
          <Pressable accessibilityRole="button" onPress={aoUsarMedida} hitSlop={12} style={styles.botao}>
            <Text style={styles.link}>Usar a área do talhão</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  const pct = Math.round((medida.areaHa / medida.areaDoTalhaoHa) * 100);
  const quem = medida.maquinas.length ? ` (${medida.maquinas.join(', ')})` : '';
  return (
    <View style={styles.caixa}>
      <Text style={styles.texto}>
        <Text style={styles.forte}>Medido pelo Talhio: {ha(medida.areaHa)}</Text> de {ha(medida.areaDoTalhaoHa)} ({pct}%), pelo caminho das máquinas{quem}.
        {daMedida ? ' Pode corrigir se precisar.' : ''}
      </Text>
      {!daMedida ? (
        <Pressable accessibilityRole="button" onPress={aoUsarMedida} hitSlop={12} style={styles.botao}>
          <Text style={styles.link}>Usar a medida do Talhio</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  caixa: { gap: 4 },
  texto: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave },
  forte: { fontFamily: fontes.semi, color: cores.texto },
  botao: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { fontFamily: fontes.semi, fontSize: 14, color: cores.primario },
});
