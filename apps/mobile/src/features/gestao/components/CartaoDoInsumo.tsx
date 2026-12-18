import { NOME_DO_GRUPO, type InsumoDoEstoque } from '@talhio/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import { diaCurto, emFalta, quantidade, reais, reaisComCentavos } from '../textos';

/** Um insumo do estoque: saldo, o que os planos ainda vão tirar e, ao abrir, as últimas entradas e saídas. */
export function CartaoDoInsumo({ insumo, aoComprar }: { insumo: InsumoDoEstoque; aoComprar: () => void }) {
  const [aberto, setAberto] = useState(false);
  const falta = emFalta(insumo);
  const depois = insumo.saldo - insumo.previsto;
  return (
    <View style={[styles.cartao, falta && styles.cartaoFalta]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: aberto }} onPress={() => setAberto((a) => !a)} style={styles.topo}>
        <View style={styles.textos}>
          <Text style={styles.nome}>{insumo.nome}</Text>
          <Text style={styles.grupo}>
            {NOME_DO_GRUPO[insumo.grupo]}
            {insumo.precoMedio !== null ? ` · preço médio ${reaisComCentavos(insumo.precoMedio)}/${insumo.unidade}` : ''}
          </Text>
        </View>
        <View style={styles.saldoCaixa}>
          <Text style={[styles.saldo, falta && styles.saldoFalta]}>{quantidade(insumo.saldo, insumo.unidade)}</Text>
          <Text style={styles.saldoRotulo}>em estoque</Text>
        </View>
      </Pressable>
      <Text style={styles.linha}>
        Usado na safra: {quantidade(insumo.usadoNaSafra, insumo.unidade)}
        {insumo.precoMedio !== null && insumo.usadoNaSafra ? ` (${reais(insumo.usadoNaSafra * insumo.precoMedio)})` : ''}
      </Text>
      {insumo.previsto ? (
        <Text style={[styles.linha, depois < 0 && styles.alerta]}>
          Planejado: {quantidade(insumo.previsto, insumo.unidade)} · {depois < 0 ? `faltam ${quantidade(-depois, insumo.unidade)}` : `sobram ${quantidade(depois, insumo.unidade)}`}
        </Text>
      ) : null}
      {insumo.minimo !== null && insumo.saldo < insumo.minimo ? <Text style={[styles.linha, styles.alerta]}>Abaixo do mínimo ({quantidade(insumo.minimo, insumo.unidade)})</Text> : null}
      {aberto ? (
        <View style={styles.movimentos}>
          {insumo.movimentos.slice(0, 8).map((m) => (
            <View key={m.id} style={styles.movimento}>
              <Text style={styles.movDia}>{diaCurto(m.dia)}</Text>
              <Text style={styles.movTexto} numberOfLines={2}>
                {m.descricao}
                {m.automatica ? <Text style={styles.auto}> · baixa automática</Text> : null}
              </Text>
              <Text style={[styles.movQtd, m.tipo === 'entrada' ? styles.entrada : null]}>
                {m.tipo === 'entrada' ? '+' : '−'}
                {quantidade(m.quantidade, insumo.unidade)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.acoes}>
        <Pressable accessibilityRole="button" onPress={() => setAberto((a) => !a)} style={styles.acao}>
          <Text style={styles.acaoTexto}>{aberto ? 'Esconder movimentos' : 'Ver movimentos'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={aoComprar} style={styles.acao}>
          <Text style={styles.acaoTexto}>Registrar compra</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 22, padding: 16, gap: 4 },
  cartaoFalta: { borderColor: cores.perigoBorda, backgroundColor: cores.perigoFundo },
  topo: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: 44 },
  textos: { flex: 1, gap: 2 },
  nome: { fontFamily: fontes.titulo, fontSize: 17, lineHeight: 22, color: cores.texto },
  grupo: { fontFamily: fontes.regular, fontSize: 13, color: cores.textoSuave },
  saldoCaixa: { alignItems: 'flex-end' },
  saldo: { fontFamily: fontes.titulo, fontSize: 20, color: cores.texto },
  saldoFalta: { color: cores.perigoTexto },
  saldoRotulo: { fontFamily: fontes.regular, fontSize: 12, color: cores.textoSuave },
  linha: { fontFamily: fontes.regular, fontSize: 14, color: cores.textoMedio },
  alerta: { fontFamily: fontes.semi, color: cores.perigoTexto },
  movimentos: { marginTop: 8, gap: 8, borderTopWidth: 1, borderTopColor: cores.divisor, paddingTop: 10 },
  movimento: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  movDia: { width: 52, fontFamily: fontes.semi, fontSize: 13, color: cores.textoSuave },
  movTexto: { flex: 1, fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  auto: { fontFamily: fontes.semi, color: cores.primario },
  movQtd: { fontFamily: fontes.rotulo, fontSize: 13, color: cores.texto },
  entrada: { color: cores.sucesso },
  acoes: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  acao: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.cartao },
  acaoTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
});
