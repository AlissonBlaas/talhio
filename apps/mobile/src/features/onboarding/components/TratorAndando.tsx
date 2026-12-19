import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';

import { Icone } from '@/shared/components/Icone';
import { cores } from '@/shared/theme/tokens';

const LARGURA = 260;
const TRATOR = 56;
/** Uma passada de ponta a ponta. */
const VOLTA_MS = 3600;

/**
 * O tratorzinho fazendo a passada: atrás dele a linha cheia (feito), na frente a tracejada (falta), como no símbolo
 * do Talhio. Em cima, duas passadas já feitas. Roda fora da thread do JavaScript e, com "Reduzir movimento" ligado,
 * fica parado no meio da linha.
 */
export function TratorAndando() {
  const andar = useSharedValue(0);
  const balanco = useSharedValue(0);
  useEffect(() => {
    andar.value = withRepeat(withTiming(1, { duration: VOLTA_MS, easing: Easing.inOut(Easing.quad) }), -1);
    balanco.value = withRepeat(withSequence(withTiming(1, { duration: 180 }), withTiming(0, { duration: 180 })), -1);
  }, [andar, balanco]);

  const percurso = LARGURA - TRATOR;
  const trator = useAnimatedStyle(() => ({ transform: [{ translateX: andar.value * percurso }, { translateY: -1.5 * balanco.value }] }));
  const feito = useAnimatedStyle(() => ({ width: andar.value * percurso + TRATOR / 2 }));

  return (
    <View style={styles.caixa} accessible accessibilityRole="image" accessibilityLabel="Trator fazendo uma passada">
      <View style={[styles.passada, styles.antiga]} />
      <View style={[styles.passada, styles.antiga]} />
      <View style={styles.espaco} />
      <View style={styles.linhaAtual}>
        <Svg width={LARGURA} height={4} style={StyleSheet.absoluteFill}>
          <Line x1={2} y1={2} x2={LARGURA - 2} y2={2} stroke={cores.suaveSobreEscuro} strokeWidth={3} strokeDasharray="8 8" strokeLinecap="round" opacity={0.55} />
        </Svg>
        <Animated.View style={[styles.feito, feito]} />
      </View>
      <Animated.View style={[styles.trator, trator]}>
        <Icone nome="trator" cor={cores.milho} tamanho={TRATOR} espessura={1.9} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  caixa: { width: LARGURA, height: TRATOR + 44 },
  espaco: { flex: 1 },
  passada: { height: 4, borderRadius: 2, marginBottom: 12 },
  antiga: { backgroundColor: cores.folhaClara, opacity: 0.35 },
  linhaAtual: { height: 4, width: LARGURA },
  feito: { height: 4, borderRadius: 2, backgroundColor: cores.milho },
  // O trator anda em cima da linha atual, com as rodas encostando nela.
  trator: { position: 'absolute', left: 0, bottom: -6 },
});
