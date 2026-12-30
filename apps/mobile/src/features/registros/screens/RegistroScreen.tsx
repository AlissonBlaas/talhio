import { useLocalSearchParams, useRouter } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { CartaoDoRegistro } from '../components/CartaoDoRegistro';
import { useApagarRegistro, useRegistros } from '../hooks/useRegistros';
import { registrosKeys } from '../registros.keys';

/** Os detalhes de um registro: o texto inteiro, todas as fotos, quem registrou, quando e onde. Dali vai ao mapa ou apaga. */
export function RegistroScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const sessao = useSessao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const { registros, carregando, erro, atualizar } = useRegistros();
  const { apagar, apagando } = useApagarRegistro();
  const registro = registros.find((r) => r.id === id) ?? null;

  const confirmarApagar = () =>
    Alert.alert('Apagar este registro?', 'Ele some do mapa e da lista para todos da fazenda. Não tem volta.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar', style: 'destructive', onPress: () => apagar(id, { onSuccess: () => router.back(), onError: (falha) => Alert.alert('Não consegui apagar', falha.message) }) },
    ]);

  return (
    <View style={styles.tela}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(bottom, 16) + 16 }} showsVerticalScrollIndicator={false}>
        <CabecalhoTela consultas={[registrosKeys.lista()]} voltar titulo="Registro de campo" subtitulo="O que foi visto na lavoura, e onde" />
        <View style={styles.corpo}>
          {carregando ? (
            <Carregando />
          ) : erro ? (
            <ErroComTentarDeNovo mensagem="Não consegui ver o registro agora." aoTentar={atualizar} />
          ) : !registro ? (
            <View style={styles.vazio}>
              <Text style={styles.vazioTitulo}>Registro não encontrado</Text>
              <Text style={styles.vazioTexto}>Ele pode ter sido apagado por quem registrou.</Text>
            </View>
          ) : (
            <CartaoDoRegistro registro={registro}>
              <Pressable accessibilityRole="button" onPress={() => router.navigate({ pathname: '/mapa', params: { registro: registro.id } })} style={styles.acao}>
                <Text style={styles.acaoTexto}>Ver no mapa</Text>
              </Pressable>
              {registro.meu || admin ? (
                <Pressable accessibilityRole="button" disabled={apagando} onPress={confirmarApagar} style={styles.acao}>
                  <Text style={[styles.acaoTexto, styles.apagar]}>Apagar</Text>
                </Pressable>
              ) : null}
            </CartaoDoRegistro>
          )}
        </View>
      </ScrollView>
      <BarraDeStatus sobre="verde" />
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 12 },
  vazio: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 24, padding: 22, gap: 8 },
  vazioTitulo: { fontFamily: fontes.titulo, fontSize: 19, lineHeight: 23, color: cores.texto },
  vazioTexto: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoMedio },
  acao: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, alignItems: 'center', justifyContent: 'center' },
  acaoTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
  apagar: { color: cores.perigoTexto },
});
