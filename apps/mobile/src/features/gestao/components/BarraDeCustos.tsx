import { NOME_DO_GRUPO, type GrupoDeInsumo } from '@talhio/shared';
import { StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import { COR_DO_GRUPO, reais } from '../textos';

/** Para onde foi o dinheiro: uma barra dividida por grupo e, embaixo, cada grupo com o valor e a fatia. */
export function BarraDeCustos({ porGrupo }: { porGrupo: { grupo: GrupoDeInsumo; valor: number }[] }) {
  const total = porGrupo.reduce((s, g) => s + g.valor, 0);
  if (total <= 0) return <Text style={styles.vazio}>Nenhum custo lançado ainda.</Text>;
  const ordem = [...porGrupo].sort((a, b) => b.valor - a.valor);
  return (
    <View style={styles.caixa}>
      <View style={styles.barra}>
        {ordem.map((g) => (
          <View key={g.grupo} style={{ flex: g.valor, backgroundColor: COR_DO_GRUPO[g.grupo] }} />
        ))}
      </View>
      {ordem.map((g) => (
        <View key={g.grupo} style={styles.linha}>
          <View style={[styles.ponto, { backgroundColor: COR_DO_GRUPO[g.grupo] }]} />
          <Text style={styles.nome}>{NOME_DO_GRUPO[g.grupo]}</Text>
          <Text style={styles.pct}>{Math.round((g.valor / total) * 100)}%</Text>
          <Text style={styles.valor}>{reais(g.valor)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  caixa: { gap: 8 },
  barra: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', gap: 2, marginBottom: 4 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ponto: { width: 10, height: 10, borderRadius: 5 },
  nome: { flex: 1, fontFamily: fontes.medio, fontSize: 14, color: cores.texto },
  pct: { fontFamily: fontes.regular, fontSize: 13, color: cores.textoSuave, width: 40, textAlign: 'right' },
  valor: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto, minWidth: 96, textAlign: 'right' },
  vazio: { fontFamily: fontes.regular, fontSize: 14, color: cores.textoSuave },
});
