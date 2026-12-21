import type { Notificacao } from '@talhio/shared';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { Icone } from '@/shared/components/Icone';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { CartaoNotificacao } from '../components/CartaoNotificacao';
import { useLimparNotificacoes, useMarcarLidas, useNotificacoes } from '../hooks/useNotificacoes';
import { usePreferenciasDeAviso } from '../hooks/usePreferenciasDeAviso';

/** A aba de notificações: os alertas das máquinas, do mais novo para o mais antigo. Abrir a tela marca tudo como visto. */
export function NotificacoesScreen() {
  const { bottom } = useSafeAreaInsets();
  const router = useRouter();
  const { itens, naoLidas, carregando, erro, atualizando, atualizar } = useNotificacoes();
  const marcar = useMarcarLidas();
  // Os tipos de aviso que a pessoa desligou para si: o botão "Filtros" leva à tela onde ela escolhe.
  const filtros = usePreferenciasDeAviso();
  // Quais eram novas quando a tela abriu: ficam destacadas mesmo depois de marcadas como vistas.
  const novasAoAbrir = useRef<number | null>(null);
  if (novasAoAbrir.current === null && !carregando && !erro) novasAoAbrir.current = naoLidas;

  useEffect(() => {
    if (!carregando && !erro && naoLidas > 0) marcar.mutate();
    // Marca uma vez quando a lista chega; chegadas depois (com a tela aberta) entram na próxima abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregando, erro]);

  const { limpar, limpando, erro: erroAoLimpar } = useLimparNotificacoes();
  const confirmarLimpeza = () =>
    Alert.alert('Limpar as notificações?', 'A lista fica vazia só para você. Quando chegar um alerta novo, ele aparece aqui de novo.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Limpar', style: 'destructive', onPress: limpar },
    ]);

  const abrir = (n: Notificacao) => {
    if (n.maquinaId) router.push({ pathname: '/maquina/[id]', params: { id: n.maquinaId } });
    else if (n.destino === 'estoque') router.push('/gestao/estoque');
  };

  return (
    <View style={styles.tela}>
      <ScrollView
        contentContainerStyle={[styles.conteudo, { paddingBottom: Math.max(bottom, 16) + 16 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={atualizando} onRefresh={atualizar} tintColor={cores.milho} />}>
        <CabecalhoTela
          voltar
          titulo="Notificações"
          subtitulo="Alertas das máquinas da fazenda"
          direita={
            itens.length > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Limpar as notificações" accessibilityState={{ busy: limpando }} disabled={limpando} onPress={confirmarLimpeza} style={[styles.limpar, limpando && styles.limpando]}>
                <Text style={styles.limparTexto}>{limpando ? 'Limpando…' : 'Limpar'}</Text>
              </Pressable>
            ) : null
          }
        />
        <View style={styles.corpo}>
          {filtros.disponivel ? (
            <Pressable accessibilityRole="button" accessibilityLabel={filtros.desligados ? `Filtros: ${filtros.desligados} ${filtros.desligados === 1 ? 'tipo de aviso desligado' : 'tipos de aviso desligados'}` : 'Filtros: escolher quais avisos receber'} onPress={() => router.push('/filtros-das-notificacoes')} style={[styles.filtros, filtros.desligados > 0 && styles.filtrosLigados]}>
              <Icone nome="ajustes" cor={filtros.desligados > 0 ? cores.sobreEscuro : cores.texto} tamanho={18} espessura={2} />
              <Text style={[styles.filtrosTexto, filtros.desligados > 0 && styles.filtrosTextoLigado]}>{filtros.desligados > 0 ? `Filtros · ${filtros.desligados}` : 'Filtros'}</Text>
            </Pressable>
          ) : null}
          {erroAoLimpar ? <Text style={styles.erro}>Não deu para limpar agora. Tente de novo.</Text> : null}
          {carregando ? (
            <Carregando />
          ) : erro ? (
            <ErroComTentarDeNovo mensagem="Não consegui ver as notificações agora." aoTentar={atualizar} />
          ) : itens.length === 0 ? (
            <View style={styles.vazio}>
              <Text style={styles.vazioTitulo}>Nenhum alerta por enquanto</Text>
              <Text style={styles.vazioTexto}>{filtros.desligados > 0 ? 'Você desligou alguns tipos de aviso em Filtros: eles não aparecem aqui. ' : ''}Quando uma máquina parar no meio do trabalho, ficar sem sinal, estiver com o tanque baixo ou registrar uma falha, ou quando um insumo estiver acabando, o aviso aparece aqui e no seu celular.</Text>
            </View>
          ) : (
            itens.map((n, indice) => <CartaoNotificacao key={n.id} notificacao={n} nova={indice < (novasAoAbrir.current ?? 0)} aoAbrir={abrir} />)
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { flexGrow: 1 },
  corpo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 10 },
  filtros: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.cartao },
  filtrosLigados: { backgroundColor: cores.mata, borderColor: cores.mata },
  filtrosTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
  filtrosTextoLigado: { color: cores.sobreEscuro },
  limpar: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(241,242,236,0.35)', alignItems: 'center', justifyContent: 'center' },
  limpando: { opacity: 0.5 },
  limparTexto: { fontFamily: fontes.rotuloLeve, fontSize: 15, color: cores.textoSobreEscuro },
  erro: { fontFamily: fontes.medio, fontSize: 14, color: cores.perigoTexto },
  vazio: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 24, padding: 22, gap: 8 },
  vazioTitulo: { fontFamily: fontes.titulo, fontSize: 19, lineHeight: 23, color: cores.texto },
  vazioTexto: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoMedio },
});
