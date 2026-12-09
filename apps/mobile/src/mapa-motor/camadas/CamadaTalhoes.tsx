import { GeoJSONSource, Layer, ViewAnnotation } from '@maplibre/maplibre-react-native';
import { memo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import type { LngLat } from '../tipos';
import { useEventoEstavel } from '../useEventoEstavel';

/** Propriedades esperadas em cada talhão do GeoJSON. */
/**
 * `feita` e `feito`: a operação que já passou no talhão (plantio, pulverizacao ou colheita) e quanto dele ela cobriu,
 * de 0 a 100. Com as duas, o talhão é pintado na cor da operação, mais forte quanto mais foi feito.
 */
export type PropriedadesDoTalhao = { id: string; operacao: string; feita?: string; feito?: number };
export type RotuloDeTalhao = { id: string; texto: string; descricao: string; centro: LngLat; /** Nome de um grupo (vários talhões): visto de longe. */ grupo?: boolean; /** Largura e altura do talhão (ou grupo), em graus: o nome só aparece quando cabe dentro dele. */ tamanho?: [number, number] };

type Props = {
  /** Contornos. Cada item com `id` e `operacao` nas propriedades. */
  geo: GeoJSON.FeatureCollection<GeoJSON.Polygon>;
  selecionadoId?: string | null;
  /** Etiquetas com o nome, no centro de cada talhão. Omita em mapas pequenos. */
  rotulos?: RotuloDeTalhao[];
  aoTocar?: (id: string) => void;
};

type Igual = ['==', ['get', string], string];
const SEM_ROTULOS: RotuloDeTalhao[] = [];

/** Talhões: preenchimento pela operação em andamento, contorno e (opcional) etiquetas. */
export function CamadaTalhoes({ aoTocar, ...dados }: Props) {
  return <Interna {...dados} aoTocar={useEventoEstavel(aoTocar)} />;
}

const Interna = memo(function CamadaTalhoesInterna({ geo, selecionadoId = null, rotulos = SEM_ROTULOS, aoTocar }: Required<Pick<Props, 'geo' | 'aoTocar'>> & Omit<Props, 'aoTocar'>) {
  // A seleção entra como expressão de pintura: muda a cor na placa de vídeo, sem trocar os dados.
  const ativo: Igual = ['==', ['get', 'id'], selecionadoId ?? ''];

  return (
    <>
      <GeoJSONSource
        id="talhoes"
        data={geo}
        onPress={(evento) => {
          evento.stopPropagation();
          const id = evento.nativeEvent.features[0]?.properties?.id;
          if (typeof id === 'string') aoTocar(id);
        }}>
        <Layer
          type="fill"
          id="talhoes-preenchimento"
          source="talhoes"
          paint={{
            // O que já foi feito (`feita`) manda na cor; sem isso, a operação em andamento que o provedor informa.
            'fill-color': ['match', ['coalesce', ['get', 'feita'], ['get', 'operacao']], 'plantio', cores.talhaoPlantio, 'pulverizacao', cores.talhaoPulverizacao, 'colheita', cores.talhaoColheita, ['case', ativo, cores.talhaoSelecionado, 'rgba(0,0,0,0)']],
            // Mais forte quanto mais do talhão foi coberto. O selecionado fica quase sem cor, para as passadas aparecerem.
            'fill-opacity': ['case', ativo, ['case', ['has', 'feito'], 0.25, 1], ['has', 'feito'], ['interpolate', ['linear'], ['get', 'feito'], 0, 0.2, 100, 1], 1],
          }}
        />
        <Layer
          type="line"
          id="talhoes-contorno"
          source="talhoes"
          layout={{ 'line-join': 'round' }}
          // Mais fino de longe. A conta pelo zoom TEM de ser a expressão de fora: o MapLibre nativo derruba o app
          // (exceção em setLineWidth) se o `interpolate` de zoom vier dentro de um `case`.
          paint={{ 'line-color': ['case', ativo, '#FFFFFF', cores.talhaoContorno], 'line-opacity': ['case', ativo, 1, 0.7], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, ['case', ativo, 4, 0.5], 14, ['case', ativo, 4, 1.4]] }}
        />
      </GeoJSONSource>

      {rotulos.map((rotulo) => {
        const selecionado = rotulo.id === selecionadoId;
        return (
          <ViewAnnotation key={rotulo.id} id={`rotulo-${rotulo.id}`} lngLat={rotulo.centro}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={rotulo.descricao}
              hitSlop={8}
              onPress={() => aoTocar(rotulo.id)}
              style={[styles.rotulo, selecionado ? styles.rotuloAtivo : rotulo.grupo ? styles.rotuloGrupo : styles.rotuloInativo]}>
              <Text numberOfLines={1} style={[styles.rotuloTexto, { color: selecionado ? cores.texto : cores.sobreEscuro }]}>
                {rotulo.texto}
              </Text>
            </Pressable>
          </ViewAnnotation>
        );
      })}
    </>
  );
});

const styles = StyleSheet.create({
  rotulo: { height: 24, minWidth: 34, maxWidth: 130, paddingHorizontal: 8, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  rotuloInativo: { backgroundColor: 'rgba(18,32,26,0.7)' },
  rotuloGrupo: { backgroundColor: 'rgba(18,32,26,0.85)' },
  rotuloAtivo: { backgroundColor: cores.cartao },
  rotuloTexto: { fontFamily: fontes.semi, fontSize: 12 },
});
