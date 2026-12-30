import type { RegistroDeCampo } from '@talhio/shared';
import { useRouter } from 'expo-router';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { CartaoNaFila } from '../components/CartaoNaFila';
import { CartaoDoRegistro } from '../components/CartaoDoRegistro';
import { useFilaDeRegistros } from '../fila';
import { useApagarRegistro, useRegistros } from '../hooks/useRegistros';
import { registrosKeys } from '../registros.keys';

/** Os registros de campo da fazenda, do mais novo para o mais antigo. Cada um leva ao lugar dele no mapa. */
export function RegistrosScreen() {
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  const sessao = useSessao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const { registros, carregando, erro, atualizando, atualizar } = useRegistros();
  const { itens: naFila } = useFilaDeRegistros();
  const { apagar, apagando } = useApagarRegistro();

  const confirmarApagar = (r: RegistroDeCampo) =>
    Alert.alert('Apagar este registro?', 'Ele some do mapa e da lista para todos da fazenda. Não tem volta.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar', style: 'destructive', onPress: () => apagar(r.id, { onError: (falha) => Alert.alert('Não consegui apagar', falha.message) }) },
    ]);

  return (
    <View style={styles.tela}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(bottom, 16) + 16 }} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl progressViewOffset={top} refreshing={atualizando} onRefresh={atualizar} tintColor={cores.milho} />}>
        <CabecalhoTela consultas={[registrosKeys.lista()]} voltar titulo="Registros de campo" subtitulo="O que foi visto na lavoura, e onde" />
        <View style={styles.corpo}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/novo-registro')} style={styles.principal}>
            <Text style={styles.principalTexto}>Registrar onde estou</Text>
          </Pressable>
          {naFila.map((r) => (
            <CartaoNaFila key={r.id} registro={r} />
          ))}
          {carregando ? (
            <Carregando />
          ) : erro ? (
            <ErroComTentarDeNovo mensagem="Não consegui ver os registros agora." aoTentar={atualizar} />
          ) : registros.length === 0 && naFila.length > 0 ? null : registros.length === 0 ? (
            <View style={styles.vazio}>
              <Text style={styles.vazioTitulo}>Nenhum registro ainda</Text>
              <Text style={styles.vazioTexto}>Quando alguém vir planta daninha, inseto, doença ou outro problema na lavoura, registra aqui com o lugar. O ponto aparece no mapa para todos e a IA lembra depois.</Text>
            </View>
          ) : (
            registros.map((r) => (
              <CartaoDoRegistro key={r.id} registro={r}>
                <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/mapa', params: { registro: r.id } })} style={styles.acao}>
                  <Text style={styles.acaoTexto}>Ver no mapa</Text>
                </Pressable>
                {r.meu || admin ? (
                  <Pressable accessibilityRole="button" disabled={apagando} onPress={() => confirmarApagar(r)} style={styles.acao}>
                    <Text style={[styles.acaoTexto, styles.apagar]}>Apagar</Text>
                  </Pressable>
                ) : null}
              </CartaoDoRegistro>
            ))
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
  principal: { height: 52, borderRadius: 26, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  principalTexto: { fontFamily: fontes.semi, fontSize: 16, color: cores.sobreMilho },
  vazio: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 24, padding: 22, gap: 8 },
  vazioTitulo: { fontFamily: fontes.titulo, fontSize: 19, lineHeight: 23, color: cores.texto },
  vazioTexto: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoMedio },
  acao: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, alignItems: 'center', justifyContent: 'center' },
  acaoTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
  apagar: { color: cores.perigoTexto },
});
