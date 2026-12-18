import { NOME_DO_ESTAGIO, NOME_DO_MANEJO, type TalhaoDaSafra } from '@talhio/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import { diaCurto, reais } from '../textos';

/** Uma linha da lista de talhões da safra: cultura, estágio, último manejo e custo por hectare. */
export function CartaoDoTalhaoDaSafra({ talhao, aoTocar }: { talhao: TalhaoDaSafra; aoTocar: () => void }) {
  const cultura = talhao.cultura ? `${talhao.cultura}${talhao.variedade ? ` ${talhao.variedade}` : ''}` : 'Sem cultura';
  const detalhe = [
    talhao.diasDesdePlantio !== null ? `${talhao.diasDesdePlantio} dias do plantio` : null,
    talhao.produtividadeScHa !== null ? `${talhao.produtividadeScHa.toLocaleString('pt-BR')} sc/ha` : null,
    talhao.aplicacoes ? `${talhao.aplicacoes} ${talhao.aplicacoes === 1 ? 'aplicação' : 'aplicações'}` : null,
    talhao.ultimoManejo ? `último: ${NOME_DO_MANEJO[talhao.ultimoManejo.tipo].toLowerCase()} em ${diaCurto(talhao.ultimoManejo.dia)}` : null,
  ].filter(Boolean);
  return (
    <Pressable accessibilityRole="button" onPress={aoTocar} style={({ pressed }) => [styles.cartao, pressed && styles.tocado]}>
      <View style={styles.topo}>
        <Text style={styles.nome} numberOfLines={2}>
          {talhao.nome}
        </Text>
        <Text style={styles.area} numberOfLines={1}>{talhao.areaHa.toLocaleString('pt-BR')} ha</Text>
        <View style={styles.selo}>
          <Text style={styles.seloTexto}>{NOME_DO_ESTAGIO[talhao.estagio]}</Text>
        </View>
      </View>
      <Text style={styles.cultura} numberOfLines={1}>
        {cultura}
      </Text>
      {detalhe.length ? (
        <Text style={styles.detalhe} numberOfLines={2}>
          {detalhe.join(' · ')}
        </Text>
      ) : null}
      <View style={styles.rodape}>
        <Text style={styles.custo}>{reais(talhao.custo.porHa)}/ha</Text>
        <Text style={styles.ver}>Ver caderno ›</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 22, padding: 16, gap: 4 },
  tocado: { opacity: 0.85 },
  topo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nome: { flex: 1, fontFamily: fontes.titulo, fontSize: 20, color: cores.texto },
  area: { flexShrink: 0, fontFamily: fontes.regular, fontSize: 14, color: cores.textoSuave },
  selo: { flexShrink: 0, backgroundColor: cores.primarioSuave, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  seloTexto: { fontFamily: fontes.semi, fontSize: 12, color: cores.textoSobreSuave },
  cultura: { fontFamily: fontes.semi, fontSize: 15, color: cores.textoMedio },
  detalhe: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave },
  rodape: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  custo: { flex: 1, fontFamily: fontes.rotulo, fontSize: 16, color: cores.texto },
  ver: { fontFamily: fontes.semi, fontSize: 14, color: cores.primario },
});
