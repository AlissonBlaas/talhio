import { useEffect, useState, type RefObject } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { cores } from '@/shared/theme/tokens';

import type { MapaControle } from './tipos';

type Props = {
  /** O mesmo `ref` passado ao `MapaBase` (que precisa de `permitirGirar` para o gesto de dois dedos). */
  controle: RefObject<MapaControle | null>;
  style?: StyleProp<ViewStyle>;
};

/** O rumo entre 0 e 360. */
const normal = (rumo: number) => ((rumo % 360) + 360) % 360;

/**
 * Bússola do mapa: a agulha aponta para o norte. Tocar gira o mapa um quarto de volta (para quem prefere ver a
 * lavoura "de frente" sem usar dois dedos); segurar volta o norte para cima. O rumo é lido só quando a câmera para.
 */
export function BotaoDeRumo({ controle, style }: Props) {
  const [rumo, setRumo] = useState(0);
  useEffect(() => controle.current?.ouvirRumo((novo) => setRumo(normal(novo))), [controle]);
  const girado = Math.min(rumo, 360 - rumo) > 1;
  // O próximo quarto de volta a partir de onde está (de 30° vai a 90°; de 90°, a 180°).
  const proximo = () => controle.current?.girarPara((Math.floor((rumo + 1) / 90) + 1) * 90);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={girado ? 'Girar o mapa. Segure para voltar o norte para cima' : 'Girar o mapa'}
      onPress={proximo}
      onLongPress={() => controle.current?.girarPara(0)}
      style={[styles.botao, style]}>
      <View style={{ transform: [{ rotate: `${-rumo}deg` }] }}>
        <Svg width={22} height={22} viewBox="0 0 22 22">
          <Path d="M11 2 L15 11 H7 Z" fill={girado ? cores.milho : cores.sobreEscuro} />
          <Path d="M11 20 L7 11 H15 Z" fill={cores.sobreEscuro} opacity={0.45} />
        </Svg>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  botao: { width: 44, height: 44, borderRadius: 14, backgroundColor: cores.controleMapa, alignItems: 'center', justifyContent: 'center' },
});
