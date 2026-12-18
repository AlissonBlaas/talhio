import { NOME_DO_GRUPO } from '@talhio/shared';
import { useEffect } from 'react';
import { StyleSheet, Text, View, type DimensionValue } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { BarraAnimada, Surgir } from '@/shared/components/animacoes';
import { cores, fontes } from '@/shared/theme/tokens';

import { COR_DO_GRUPO } from '../textos';

/**
 * Desenhos do passo a passo da gestão da safra. Usam a linguagem da marca (linha cheia = feito, tracejada =
 * falta) e números de EXEMPLO, sem dado da fazenda: servem para explicar, não para informar. Rodam com o
 * Reanimated, que respeita "Reduzir movimento" do aparelho.
 */

const EXEMPLO = 'Exemplo';

/** Passo 1: o custo da safra separado por grupo, crescendo até o total por hectare. */
export function DesenhoDosCustos() {
  const grupos = [
    { grupo: 'fertilizante', pct: 100 },
    { grupo: 'semente', pct: 78 },
    { grupo: 'defensivo', pct: 62 },
    { grupo: 'combustivel', pct: 34 },
  ] as const;
  return (
    <View style={styles.papel}>
      <Text style={styles.exemplo}>{EXEMPLO}</Text>
      <Surgir ordem={0} modo="leve">
        <Text style={styles.numero}>R$ 3.480</Text>
        <Text style={styles.legenda}>por hectare, até hoje</Text>
      </Surgir>
      <View style={styles.grupos}>
        {grupos.map((g, i) => (
          <View key={g.grupo} style={styles.grupo}>
            <Text style={styles.grupoNome}>{NOME_DO_GRUPO[g.grupo]}</Text>
            <View style={styles.trilho}>
              <BarraAnimada percentual={g.pct} cor={COR_DO_GRUPO[g.grupo]} altura={10} atrasoMs={250 + i * 160} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Passo 2: o caderno do talhão, uma linha do tempo com o feito (cheio) e o planejado (tracejado). */
export function DesenhoDoCaderno() {
  const itens = [
    { titulo: 'Dessecação', apoio: 'Feito · 120 ha', feito: true },
    { titulo: 'Plantio de soja', apoio: 'Em andamento · 62%', feito: true },
    { titulo: 'Pulverização', apoio: 'Planejado · entrou sozinho do plano', feito: false },
  ];
  return (
    <View style={styles.papel}>
      <Text style={styles.exemplo}>{EXEMPLO} · Talhão 7</Text>
      {itens.map((item, i) => (
        <Surgir key={item.titulo} ordem={i + 1}>
          <View style={styles.item}>
            <View style={styles.marcador}>
              <View style={[styles.bolinha, item.feito ? styles.bolinhaFeita : styles.bolinhaFalta]} />
              {i < itens.length - 1 ? <View style={[styles.fio, itens[i + 1].feito ? styles.fioFeito : styles.fioFalta]} /> : null}
            </View>
            <View style={styles.itemTextos}>
              <Text style={styles.itemTitulo}>{item.titulo}</Text>
              <Text style={styles.legenda}>{item.apoio}</Text>
            </View>
          </View>
        </Surgir>
      ))}
    </View>
  );
}

/** Passo 3: o talhão com as passadas, que viram linha cheia conforme as máquinas passam. */
export function DesenhoDaArea() {
  const passadas = 8;
  const feitas = 5;
  return (
    <View style={styles.papel}>
      <Text style={styles.exemplo}>{EXEMPLO}</Text>
      <View style={styles.talhao}>
        {Array.from({ length: passadas }, (_, i) => (
          <Passada key={i} feita={i < feitas} atrasoMs={200 + i * 260} />
        ))}
      </View>
      <Surgir ordem={6} modo="leve">
        <Text style={styles.legendaForte}>62% feito, medido pelo caminho das máquinas</Text>
      </Surgir>
    </View>
  );
}

function Passada({ feita, atrasoMs }: { feita: boolean; atrasoMs: number }) {
  const altura = useSharedValue(0);
  useEffect(() => {
    if (feita) altura.value = withDelay(atrasoMs, withTiming(100, { duration: 520, easing: Easing.out(Easing.cubic) }));
  }, [altura, atrasoMs, feita]);
  const estilo = useAnimatedStyle(() => ({ height: `${altura.value}%` as DimensionValue }));
  return (
    <View style={styles.passada}>
      <View style={styles.passadaFalta} />
      <Animated.View style={[styles.passadaFeita, estilo]} />
    </View>
  );
}

/** Altura de dentro do tanque (sem a borda). */
const ALTURA_DO_TANQUE = 124;

/** Passo 4: o estoque de um insumo baixando pela dose do plano vezes a área feita. */
export function DesenhoDoEstoque() {
  // Em pontos, não em porcentagem: o tanque tem altura fixa e o cartão não muda de tamanho enquanto o nível desce
  // do comprado (cheio) até o saldo (13.920 de 24.000 = 58%).
  const nivel = useSharedValue(ALTURA_DO_TANQUE);
  useEffect(() => {
    nivel.value = withDelay(500, withTiming(ALTURA_DO_TANQUE * 0.58, { duration: 1400, easing: Easing.out(Easing.cubic) }));
  }, [nivel]);
  const estilo = useAnimatedStyle(() => ({ height: nivel.value }));
  return (
    <View style={[styles.papel, styles.estoque]}>
      <View style={styles.tanque}>
        <Animated.View style={[styles.tanqueNivel, estilo]} />
      </View>
      <View style={styles.estoqueTextos}>
        <Text style={styles.exemplo}>{EXEMPLO} · Fertilizante</Text>
        <Surgir ordem={0} modo="leve">
          <Text style={styles.itemTitulo}>Comprado: 24.000 kg</Text>
        </Surgir>
        <Surgir ordem={3} modo="leve">
          <Text style={styles.legenda}>≈ 10.080 kg usados</Text>
          <Text style={styles.conta}>250 kg/ha × 40,3 ha feitos</Text>
        </Surgir>
        <Surgir ordem={6} modo="leve">
          <Text style={styles.legendaForte}>Saldo: ≈ 13.920 kg</Text>
        </Surgir>
      </View>
    </View>
  );
}

/** Passo 5: o caminho prático, em três passadas. A primeira é a que a pessoa faz agora. */
export function DesenhoDoComeco() {
  const passos = ['Lance as compras de insumos', 'Faça os planos no Talhio, como já faz', 'Confirme o que foi feito no caderno'];
  return (
    <View style={styles.papel}>
      {passos.map((p, i) => (
        <Surgir key={p} ordem={i + 1}>
          <View style={styles.comeco}>
            <View style={[styles.comecoNumero, i === 0 && styles.comecoNumeroAgora]}>
              <Text style={[styles.comecoNumeroTexto, i === 0 && styles.comecoNumeroTextoAgora]}>{i + 1}</Text>
            </View>
            <Text style={[styles.itemTitulo, { flex: 1 }]}>{p}</Text>
          </View>
        </Surgir>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  papel: { backgroundColor: cores.cartao, borderRadius: 26, borderWidth: 1, borderColor: cores.borda, padding: 18, gap: 14 },
  exemplo: { fontFamily: fontes.rotuloLeve, fontSize: 12, color: cores.textoSuave },
  numero: { fontFamily: fontes.titulo, fontSize: 34, lineHeight: 38, color: cores.texto },
  legenda: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave },
  legendaForte: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 19, color: cores.textoSobreSuave },
  conta: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.alerta },
  grupos: { gap: 10 },
  grupo: { gap: 4 },
  grupoNome: { fontFamily: fontes.medio, fontSize: 13, color: cores.textoMedio },
  trilho: { height: 10, borderRadius: 5, backgroundColor: cores.divisor, overflow: 'hidden' },
  item: { flexDirection: 'row', gap: 12, minHeight: 56 },
  marcador: { width: 16, alignItems: 'center' },
  bolinha: { width: 16, height: 16, borderRadius: 8, marginTop: 2 },
  bolinhaFeita: { backgroundColor: cores.milho },
  bolinhaFalta: { borderWidth: 2, borderColor: cores.bordaForte, borderStyle: 'dashed', backgroundColor: cores.cartao },
  fio: { flex: 1, width: 0, marginVertical: 4 },
  fioFeito: { borderLeftWidth: 3, borderColor: cores.milho },
  fioFalta: { borderLeftWidth: 2, borderColor: cores.bordaForte, borderStyle: 'dashed' },
  itemTextos: { flex: 1, gap: 2, paddingBottom: 10 },
  itemTitulo: { fontFamily: fontes.rotulo, fontSize: 16, lineHeight: 21, color: cores.texto },
  talhao: { flexDirection: 'row', justifyContent: 'space-between', height: 150, padding: 14, borderRadius: 20, backgroundColor: cores.primarioSuave },
  passada: { width: 10, height: '100%', justifyContent: 'flex-end' },
  passadaFalta: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderRadius: 5, borderWidth: 2, borderColor: cores.atalhoBorda, borderStyle: 'dashed' },
  passadaFeita: { width: '100%', borderRadius: 5, backgroundColor: cores.folha },
  estoque: { flexDirection: 'row', alignItems: 'center' },
  tanque: { width: 52, height: 128, borderRadius: 18, borderWidth: 2, borderColor: cores.bordaForte, backgroundColor: cores.fundo, justifyContent: 'flex-end', overflow: 'hidden' },
  tanqueNivel: { width: '100%', backgroundColor: cores.milho },
  estoqueTextos: { flex: 1, gap: 8 },
  comeco: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  comecoNumero: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: cores.bordaForte, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  comecoNumeroAgora: { backgroundColor: cores.milho, borderColor: cores.milho, borderStyle: 'solid' },
  comecoNumeroTexto: { fontFamily: fontes.titulo, fontSize: 16, color: cores.textoSuave },
  comecoNumeroTextoAgora: { color: cores.sobreMilho },
});
