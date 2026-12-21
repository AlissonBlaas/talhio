import { GeoJSONSource, Images, Layer } from '@maplibre/maplibre-react-native';
import type { ExpressionSpecification, FilterSpecification } from '@maplibre/maplibre-gl-style-spec';
import { memo, useMemo } from 'react';

import { cores } from '@/shared/theme/tokens';

import { useDeslize } from '../useDeslize';
import { useEventoEstavel } from '../useEventoEstavel';

type Props = {
  /**
   * Um ponto por máquina, com `id`, `status` (trabalhando | parada | sem-sinal) e `desenho` (trator | trator-plantadeira |
   * colheitadeira | pulverizador) nas propriedades.
   */
  geo: GeoJSON.FeatureCollection<GeoJSON.Point>;
  selecionadaId?: string | null;
  aoTocar?: (id: string) => void;
  /**
   * Tocaram num grupo (máquinas uma em cima da outra, desenhadas como um marcador só, com a quantidade embaixo): recebe os ids,
   * para a tela deixar escolher qual abrir. Sem isto, o toque no grupo vale como toque na primeira máquina dele.
   */
  aoTocarGrupo?: (ids: string[]) => void;
  /** Tira do mapa as máquinas sem sinal (a selecionada continua aparecendo). */
  esconderSemSinal?: boolean;
  /**
   * `pequeno`: para o mapa parado do Início, mais afastado. Desenhos menores e grupos que juntam só o que se
   * cobriria de verdade, para as máquinas separadas não virarem um grupo só.
   */
  tamanho?: 'normal' | 'pequeno';
};

/** Desenhos próprios do Talhio, coloridos, vistos de cima (128 px). Carregados uma vez só. */
const IMAGENS = {
  'desenho-trator': require('../imagens/maquina-trator.png'),
  'desenho-trator-plantadeira': require('../imagens/maquina-trator-plantadeira.png'),
  'desenho-colheitadeira': require('../imagens/maquina-colheitadeira.png'),
  'desenho-pulverizador': require('../imagens/maquina-pulverizador.png'),
  // Tracejado em volta da máquina selecionada (branco com borda escura, para aparecer sobre o satélite).
  'selecao-tracejada': require('../imagens/selecao-tracejada.png'),
  // Selo com a quantidade, pendurado embaixo do marcador de máquinas empilhadas (o estilo do mapa não tem letras: o número é desenho).
  'grupo-2': require('../imagens/grupo-2.png'),
  'grupo-3': require('../imagens/grupo-3.png'),
  'grupo-4': require('../imagens/grupo-4.png'),
  'grupo-5': require('../imagens/grupo-5.png'),
  'grupo-6': require('../imagens/grupo-6.png'),
  'grupo-7': require('../imagens/grupo-7.png'),
  'grupo-8': require('../imagens/grupo-8.png'),
  'grupo-9': require('../imagens/grupo-9.png'),
  'grupo-mais': require('../imagens/grupo-mais.png'),
};

/** Máquinas a menos disso na tela (em pontos) viram um grupo com a quantidade: o desenho tem uns 40 pt, então abaixo disso elas se cobririam. */
const RAIO_DO_GRUPO = 44;
/** Acima do zoom máximo do mapa: máquina parada no mesmo lugar que outra continua agrupada por mais que se aproxime. */
const ZOOM_MAXIMO_DO_GRUPO = 20;
/** O que cada grupo sabe dos seus: quantas trabalhando e quantas paradas com sinal (para a cor em volta do número). */
const SOMAS_DO_GRUPO = {
  trabalhando: [['+', ['accumulated'], ['get', 'trabalhando']], ['case', ['==', ['get', 'status'], 'trabalhando'], 1, 0]],
  paradas: [['+', ['accumulated'], ['get', 'paradas']], ['case', ['==', ['get', 'status'], 'parada'], 1, 0]],
} as const;
const EH_GRUPO: FilterSpecification = ['has', 'point_count'];
const SOLTA: FilterSpecification = ['!', ['has', 'point_count']];

type Igual = ['==', ['get', string], string];
const STATUS: ['get', string] = ['get', 'status'];
/**
 * Quem está trabalhando tem que saltar aos olhos, quem está parada com sinal vem em seguida e quem está sem sinal
 * fica discreto: tamanho, cor, contorno e ordem de desenho mudam juntos, para o estado não depender só da cor.
 */
