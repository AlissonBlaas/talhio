import { Pressable, StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

const escrito = (valor: number) => valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

type Props = {
  /** Os números que a fazenda já usou nesse campo, do mais recente para o mais antigo. */
  valores: number[];
  /** O que está no campo agora (texto do formulário). */
  atual: string;
  unidade: string;
  aoEscolher: (texto: string) => void;
};

/** Os valores já usados em planos anteriores, para repetir com um toque em vez de digitar. Sem histórico, não aparece. */
export function ValoresUsados({ valores, atual, unidade, aoEscolher }: Props) {
  if (valores.length === 0) return null;
  return (
    <View style={styles.fileira} accessibilityLabel="Valores já usados">
      {valores.slice(0, 4).map((valor) => {
        const texto = escrito(valor);
        const marcado = atual.trim() === texto;
        return (
          <Pressable key={valor} accessibilityRole="button" accessibilityState={{ selected: marcado }} accessibilityLabel={`Usar ${texto} ${unidade}`} onPress={() => aoEscolher(texto)} style={[styles.valor, marcado && styles.marcado]}>
            <Text style={[styles.texto, marcado && styles.textoMarcado]}>{texto}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fileira: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  // Área de toque de 44 px: o desenho é mais baixo, o resto é margem tocável.
  valor: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.campoFundo, alignItems: 'center', justifyContent: 'center' },
  marcado: { backgroundColor: cores.milho, borderColor: cores.milho },
  texto: { fontFamily: fontes.medio, fontSize: 13, color: cores.textoMedio },
  textoMarcado: { color: cores.sobreMilho },
});
