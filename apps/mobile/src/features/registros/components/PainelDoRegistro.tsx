import { NOME_DA_CATEGORIA, tipoDoRegistro, type RegistroDeCampo } from '@talhio/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icone } from '@/shared/components/Icone';
import { cores, fontes } from '@/shared/theme/tokens';

import { assinatura } from '../textos';
import { FotoDoRegistro } from './FotoDoRegistro';

/**
 * O registro aberto no mapa: uma folha embaixo, por cima do painel "Toque em um talhão ou máquina". Mostra o resumo
 * (foto pequena, o que é, texto em poucas linhas); tocar nela abre a tela de detalhes.
 */
export function PainelDoRegistro({ registro, aoFechar, aoAbrir }: { registro: RegistroDeCampo; aoFechar: () => void; aoAbrir: () => void }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.painel, { paddingBottom: Math.max(bottom, 22) + 8 }]}>
      <View style={styles.alca} />
      <View style={styles.linha}>
        {registro.temFoto ? <FotoDoRegistro registroId={registro.id} qtd={registro.qtdFotos ?? 1} compacta /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Abrir os detalhes do registro" onPress={aoAbrir} style={styles.textos}>
          <Text style={styles.categoria} numberOfLines={1}>{NOME_DA_CATEGORIA[tipoDoRegistro(registro)]}</Text>
          <Text style={styles.texto} numberOfLines={2}>{registro.texto}</Text>
          <Text style={styles.assinatura} numberOfLines={1}>{assinatura(registro)}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={6} onPress={aoFechar} style={styles.fechar}>
          <Icone nome="fechar" cor={cores.texto} tamanho={16} espessura={2.2} />
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" onPress={aoAbrir} style={styles.detalhes}>
        <Text style={styles.detalhesTexto}>Ver detalhes</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  painel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 30,
    backgroundColor: cores.cartao,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 10,
    paddingHorizontal: 20,
    gap: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 24,
  },
  alca: { width: 40, height: 5, borderRadius: 3, backgroundColor: cores.alca, alignSelf: 'center' },
  linha: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  textos: { flex: 1, gap: 2, minWidth: 0 },
  categoria: { fontFamily: fontes.titulo, fontSize: 18, lineHeight: 22, color: cores.texto },
  texto: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.texto },
  assinatura: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 17, color: cores.textoMedio },
  fechar: { width: 36, height: 36, borderRadius: 18, backgroundColor: cores.fundo, alignItems: 'center', justifyContent: 'center' },
  detalhes: { height: 48, borderRadius: 999, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  detalhesTexto: { fontFamily: fontes.semi, fontSize: 15, color: cores.sobreMilho },
});
