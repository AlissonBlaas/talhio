import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { maquinasKeys } from '@/features/maquinas';
import { PainelDoRegistro, RegistrosNaFila, useRegistros } from '@/features/registros';
import { limitesDosTalhoes, talhoesKeys } from '@/features/talhoes';
import { BotaoDeRumo, BotaoOndeEstou, BotoesDeZoom, CamadaOndeEstou, CamadaRegistros, useOndeEstou, CamadaAreaFeita, CamadaMaquinas, CamadaPassadas, CamadaRastros, CamadaTalhoes, MapaBase, idDoPoligonoNoPonto, type LngLat, type MapaControle } from '@/mapa-motor';
import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { AvisoDadosGuardados } from '@/shared/components/AvisoDadosGuardados';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { Icone } from '@/shared/components/Icone';
import { useSouAdmin } from '@/shared/lib/sessao';
import { cores, fontes } from '@/shared/theme/tokens';

import { EscolherMaquina } from '../components/EscolherMaquina';
import { MaquinasForaDaTela } from '../components/MaquinasForaDaTela';
import { PainelSelecao } from '../components/PainelSelecao';
import { useFiltrosDoMapa } from '../filtros';
import { useMapaDaFazenda } from '../hooks/useMapaDaFazenda';
import { useMaquinasForaDaTela } from '../hooks/useMaquinasForaDaTela';
import { useRotulosQueCabem } from '../hooks/useRotulosQueCabem';

/** Caminho de hoje desligado no filtro: sempre o mesmo objeto vazio, para a camada não ser refeita. */
const SEM_RASTROS = { type: 'FeatureCollection' as const, features: [] };
const SEM_PARADAS = { type: 'FeatureCollection' as const, features: [] };

/** O que o mapa mostra: sem sinal, a faixa diz de quando são os dados. */
const CONSULTAS = [maquinasKeys.lista(), talhoesKeys.lista()];

/** Zoom ao tocar numa máquina: perto o bastante para ver as passadas ao redor dela. */
const ZOOM_NA_MAQUINA = 16;


