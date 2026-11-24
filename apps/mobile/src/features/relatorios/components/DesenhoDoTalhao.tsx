import type { Relatorio } from '@talhio/shared';
import { useMemo } from 'react';
import Svg, { ClipPath, Defs, G, Polygon, Rect } from 'react-native-svg';

import { bytesDe } from '@/features/linhas';
import { cores } from '@/shared/theme/tokens';

type Talhao = Relatorio['talhoesTrabalhados'][number];

/**
 * O talhão em figura: o contorno e, pintado por dentro, o chão por onde as máquinas passaram no período. É desenho
 * em vetor (sem mapa por baixo), então dá para ter muitos na mesma tela sem pesar. As contas de posição são feitas
 * uma vez por talhão; faixas de células vizinhas na mesma linha viram UM retângulo.
 */
export function DesenhoDoTalhao({ talhao, tamanho = 76 }: { talhao: Pick<Talhao, 'contorno' | 'miniatura'>; tamanho?: number }) {
  const desenho = useMemo(() => {
    const lngs = talhao.contorno.map((p) => p[0]);
    const lats = talhao.contorno.map((p) => p[1]);
    const lngMin = Math.min(...lngs);
    const latMax = Math.max(...lats);
    // Um grau de longitude é mais curto que um de latitude: sem isto o talhão sairia esticado para os lados.
    const achatar = Math.cos((((Math.min(...lats) + latMax) / 2) * Math.PI) / 180);
    const largura = (Math.max(...lngs) - lngMin) * achatar;
    const altura = latMax - Math.min(...lats);
    if (!(largura > 0) || !(altura > 0)) return null;
    const margem = 3;
    const escala = (tamanho - margem * 2) / Math.max(largura, altura);
    const x = (lng: number) => margem + ((tamanho - margem * 2) - largura * escala) / 2 + (lng - lngMin) * achatar * escala;
    const y = (lat: number) => margem + ((tamanho - margem * 2) - altura * escala) / 2 + (latMax - lat) * escala;
    const pontos = talhao.contorno.map(([lng, lat]) => `${x(lng).toFixed(1)},${y(lat).toFixed(1)}`).join(' ');

    const faixas: { x: number; y: number; largura: number; altura: number }[] = [];
    const m = talhao.miniatura;
    if (m) {
      const bits = bytesDe(m.mapa);
      const coberta = (l: number, c: number) => ((bits[(l * m.colunas + c) >> 3] ?? 0) & (1 << ((l * m.colunas + c) & 7))) !== 0;
      for (let l = 0; l < m.linhas; l++) {
        for (let c = 0; c < m.colunas; c++) {
          if (!coberta(l, c)) continue;
          let fim = c;
          while (fim + 1 < m.colunas && coberta(l, fim + 1)) fim++;
          const topo = y(m.lat0 + (l + 1) * m.latPorCelula);
          // Meio ponto a mais para as faixas se encostarem sem risco branco entre elas.
          faixas.push({ x: x(m.lng0 + c * m.lngPorCelula), y: topo, largura: (fim - c + 1) * m.lngPorCelula * achatar * escala + 0.5, altura: m.latPorCelula * escala + 0.5 });
          c = fim;
        }
      }
    }
    return { pontos, faixas };
  }, [talhao, tamanho]);

  if (!desenho) return null;
  // Um id por desenho: o recorte de um talhão não pode valer para o vizinho.
  const recorte = `talhao-${desenho.pontos.length}-${desenho.faixas.length}-${desenho.pontos.slice(0, 24)}`;
  return (
    <Svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <ClipPath id={recorte}>
          <Polygon points={desenho.pontos} />
        </ClipPath>
      </Defs>
      <Polygon points={desenho.pontos} fill={cores.divisor} />
      <G clipPath={`url(#${recorte})`}>
        {desenho.faixas.map((f, i) => (
          <Rect key={i} x={f.x} y={f.y} width={f.largura} height={f.altura} fill={cores.folha} />
        ))}
      </G>
      <Polygon points={desenho.pontos} fill="none" stroke={cores.mata} strokeWidth={1.5} strokeLinejoin="round" />
    </Svg>
  );
}
