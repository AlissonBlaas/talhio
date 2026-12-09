import { NOME_DA_OPERACAO_DO_PLANO as OPERACAO, type Relatorio } from '@talhio/shared';
import { StyleSheet, Text, View } from 'react-native';

import { BarraAnimada, Surgir } from '@/shared/components/animacoes';
import { hectares, litros } from '@/shared/lib/format';
import { cores, fontes } from '@/shared/theme/tokens';

const numero = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Hectares por operação, com diesel e custo por hectare de cada uma quando há leitura. Sem plano, não desenha. */
export function CartaoOperacoes({ relatorio }: { relatorio: Relatorio }) {
  const itens = relatorio.porOperacao.filter((o) => o.areaHa > 0);
  if (itens.length === 0) return null;
  const maior = Math.max(...itens.map((o) => o.areaHa));
  return (
    <Surgir ordem={7} style={styles.cartao}>
      <Text style={styles.titulo}>Por operação</Text>
      {itens.map((o, i) => {
        const nome = o.tipo ?? o.operacao;
        const rotulo = nome ? OPERACAO[nome] : 'Sem plano';
        const apoio = [o.litros !== null ? litros(o.litros) : null, o.consumoLPorHa !== null ? `${numero(o.consumoLPorHa)} L/ha` : null, o.custoPorHectare !== null ? `${reais(o.custoPorHectare)}/ha` : null].filter(Boolean).join(' · ');
        return (
          <View key={rotulo} style={styles.bloco} accessible accessibilityLabel={`${rotulo}: ${hectares(o.areaHa)}. ${apoio}`}>
            <View style={styles.topo}>
              <Text style={styles.nome}>{rotulo}</Text>
              <Text style={styles.valor}>{hectares(o.areaHa)}</Text>
            </View>
            <View style={styles.trilho}>
              <BarraAnimada percentual={Math.max(2, Math.round((o.areaHa / maior) * 100))} cor={cores.folha} altura={10} atrasoMs={120 + i * 70} />
            </View>
            <Text style={styles.apoio}>{apoio || 'Sem leitura de diesel'}</Text>
          </View>
        );
      })}
    </Surgir>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 26, paddingVertical: 16, paddingHorizontal: 18, gap: 12 },
  titulo: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 24, color: cores.texto },
  bloco: { gap: 6 },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  nome: { fontFamily: fontes.semi, fontSize: 15, lineHeight: 20, color: cores.texto },
  valor: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 20, color: cores.texto },
  trilho: { height: 10, borderRadius: 5, backgroundColor: cores.divisor, overflow: 'hidden' },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
});
