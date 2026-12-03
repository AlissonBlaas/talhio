import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { memo, useMemo } from 'react';

import type { LngLat } from '../tipos';

const COR = '#7FD4FF';

/** A régua: os pontos tocados e a linha tracejada entre eles. Não é parte do talhão; some quando a lista esvazia. */
export const CamadaRegua = memo(function CamadaRegua({ pontos }: { pontos: LngLat[] }) {
  // Montado só quando os pontos mudam: o mesmo objeto não é reenviado ao mapa.
  const geo = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: [
        ...(pontos.length >= 2 ? [{ type: 'Feature' as const, properties: { tipo: 'linha' }, geometry: { type: 'LineString' as const, coordinates: pontos } }] : []),
        ...pontos.map((ponto) => ({ type: 'Feature' as const, properties: { tipo: 'ponto' }, geometry: { type: 'Point' as const, coordinates: ponto } })),
      ],
    }),
    [pontos],
  );
  return (
    <GeoJSONSource id="regua" data={geo}>
      <Layer type="line" id="regua-linha" source="regua" filter={['==', ['get', 'tipo'], 'linha']} layout={{ 'line-join': 'round', 'line-cap': 'round' }} paint={{ 'line-color': COR, 'line-width': 2.5, 'line-dasharray': [2, 1.5] }} />
      <Layer type="circle" id="regua-pontos" source="regua" filter={['==', ['get', 'tipo'], 'ponto']} paint={{ 'circle-radius': 5, 'circle-color': COR, 'circle-stroke-color': '#15321F', 'circle-stroke-width': 1.5 }} />
    </GeoJSONSource>
  );
});
