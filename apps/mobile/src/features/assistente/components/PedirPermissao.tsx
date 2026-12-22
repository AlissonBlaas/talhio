import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { LinksLegais } from '@/features/legal';
import { useAlturaDaBarra } from '@/shared/components/BarraDeAbas';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { cores, fontes } from '@/shared/theme/tokens';

import { usePermissaoDaIa } from '../permissao';

/** Antes da primeira pergunta: quem escreve as respostas, o que é enviado e o que não é. Sem o sim, nada é enviado. */
export function PedirPermissao() {
  const alturaBarra = useAlturaDaBarra();
  const { permitir } = usePermissaoDaIa();
  return (
    <View style={styles.tela}>
      <CabecalhoTela titulo="Assistente" subtitulo="Conhece máquinas, talhões e relatórios" />
      <ScrollView contentContainerStyle={[styles.conteudo, { paddingBottom: alturaBarra + 24 }]} showsVerticalScrollIndicator={false}>
        <Text accessibilityRole="header" style={styles.titulo}>
          Posso enviar as suas perguntas para a IA?
        </Text>
        <Text style={styles.texto}>
          As respostas são escritas pelo Claude, a inteligência artificial da empresa Anthropic, dos Estados Unidos. Para responder, o Talhio envia a ela:
        </Text>
        <View style={styles.lista}>
          <Text style={styles.item}>• a sua pergunta e a conversa;</Text>
          <Text style={styles.item}>• os números da fazenda: máquinas, talhões, relatórios, escala e registros de campo, com os nomes das pessoas que aparecem neles.</Text>
        </View>
        <Text style={styles.texto}>Não são enviados a sua senha, o seu e-mail, fotos, coordenadas nem números de série. A Anthropic não usa esses dados para treinar os modelos dela.</Text>
        <Text style={styles.texto}>O resto do aplicativo funciona sem isso. Você pode retirar a permissão quando quiser, em Configurações {'>'} Minha conta.</Text>
        <Pressable accessibilityRole="button" onPress={permitir} style={styles.botao}>
          <Text style={styles.botaoTexto}>Permitir e continuar</Text>
        </Pressable>
        <LinksLegais />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { paddingHorizontal: 20, paddingTop: 24, gap: 14 },
  titulo: { fontFamily: fontes.titulo, fontSize: 26, lineHeight: 31, color: cores.texto },
  texto: { fontFamily: fontes.regular, fontSize: 16, lineHeight: 23, color: cores.textoMedio },
  lista: { gap: 6 },
  item: { fontFamily: fontes.medio, fontSize: 16, lineHeight: 23, color: cores.texto },
  botao: { minHeight: 54, borderRadius: 27, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 17, color: cores.sobreMilho },
});
