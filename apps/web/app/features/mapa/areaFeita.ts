import type { CoberturaDoTalhao, OperacaoNoMapa } from "@talhio/shared";

import type { AreaFeitaGeo } from "~/mapa-motor";

export const SEM_AREA: AreaFeitaGeo = { type: "FeatureCollection", features: [] };

const bytesDe = (base64: string) => Uint8Array.from(atob(base64.replace(/[^A-Za-z0-9+/=]/g, "")), (c) => c.charCodeAt(0));

type Grade = { celM: number; colunas: number; linhas: number };

/** Os retângulos de um mapa de bits (um por célula, linha a linha a partir do sul). Células vizinhas viram UM retângulo. */
function retangulosDe(cobertura: CoberturaDoTalhao, grade: Grade, base64: string): number[][][][] {
  const lngPorCelula = grade.celM / cobertura.mPorLng;
  const latPorCelula = grade.celM / cobertura.mPorLat;
  const bits = bytesDe(base64);
  const coberta = (l: number, c: number) => ((bits[(l * grade.colunas + c) >> 3] ?? 0) & (1 << ((l * grade.colunas + c) & 7))) !== 0;
  const retangulos: number[][][][] = [];
  // Faixas em aberto: "c0-c1" -> linha em que começaram.
  let abertas = new Map<string, number>();
  const fechar = (chave: string, l0: number, l1: number) => {
    const [c0, c1] = chave.split("-").map(Number) as [number, number];
    const oeste = cobertura.lng0 + c0 * lngPorCelula;
    const leste = cobertura.lng0 + (c1 + 1) * lngPorCelula;
    const sul = cobertura.lat0 + l0 * latPorCelula;
    const norte = cobertura.lat0 + (l1 + 1) * latPorCelula;
    retangulos.push([[[oeste, sul], [leste, sul], [leste, norte], [oeste, norte], [oeste, sul]]]);
  };
  for (let l = 0; l <= grade.linhas; l++) {
    const destaLinha = new Map<string, number>();
    if (l < grade.linhas) {
      for (let c = 0; c < grade.colunas; c++) {
        if (!coberta(l, c)) continue;
        let fim = c;
        while (fim + 1 < grade.colunas && coberta(l, fim + 1)) fim++;
        const chave = `${c}-${fim}`;
        destaLinha.set(chave, abertas.get(chave) ?? l);
        c = fim;
      }
    }
    // A faixa que não continua nesta linha fecha o retângulo dela.
    for (const [chave, l0] of abertas) if (!destaLinha.has(chave)) fechar(chave, l0, l - 1);
    abertas = destaLinha;
  }
  return retangulos;
}

/**
 * O chão por onde as máquinas passaram, pronto para o mapa pintar: um conjunto por operação ligada.
 *
 * O desenho tem de bater com a porcentagem que a tela mostra. Por isso a operação MEDIDA (máquina com largura de
 * implemento) é pintada pelo `mapa`, o mesmo de onde sai a porcentagem. O `desenho` do servidor junta também o rastro
 * de máquina sem largura, e num talhão em que uma delas andou por tudo ele cobre o talhão inteiro com 26% medidos;
 * então só é usado na operação que NÃO tem medida ("só o rastro"), marcado com `rastro` para sair mais apagado.
 */
export function areaFeita(cobertura: CoberturaDoTalhao, ligada: (operacao: OperacaoNoMapa) => boolean): AreaFeitaGeo {
  const features: AreaFeitaGeo["features"] = [];
  for (const parte of cobertura.porOperacao) {
    if (!ligada(parte.operacao)) continue;
    const rastro = !parte.medido;
    const retangulos = rastro ? (parte.desenho && cobertura.miniatura ? retangulosDe(cobertura, cobertura.miniatura, parte.desenho) : []) : retangulosDe(cobertura, cobertura, parte.mapa);
    if (retangulos.length > 0) features.push({ type: "Feature", properties: { operacao: parte.operacao, rastro }, geometry: { type: "MultiPolygon", coordinates: retangulos } });
  }
  return features.length > 0 ? { type: "FeatureCollection", features } : SEM_AREA;
}