const ORDEM: ExpressionSpecification = ['match', STATUS, 'trabalhando', 3, 'parada', 2, 1];
const AREA_DE_TOQUE = { top: 14, right: 14, bottom: 14, left: 14 };
/** Os desenhos que existem; máquina com outro desenho aparece como trator. */
const DESENHOS = ['trator', 'trator-plantadeira', 'colheitadeira', 'pulverizador'];
/** A cor de cada estado do backend, no pontinho preso ao desenho. */
const COR_DO_ESTADO: ExpressionSpecification = ['match', STATUS, 'trabalhando', cores.folha, 'parada', cores.parada, cores.semSinalNoMapa];
/** O pontinho do estado fica no canto de baixo, à direita do desenho (em pontos de tela). */
const CANTO_DO_ESTADO: [number, number] = [12, 12];

/**
 * Máquinas: UMA fonte e UMA camada para todas, desenhadas pela placa de vídeo.
 * Para atualizar posições, troque `geo`; nunca crie um componente por máquina.
 */
export function CamadaMaquinas({ aoTocar, aoTocarGrupo, ...dados }: Props) {
  // Sem quem escolha entre as máquinas do grupo, o toque nele abre a primeira.
  const noGrupo = useEventoEstavel(aoTocarGrupo ?? ((ids: string[]) => (ids[0] ? aoTocar?.(ids[0]) : undefined)));
  return <Interna {...dados} aoTocar={useEventoEstavel(aoTocar)} aoTocarGrupo={noGrupo} />;
}

