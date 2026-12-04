import { escreverCoordenada, lerCoordenada } from '@talhio/shared';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icone } from '@/shared/components/Icone';
import { cores, fontes } from '@/shared/theme/tokens';

import type { Canto } from '../hooks/useDesenhoTalhao';

/** Quanto cada toque numa seta move o canto, em metros. */
const PASSO_M = 0.5;
/** Abaixo de 100 m com uma casa (meio metro faz diferença no canto de um talhão); acima, metro inteiro. */
export const metros = (m: number) => `${m.toLocaleString('pt-BR', m < 100 ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: 0 })} m`;

/** O desenho da seta é o "voltar" (aponta para a esquerda), girado. */
const SETAS: { nome: string; giro: string; leste: number; norte: number }[] = [
  { nome: 'oeste', giro: '0deg', leste: -1, norte: 0 },
  { nome: 'norte', giro: '90deg', leste: 0, norte: 1 },
  { nome: 'sul', giro: '270deg', leste: 0, norte: -1 },
  { nome: 'leste', giro: '180deg', leste: 1, norte: 0 },
];

type Props = {
  /** Número do canto, contando de 1. */
  numero: number;
  canto: Canto;
  /** Metros do lado que chega neste canto e do que sai dele (nulo quando o lado ainda não existe). */
  lados: [chega: number | null, sai: number | null];
  aoEmpurrar: (lesteM: number, norteM: number) => void;
  aoMudarCoordenada: (para: Canto) => void;
  /** Ausente = ainda não dá para arredondar (menos de 3 cantos). */
  aoArredondar?: () => void;
};

/**
 * Ajuste fino do canto selecionado. Fechado (como abre) é UMA linha: o canto e os dois lados que encostam nele; o mapa
 * fica livre para arrastar o canto. Tocar na linha abre a coordenada (para conferir ou digitar um ponto medido no GPS
 * ou vindo do CAD), as quatro setas de meio metro e o arredondar. A escolha vale enquanto a tela está aberta.
 */
export function AjusteDoCanto({ numero, canto, lados, aoEmpurrar, aoMudarCoordenada, aoArredondar }: Props) {
  const escrita = escreverCoordenada(canto);
  const [texto, setTexto] = useState(escrita);
  // O canto andou (dedo, setas) ou outro foi selecionado: o campo acompanha.
  useEffect(() => {
    setTexto(escrita);
  }, [escrita, numero]);
  const lida = lerCoordenada(texto);
  const aplicar = () => {
    if (lida && escreverCoordenada(lida) !== escrita) aoMudarCoordenada(lida);
    else if (!lida) setTexto(escrita);
  };
  const medidas = lados.filter((lado): lado is number => lado !== null).map(metros);
  const [aberto, setAberto] = useState(false);

  const cabeca = (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: aberto }} accessibilityLabel={`Canto ${numero}. ${aberto ? 'Fechar' : 'Abrir'} o ajuste fino`} onPress={() => setAberto((antes) => !antes)} style={styles.cabeca}>
      <Text style={styles.titulo} numberOfLines={1}>
        Canto {numero}
        {medidas.length ? <Text style={styles.medidas}>{`  ·  ${medidas.join(' e ')}`}</Text> : null}
      </Text>
      <View style={{ transform: [{ rotate: aberto ? '90deg' : '270deg' }] }}>
        <Icone nome="voltar" cor={cores.textoMedio} tamanho={16} espessura={2.2} />
      </View>
    </Pressable>
  );
  if (!aberto) return <View style={styles.fechado}>{cabeca}</View>;

  return (
    <View style={styles.cartao}>
      {cabeca}
      <TextInput
        accessibilityLabel={`Coordenada do canto ${numero}: latitude, longitude`}
        value={texto}
        onChangeText={setTexto}
        onEndEditing={aplicar}
        onSubmitEditing={aplicar}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="numbers-and-punctuation"
        returnKeyType="done"
        style={[styles.entrada, { borderColor: lida ? cores.campoBorda : cores.erroBorda }]}
      />
      <View style={styles.linha}>
        {SETAS.map((seta) => (
          <Pressable key={seta.nome} accessibilityRole="button" accessibilityLabel={`Mover meio metro para o ${seta.nome}`} onPress={() => aoEmpurrar(seta.leste * PASSO_M, seta.norte * PASSO_M)} style={styles.seta}>
            <View style={{ transform: [{ rotate: seta.giro }] }}>
              <Icone nome="voltar" cor={cores.texto} tamanho={18} espessura={2.2} />
            </View>
          </Pressable>
        ))}
        <Text style={styles.passo} numberOfLines={1}>
          0,5 m
        </Text>
      </View>
      {aoArredondar ? (
        <Pressable accessibilityRole="button" onPress={aoArredondar} style={styles.arredondar}>
          <Text style={styles.arredondarTexto}>Arredondar canto</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderRadius: 22, paddingHorizontal: 12, paddingBottom: 12, gap: 10, maxWidth: 300 },
  fechado: { backgroundColor: cores.cartao, borderRadius: 22, paddingHorizontal: 12, maxWidth: 300 },
  cabeca: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  titulo: { flexShrink: 1, fontFamily: fontes.semi, fontSize: 14, lineHeight: 18, color: cores.texto },
  medidas: { fontFamily: fontes.regular, color: cores.textoMedio },
  entrada: { height: 44, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, fontFamily: fontes.regular, fontSize: 14, color: cores.texto, backgroundColor: '#FFFFFF' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  seta: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  passo: { flex: 1, fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoMedio, marginLeft: 4 },
  arredondar: { height: 44, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, alignItems: 'center', justifyContent: 'center' },
  arredondarTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
});
