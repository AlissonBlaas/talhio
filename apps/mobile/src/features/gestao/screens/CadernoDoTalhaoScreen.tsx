import { NOME_DO_ESTAGIO } from '@talhio/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { BarraDeCustos } from '../components/BarraDeCustos';
import { ItemDoManejo } from '../components/ItemDoManejo';
import { useApagarManejo, useCadernoDoTalhao, useSouAdmin } from '../hooks/useGestao';
import { reais, reaisComCentavos } from '../textos';
import { gestaoKeys } from '../gestao.keys';

/** Caderno de campo do talhão: o custo da safra e a linha do tempo de tudo que foi (e vai ser) feito nele. */
export function CadernoDoTalhaoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  const { caderno, carregando, erro, atualizando, atualizar } = useCadernoDoTalhao(id ?? '');
  const admin = useSouAdmin();
  const { apagar } = useApagarManejo();
  const talhao = caderno?.talhao;
  const confirmar = (planoId: string) => router.push({ pathname: '/gestao/lancar', params: { talhaoId: id, planoId } });
  const perguntarSeApaga = (manejoId: string, titulo: string) =>
    Alert.alert('Apagar este lançamento?', `${titulo}. O que ele tirou do estoque volta, e o custo sai do talhão. Se ele confirmava um plano, volta a valer a estimativa do plano.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar', style: 'destructive', onPress: () => apagar(manejoId, { onError: (falha) => Alert.alert('Não consegui apagar', falha.message) }) },
    ]);
  const subtitulo = talhao
    ? [talhao.cultura ? `${talhao.cultura}${talhao.variedade ? ` ${talhao.variedade}` : ''}` : 'Sem cultura', `${talhao.areaHa.toLocaleString('pt-BR')} ha`, talhao.diasDesdePlantio !== null ? `${talhao.diasDesdePlantio} dias do plantio` : NOME_DO_ESTAGIO[talhao.estagio]].join(' · ')
    : undefined;

  return (
    <View style={styles.tela}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(bottom, 16) + 16 }} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl progressViewOffset={top} refreshing={atualizando} onRefresh={atualizar} tintColor={cores.milho} />}>
        <CabecalhoTela consultas={[gestaoKeys.caderno(id)]} voltar titulo={talhao ? `Caderno do ${talhao.nome}` : 'Caderno de campo'} subtitulo={subtitulo} />
        <View style={styles.corpo}>
          {carregando ? (
            <Carregando />
          ) : erro || !caderno || !talhao ? (
            <ErroComTentarDeNovo mensagem="Não consegui abrir o caderno deste talhão." aoTentar={atualizar} />
          ) : (
            <>
              <View style={styles.papel}>
                <Text style={styles.rotulo}>Custo neste talhão</Text>
                <View style={styles.numeros}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.grande}>{reais(talhao.custo.porHa)}</Text>
                    <Text style={styles.unidade}>por hectare</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.medio}>{talhao.custo.porSaca !== null ? reaisComCentavos(talhao.custo.porSaca) : reais(talhao.custo.total)}</Text>
                    <Text style={styles.unidade}>{talhao.custo.porSaca !== null ? 'por saca colhida' : 'no total'}</Text>
                  </View>
                </View>
                <BarraDeCustos porGrupo={talhao.custo.porGrupo} />
              </View>

              {admin ? (
                <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/gestao/lancar', params: { talhaoId: talhao.id } })} style={styles.principal}>
                  <Text style={styles.principalTexto}>Lançar manejo à mão</Text>
                </Pressable>
              ) : null}

              <Text style={styles.secao}>Linha do tempo</Text>
              <Text style={styles.nota}>Linha cheia é o que já foi feito; tracejada, o que está planejado. Os planos entram sozinhos, com a área que as máquinas cobriram.</Text>
              {caderno.manejos.length === 0 ? (
                <Text style={styles.nota}>Nenhum plano nem lançamento neste talhão nesta safra.</Text>
              ) : (
                <View>
                  {caderno.manejos.map((m, i) => (
                    <ItemDoManejo
                      key={m.id}
                      manejo={m}
                      ultimo={i === caderno.manejos.length - 1}
                      aoConfirmar={admin && m.origem === 'plano' && m.situacao !== 'planejado' && m.planoId ? () => confirmar(m.planoId!) : undefined}
                      aoCorrigir={admin && m.origem === 'manual' ? () => router.push({ pathname: '/gestao/lancar', params: { talhaoId: talhao.id, manejoId: m.id } }) : undefined}
                      aoApagar={admin && m.origem === 'manual' ? () => perguntarSeApaga(m.id, m.titulo) : undefined}
                    />
                  ))}
                </View>
              )}
            </>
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
  papel: { backgroundColor: cores.cartao, borderRadius: 26, borderWidth: 1, borderColor: cores.borda, padding: 18, gap: 14 },
  rotulo: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.textoMedio },
  numeros: { flexDirection: 'row', gap: 16, alignItems: 'flex-end' },
  grande: { fontFamily: fontes.titulo, fontSize: 32, lineHeight: 36, color: cores.texto },
  medio: { fontFamily: fontes.titulo, fontSize: 22, lineHeight: 27, color: cores.texto },
  unidade: { fontFamily: fontes.regular, fontSize: 13, color: cores.textoSuave },
  principal: { height: 52, borderRadius: 26, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  principalTexto: { fontFamily: fontes.semi, fontSize: 16, color: cores.sobreMilho },
  secao: { fontFamily: fontes.titulo, fontSize: 20, color: cores.texto, marginTop: 8 },
  nota: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave, marginTop: -6 },
});
