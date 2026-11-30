import type { Relatorio } from '@talhio/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BarraAnimada, Surgir } from '@/shared/components/animacoes';
import { hectares } from '@/shared/lib/format';
import { cores, fontes } from '@/shared/theme/tokens';

/** Quantos talhões aparecem antes de "Ver todos" (o mesmo número do cartão dos talhões trabalhados). */
const PRIMEIROS = 5;

/**
 * Quanto de cada talhão o caminho das máquinas cobriu no período, quanto ficou sem passada e quanto foi repassado.
 * É conta de geometria (caminho x largura do implemento), feita no servidor. Sem nenhum talhão com cobertura, não desenha.
 */
export function CartaoCobertura({ relatorio }: { relatorio: Relatorio }) {
  const talhoes = relatorio.coberturaDosTalhoes;
  const [todos, setTodos] = useState(false);
  if (talhoes.length === 0) return null;
  const visiveis = todos ? talhoes : talhoes.slice(0, PRIMEIROS);
  return (
    <Surgir ordem={9} style={styles.cartao}>
      <Text style={styles.titulo}>Cobertura dos talhões</Text>
      {visiveis.map((t, indice) => (
        <View key={t.talhaoId} style={styles.bloco} accessible accessibilityLabel={`${t.nome}: ${t.cobertaPct}% coberto, ${hectares(t.semPassadaHa)} sem passada, ${hectares(t.repassadaHa)} repassados`}>
          <View style={styles.topo}>
            <Text style={styles.nome} numberOfLines={1}>
              {t.nome}
            </Text>
            <Text style={styles.valor}>
              {hectares(t.cobertaHa)} de {hectares(t.areaHa)}
            </Text>
          </View>
          <View style={styles.trilho}>
            <BarraAnimada percentual={Math.max(2, t.cobertaPct)} cor={cores.folha} altura={10} atrasoMs={120 + Math.min(indice, PRIMEIROS) * 70} />
          </View>
          <Text style={styles.apoio}>
            {t.cobertaPct}% coberto · {hectares(t.semPassadaHa)} sem passada · {hectares(t.repassadaHa)} repassados{t.repassadaPct !== null ? ` (${t.repassadaPct}% do coberto)` : ''}
          </Text>
        </View>
      ))}
      {talhoes.length > PRIMEIROS ? (
        <Pressable accessibilityRole="button" onPress={() => setTodos((v) => !v)} style={styles.mais}>
          <Text style={styles.maisTexto}>{todos ? 'Mostrar menos' : `Ver todos os ${talhoes.length} talhões`}</Text>
        </Pressable>
      ) : null}
      <Text style={styles.nota}>
        Pelo caminho das máquinas e a largura do implemento. Repassado é o chão que a mesma máquina cobriu de novo no mesmo dia. O Talhio não sabe se o implemento estava baixado: manobra dentro do talhão conta como coberto.
      </Text>
    </Surgir>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 26, paddingVertical: 16, paddingHorizontal: 18, gap: 12 },
  titulo: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 24, color: cores.texto },
  bloco: { gap: 6 },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  nome: { flex: 1, fontFamily: fontes.semi, fontSize: 15, lineHeight: 20, color: cores.texto },
  valor: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 20, color: cores.texto },
  trilho: { height: 10, borderRadius: 5, backgroundColor: cores.divisor, overflow: 'hidden' },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  mais: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, backgroundColor: cores.primarioSuave },
  maisTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.textoSobreSuave },
  nota: { fontFamily: fontes.regular, fontSize: 11, lineHeight: 15, color: cores.textoSuave },
});
