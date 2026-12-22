import type { TalhaoArquivado } from '@talhio/shared';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo, Vazio } from '@/shared/components/estado-tela';
import { hectares } from '@/shared/lib/format';
import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { useTalhoesArquivados } from '../hooks/useTalhoesArquivados';
import { talhoesKeys } from '../talhoes.keys';

const ORIGEM: Record<TalhaoArquivado['origem'], string> = { app: 'Desenhado no app', arquivo: 'Importado de arquivo', deere: 'Da conta John Deere' };

const quando = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' });

/**
 * Os talhões arquivados. Cada um pode voltar ao mapa ("Restaurar") ou sair de vez ("Apagar de vez": do Talhio e, se
 * existir lá, da conta John Deere da fazenda, sem volta). É o único lugar do app que apaga talhão.
 */
export function TalhoesArquivadosScreen() {
  const { bottom } = useSafeAreaInsets();
  const sessao = useSessao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const { arquivados, carregando, erro, atualizando, atualizar, restaurar, apagar, ocupado } = useTalhoesArquivados();

  const aoRestaurar = (talhao: TalhaoArquivado) =>
    restaurar(talhao.id, {
      onSuccess: (resultado) => {
        if (resultado.naDeere === 'recusado') Alert.alert('Restaurado só no Talhio', 'A John Deere não desarquivou o talhão dela. Desarquive no Operations Center para a linha e o plano dele voltarem a chegar ao monitor.');
      },
      onError: (falha) => Alert.alert('Não consegui restaurar', falha.message),
    });

  const aoApagar = (talhao: TalhaoArquivado) =>
    Alert.alert(
      'Apagar de vez?',
      talhao.origem === 'deere'
        ? `"${talhao.nome}" será APAGADO da conta John Deere da fazenda, com o contorno dele. Não dá para desfazer, nem pelo Operations Center.`
        : `"${talhao.nome}" e as linhas dele saem do Talhio${talhao.naDeere ? ' e da conta John Deere da fazenda' : ''}. Não dá para desfazer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Apagar de vez',
          style: 'destructive',
          onPress: () =>
            apagar(talhao.id, {
              onSuccess: (resultado) => {
                if (resultado.naDeere === 'recusado') Alert.alert('Apagado só do Talhio', 'A John Deere não aceitou apagar o talhão dela. Ele continua arquivado no Operations Center.');
              },
              onError: (falha) => Alert.alert('Não consegui apagar', falha.message),
            }),
        },
      ],
    );

  return (
    <View style={styles.tela}>
      <CabecalhoTela consultas={[talhoesKeys.arquivados()]} voltar titulo="Talhões arquivados" subtitulo="Restaurar ou apagar de vez" />
      {carregando ? (
        <View style={styles.espera}>
          <Carregando />
        </View>
      ) : erro ? (
        <View style={styles.espera}>
          <ErroComTentarDeNovo mensagem={erro.message} aoTentar={atualizar} />
        </View>
      ) : arquivados.length === 0 ? (
        <View style={styles.espera}>
          <Vazio>Nenhum talhão arquivado. Para arquivar, toque no talhão no mapa e escolha "Arquivar este talhão".</Vazio>
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.conteudo, { paddingBottom: Math.max(bottom, 16) + 20 }]} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={atualizar} tintColor={cores.primario} />} showsVerticalScrollIndicator={false}>
          {arquivados.map((talhao) => {
            const esperando = ocupado === talhao.id;
            return (
              <View key={talhao.id} style={[styles.cartao, esperando && styles.esperando]}>
                <Text style={styles.titulo}>{talhao.nome}</Text>
                <Text style={styles.detalhe}>
                  {hectares(talhao.areaHa)} · {ORIGEM[talhao.origem]}
                </Text>
                <Text style={styles.detalhe}>Arquivado em {quando(talhao.arquivadoEm)}</Text>
                {admin ? (
                  <View style={styles.botoes}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Restaurar ${talhao.nome}`} disabled={esperando} onPress={() => aoRestaurar(talhao)} style={[styles.botao, styles.restaurar]}>
                      <Text style={styles.restaurarTexto}>Restaurar</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Apagar de vez ${talhao.nome}`} disabled={esperando} onPress={() => aoApagar(talhao)} style={[styles.botao, styles.apagar]}>
                      <Text style={styles.apagarTexto}>Apagar de vez</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  espera: { flex: 1, justifyContent: 'center' },
  conteudo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 12 },
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 24, paddingVertical: 14, paddingHorizontal: 16, gap: 4 },
  esperando: { opacity: 0.5 },
  titulo: { fontFamily: fontes.titulo, fontSize: 18, lineHeight: 22, color: cores.texto },
  detalhe: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 19, color: cores.textoMedio },
  botoes: { flexDirection: 'row', gap: 10, marginTop: 10 },
  botao: { flex: 1, minHeight: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  restaurar: { backgroundColor: cores.milho },
  restaurarTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.sobreMilho },
  apagar: { borderWidth: 1.5, borderColor: cores.borda },
  apagarTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.perigoTexto },
});
