import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { cores } from '@/shared/theme/tokens';

import { useMapa3D } from '../hooks/useMapa3D';

/** A fazenda em 3D, com a camada de relevo (azul no baixo, vermelho no alto) e a imagem para compartilhar. */
export function Mapa3DScreen() {
  const mapa = useMapa3D();
  return (
    <View style={styles.tela}>
      <CabecalhoTela voltar titulo="Mapa em 3D" subtitulo="Terreno e altitude dos talhões" />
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
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  mapa: { flex: 1 },
  pagina: { flex: 1, backgroundColor: cores.mapaFundo },
  porCima: { ...StyleSheet.absoluteFill, backgroundColor: cores.fundo },
});
