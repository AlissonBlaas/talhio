import type { Relatorio } from '@talhio/shared';
import { StyleSheet, Text, View } from 'react-native';

import { BarraAnimada, Surgir } from '@/shared/components/animacoes';
import { horasMinutos, litros } from '@/shared/lib/format';
import { cores, fontes } from '@/shared/theme/tokens';

const semTipo = (nome: string) => nome.replace(/^(Trator|Pulverizador|Colheitadeira)\s+/, '');
const numero = (valor: number, casas = 0) => valor.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const reais = (valor: number, casas = 0) => `R$ ${numero(valor, casas)}`;

/**
 * Onde o diesel vai: quanto foi gasto com a máquina ligada e parada (marcha lenta), por máquina, e, quando a fazenda
 * informou o preço do litro, o custo do diesel e o custo por hectare. Junto vai o rendimento (hectares por hora).
 * Tudo vem calculado do servidor; o que não tem leitura não aparece (nunca vira zero). Sem nada para mostrar, não desenha.
 */
export function CartaoDiesel({ relatorio }: { relatorio: Relatorio }) {
  const { marchaLenta, custo, rendimento, litros: totalDeLitros } = relatorio.indicadores;
  const paradas = relatorio.porMaquina.filter((m) => (m.litrosOciosos ?? 0) > 0).sort((a, b) => (b.litrosOciosos ?? 0) - (a.litrosOciosos ?? 0));
  const temMarchaLenta = marchaLenta.litrosOciosos !== null && marchaLenta.litrosOciosos > 0;
  const linhas = [
    ...(custo.diesel !== null ? [{ rotulo: 'Custo do diesel', valor: reais(custo.diesel) }] : []),
    ...(custo.porHectare !== null ? [{ rotulo: 'Diesel por hectare', valor: reais(custo.porHectare, 2) }] : []),
    ...(rendimento.valor !== null ? [{ rotulo: 'Rendimento', valor: `${numero(rendimento.valor, 1)} ha por hora` }] : []),
  ];
  if (!temMarchaLenta && linhas.length === 0) return null;
  const maior = Math.max(1, ...paradas.map((m) => m.litrosOciosos ?? 0));
  const semPreco = relatorio.precoDoDiesel === null && (temMarchaLenta || totalDeLitros.valor !== null);

  return (
    <Surgir ordem={6} style={styles.cartao}>
      <Text style={styles.titulo}>Diesel e rendimento</Text>

      {temMarchaLenta ? (
        <View style={styles.bloco}>
          <Text style={styles.rotulo}>Gasto com a máquina ligada e parada</Text>
          <View style={styles.destaque}>
            <Text style={styles.numero}>{litros(marchaLenta.litrosOciosos!)}</Text>
            {custo.marchaLenta !== null ? <Text style={styles.emReais}>{reais(custo.marchaLenta)}</Text> : null}
          </View>
          <Text style={styles.apoio}>
            {[marchaLenta.parteDoConsumoPct !== null ? `${marchaLenta.parteDoConsumoPct}% do diesel que o motor detalhou` : null, marchaLenta.horasOciosas !== null ? `${horasMinutos(marchaLenta.horasOciosas)} em marcha lenta` : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {paradas.map((maquina, indice) => (
            <View key={maquina.maquinaId} style={styles.linha} accessible accessibilityLabel={`${maquina.nome}: ${litros(maquina.litrosOciosos ?? 0)} em marcha lenta${maquina.parteOciosaPct !== null ? `, ${maquina.parteOciosaPct}% do diesel dela` : ''}`}>
              <Text style={styles.nome} numberOfLines={1}>
                {semTipo(maquina.nome)}
              </Text>
              <View style={styles.trilho}>
                <BarraAnimada percentual={Math.max(2, Math.round(((maquina.litrosOciosos ?? 0) / maior) * 100))} cor={cores.milho} altura={10} atrasoMs={120 + indice * 70} />
              </View>
              <View style={styles.valores}>
                <Text style={styles.valor}>{litros(maquina.litrosOciosos ?? 0)}</Text>
                {maquina.parteOciosaPct !== null ? <Text style={styles.parte}>{maquina.parteOciosaPct}% dela</Text> : null}
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {linhas.length > 0 ? (
        <View style={[styles.bloco, temMarchaLenta && styles.separado]}>
          {linhas.map((linha) => (
            <View key={linha.rotulo} style={styles.par}>
              <Text style={styles.rotulo}>{linha.rotulo}</Text>
              <Text style={styles.valorDoPar}>{linha.valor}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {semPreco ? <Text style={styles.apoio}>Informe o preço do diesel na Config para ver esses números em reais.</Text> : null}
    </Surgir>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 26, paddingVertical: 16, paddingHorizontal: 18, gap: 12 },
  titulo: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 24, color: cores.texto },
  bloco: { gap: 8 },
  separado: { paddingTop: 12, borderTopWidth: 1, borderTopColor: cores.divisor },
  rotulo: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 17, color: cores.textoSuave },
  destaque: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  numero: { fontFamily: fontes.titulo, fontSize: 30, lineHeight: 34, color: cores.texto },
  emReais: { fontFamily: fontes.rotulo, fontSize: 18, lineHeight: 22, color: cores.textoMedio },
  apoio: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nome: { width: 80, fontFamily: fontes.regular, fontSize: 13, color: cores.textoMedio },
  trilho: { flex: 1, height: 10, borderRadius: 5, backgroundColor: cores.divisor, overflow: 'hidden' },
  valores: { width: 66, alignItems: 'flex-end' },
  valor: { fontFamily: fontes.semi, fontSize: 13, color: cores.texto },
  parte: { fontFamily: fontes.regular, fontSize: 11, lineHeight: 14, color: cores.textoSuave },
  par: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  valorDoPar: { fontFamily: fontes.semi, fontSize: 15, lineHeight: 20, color: cores.texto },
});
