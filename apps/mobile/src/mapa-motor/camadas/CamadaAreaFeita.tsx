import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { memo } from 'react';

import { cores } from '@/shared/theme/tokens';

type Props = {
  /** Retângulos do chão coberto, um conjunto por operação (`operacao` nas propriedades; `rastro` = só o rastro, sem área medida). */
  geo: GeoJSON.FeatureCollection<GeoJSON.MultiPolygon, { operacao: string; rastro?: boolean }>;
};

/**
 * O chão por onde as máquinas já passaram, pintado na cor da operação. Fica por baixo das passadas e não recebe
 * toque. O que é só rastro (`rastro`) sai mais apagado. Uma fonte, uma camada: passe o MESMO objeto enquanto o dado não mudar.
 */
export const CamadaAreaFeita = memo(function CamadaAreaFeita({ geo }: Props) {
  return (
    <GeoJSONSource id="area-feita" data={geo}>
      <Layer
        type="fill"
        id="area-feita-fundo"
        source="area-feita"
        paint={{
          'fill-color': ['match', ['get', 'operacao'], 'pulverizacao', cores.passadaPulverizacao, 'colheita', cores.passadaColheita, cores.passadaPlantio],
          // Só o rastro (máquina sem largura) sai mais apagado: não é área medida.
          'fill-opacity': ['case', ['boolean', ['get', 'rastro'], false], 0.25, 0.5],
          // Sem contorno em cada retângulo: senão a área vira uma grade.
          'fill-antialias': false,
        }}
      />
    </GeoJSONSource>
  );
});