export function MapaScreen() {
  const mapa = useMapaDaFazenda();
  const admin = useSouAdmin();
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  const controle = useRef<MapaControle>(null);
  // Onde a pessoa está (só no aparelho): o ponto azul aparece depois que ela toca no botão e permite.
  const onde = useOndeEstou();
  // Registros de campo: um ponto por registro; tocar mostra o que foi anotado ali. `?registro=` (vindo da lista) já abre nele.
  const campo = useRegistros();
  const { registro: registroPedido } = useLocalSearchParams<{ registro?: string }>();
  const [registroId, setRegistroId] = useState<string | null>(null);
  const registroAberto = campo.registros.find((r) => r.id === registroId) ?? null;
  const jaFoiAoRegistro = useRef(false);
  useEffect(() => {
    const pedido = registroPedido ? campo.registros.find((r) => r.id === registroPedido) : null;
    if (!pedido || jaFoiAoRegistro.current) return;
    jaFoiAoRegistro.current = true;
    setRegistroId(pedido.id);
    // Espera o mapa montar antes de mandar a câmera.
    const espera = setTimeout(() => controle.current?.irPara([pedido.posicao.lng, pedido.posicao.lat], { zoomMinimo: 16 }), 400);
    return () => clearTimeout(espera);
  }, [registroPedido, campo.registros]);
  // O que aparece no mapa é escolhido na tela de filtros (máquinas por estado, caminho de hoje, passadas por operação).
  const { filtros, escondidos } = useFiltrosDoMapa();
  // Máquinas dos estados desligados saem dos PONTOS (não só do desenho: senão contariam nos grupos). A selecionada
  // fica. Com tudo ligado é o MESMO objeto que veio dos dados, e a camada não é refeita.
  const maquinasNoMapa = useMemo(() => {
    const { trabalhando: t, parada: p, 'sem-sinal': s } = filtros.maquinas;
    if (t && p && s) return mapa.maquinasGeo;
    return { ...mapa.maquinasGeo, features: mapa.maquinasGeo.features.filter((f) => filtros.maquinas[f.properties.status as keyof typeof filtros.maquinas] !== false || f.properties.id === mapa.maquinaSelecionadaId) };
  }, [mapa.maquinasGeo, filtros.maquinas, mapa.maquinaSelecionadaId]);
  // Tocaram num grupo (máquinas no mesmo lugar): fica aberto até a pessoa escolher uma ou fechar.
  const [grupo, setGrupo] = useState<string[]>([]);
  // Trator com sinal que ficou fora da tela ganha um aviso na borda, do lado onde ele está.
  const { width: largura, height: altura } = useWindowDimensions();
  const foraDaTela = useMaquinasForaDaTela(
    controle,
    // Máquina de estado escondido pelo filtro não ganha aviso na borda.
    mapa.maquinas.filter((m) => filtros.maquinas[m.status] !== false),
    // O que sobra do mapa entre as contagens do topo e o painel de baixo (mais alto quando há algo selecionado).
    { esquerda: 0, topo: top + 160, direita: largura, baixo: altura - (mapa.selecao?.tipo === 'maquina' ? 300 : mapa.selecao ? 340 : 140) },
    // Botões de zoom e "Novo plano", no canto direito.
    { esquerda: largura - 135, topo: top + 105, direita: largura, baixo: top + 340 },
  );
  // Com muitos talhões, só os nomes que cabem na tela sem se cobrir; a conta é refeita quando a câmera para.
  const nomes = useRotulosQueCabem(controle, mapa.rotulos, mapa.talhaoSelecionadoId, mapa.rotulosDeGrupo);
  const aoParar = () => {
    foraDaTela.recalcular();
    nomes.recalcular();
  };

  const trabalhando = mapa.maquinas.filter((m) => m.status === 'trabalhando');
  /** Enquadra as máquinas que estão trabalhando, para achar de uma vez quem está no campo. */
  const mostrarTrabalhando = () => {
    const pontos = trabalhando.flatMap((m) => (m.posicao ? [m.posicao] : []));
    if (pontos.length === 0) return;
    mapa.limparSelecao();
    if (pontos.length === 1) return controle.current?.irPara([pontos[0]!.lng, pontos[0]!.lat], { zoomMinimo: ZOOM_NA_MAQUINA - 1, margem: { top: top + 120, right: 0, bottom: 230, left: 0 } });
    const lngs = pontos.map((p) => p.lng);
    const lats = pontos.map((p) => p.lat);
    controle.current?.enquadrar([Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)], { margem: { top: top + 140, right: 60, bottom: 260, left: 60 } });
  };

  /** Seleciona a máquina e aproxima o mapa até ela (sem afastar, se já estiver mais perto). */
  const irParaMaquina = (id: string) => {
    setRegistroId(null);
    mapa.selecionarMaquina(id);
    const posicao = mapa.maquinas.find((m) => m.id === id)?.posicao;
    // O painel de detalhes cobre a parte de baixo: a máquina fica centrada na área visível.
    if (posicao) controle.current?.irPara([posicao.lng, posicao.lat], { zoomMinimo: ZOOM_NA_MAQUINA, margem: { top: top + 60, right: 0, bottom: 260, left: 0 } });
  };

  /** Seleciona o talhão e enquadra o contorno dele, com folga para o painel de baixo. Tocar no nome de um grupo enquadra o grupo. */
  const irParaTalhao = (id: string) => {
    if (id.startsWith('grupo:')) {
      const limitesDoGrupo = mapa.limitesDoGrupo(id);
      if (limitesDoGrupo) controle.current?.enquadrar(limitesDoGrupo, { margem: { top: top + 90, right: 40, bottom: 230, left: 40 } });
      return;
    }
    setRegistroId(null);
    mapa.selecionarTalhao(id);
    const talhao = mapa.talhoes.find((t) => t.id === id);
    const limites = talhao ? limitesDosTalhoes([talhao]) : null;
    if (limites) controle.current?.enquadrar(limites, { margem: { top: top + 80, right: 40, bottom: 330, left: 40 } });
  };

  /** Toque que não caiu numa camada: dentro de um talhão seleciona ele (o meio do talhão sem cor não responde como camada); fora de todos, limpa. */
  const aoTocarNoFundo = (posicao: LngLat) => {
    const id = idDoPoligonoNoPonto(mapa.talhoesGeo, posicao);
    if (id) irParaTalhao(id);
    else {
      mapa.limparSelecao();
      setRegistroId(null);
    }
  };

  if (mapa.carregando) return <View style={styles.espera}><Carregando /></View>;
  // Ainda sem nada para enquadrar, mas o resto está vindo: segue esperando em vez de dizer que está vazio.
  if (!mapa.erro && !mapa.limites && mapa.carregandoResto) return <View style={styles.espera}><Carregando /></View>;
  if (mapa.erro || !mapa.limites) {
    return (
      <View style={styles.espera}>
        <ErroComTentarDeNovo mensagem={mapa.erro?.message ?? 'Nenhum talhão para mostrar.'} aoTentar={mapa.atualizar} />
      </View>
    );
  }

  return (
    <View style={styles.tela}>
      <MapaBase ref={controle} limites={mapa.limites} margem={{ top: top + 90, right: 40, bottom: 230, left: 40 }} permitirGirar aoTocar={aoTocarNoFundo} aoParar={aoParar}>
        <CamadaTalhoes geo={mapa.talhoesGeo} selecionadoId={mapa.talhaoSelecionadoId} rotulos={nomes.rotulos} aoTocar={irParaTalhao} />
        <CamadaAreaFeita geo={mapa.areaFeitaGeo} />
        <CamadaPassadas geo={mapa.linhaGeo} />
        <CamadaRastros geo={filtros.caminhoDeHoje ? mapa.rastrosGeo : SEM_RASTROS} paradas={filtros.caminhoDeHoje ? mapa.paradasGeo : SEM_PARADAS} selecionadaId={mapa.maquinaSelecionadaId} />
        <CamadaRegistros
          geo={campo.pontos}
          selecionadoId={registroId}
          aoTocar={(id) => {
            // Um de cada vez: o registro aberto fecha o painel do talhão ou da máquina.
            mapa.limparSelecao();
            setRegistroId(id);
          }}
        />
        {onde.mostrar ? <CamadaOndeEstou /> : null}
        <CamadaMaquinas geo={maquinasNoMapa} selecionadaId={mapa.maquinaSelecionadaId} aoTocar={irParaMaquina} aoTocarGrupo={setGrupo} />
      </MapaBase>
      <BarraDeStatus sobre="mapa" />

      <View style={[styles.topo, { top: top + 5 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.redondo}>
          <Icone nome="voltar" cor={cores.texto} tamanho={20} espessura={2} />
        </Pressable>
        {/* O número que mais se olha: quantas estão trabalhando agora. Tocar enquadra essas máquinas. */}
        {trabalhando.length > 0 && filtros.maquinas.trabalhando ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${trabalhando.length} trabalhando. Mostrar no mapa`} onPress={mostrarTrabalhando} style={styles.trabalhando}>
            <View style={styles.bolinha} />
            <Text style={styles.trabalhandoTexto}>{trabalhando.length} trabalhando</Text>
          </Pressable>
        ) : null}
        <View style={styles.espaco} />
        {/* Um botão só no lugar das contagens por estado: abre a tela onde se escolhe o que o mapa mostra. */}
        <Pressable accessibilityRole="button" accessibilityLabel={escondidos > 0 ? `Filtros do mapa: ${escondidos} ${escondidos === 1 ? 'item escondido' : 'itens escondidos'}` : 'Filtros do mapa'} onPress={() => router.navigate('/filtros-do-mapa')} style={[styles.filtros, escondidos > 0 && styles.filtrosAtivos]}>
          <Icone nome="ajustes" cor={escondidos > 0 ? cores.sobreMilho : cores.texto} tamanho={18} espessura={2.2} />
          <Text style={[styles.filtrosTexto, escondidos > 0 && styles.filtrosTextoAtivo]}>{escondidos > 0 ? `Filtros · ${escondidos}` : 'Filtros'}</Text>
        </Pressable>
      </View>

      {/* Avisos à esquerda, abaixo do topo: não cobrem os botões da direita. */}
      <View pointerEvents="box-none" style={[styles.avisos, { top: top + 57 }]}>
        <AvisoDadosGuardados consultas={CONSULTAS} />
        <RegistrosNaFila />
      </View>

      <MaquinasForaDaTela indicadores={foraDaTela.indicadores} aoTocar={irParaMaquina} />

      <View style={[styles.lateral, { top: top + 57 }]}>
        <BotoesDeZoom controle={controle} />
        <BotaoDeRumo controle={controle} />
        <BotaoOndeEstou controle={controle} onde={onde} />
        <Pressable accessibilityRole="button" accessibilityLabel="Ver a fazenda em 3D, com o relevo" onPress={() => router.navigate('/mapa-3d')} style={styles.tresD}>
          <Text style={styles.tresDTexto}>3D</Text>
        </Pressable>
        {/* Com um cartão ou um painel aberto, os atalhos saem da frente (o painel já tem "Planejar e enviar"). */}
        {admin && !registroAberto && !mapa.selecao ? (
          <Pressable accessibilityRole="button" onPress={() => router.navigate('/novo-plano')} style={styles.novoTalhao}>
            <Icone nome="mais" cor={cores.sobreEscuro} tamanho={16} espessura={2.4} />
            <Text style={styles.novoTalhaoTexto}>Novo plano</Text>
          </Pressable>
        ) : null}
        {campo.disponivel && !registroAberto && !mapa.selecao ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Registrar o que estou vendo, no lugar onde estou" onPress={() => router.navigate('/novo-registro')} style={[styles.novoTalhao, styles.importar]}>
            <Icone nome="atencao" cor={cores.sobreEscuro} tamanho={16} espessura={2.2} />
            <Text style={styles.novoTalhaoTexto}>Registrar</Text>
          </Pressable>
        ) : null}
      </View>

      <EscolherMaquina
        maquinas={mapa.maquinas.filter((m) => grupo.includes(m.id))}
        aoFechar={() => setGrupo([])}
        aoEscolher={(id) => {
          setGrupo([]);
          irParaMaquina(id);
        }}
      />

      <PainelSelecao selecao={mapa.selecao} aoFechar={mapa.limparSelecao} aoVerMaquina={(id) => router.navigate({ pathname: '/maquina/[id]', params: { id } })} aoPlanejar={(talhaoId) => router.navigate({ pathname: '/planejar', params: { talhaoId } })}
        aoLinhaAb={(talhaoId) => router.navigate({ pathname: '/linha-ab', params: { talhaoId } })}
        aoEditarTalhao={(talhaoId) => router.navigate({ pathname: '/novo-talhao', params: { id: talhaoId } })}
      />

      {registroAberto ? <PainelDoRegistro registro={registroAberto} aoFechar={() => setRegistroId(null)} aoAbrir={() => router.navigate({ pathname: '/registro/[id]', params: { id: registroAberto.id } })} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.mapaFundo },
  espera: { flex: 1, backgroundColor: cores.fundo },
  topo: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  espaco: { flex: 1 },
  avisos: { position: 'absolute', left: 16, right: 150, alignItems: 'flex-start', gap: 8 },
  trabalhando: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 22, backgroundColor: cores.cartao },
  trabalhandoTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
  bolinha: { width: 14, height: 14, borderRadius: 7, backgroundColor: cores.folha, borderWidth: 2, borderColor: '#FFFFFF' },
  filtros: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 22, backgroundColor: cores.cartao },
  filtrosAtivos: { backgroundColor: cores.milho },
  filtrosTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto },
  filtrosTextoAtivo: { color: cores.sobreMilho },
  redondo: { width: 44, height: 44, borderRadius: 22, backgroundColor: cores.cartao, alignItems: 'center', justifyContent: 'center' },
  tituloPill: { height: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: cores.controleMapa },
  titulo: { fontFamily: fontes.semi, fontSize: 14, color: cores.sobreEscuro },
  lateral: { position: 'absolute', right: 16, alignItems: 'flex-end', gap: 14 },
  tresD: { width: 44, height: 44, borderRadius: 14, backgroundColor: cores.controleMapa, alignItems: 'center', justifyContent: 'center' },
  tresDTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.sobreEscuro },
  novoTalhao: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: cores.primario,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  importar: { backgroundColor: cores.controleMapa },
  novoTalhaoTexto: { fontFamily: fontes.semi, fontSize: 13, color: cores.sobreEscuro },
});
