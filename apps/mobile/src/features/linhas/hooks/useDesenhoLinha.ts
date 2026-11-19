import { centroDoPoligono, direcaoGraus, distanciaM, gerarPassadas, linhaPelaDirecao, melhorDirecao, type Posicao, type Talhao } from '@talhio/shared';
import { useMemo, useState } from 'react';

/**
 * Estado do desenho de uma linha AB sobre um talhão. `larguraM` é a distância entre uma passada e a seguinte: a
 * largura do implemento (ver `useLarguraDasPassadas`). A linha em si é só A e B; a largura só muda a prévia.
 */
export function useDesenhoLinha(talhao: Talhao | undefined, larguraM: number) {
  const [a, setA] = useState<Posicao | null>(null);
  const [b, setB] = useState<Posicao | null>(null);

  const completa = a !== null && b !== null;
  // Recalculado só quando A, B ou o talhão mudam: o mapa recebe o mesmo objeto nos outros redesenhos.
  const passadas = useMemo(() => (a && b && talhao ? gerarPassadas(talhao.contorno, a, b, larguraM) : []), [a, b, talhao, larguraM]);

  const geo = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: [
      ...(passadas.length
        ? [
            {
              type: 'Feature' as const,
              properties: { tipo: 'passadas' },
              geometry: { type: 'MultiLineString' as const, coordinates: passadas.map(([p, q]) => [[p.lng, p.lat], [q.lng, q.lat]]) },
            },
          ]
        : []),
      ...(a && b
        ? [{ type: 'Feature' as const, properties: { tipo: 'linha' }, geometry: { type: 'LineString' as const, coordinates: [[a.lng, a.lat], [b.lng, b.lat]] } }]
        : []),
      ...[a, b].flatMap((ponto, indice) =>
        ponto ? [{ type: 'Feature' as const, properties: { tipo: 'ponto', letra: indice === 0 ? 'A' : 'B' }, geometry: { type: 'Point' as const, coordinates: [ponto.lng, ponto.lat] } }] : [],
      ),
    ],
  }), [a, b, passadas]);

  // A direção com menos passadas depende do contorno e da largura: calculada uma vez por par.
  const melhor = useMemo(() => (talhao ? melhorDirecao(talhao.contorno, larguraM) : null), [talhao, larguraM]);

  return {
    a,
    b,
    /** Direção reta que cobre o talhão com menos passadas (nulo se não deu para calcular). */
    melhor,
    completa,
    geo,
    direcao: completa ? direcaoGraus(a, b) : null,
    quantidadePassadas: passadas.length,
    /** Primeiro toque marca A, o segundo marca B, e um terceiro recomeça. */
    tocar: (ponto: Posicao) => {
      if (a === null || completa) {
        setA(ponto);
        setB(null);
      } else {
        setB(ponto);
      }
    },
    /** Usa a borda mais comprida do talhão como linha. */
    usarBordaMaisLonga: () => {
      const anel = talhao?.contorno.coordinates[0] ?? [];
      let melhor: { a: Posicao; b: Posicao; comprimento: number } | null = null;
      for (let i = 0; i + 1 < anel.length; i++) {
        const p = { lng: anel[i]![0], lat: anel[i]![1] };
        const q = { lng: anel[i + 1]![0], lat: anel[i + 1]![1] };
        const comprimento = distanciaM(p, q);
        if (!melhor || comprimento > melhor.comprimento) melhor = { a: p, b: q, comprimento };
      }
      if (melhor) {
        setA(melhor.a);
        setB(melhor.b);
      }
    },
    /** Aplica uma direção (de uma linha padrão) passando pelo centro do talhão. */
    usarDirecao: (graus: number) => {
      if (!talhao) return;
      const linha = linhaPelaDirecao(centroDoPoligono(talhao.contorno), graus);
      setA(linha.a);
      setB(linha.b);
    },
    refazer: () => {
      setA(null);
      setB(null);
    },
  };
}
