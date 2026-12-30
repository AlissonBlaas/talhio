import { DIAS_MAXIMOS_DO_CAMINHO } from '@talhio/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CalendarioDePeriodo } from '@/features/relatorios';
import { useTalhoes } from '@/features/talhoes';
import { BotaoDeRumo, BotoesDeZoom, CamadaContornos, CamadaPonto, CamadaRastros, MapaBase, type LngLat, type MapaControle, type PontoTela } from '@/mapa-motor';
import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { Icone } from '@/shared/components/Icone';
import { cores, fontes } from '@/shared/theme/tokens';

import { pontoMaisPerto, type PontoDoCaminho } from '../caminho';
import { periodoInicialDoCaminho, useCaminhoDaMaquina } from '../hooks/useCaminhoDaMaquina';
import { useMaquina } from '../hooks/useMaquina';

const SEM_CONTORNOS: GeoJSON.FeatureCollection<GeoJSON.Polygon> = { type: 'FeatureCollection', features: [] };
const TEXTOS_DO_CALENDARIO = { titulo: 'Período do caminho', botao: 'Ver caminho', maximoDeDias: DIAS_MAXIMOS_DO_CAMINHO };
/** Até que distância do dedo, na tela, uma linha ainda conta como tocada. */
const ALCANCE_DO_TOQUE_PT = 26;
const METROS_POR_GRAU = 111_320;

