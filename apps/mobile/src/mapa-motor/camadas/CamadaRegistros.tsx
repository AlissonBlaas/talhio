import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { memo } from 'react';

import { useEventoEstavel } from '../useEventoEstavel';

type Props = {
  /** Um ponto por registro, com `id`. Todos na MESMA cor: é "alguém anotou algo aqui"; o que foi, a tela mostra ao tocar. */
  geo: GeoJSON.FeatureCollection<GeoJSON.Point, { id: string }>;
  selecionadoId?: string | null;
  aoTocar?: (id: string) => void;
};

const COR = '#FF5A4F';
const AREA_DE_TOQUE = { top: 14, right: 14, bottom: 14, left: 14 };

/** Os registros de campo no mapa: um alfinete redondo por registro, UMA fonte e duas camadas para todos. */
export function CamadaRegistros({ aoTocar, ...dados }: Props) {
  return <Interna {...dados} aoTocar={useEventoEstavel(aoTocar)} />;
}

const Interna = memo(function CamadaRegistrosInterna({ geo, selecionadoId = null, aoTocar }: { geo: Props['geo']; selecionadoId?: string | null; aoTocar: (id: string) => void }) {
  const escolhido: ['==', ['get', string], string] = ['==', ['get', 'id'], selecionadoId ?? ''];
  return (
    <GeoJSONSource
      id="registros"
      data={geo}
      hitbox={AREA_DE_TOQUE}
      onPress={(evento) => {
        evento.stopPropagation();
        const id = evento.nativeEvent.features.find((f) => typeof f.properties?.id === 'string')?.properties?.id;
        if (typeof id === 'string') aoTocar(id);
      }}>
      <Layer type="circle" id="registros-anel" source="registros" paint={{ 'circle-radius': ['case', escolhido, 12, 8], 'circle-color': '#FFFFFF', 'circle-opacity': 0.95 }} />
      <Layer type="circle" id="registros-miolo" source="registros" paint={{ 'circle-radius': ['case', escolhido, 8, 5], 'circle-color': COR }} />
    </GeoJSONSource>
  );
});
