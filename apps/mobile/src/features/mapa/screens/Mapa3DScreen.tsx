import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { CabecalhoTela, CURVA_DO_CABECALHO } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { cores, fontes } from '@/shared/theme/tokens';

import { PainelSelecao } from '../components/PainelSelecao';
import { useMapa3D } from '../hooks/useMapa3D';

/** A fazenda em 3D, com a camada de relevo. Tocar num talhão ou máquina abre a mesma ficha do mapa normal, com a altitude junto. */
export function Mapa3DScreen() {
  const mapa = useMapa3D();
  const router = useRouter();
  return (
    <View style={styles.tela}>
      <StatusBar style="light" />
      <View style={styles.cabecalho}>
        <CabecalhoTela
          voltar
          titulo="Mapa em 3D"
          subtitulo={mapa.baixandoPdf ? 'Montando o PDF, leva uns segundos…' : 'Relevo e água dos talhões'}
          direita={
            <Pressable accessibilityRole="button" accessibilityLabel="PDF do relevo e da água" accessibilityState={{ busy: mapa.baixandoPdf }} disabled={mapa.baixandoPdf} onPress={mapa.baixarPdf} style={styles.pdf}>
              {mapa.baixandoPdf ? <ActivityIndicator color={cores.sobreMilho} /> : <Text style={styles.pdfTexto}>PDF</Text>}
            </Pressable>
          }
        />
      </View>
      <View style={styles.mapa}>
        <WebView<object>
          key={mapa.vez}
          ref={mapa.pagina}
          source={{ uri: mapa.endereco }}
          style={styles.pagina}
          onMessage={mapa.aoReceber}
          onError={mapa.aoFalhar}
          onHttpError={mapa.aoFalhar}
          // O sistema fecha a página quando falta memória: abre de novo em vez de deixar a tela em branco.
          onContentProcessDidTerminate={mapa.abrirDeNovo}
          onRenderProcessGone={mapa.abrirDeNovo}
          onShouldStartLoadWithRequest={({ url }) => mapa.podeAbrir(url)}
          setSupportMultipleWindows={false}
          bounces={false}
          overScrollMode="never"
          allowsLinkPreview={false}
          allowsBackForwardNavigationGestures={false}
        />
        {mapa.erro ? (
          <View style={styles.porCima}>
            <ErroComTentarDeNovo mensagem={mapa.erro} aoTentar={mapa.tentarDeNovo} />
          </View>
        ) : mapa.carregando ? (
          <View style={styles.porCima}>
            <Carregando />
          </View>
        ) : mapa.selecao ? (
          <PainelSelecao
            selecao={mapa.selecao}
            altitude={mapa.altitude}
            agua={mapa.agua}
            aguaNoTempo={mapa.aguaNoTempo}
            aoFechar={mapa.limparSelecao}
            aoVerMaquina={(id) => router.navigate({ pathname: '/maquina/[id]', params: { id } })}
            aoPlanejar={(talhaoId) => router.navigate({ pathname: '/planejar', params: { talhaoId } })}
            aoLinhaAb={(talhaoId) => router.navigate({ pathname: '/linha-ab', params: { talhaoId } })}
            aoEditarTalhao={(id) => router.navigate({ pathname: '/novo-talhao', params: { id } })}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  pdf: { minWidth: 64, height: 44, paddingHorizontal: 16, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.milho },
  pdfTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.sobreMilho },
  // O mapa passa por baixo dos cantos arredondados do cabeçalho, que fica na frente.
  cabecalho: { zIndex: 1 },
  mapa: { flex: 1, marginTop: -CURVA_DO_CABECALHO },
  pagina: { flex: 1, backgroundColor: '#000000' },
  porCima: { ...StyleSheet.absoluteFill, backgroundColor: cores.fundo },
});