const diaCurto = (dia: string) => new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
const diaEHora = (quando: number) => new Date(quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const velocidade = (kmh: number) => `${kmh.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km/h`;

/**
 * Por onde a máquina andou num período, como o "Histórico de Localização" do Operations Center: as linhas do caminho
 * sobre o satélite e os talhões. Tocar numa linha mostra o dia, a hora e a velocidade daquele lugar, e destaca tudo
 * que ela andou naquele dia.
 */
export function CaminhoDaMaquinaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  const controle = useRef<MapaControle>(null);
  const { maquina } = useMaquina(id);
  const { talhoes } = useTalhoes();
  const [periodo, setPeriodo] = useState(periodoInicialDoCaminho);
  const [calendarioAberto, setCalendarioAberto] = useState(false);
  const [ponto, setPonto] = useState<PontoDoCaminho | null>(null);
  const caminho = useCaminhoDaMaquina(id, periodo.de, periodo.ate);

  const contornos = useMemo<GeoJSON.FeatureCollection<GeoJSON.Polygon>>(
    () => (talhoes.length ? { type: 'FeatureCollection', features: talhoes.map((t) => ({ type: 'Feature', properties: {}, geometry: t.contorno })) } : SEM_CONTORNOS),
    [talhoes],
  );
  const margem = useMemo(() => ({ top: top + 80, right: 40, bottom: bottom + 150, left: 40 }), [top, bottom]);

  // Período novo: a câmera vai para onde a máquina andou nele, e o ponto escolhido (de outro período) sai.
  const chaveDosLimites = caminho.limites ? caminho.limites.join(',') : null;
  useEffect(() => {
    setPonto(null);
    if (caminho.limites) controle.current?.enquadrar(caminho.limites, { margem });
    // Só quando os limites mudam de verdade (a chave é o texto deles).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveDosLimites]);

  const aoTocar = async (posicao: LngLat, [x, y]: PontoTela) => {
    if (!caminho.dias) return;
    // O alcance do toque é medido na tela: de longe ele cobre mais chão, de perto menos.
    const aoLado = await controle.current?.desprojetar([x + ALCANCE_DO_TOQUE_PT, y]);
    const alcanceM = aoLado ? Math.abs(aoLado[0] - posicao[0]) * METROS_POR_GRAU * Math.cos((posicao[1] * Math.PI) / 180) : 60;
    setPonto(pontoMaisPerto(caminho.dias, posicao[0], posicao[1], Math.max(alcanceM, 5)));
  };

  const dias = caminho.dias?.length ?? 0;
  const posicao = maquina?.posicao ?? null;
  // Sem caminho no período, o mapa abre onde a máquina está; sem posição também, abre nos talhões.
  const centro = useMemo<LngLat | undefined>(() => (posicao ? [posicao.lng, posicao.lat] : undefined), [posicao?.lng, posicao?.lat]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={styles.tela}>
      <MapaBase ref={controle} limites={caminho.limites} margem={margem} centro={centro} zoom={14} permitirGirar aoTocar={aoTocar}>
        <CamadaContornos geo={contornos} estilo="linha" />
        <CamadaRastros geo={caminho.geo} selecionadaId={ponto?.dia ?? null} />
        {ponto ? <CamadaPonto lng={ponto.lng} lat={ponto.lat} cor={cores.milho} /> : null}
      </MapaBase>
      <BarraDeStatus sobre="mapa" />

      <View style={[styles.topo, { top: top + 5 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.redondo}>
          <Icone nome="voltar" cor={cores.texto} tamanho={20} espessura={2} />
        </Pressable>
        <View style={styles.espaco} />
        <Pressable accessibilityRole="button" accessibilityLabel={`Período: ${diaCurto(periodo.de)} a ${diaCurto(periodo.ate)}. Trocar`} onPress={() => setCalendarioAberto(true)} style={styles.periodo}>
          <Icone nome="calendario" cor={cores.texto} tamanho={18} espessura={2.2} />
          <Text style={styles.periodoTexto}>{periodo.de === periodo.ate ? diaCurto(periodo.de) : `${diaCurto(periodo.de)} – ${diaCurto(periodo.ate)}`}</Text>
        </Pressable>
      </View>

      <View style={[styles.lateral, { top: top + 57 }]}>
        <BotoesDeZoom controle={controle} />
        <BotaoDeRumo controle={controle} />
      </View>

      <View style={[styles.painel, { paddingBottom: Math.max(bottom, 16) }]}>
        <Text style={styles.nome} numberOfLines={1}>
          {maquina?.nome ?? 'Máquina'}
        </Text>
        {caminho.carregando ? (
          <View style={styles.linha}>
            <ActivityIndicator color={cores.primario} />
            <Text style={styles.apoio}>Buscando o caminho…</Text>
          </View>
        ) : caminho.erro ? (
          <View style={styles.linha}>
            <Text style={[styles.apoio, styles.cresce]}>Não deu para buscar o caminho.</Text>
            <Pressable accessibilityRole="button" onPress={caminho.tentarDeNovo} style={styles.botao}>
              <Text style={styles.botaoTexto}>Tentar de novo</Text>
            </Pressable>
          </View>
        ) : dias === 0 ? (
          <Text style={styles.apoio}>Nenhum caminho guardado neste período. A John Deere só fornece o caminho dos últimos 45 dias; o Talhio guarda dali em diante. Dias recentes de uma fazenda nova podem levar algumas horas para aparecer.</Text>
        ) : ponto ? (
          <>
            <Text style={styles.destaque}>
              {diaEHora(ponto.quando)} · {velocidade(ponto.kmh)}
            </Text>
            <Text style={styles.apoio}>Em amarelo, tudo que ela andou em {diaCurto(ponto.dia)}.</Text>
          </>
        ) : (
          <Text style={styles.apoio}>
            {dias} {dias === 1 ? 'dia com caminho' : 'dias com caminho'}. Toque numa linha para ver o dia, a hora e a velocidade.
          </Text>
        )}
      </View>

      <CalendarioDePeriodo
        aberto={calendarioAberto}
        de={periodo.de}
        ate={periodo.ate}
        aoFechar={() => setCalendarioAberto(false)}
        aoEscolher={(de, ate) => {
          setPeriodo({ de, ate });
          setCalendarioAberto(false);
        }}
        textos={TEXTOS_DO_CALENDARIO}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.mapaFundo },
  topo: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  espaco: { flex: 1 },
  redondo: { width: 44, height: 44, borderRadius: 22, backgroundColor: cores.cartao, alignItems: 'center', justifyContent: 'center' },
  periodo: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 22, backgroundColor: cores.cartao },
  periodoTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto },
  lateral: { position: 'absolute', right: 16, alignItems: 'flex-end', gap: 14 },
  painel: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 18, gap: 6, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: cores.cartao },
  nome: { fontFamily: fontes.titulo, fontSize: 18, color: cores.texto },
  destaque: { fontFamily: fontes.semi, fontSize: 16, color: cores.texto },
  apoio: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoSuave },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cresce: { flex: 1 },
  botao: { height: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: 'center', backgroundColor: cores.milho },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.sobreMilho },
});