const Interna = memo(function CamadaMaquinasInterna({ geo, selecionadaId = null, esconderSemSinal = false, tamanho = 'normal', aoTocar, aoTocarGrupo }: { geo: Props['geo']; selecionadaId?: string | null; esconderSemSinal?: boolean; tamanho?: Props['tamanho']; aoTocar: (id: string) => void; aoTocarGrupo: (ids: string[]) => void }) {
  // Tudo que tem medida na tela é multiplicado por `f` (desenhos, pontinho, raio do grupo).
  const f = tamanho === 'pequeno' ? 0.65 : 1;
  const canto: [number, number] = [CANTO_DO_ESTADO[0] * f, CANTO_DO_ESTADO[1] * f];
  const ativa: Igual = ['==', ['get', 'id'], selecionadaId ?? ''];
  const semSinal: Igual = ['==', STATUS, 'sem-sinal'];
  // Escondidas, as sem sinal saem dos PONTOS (não só do desenho): senão continuariam contando nos grupos.
  // A selecionada fica. O objeto só muda quando os pontos ou a escolha mudam.
  const visiveis = useMemo(
    () => (esconderSemSinal ? { ...geo, features: geo.features.filter((f) => f.properties?.status !== 'sem-sinal' || f.properties?.id === selecionadaId) } : geo),
    [geo, esconderSemSinal, selecionadaId],
  );
  // As máquinas deslizam até a posição nova, em vez de pular a cada atualização.
  const emMovimento = useDeslize(visiveis);
  return (
    <>
    <Images images={IMAGENS} />
    <GeoJSONSource
      id="maquinas"
      data={emMovimento}
      cluster
      clusterRadius={tamanho === 'pequeno' ? 14 : RAIO_DO_GRUPO}
      clusterMaxZoom={ZOOM_MAXIMO_DO_GRUPO}
      clusterProperties={SOMAS_DO_GRUPO as never}
      hitbox={AREA_DE_TOQUE}
      onPress={(evento) => {
        evento.stopPropagation();
        const tocados = evento.nativeEvent.features;
        const idsDe = (lista: readonly { properties?: Record<string, unknown> | null }[]) => [...new Set(lista.flatMap((f) => (typeof f.properties?.id === 'string' ? [f.properties.id] : [])))];
        const grupo = tocados.find((f) => f.properties?.point_count);
        const centro = grupo?.geometry.type === 'Point' ? grupo.geometry.coordinates : null;
        if (grupo && centro) {
          // Quem está no grupo: as N máquinas mais perto do centro dele (N = a quantidade que o grupo mostra).
          // Conta feita aqui, com os pontos que a camada já tem, sem depender de consulta ao mapa nativo.
          const quantas = Number(grupo.properties?.point_count) || 0;
          const distancia = (f: GeoJSON.Feature<GeoJSON.Point>) => Math.hypot(f.geometry.coordinates[0]! - centro[0]!, f.geometry.coordinates[1]! - centro[1]!);
          const ids = idsDe([...visiveis.features].sort((a, b) => distancia(a) - distancia(b)).slice(0, quantas));
          if (ids.length > 1) aoTocarGrupo(ids);
          else if (ids[0]) aoTocar(ids[0]);
          return;
        }
        // Duas máquinas soltas sob o mesmo dedo: também deixa escolher.
        const ids = idsDe(tocados);
        if (ids.length > 1) aoTocarGrupo(ids);
        else if (ids[0]) aoTocar(ids[0]);
      }}>
      {/* Área de toque: um círculo invisível em volta de cada máquina e grupo, já que o desenho não tem mais fundo. */}
      <Layer type="circle" id="maquinas-toque" source="maquinas" paint={{ 'circle-radius': 20 * f, 'circle-color': '#FFFFFF', 'circle-opacity': 0 }} />
      {/* O desenho da máquina (o tipo, e o trator com plantadeira quando o implemento dela planta). */}
      <Layer
        type="symbol"
        id="maquinas-tipo"
        source="maquinas"
        filter={SOLTA}
        layout={{
          'symbol-sort-key': ORDEM,
          'icon-image': ['case', ['in', ['get', 'desenho'], ['literal', DESENHOS]], ['concat', 'desenho-', ['get', 'desenho']], 'desenho-trator'],
          // Trabalhando é a maior; sem sinal fica menor e apagada (cresce só se for a selecionada).
          'icon-size': ['case', ativa, 0.38 * f, ['match', STATUS, 'trabalhando', 0.34 * f, 'parada', 0.3 * f, 0.26 * f]],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        }}
        paint={{ 'icon-opacity': ['case', ativa, 1, ['match', STATUS, 'sem-sinal', 0.6, 1]] }}
      />
      {/* O estado: um pontinho na cor dele, com borda branca, preso ao canto do desenho. */}
      <Layer
        type="circle"
        id="maquinas-estado"
        source="maquinas"
        filter={SOLTA}
        layout={{ 'circle-sort-key': ORDEM }}
        paint={{
          'circle-radius': ['case', ativa, 6.5 * f, ['match', STATUS, 'sem-sinal', 4.5 * f, 6 * f]],
          'circle-color': COR_DO_ESTADO,
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2,
          'circle-translate': canto,
        }}
      />
      {/* A selecionada: só um tracejado em volta do desenho (que fica um pouco maior), sem fundo. */}
      <Layer
        type="symbol"
        id="maquinas-selecionada"
        source="maquinas"
        filter={['all', SOLTA, ativa]}
        layout={{ 'icon-image': 'selecao-tracejada', 'icon-size': 0.34 * f, 'icon-allow-overlap': true, 'icon-ignore-placement': true }}
      />
      {/* Máquinas perto demais umas das outras: UM trator, sem fundo, com o pontinho do estado mais importante do grupo e a quantidade no canto. */}
      <Layer
        type="symbol"
        id="maquinas-grupo-tipo"
        source="maquinas"
        filter={EH_GRUPO}
        layout={{ 'icon-image': 'desenho-trator', 'icon-size': 0.34 * f, 'icon-allow-overlap': true, 'icon-ignore-placement': true }}
      />
      {/* O estado mais importante do grupo, no mesmo canto que o pontinho de uma máquina só. */}
      <Layer
        type="circle"
        id="maquinas-grupo-estado"
        source="maquinas"
        filter={EH_GRUPO}
        paint={{
          'circle-radius': 6 * f,
          'circle-color': ['case', ['>', ['to-number', ['get', 'trabalhando'], 0], 0], cores.folha, ['>', ['to-number', ['get', 'paradas'], 0], 0], cores.parada, cores.semSinalNoMapa],
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2,
          'circle-translate': canto,
        }}
      />
      {/* A quantidade no canto de cima, à direita, presa à base (não solta embaixo). */}
      <Layer
        type="symbol"
        id="maquinas-grupo"
        source="maquinas"
        filter={EH_GRUPO}
        layout={{
          'icon-image': ['case', ['>', ['get', 'point_count'], 9], 'grupo-mais', ['concat', 'grupo-', ['to-string', ['get', 'point_count']]]],
          // O deslocamento é na medida do desenho, antes de reduzir: 80 x 0,2 = 16 pt.
          'icon-size': 0.2 * f,
          'icon-offset': [80, -80],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        }}
      />
    </GeoJSONSource>
    </>
  );
});
