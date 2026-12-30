import { anelAberto, comprimentoEmMetros, distanciaM, encaixarNoVizinho } from '@talhio/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useConexaoDeere } from '@/features/conexao';
import { BotaoOndeEstou, BotoesDeZoom, CamadaContornos, CamadaDesenhoTalhao, CamadaOndeEstou, CamadaRegua, MapaBase, avisarSemLocalizacao, useOndeEstou, type MapaControle } from '@/mapa-motor';
import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { Icone } from '@/shared/components/Icone';
import { cantosDaImagemDemo } from '@/shared/lib/fazendaDemo';
import { hectares } from '@/shared/lib/format';
import { cores, fontes } from '@/shared/theme/tokens';

import { AjusteDoCanto, metros } from '../components/AjusteDoCanto';
import { avisoDeArquivar } from '../components/ArquivarTalhao';
import { PainelDesenho } from '../components/PainelDesenho';
import { LADO_DA_ALCA, useArrastarCanto } from '../hooks/useArrastarCanto';
import { useCriarTalhao } from '../hooks/useCriarTalhao';
import { useDesenhoTalhao, type Canto } from '../hooks/useDesenhoTalhao';
import { useMudarTalhao } from '../hooks/useMudarTalhao';
import { useTalhoes } from '../hooks/useTalhoes';
import { useArquivarTalhao } from '../hooks/useTalhoesArquivados';
import { limitesDosTalhoes } from '../limites';

const SEM_REGUA: Canto[] = [];

const DICAS = ['Toque no primeiro canto do talhão', 'Agora toque no próximo canto', 'Mais um canto para fechar a área', 'Toque num canto para mover. Toque no ponto branco de um lado para criar um canto ali.'];

/** Distância máxima, em pontos de tela, para um toque contar como toque num canto. */
const RAIO_TOQUE = 26;
/** O mesmo para o ponto do meio de um lado: menor, para não roubar o toque de quem quer pôr um canto novo perto da linha. */
const RAIO_TOQUE_DO_MEIO = 18;
/** Alcance do encaixe no talhão vizinho, em pontos de tela: o canto dele puxa de mais longe que a borda. */
const ENCAIXE_NO_CANTO = 18;
const ENCAIXE_NA_BORDA = 11;

/** A mesma área, aumentada para os lados: mostra a vizinhança do talhão. */
function arredores(limites: [number, number, number, number] | null, fator = 1.2): [number, number, number, number] | null {
  if (!limites) return null;
  const [oeste, sul, leste, norte] = limites;
  const dLng = (leste - oeste) * fator;
  const dLat = (norte - sul) * fator;
  return [oeste - dLng, sul - dLat, leste + dLng, norte + dLat];
}

/**
 * Desenhar um talhão novo ou, com `?id=`, redesenhar um que já existe: os desenhados no app e os importados de arquivo
 * (os que vêm da própria John Deere são alterados lá). Na edição o desenho começa pelo contorno atual e a tela oferece arquivar.
 */
