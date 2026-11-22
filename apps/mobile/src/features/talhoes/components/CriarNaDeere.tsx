import type { Talhao } from '@talhio/shared';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import { useCriarNaDeere } from '../hooks/useCriarNaDeere';

/**
 * "Criar na John Deere", para o talhão que só existe no Talhio (desenhado no app sem cópia, ou vindo de arquivo): sem
 * isso a linha AB e o plano não têm para onde ir. É escrita na conta do cliente, então pergunta antes. Não desenha
 * nada para talhão que já está lá, para quem não é administrador ou sem a John Deere conectada.
 */
export function CriarNaDeere({ talhao }: { talhao: Talhao }) {
  const criacao = useCriarNaDeere(talhao);
  if (!criacao.cabe) return null;

  const perguntar = () =>
    Alert.alert(
      'Criar este talhão na John Deere?',
      `O Talhio cria "${talhao.nome}" com o contorno na conta John Deere da fazenda, para a linha AB e o plano poderem chegar ao monitor. Se já existir lá um talhão com o mesmo nome, ele é reaproveitado e, se estiver sem contorno, recebe este.`,
      [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Criar', onPress: criacao.criar },
      ],
    );

  return (
    <View style={styles.bloco}>
      <Pressable accessibilityRole="button" disabled={criacao.criando} onPress={perguntar} style={[styles.botao, criacao.criando && styles.esperando]}>
        <Text style={styles.texto}>{criacao.criando ? 'Criando na John Deere…' : 'Criar na John Deere'}</Text>
      </Pressable>
      <Text style={styles.nota}>Este talhão só existe no Talhio. Sem a cópia na John Deere, a linha AB e o plano dele não vão ao monitor.</Text>
      {criacao.erro ? (
        <Text accessibilityRole="alert" style={styles.erro}>
          {criacao.erro.message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bloco: { gap: 6 },
  botao: { minHeight: 46, borderRadius: 23, borderWidth: 1.5, borderColor: cores.borda, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  esperando: { opacity: 0.5 },
  texto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto },
  nota: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 17, color: cores.textoSuave },
  erro: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.perigoTexto },
});
