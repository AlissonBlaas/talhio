import { router, useLocalSearchParams } from 'expo-router';
import { useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BotaoDeRumo, BotoesDeZoom, CamadaPassadas, CamadaTalhoes, MapaBase, idDoPoligonoNoPonto, type MapaControle } from '@/mapa-motor';
import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { Icone } from '@/shared/components/Icone';
import { hectares } from '@/shared/lib/format';
import { cores, fontes } from '@/shared/theme/tokens';

import { useRotulosQueCabem } from '@/features/mapa';

import { useEscolhaDoTalhao } from '../hooks/useEscolhaDoTalhao';
import { usePlano } from '../hooks/usePlano';
import { tarefaDoPlano } from '../textos';

/**
 * Passo 1 do plano: escolher o talhão. Os talhões que já existem (importados ou desenhados)
 * aparecem no mapa para tocar; também dá para criar um novo, que segue direto para o plano.
 */
export function NovoPlanoScreen() {
  const { top, bottom } = useSafeAreaInsets();
  // Com `planoId`, é um plano salvo cujo talhão sumiu: escolhe-se outro e volta ao formulário dele.
  // Com `repetirId`, o plano novo copia um que já existe: começa com o talhão dele escolhido, e tocar em outro troca.
  const { planoId, repetirId } = useLocalSearchParams<{ planoId?: string; repetirId?: string }>();
  const repetido = usePlano(repetirId ?? '');
  const escolha = useEscolhaDoTalhao(repetido.plano?.talhoes[0]?.id ?? null);
  const criarTalhao = () => router.navigate({ pathname: '/novo-talhao', params: { repetirId } });
  const controle = useRef<MapaControle>(null);
  const talhao = escolha.escolhido;
  // Com muitos talhões, só os nomes que cabem na tela (refeito quando a câmera para).
  const nomes = useRotulosQueCabem(controle, escolha.rotulos, talhao?.id ?? null);

  if (escolha.carregando || repetido.carregando) return <View style={styles.espera}><Carregando /></View>;
  if (escolha.erro) return <View style={styles.espera}><ErroComTentarDeNovo mensagem={escolha.erro.message} aoTentar={escolha.atualizar} /></View>;

  const continuar = () => {
    if (!talhao) return;
    // Sem linha de trator, o passo seguinte é criá-la; a tela da linha leva ao plano depois.
    if (planoId) {
      router.navigate({ pathname: '/planejar', params: { talhaoId: talhao.id, planoId } });
      return;
    }
    router.navigate({ pathname: escolha.temLinha ? '/planejar' : '/linha-ab', params: { talhaoId: talhao.id, repetirId } });
  };

  return (
    <View style={styles.tela}>
      {escolha.limites ? (
        <MapaBase ref={controle} limites={escolha.limites} margem={{ top: top + 150, right: 40, bottom: 250, left: 40 }} permitirGirar aoParar={nomes.recalcular}
          // O meio de um talhão sem cor chega como toque no fundo: confere aqui em qual talhão caiu.
          aoTocar={(posicao) => {
            const id = idDoPoligonoNoPonto(escolha.geo, posicao);
            if (id) escolha.escolher(id);
            else escolha.limpar();
          }}>
          <CamadaTalhoes geo={escolha.geo} selecionadoId={talhao?.id ?? null} rotulos={nomes.rotulos} aoTocar={escolha.escolher} />
          <CamadaPassadas geo={escolha.linhasGeo} />
        </MapaBase>
      ) : null}
      {escolha.limites ? <BarraDeStatus sobre="mapa" /> : null}

      <View style={[styles.topo, { top: top + 6 }]} pointerEvents="box-none">
        <View style={styles.linhaDoTopo}>
          <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.voltar}>
            <Icone nome="voltar" cor={cores.texto} tamanho={20} espessura={2} />
          </Pressable>
          <View style={styles.faixa}>
            <Text style={styles.faixaTexto}>{planoId ? 'Editar plano' : repetirId ? 'Repetir plano' : 'Novo plano'}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Ver os planos já feitos" onPress={() => router.navigate('/planos')} style={styles.feitos}>
            <Text style={styles.feitosTexto}>Planos feitos</Text>
          </Pressable>
        </View>
        <View style={styles.passos} accessibilityRole="progressbar" accessibilityLabel="Passo 1 de 4">
          {[true, false, false, false].map((feito, i) => (
            <View key={i} style={[styles.passo, feito && styles.passoFeito]} />
          ))}
        </View>
        {escolha.limites && !talhao ? (
          <View style={styles.dica}>
            <View style={styles.dicaNumero}>
              <Text style={styles.dicaNumeroTexto}>1</Text>
            </View>
            <Text style={styles.dicaTexto}>{planoId ? 'Escolha o talhão deste plano' : 'Toque no talhão que vai receber o plano'}</Text>
          </View>
        ) : null}
      </View>

      {escolha.limites ? (
        <View style={[styles.zoom, { top: top + 190 }]}>
          <BotoesDeZoom controle={controle} />
          <BotaoDeRumo controle={controle} />
        </View>
      ) : null}

      <View style={[styles.painel, { paddingBottom: Math.max(bottom, 16) + 12 }]}>
        <View style={styles.alca} />
        <Text style={styles.passoTexto}>Passo 1 de 4 · Talhão</Text>
        {talhao ? (
          <>
            {repetido.plano ? <Text style={styles.detalheLongo}>Repetindo: {tarefaDoPlano(repetido.plano)}. Toque em outro talhão no mapa para mudar o lugar.</Text> : null}
            <View style={styles.escolhido}>
              <View style={styles.titulos}>
                <Text style={styles.titulo} numberOfLines={1}>
                  {talhao.nome}
                </Text>
                <Text style={styles.detalhe} numberOfLines={1}>
                  {hectares(talhao.areaHa)}
                  {talhao.cultura ? ` · ${talhao.cultura}` : ''} · {escolha.resumoDaLinha}
                </Text>
              </View>
            </View>
            <Pressable accessibilityRole="button" onPress={continuar} style={styles.botao}>
              <Text style={styles.botaoTexto}>{planoId ? 'Usar este talhão' : escolha.temLinha ? 'Planejar neste talhão' : 'Próximo: definir a linha AB'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={criarTalhao} style={styles.secundario}>
              <Text style={styles.secundarioTexto}>ou criar um talhão novo</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.titulo}>{escolha.quantidade > 0 ? 'Para qual talhão é o plano?' : 'A fazenda ainda não tem talhões'}</Text>
            <Text style={styles.detalheLongo}>
              {escolha.quantidade > 0
                ? 'Toque em um talhão no mapa. Se ele ainda não existe, crie agora: ele já entra no mapa e segue para o plano.'
                : 'Crie o primeiro talhão desenhando no mapa, ou importe os talhões do monitor da máquina.'}
            </Text>
            <Pressable accessibilityRole="button" onPress={criarTalhao} style={[styles.botao, styles.botaoClaro]}>
              <Icone nome="mais" cor={cores.texto} tamanho={16} espessura={2.4} />
              <Text style={[styles.botaoTexto, styles.botaoClaroTexto]}>Criar um talhão novo</Text>
            </Pressable>
            {escolha.quantidade === 0 ? (
              <Pressable accessibilityRole="button" onPress={() => router.navigate('/importar')} style={styles.secundario}>
                <Text style={styles.secundarioTexto}>Importar talhões do monitor</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.mapaFundo },
  espera: { flex: 1, backgroundColor: cores.fundo, justifyContent: 'center' },
  topo: { position: 'absolute', left: 16, right: 16, gap: 10 },
  linhaDoTopo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  voltar: { width: 44, height: 44, borderRadius: 22, backgroundColor: cores.cartao, alignItems: 'center', justifyContent: 'center' },
  faixa: { flex: 1, height: 44, borderRadius: 22, backgroundColor: cores.controleMapa, justifyContent: 'center', paddingHorizontal: 16 },
  feitos: { height: 44, borderRadius: 22, backgroundColor: cores.cartao, justifyContent: 'center', paddingHorizontal: 16 },
  feitosTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
  faixaTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.sobreEscuro },
  passos: { flexDirection: 'row', gap: 6, backgroundColor: cores.controleMapa, paddingVertical: 7, paddingHorizontal: 8, borderRadius: 8 },
  passo: { flex: 1, height: 4, borderRadius: 2, backgroundColor: cores.passoSobreMapa },
  passoFeito: { backgroundColor: cores.desenho },
  dica: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: cores.cartao, borderRadius: 22, paddingVertical: 10, paddingHorizontal: 14 },
  dicaNumero: { width: 28, height: 28, borderRadius: 14, backgroundColor: cores.desenho, alignItems: 'center', justifyContent: 'center' },
  dicaNumeroTexto: { fontFamily: fontes.semi, fontSize: 13, color: cores.desenhoTexto },
  dicaTexto: { flex: 1, fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.dicaTexto },
  zoom: { position: 'absolute', right: 16, gap: 14 },
  painel: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: cores.cartao, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 10, paddingHorizontal: 20, gap: 10 },
  alca: { width: 40, height: 5, borderRadius: 3, backgroundColor: cores.alca, alignSelf: 'center', marginBottom: 4 },
  passoTexto: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 15, color: cores.textoSuave },
  escolhido: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titulos: { flex: 1, gap: 2 },
  titulo: { fontFamily: fontes.titulo, fontSize: 18, lineHeight: 19, color: cores.texto },
  detalhe: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 17, color: cores.textoSuave },
  detalheLongo: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 19, color: cores.textoSuave },
  botao: { height: 50, borderRadius: 999, backgroundColor: cores.milho, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.sobreMilho },
  botaoClaro: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.bordaForte },
  botaoClaroTexto: { color: cores.texto },
  secundario: { height: 44, alignItems: 'center', justifyContent: 'center' },
  secundarioTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.primario },
});