export function NovoTalhaoScreen() {
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  const { id, repetirId } = useLocalSearchParams<{ id?: string; repetirId?: string }>();
  const { talhoes, carregando, erro: erroLista, atualizar } = useTalhoes();
  const desenho = useDesenhoTalhao();
  const { conexao } = useConexaoDeere();
  const comDeere = conexao?.modo === 'deere' && conexao.estado === 'pronto';
  const criacao = useCriarTalhao();
  const mudanca = useMudarTalhao();
  const arquivamento = useArquivarTalhao();
  const { salvando, salvo, erro: erroSalvar, limparErro } = id ? mudanca : criacao;
  const [nome, setNome] = useState('');
  const [tentouSalvar, setTentouSalvar] = useState(false);
  const controle = useRef<MapaControle>(null);
  const travado = !!salvo || salvando || arquivamento.arquivando;
  // O talhão que está sendo editado. Depois de arquivado ele some da lista: o que a tela precisa já foi carregado.
  const editado = id ? talhoes.find((t) => t.id === id) : undefined;
  const [carregado, setCarregado] = useState<{ id: string; naDeere: boolean; limites: [number, number, number, number] | null } | null>(null);
  useEffect(() => {
    // Dá para redesenhar o talhão feito no app e o importado de arquivo; o que veio da própria John Deere, não.
    if (!editado || !(editado.doApp || editado.deArquivo) || carregado) return;
    desenho.carregar((editado.contorno.coordinates[0] ?? []) as Canto[]);
    setNome(editado.nome);
    setCarregado({ id: editado.id, naDeere: editado.naDeere === true, limites: arredores(limitesDosTalhoes([editado]), 0.6) });
    // `desenho` muda a cada desenho; o carregamento acontece uma vez, quando o talhão chega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editado, carregado]);
  // Precisão: o encaixe no vizinho (ligado por padrão) e a régua (nula = desligada; com lista, o toque mede).
  const [encaixe, setEncaixe] = useState(true);
  /** Régua, canto onde estou e encaixe ficam atrás de UM botão: abertos de uma vez cobriam o mapa (retorno da granja). */
  const [ferramentas, setFerramentas] = useState(false);
  const [regua, setRegua] = useState<Canto[] | null>(null);
  // Onde a pessoa está: para pôr um canto andando pela divisa. O celular erra alguns metros; a tela diz quanto.
  const onde = useOndeEstou();
  const cantoOndeEstou = async () => {
    const lida = await onde.ler();
    if (typeof lida === 'string') return avisarSemLocalizacao(lida);
    controle.current?.irPara(lida.ponto, { zoomMinimo: 17 });
    const fora = Math.max(1, Math.round(lida.precisaoM));
    Alert.alert('Pôr um canto onde você está?', `O celular diz que a posição pode estar até ${fora} m fora do lugar real.${fora > 8 ? ' É bastante para a divisa de um talhão: em lugar aberto, espere alguns segundos e tente de novo para melhorar.' : ''}`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Pôr o canto', onPress: () => desenho.adicionar(lida.ponto) },
    ]);
  };
  // Os contornos em que um canto pode encaixar: os outros talhões (o que está em edição fica de fora).
  const vizinhos = useMemo(() => talhoes.filter((t) => t.id !== id).map((t) => anelAberto(t.contorno.coordinates[0] ?? [])), [talhoes, id]);
  const encaixado = (canto: Canto, metrosPorPonto: number, tambem: Canto[][] = []): Canto =>
    (encaixe ? encaixarNoVizinho(canto, tambem.length ? [...vizinhos, ...tambem] : vizinhos, ENCAIXE_NO_CANTO * metrosPorPonto, ENCAIXE_NA_BORDA * metrosPorPonto) : null) ?? canto;
  const arrasto = useArrastarCanto({
    controle,
    selecionado: travado || regua ? null : desenho.selecionado,
    cantos: desenho.cantos,
    aoMover: desenho.mover,
    aoTocar: desenho.selecionar,
    ajustar: encaixado,
  });
  /** O lugar tocado, já encaixado no vizinho se houver um perto. Mede na hora quantos metros vale um ponto de tela. */
  const lugarDoToque = async (lngLat: Canto, ponto: [number, number], tambem: Canto[][] = []): Promise<Canto> => {
    if (!encaixe) return lngLat;
    const aoLado = await controle.current?.desprojetar([ponto[0] + 100, ponto[1]]).catch(() => null);
    if (!aoLado) return lngLat;
    return encaixado(lngLat, distanciaM({ lng: lngLat[0], lat: lngLat[1] }, { lng: aoLado[0], lat: aoLado[1] }) / 100, tambem);
  };
  // Talhões que já existem, como referência (montado uma vez por lista).
  const referencia = useMemo<GeoJSON.FeatureCollection<GeoJSON.Polygon>>(
    // O talhão em edição fica de fora: o contorno antigo dele por baixo do desenho só confunde.
    () => ({ type: 'FeatureCollection', features: talhoes.filter((t) => t.id !== id).map((t) => ({ type: 'Feature', properties: {}, geometry: t.contorno })) }),
    [talhoes, id],
  );

  // Um toque no mapa pode selecionar um canto, mover o canto selecionado ou criar um canto novo.
  const aoTocarMapa = async (lngLat: Canto, ponto: [number, number]) => {
    if (travado) return;
    // Medindo, o toque só põe um ponto da régua (que encaixa também nos cantos do próprio desenho).
    if (regua) {
      const marcado = await lugarDoToque(lngLat, ponto, desenho.cantos.length >= 2 ? [desenho.cantos] : []);
      return setRegua((antes) => (antes ? [...antes, marcado] : antes));
    }
    const naTela = await Promise.all(desenho.cantos.map((canto) => controle.current?.projetar(canto)));
    let maisPerto = -1;
    let menor = RAIO_TOQUE;
    naTela.forEach((p, indice) => {
      if (!p) return;
      const distancia = Math.hypot(p[0] - ponto[0], p[1] - ponto[1]);
      if (distancia < menor) {
        menor = distancia;
        maisPerto = indice;
      }
    });
    if (maisPerto >= 0) return desenho.selecionar(maisPerto);
    if (desenho.selecionado !== null) return desenho.moverSelecionado(await lugarDoToque(lngLat, ponto));
    // Nenhum canto por perto e nada selecionado: tocou no meio de um lado? Então nasce um canto ali.
    const meiosNaTela = await Promise.all(desenho.meios.map((meio) => controle.current?.projetar(meio)));
    let lado = -1;
    let menorDoMeio = RAIO_TOQUE_DO_MEIO;
    meiosNaTela.forEach((p, indice) => {
      if (!p) return;
      const distancia = Math.hypot(p[0] - ponto[0], p[1] - ponto[1]);
      if (distancia < menorDoMeio) {
        menorDoMeio = distancia;
        lado = indice;
      }
    });
    if (lado >= 0) desenho.inserirNoMeio(lado);
    else desenho.adicionar(await lugarDoToque(lngLat, ponto));
  };

  if (carregando) return <View style={styles.espera}><Carregando /></View>;
  if (erroLista) return <View style={styles.espera}><ErroComTentarDeNovo mensagem={erroLista.message} aoTentar={atualizar} /></View>;

  if (id && !carregado) {
    // Ainda não carregou: ou o talhão não existe mais, ou não é dos desenhados no app.
    return (
      <View style={styles.espera}>
        <ErroComTentarDeNovo mensagem={editado ? 'Este talhão veio da conta John Deere da fazenda. O contorno dele é alterado lá, no Operations Center, não pelo aplicativo.' : 'Não encontrei esse talhão. Ele pode ter sido apagado.'} aoTentar={() => router.back()} />
      </View>
    );
  }

  // Sem talhões ainda, enquadra a área da fazenda de demonstração.
  const [oeste, norte] = cantosDaImagemDemo()[0];
  const [leste, sul] = cantosDaImagemDemo()[2];
  // Abre perto de um talhão que já existe (com folga em volta), e não com a fazenda inteira:
  // talhões distantes entre si deixariam tudo pequeno demais para desenhar.
  const limites = carregado?.limites ?? arredores(limitesDosTalhoes(talhoes.slice(0, 1))) ?? [oeste, sul, leste, norte];

  // O canto selecionado e os dois lados que encostam nele (o que chega e o que sai), para o ajuste fino.
  const cantoMarcado = desenho.selecionado;
  const quantos = desenho.cantos.length;
  const ladosDoCanto: [number | null, number | null] =
    cantoMarcado === null ? [null, null] : [quantos >= 3 || cantoMarcado > 0 ? (desenho.ladosM[(cantoMarcado - 1 + desenho.ladosM.length) % Math.max(desenho.ladosM.length, 1)] ?? null) : null, desenho.ladosM[cantoMarcado] ?? null];

  const nomeVazio = nome.trim() === '';
  // Contorno que se atravessa aparece na hora, sem esperar o "salvar": a área que a tela mostra já está errada.
  const erro = desenho.cruzado
    ? 'O contorno está cruzando a si mesmo. Arraste os cantos ou desfaça os últimos até a borda dar a volta sem se atravessar.'
    : tentouSalvar && nomeVazio
      ? 'Dê um nome ao talhão'
      : (erroSalvar?.message ?? null);

  const salvar = () => {
    setTentouSalvar(true);
    const contorno = desenho.contorno;
    if (nomeVazio || !contorno || desenho.cruzado) return;
    const aoSalvar = {
      onSuccess: (talhao: { envioDeere?: 'enviado' | 'recusado' | 'nao-pedido' }) => {
        if (talhao.envioDeere !== 'recusado') return;
        Alert.alert(
          'Salvo só no Talhio',
          carregado
            ? 'As alterações foram salvas, mas a John Deere não aceitou recebê-las. No Operations Center o talhão continua como estava.'
            : 'O talhão foi salvo, mas a John Deere não aceitou criar lá. Ele vale para o mapa, a escala e os relatórios; a linha e o plano dele não chegam ao monitor do trator.',
        );
      },
    };
    const gravar = (enviarParaDeere: boolean) =>
      carregado ? mudanca.editar({ id: carregado.id, nome: nome.trim(), contorno, enviarParaDeere }, aoSalvar) : criacao.criar({ nome: nome.trim(), contorno, enviarParaDeere }, aoSalvar);
    // Com a John Deere conectada, o talhão vai para lá junto. Não há a opção "só no Talhio" (confundia: decisão do
    // Alisson, 23/11), mas quem CRIA é avisado antes e pode desistir: é escrita na conta da fazenda. Editar segue direto.
    if (!comDeere || carregado) return gravar(comDeere);
    Alert.alert('Criar este talhão?', `"${nome.trim()}" também será criado na conta John Deere da fazenda, para a linha AB e o plano chegarem ao monitor do trator.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Criar talhão', onPress: () => gravar(true) },
    ]);
  };

  // Na edição só se ARQUIVA (tem volta). Apagar de vez é pela tela de arquivados, em Config.
  const arquivar = () => {
    if (!carregado || !editado) return;
    Alert.alert('Arquivar este talhão?', avisoDeArquivar({ ...editado, nome: nome.trim() || editado.nome }), [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Arquivar',
        onPress: () =>
          arquivamento.arquivar(carregado.id, {
            onSuccess: (resultado) => {
              router.back();
              if (resultado.naDeere === 'recusado') Alert.alert('Arquivado só no Talhio', 'A John Deere não aceitou arquivar o talhão dela. No Operations Center ele continua como estava.');
            },
            onError: (falha) => Alert.alert('Não consegui arquivar', falha.message),
          }),
      },
    ]);
  };

  return (
    <KeyboardAvoidingView style={styles.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.mapaArea}>
        <MapaBase ref={controle} limites={limites} margem={{ top: top + 120, right: 40, bottom: 40, left: 40 }} aoTocar={(posicao, ponto) => void aoTocarMapa(posicao, ponto)} aoParar={arrasto.aoPararOMapa}>
          <CamadaContornos geo={referencia} estilo="referencia" />
          <CamadaDesenhoTalhao geo={desenho.geo} salvo={!!salvo} />
          <CamadaRegua pontos={regua ?? SEM_REGUA} />
          {onde.mostrar ? <CamadaOndeEstou /> : null}
        </MapaBase>
        <BarraDeStatus sobre="mapa" />
        {/* Área de toque sobre o canto selecionado: o dedo que começa aqui arrasta o canto, e o mapa fica parado. */}
        {arrasto.alca ? <View {...arrasto.manipuladores} accessibilityLabel="Arrastar o canto selecionado" style={[styles.alca, arrasto.alca]} /> : null}
        <View style={styles.zoom}>
          <BotaoOndeEstou controle={controle} onde={onde} />
          <BotoesDeZoom controle={controle} />
        </View>
        {travado ? null : (
          <View style={styles.ferramentas}>
            {!regua && cantoMarcado !== null && desenho.cantos[cantoMarcado] ? (
              <AjusteDoCanto
                numero={cantoMarcado + 1}
                canto={desenho.cantos[cantoMarcado]!}
                lados={ladosDoCanto}
                aoEmpurrar={(lesteM, norteM) => {
                  desenho.empurrarSelecionado(lesteM, norteM);
                  arrasto.medirDeNovo();
                }}
                aoMudarCoordenada={(para) => {
                  desenho.mover(cantoMarcado, para);
                  // Leva a câmera junto: a coordenada digitada pode estar fora da tela.
                  controle.current?.irPara(para, { duracaoMs: 400 });
                  arrasto.medirDeNovo();
                }}
                aoArredondar={desenho.cantos.length >= 3 ? desenho.arredondarSelecionado : undefined}
              />
            ) : null}
            {regua ? (
              <View style={styles.medida}>
                <Text style={styles.medidaTexto}>{regua.length >= 2 ? metros(comprimentoEmMetros(regua)) : 'Toque em dois pontos para medir'}</Text>
                {regua.length > 0 ? (
                  <Pressable accessibilityRole="button" onPress={() => setRegua([])} style={styles.medidaBotao}>
                    <Text style={styles.pilulaTexto}>Medir de novo</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            <View style={styles.fileira}>
              {regua ? null : (
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: ferramentas }} onPress={() => setFerramentas((antes) => !antes)} style={[styles.pilula, ferramentas ? styles.pilulaLigada : null]}>
                  <Text style={[styles.pilulaTexto, ferramentas ? styles.pilulaTextoLigado : null]}>{ferramentas ? 'Fechar' : 'Ferramentas'}</Text>
                </Pressable>
              )}
              {regua || ferramentas ? <>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: regua !== null }} onPress={() => setRegua((antes) => (antes ? null : []))} style={[styles.pilula, regua ? styles.pilulaLigada : null]}>
                <Text style={[styles.pilulaTexto, regua ? styles.pilulaTextoLigado : null]}>{regua ? 'Fechar a régua' : 'Régua'}</Text>
              </Pressable>
              {regua ? null : (
                <Pressable accessibilityRole="button" disabled={onde.buscando} onPress={() => void cantoOndeEstou()} style={styles.pilula}>
                  <Text style={styles.pilulaTexto}>{onde.buscando ? 'Procurando…' : 'Canto onde estou'}</Text>
                </Pressable>
              )}
              {regua ? null : (
              <Pressable accessibilityRole="switch" accessibilityState={{ checked: encaixe }} accessibilityLabel="Encaixar nos talhões vizinhos" onPress={() => setEncaixe((antes) => !antes)} style={[styles.pilula, encaixe ? styles.pilulaLigada : null]}>
                <Text style={[styles.pilulaTexto, encaixe ? styles.pilulaTextoLigado : null]}>{encaixe ? 'Encaixe ligado' : 'Encaixe desligado'}</Text>
              </Pressable>
              )}
              </> : null}
            </View>
          </View>
        )}

        <View style={[styles.topo, { top: top + 5 }]}>
          <View style={styles.linha}>
            <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.redondo}>
              <Icone nome="voltar" cor={cores.texto} tamanho={20} espessura={2} />
            </Pressable>
            <View style={styles.tituloPill}>
              <Text style={styles.titulo}>{carregado ? 'Editar talhão' : 'Novo talhão'}</Text>
            </View>
          </View>
          {salvo ? null : (
            <View style={styles.dica}>
              <View style={styles.contador}>
                <Text style={styles.contadorTexto}>{desenho.cantos.length}</Text>
              </View>
              <Text style={styles.dicaTexto}>
                {regua
                  ? 'Régua: toque nos pontos para medir a distância. Nada é desenhado enquanto ela está aberta.'
                  : desenho.selecionado !== null
                  ? `Canto ${desenho.selecionado + 1} selecionado: arraste para ajustar ou toque onde ele deve ficar`
                  : DICAS[Math.min(desenho.cantos.length, 3)]}
              </Text>
            </View>
          )}
        </View>
      </View>

      <PainelDesenho
        quantidadeCantos={desenho.cantos.length}
        areaHa={salvo ? salvo.areaHa : desenho.areaHa}
        perimetro={salvo || desenho.perimetroM === null ? null : metros(desenho.perimetroM)}
        nome={nome}
        aoMudarNome={(texto) => {
          setNome(texto);
          if (erroSalvar) limparErro();
        }}
        erro={erro}
        salvando={salvando}
        confirmacao={
          !salvo
            ? null
            : carregado
              ? `Alterações salvas: ${salvo.nome} · ${hectares(salvo.areaHa)}.${salvo.envioDeere === 'enviado' ? ' A John Deere recebeu o talhão como ficou.' : ''}`
              : `Talhão salvo: ${salvo.nome} · ${hectares(salvo.areaHa)}. Já aparece no mapa e pode receber planos.`
        }
        edicao={carregado ? { aoArquivar: arquivar, arquivando: arquivamento.arquivando } : undefined}
        cantoSelecionado={desenho.selecionado !== null}
        aoRemover={desenho.remover}
        aoLimpar={() => {
          desenho.limpar();
          setTentouSalvar(false);
          limparErro();
        }}
        aoSalvar={salvar}
        aoConcluir={() => router.back()}
        aoDefinirLinha={() => {
          if (salvo) router.replace({ pathname: '/linha-ab', params: { talhaoId: salvo.id, repetirId } });
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.mapaFundo },
  espera: { flex: 1, backgroundColor: cores.fundo },
  mapaArea: { flex: 1 },
  zoom: { position: 'absolute', right: 16, bottom: 16, gap: 10, alignItems: 'flex-end' },
  alca: { position: 'absolute', width: LADO_DA_ALCA, height: LADO_DA_ALCA, borderRadius: LADO_DA_ALCA / 2 },
  // À esquerda dos botões de zoom (que ficam no canto direito): deixa 76 pt livres para eles.
  ferramentas: { position: 'absolute', left: 16, right: 76, bottom: 16, gap: 8, alignItems: 'flex-start' },
  fileira: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pilula: { height: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: cores.cartao },
  pilulaLigada: { backgroundColor: cores.controleMapa },
  pilulaTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
  pilulaTextoLigado: { color: cores.sobreEscuro },
  medida: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, borderRadius: 22, paddingLeft: 16, paddingRight: 6, backgroundColor: cores.cartao },
  medidaTexto: { fontFamily: fontes.semi, fontSize: 16, color: cores.texto },
  medidaBotao: { height: 36, borderRadius: 18, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 1, borderColor: cores.campoBorda },
  topo: { position: 'absolute', left: 16, right: 16, gap: 10 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  redondo: { width: 44, height: 44, borderRadius: 22, backgroundColor: cores.cartao, alignItems: 'center', justifyContent: 'center' },
  tituloPill: { height: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: cores.controleMapa },
  titulo: { fontFamily: fontes.semi, fontSize: 14, color: cores.sobreEscuro },
  dica: {
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: 22,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  contador: { width: 28, height: 28, borderRadius: 14, backgroundColor: cores.desenho, alignItems: 'center', justifyContent: 'center' },
  contadorTexto: { fontFamily: fontes.semi, fontSize: 13, color: cores.desenhoTexto },
  dicaTexto: { flex: 1, fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.dicaTexto },
});
