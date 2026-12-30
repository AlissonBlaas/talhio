import { FOTOS_MAXIMAS_POR_REGISTRO, type CategoriaDoRegistro } from '@talhio/shared';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CamadaPonto, MapaBase, useOndeEstou, type Posicao } from '@/mapa-motor';
import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando } from '@/shared/components/estado-tela';
import { Opcoes } from '@/shared/components/Opcoes';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { filaDeRegistros } from '../fila';
import { AVISO_DA_FOTO, useEscolherFoto, useFotosDisponiveis, type FotoEscolhida } from '../hooks/useFoto';
import { CATEGORIAS } from '../textos';

type Leitura = { estado: 'lendo' } | { estado: 'ok'; posicao: Posicao } | { estado: 'sem-permissao' | 'sem-posicao' };

/**
 * Registrar o que a pessoa está vendo na lavoura: o app lê onde ela está, ela escolhe o que é e escreve a observação.
 * O talhão é descoberto pelo servidor, pelo ponto. O registro fica para todos da fazenda, no mapa e na lista.
 */
export function NovoRegistroScreen() {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const onde = useOndeEstou();
  const [leitura, setLeitura] = useState<Leitura>({ estado: 'lendo' });
  const [categoria, setCategoria] = useState<CategoriaDoRegistro>('daninha');
  const [texto, setTexto] = useState('');
  const [fotos, setFotos] = useState<FotoEscolhida[]>([]);
  const comFoto = useFotosDisponiveis();
  const { escolher, abrindo } = useEscolherFoto();
  const [erro, setErro] = useState(false);

  const pegarFoto = async (origem: 'camera' | 'galeria') => {
    const escolhida = await escolher(origem);
    if (escolhida === 'cancelou') return;
    if (typeof escolhida === 'string') return Alert.alert(AVISO_DA_FOTO[escolhida].titulo, AVISO_DA_FOTO[escolhida].texto);
    setFotos((atuais) => [...atuais, escolhida].slice(0, FOTOS_MAXIMAS_POR_REGISTRO));
  };
  const cheio = fotos.length >= FOTOS_MAXIMAS_POR_REGISTRO;

  const lerPosicao = async () => {
    setLeitura({ estado: 'lendo' });
    const lida = await onde.ler();
    setLeitura(typeof lida === 'string' ? { estado: lida } : { estado: 'ok', posicao: lida });
  };
  // A pessoa chegou aqui tocando em "Registrar": é ela que está pedindo a localização.
  useEffect(() => {
    void lerPosicao();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pronto = leitura.estado === 'ok' && texto.trim().length >= 3;
  const salvar = () => {
    if (leitura.estado !== 'ok' || !pronto) return;
    const { ponto, precisaoM } = leitura.posicao;
    // Vai para o celular primeiro e é enviado por trás: sem sinal, nada se perde e a pessoa segue andando.
    try {
      filaDeRegistros.guardar({ categoria, texto: texto.trim(), lng: ponto[0], lat: ponto[1], precisaoM }, fotos.map((f) => f.uri));
      router.back();
    } catch {
      setErro(true);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ paddingBottom: Math.max(bottom, 16) + 16 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <CabecalhoTela voltar titulo="Registrar no campo" subtitulo="O que você está vendo, no lugar onde você está" />
        <View style={styles.corpo}>
          {leitura.estado === 'lendo' ? (
            <View style={styles.cartao}>
              <Carregando />
              <Text style={styles.apoio}>Procurando onde você está…</Text>
            </View>
          ) : leitura.estado === 'ok' ? (
            <View style={styles.lugar}>
              <View style={styles.mapa}>
                <MapaBase centro={leitura.posicao.ponto} zoom={16} interativo={false} mostrarAtribuicao={false}>
                  <CamadaPonto lng={leitura.posicao.ponto[0]} lat={leitura.posicao.ponto[1]} cor={cores.perigo} />
                </MapaBase>
              </View>
              <View style={styles.lugarLinha}>
                <Text style={[styles.apoio, styles.cresce]}>O registro fica neste ponto. O celular diz que pode estar até {Math.max(1, Math.round(leitura.posicao.precisaoM))} m fora.</Text>
                <Pressable accessibilityRole="button" onPress={() => void lerPosicao()} style={styles.secundario}>
                  <Text style={styles.secundarioTexto}>Ler de novo</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.cartao}>
              <Text style={styles.titulo}>{leitura.estado === 'sem-permissao' ? 'Localização desligada' : 'Não achei sua localização'}</Text>
              <Text style={styles.apoio}>
                {leitura.estado === 'sem-permissao'
                  ? 'O registro precisa do lugar. Libere a localização do Talhio nos ajustes do celular e toque em tentar de novo.'
                  : 'O celular não informou a posição agora. Em lugar aberto costuma levar alguns segundos.'}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => void lerPosicao()} style={styles.secundario}>
                <Text style={styles.secundarioTexto}>Tentar de novo</Text>
              </Pressable>
            </View>
          )}

          <View style={styles.bloco}>
            <Text style={styles.rotulo}>O que é</Text>
            <Opcoes opcoes={CATEGORIAS} valor={categoria} aoEscolher={setCategoria} />
          </View>
          <View style={styles.bloco}>
            <Text style={styles.rotulo}>Observação</Text>
            <TextInput
              value={texto}
              onChangeText={setTexto}
              multiline
              maxLength={1000}
              placeholder="Ex.: buva em reboleiras perto da cerca, uns 20 metros para dentro"
              placeholderTextColor={cores.desabilitadoTexto}
              textAlignVertical="top"
              style={styles.entrada}
            />
          </View>
          {comFoto ? (
            <View style={styles.bloco}>
              <Text style={styles.rotulo}>{fotos.length > 1 ? `Fotos (${fotos.length} de ${FOTOS_MAXIMAS_POR_REGISTRO})` : 'Fotos'}</Text>
              {fotos.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fileira}>
                  {fotos.map((f, i) => (
                    <View key={f.uri} style={styles.miniaturaFoto}>
                      <Image source={{ uri: f.uri }} style={styles.miniaturaImagem} contentFit="cover" accessibilityLabel={`Foto ${i + 1} que vai com o registro`} />
                      <Pressable accessibilityRole="button" accessibilityLabel={`Remover a foto ${i + 1}`} hitSlop={6} onPress={() => setFotos((atuais) => atuais.filter((_, j) => j !== i))} style={styles.tirarFoto}>
                        <Text style={styles.tirarFotoTexto}>×</Text>
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              ) : null}
              {cheio ? (
                <Text style={styles.apoio}>Já são {FOTOS_MAXIMAS_POR_REGISTRO} fotos, o máximo por registro. Remova uma para juntar outra.</Text>
              ) : (
                <View style={styles.fileira}>
                  <Pressable accessibilityRole="button" disabled={abrindo} onPress={() => void pegarFoto('camera')} style={styles.secundario}>
                    <Text style={styles.secundarioTexto}>{fotos.length > 0 ? 'Tirar mais uma' : 'Tirar foto'}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" disabled={abrindo} onPress={() => void pegarFoto('galeria')} style={styles.secundario}>
                    <Text style={styles.secundarioTexto}>Escolher da galeria</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ) : null}
          {erro ? <Text style={styles.erro}>Não consegui guardar no celular. Veja se há espaço livre e toque em salvar de novo: o que você escreveu continua aqui.</Text> : null}
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !pronto }} disabled={!pronto} onPress={salvar} style={[styles.principal, !pronto && styles.desligado]}>
            <Text style={styles.principalTexto}>Salvar registro</Text>
          </Pressable>
          <Text style={styles.apoio}>Todos da fazenda veem o registro no mapa, com o seu nome e a hora. Sem sinal, ele fica guardado neste celular e vai sozinho depois.</Text>
        </View>
      </ScrollView>
      <BarraDeStatus sobre="verde" />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 18 },
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 24, padding: 18, gap: 10, alignItems: 'flex-start' },
  lugar: { gap: 10 },
  mapa: { height: 170, borderRadius: 24, overflow: 'hidden', backgroundColor: cores.mapaFundo },
  lugarLinha: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cresce: { flex: 1 },
  bloco: { gap: 8 },
  fileira: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  miniaturaFoto: { width: 120, height: 120 },
  miniaturaImagem: { width: 120, height: 120, borderRadius: 16, backgroundColor: cores.campoFundo },
  tirarFoto: { position: 'absolute', top: 4, right: 4, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  tirarFotoTexto: { fontFamily: fontes.semi, fontSize: 20, lineHeight: 22, color: '#ffffff' },
  titulo: { fontFamily: fontes.titulo, fontSize: 19, lineHeight: 23, color: cores.texto },
  rotulo: { fontFamily: fontes.rotulo, fontSize: 16, lineHeight: 20, color: cores.texto },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  entrada: { minHeight: 120, borderRadius: 18, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.campoFundo, padding: 14, fontFamily: fontes.regular, fontSize: 15, lineHeight: 21, color: cores.texto },
  erro: { fontFamily: fontes.medio, fontSize: 14, lineHeight: 19, color: cores.perigoTexto },
  principal: { height: 52, borderRadius: 26, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  principalTexto: { fontFamily: fontes.semi, fontSize: 16, color: cores.sobreMilho },
  desligado: { opacity: 0.45 },
  secundario: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, alignItems: 'center', justifyContent: 'center' },
  secundarioTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
});
