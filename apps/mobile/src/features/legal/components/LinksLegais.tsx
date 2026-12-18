import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

/** As duas páginas ficam no site (apps/site): o mesmo texto para o app, o painel e a loja. */
const PAGINAS = [
  { rotulo: 'Política de privacidade', url: 'https://www.talhio.com.br/privacidade' },
  { rotulo: 'Termos de uso', url: 'https://www.talhio.com.br/termos' },
] as const;

/**
 * Links para a política de privacidade e os termos de uso, abertos no navegador do celular.
 * `aviso` é a frase que vem antes (ex.: "Ao criar a conta, você concorda com:").
 */
export function LinksLegais({ aviso }: { aviso?: string }) {
  return (
    <View style={styles.caixa}>
      {aviso ? <Text style={styles.aviso}>{aviso}</Text> : null}
      <View style={styles.links}>
        {PAGINAS.map((p) => (
          <Pressable key={p.url} accessibilityRole="link" onPress={() => void Linking.openURL(p.url)} style={styles.link} hitSlop={4}>
            <Text style={styles.linkTexto}>{p.rotulo}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  caixa: { alignItems: 'center', gap: 2 },
  aviso: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 19, color: cores.textoSuave, textAlign: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 18 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkTexto: { fontFamily: fontes.medio, fontSize: 13, color: cores.mata, textDecorationLine: 'underline' },
});
