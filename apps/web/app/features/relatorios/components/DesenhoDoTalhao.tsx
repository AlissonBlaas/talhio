import type { Relatorio } from "@talhio/shared";
import { useId, useMemo } from "react";

type Talhao = Relatorio["talhoesTrabalhados"][number];

/** Lê o mapa de bits (um por célula, linha a linha a partir do sul, em base64). */
function celulasCobertas(miniatura: NonNullable<Talhao["miniatura"]>): { coluna: number; linha: number }[] {
  const bytes = Uint8Array.from(atob(miniatura.mapa), (c) => c.charCodeAt(0));
  const cobertas: { coluna: number; linha: number }[] = [];
  for (let i = 0; i < miniatura.colunas * miniatura.linhas; i++) if ((bytes[i >> 3]! >> (i & 7)) & 1) cobertas.push({ coluna: i % miniatura.colunas, linha: Math.floor(i / miniatura.colunas) });
  return cobertas;
}

/**
 * A figura do talhão com o chão por onde as máquinas passaram no período, em verde. É um desenho (SVG), não um mapa:
 * o contorno vem do relatório e a cobertura é a miniatura que o servidor já reduziu.
 */
export function DesenhoDoTalhao({ talhao, tamanho = 84 }: { talhao: Talhao; tamanho?: number }) {
  const recorte = useId();
  const desenho = useMemo(() => {
    const lngs = talhao.contorno.map((p) => p[0]);
    const lats = talhao.contorno.map((p) => p[1]);
    const [oeste, leste, sul, norte] = [Math.min(...lngs), Math.max(...lngs), Math.min(...lats), Math.max(...lats)];
    // Um grau de longitude é mais curto que um de latitude: sem esta correção o talhão sairia esticado.
    const kx = Math.cos(((sul + norte) / 2) * (Math.PI / 180));
    const largura = (leste - oeste) * kx || 1e-9;
    const altura = norte - sul || 1e-9;
    const escala = 100 / Math.max(largura, altura);
    const x = (lng: number) => (lng - oeste) * kx * escala + (100 - largura * escala) / 2;
    const y = (lat: number) => (norte - lat) * escala + (100 - altura * escala) / 2;
    const pontos = talhao.contorno.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
    const m = talhao.miniatura;
    const celulas = m
      ? celulasCobertas(m).map(({ coluna, linha }) => {
          const x0 = x(m.lng0 + coluna * m.lngPorCelula);
          const y1 = y(m.lat0 + linha * m.latPorCelula);
          return { x: x0, y: y(m.lat0 + (linha + 1) * m.latPorCelula), l: x(m.lng0 + (coluna + 1) * m.lngPorCelula) - x0, a: y1 - y(m.lat0 + (linha + 1) * m.latPorCelula) };
        })
      : [];
    return { pontos, celulas };
  }, [talhao]);
  if (talhao.contorno.length < 3) return null;
  return (
    <svg className="desenho-do-talhao" width={tamanho} height={tamanho} viewBox="-3 -3 106 106" aria-hidden>
      <clipPath id={recorte}>
        <polygon points={desenho.pontos} />
      </clipPath>
      <polygon points={desenho.pontos} fill="var(--neutro-fundo)" />
      <g clipPath={`url(#${recorte})`} fill="var(--folha)">
        {desenho.celulas.map((c, i) => (
          <rect key={i} x={c.x} y={c.y} width={c.l + 0.3} height={c.a + 0.3} />
        ))}
      </g>
      <polygon points={desenho.pontos} fill="none" stroke="var(--mata)" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}
