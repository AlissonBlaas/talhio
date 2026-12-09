import type { CoberturaDoTalhao } from '@talhio/shared';

/** Passada cortada onde a máquina já passou e onde ainda falta. */
export type PassadasSeparadas = { feitas: number[][][]; pendentes: number[][][]; quantasFeitas: number };

/** Uma passada conta como feita quando esta parte dela já foi coberta. */
const PARTE_PARA_CONTAR = 0.6;
/** Trecho menor que isto (em amostras) cercado pelo estado contrário é ruído da grade: segue o vizinho. */
const MENOR_TRECHO = 3;

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 para bytes, sem depender de `atob` existir no aparelho. */
export function bytesDe(base64: string): Uint8Array {
  const limpo = base64.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes = new Uint8Array(Math.floor((limpo.length * 3) / 4));
  let n = 0;
  for (let i = 0; i + 1 < limpo.length; i += 4) {
    const a = ALFABETO.indexOf(limpo[i]!);
    const b = ALFABETO.indexOf(limpo[i + 1]!);
    const c = i + 2 < limpo.length ? ALFABETO.indexOf(limpo[i + 2]!) : -1;
    const d = i + 3 < limpo.length ? ALFABETO.indexOf(limpo[i + 3]!) : -1;
    bytes[n++] = (a << 2) | (b >> 4);
    if (c >= 0) bytes[n++] = ((b & 15) << 4) | (c >> 2);
    if (d >= 0) bytes[n++] = ((c & 3) << 6) | d;
  }
  return bytes.subarray(0, n);
}

/** Bytes para base64 (o inverso de `bytesDe`). */
function base64De(bytes: Uint8Array): string {
  let texto = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    texto += ALFABETO[a >> 2]! + ALFABETO[((a & 3) << 4) | ((b ?? 0) >> 4)]! + (b === undefined ? '=' : ALFABETO[((b & 15) << 2) | ((c ?? 0) >> 6)]!) + (c === undefined ? '=' : ALFABETO[c & 63]!);
  }
  return texto;
}

/** União de vários mapas de cobertura da MESMA grade (célula coberta em qualquer um). Nenhum mapa = nada coberto. */
export function juntar(mapas: string[]): string {
  if (mapas.length === 1) return mapas[0]!;
  const partes = mapas.map(bytesDe);
  const uniao = new Uint8Array(Math.max(0, ...partes.map((p) => p.length)));
  for (const parte of partes) for (let i = 0; i < parte.length; i++) uniao[i]! |= parte[i]!;
  return base64De(uniao);
}

/**
 * Corta cada passada nos trechos por onde alguma máquina já passou (`feitas`) e nos que faltam (`pendentes`), lendo o
 * mapa de cobertura que o servidor montou com o caminho real das máquinas. Nada é estimado: ponto fora da grade ou
 * em célula sem passada é pendente. A passada é andada de célula em célula (`celM`), e cada trecho sai com os pontos
 * em que o estado muda.
 */
export function separarPorCobertura(passadas: number[][][], cobertura: CoberturaDoTalhao): PassadasSeparadas {
  const bits = bytesDe(cobertura.mapa);
  const coberto = (lng: number, lat: number): boolean => {
    const coluna = Math.floor(((lng - cobertura.lng0) * cobertura.mPorLng) / cobertura.celM);
    const linha = Math.floor(((lat - cobertura.lat0) * cobertura.mPorLat) / cobertura.celM);
    if (coluna < 0 || linha < 0 || coluna >= cobertura.colunas || linha >= cobertura.linhas) return false;
    const indice = linha * cobertura.colunas + coluna;
    return ((bits[indice >> 3] ?? 0) & (1 << (indice & 7))) !== 0;
  };

  const saida: PassadasSeparadas = { feitas: [], pendentes: [], quantasFeitas: 0 };
  for (const passada of passadas) {
    // Amostras ao longo da passada, uma a cada célula.
    const pontos: number[][] = [];
    for (let i = 0; i + 1 < passada.length; i++) {
      const [x0, y0] = passada[i] as [number, number];
      const [x1, y1] = passada[i + 1] as [number, number];
      const metros = Math.hypot((x1 - x0) * cobertura.mPorLng, (y1 - y0) * cobertura.mPorLat);
      const partes = Math.max(1, Math.ceil(metros / cobertura.celM));
      for (let k = i === 0 ? 0 : 1; k <= partes; k++) pontos.push([x0 + ((x1 - x0) * k) / partes, y0 + ((y1 - y0) * k) / partes]);
    }
    if (pontos.length < 2) continue;
    const estados = pontos.map(([lng, lat]) => coberto(lng!, lat!));

    // Trechos curtos demais entre dois do estado contrário seguem os vizinhos.
    for (let i = 0; i < estados.length; ) {
      let j = i;
      while (j < estados.length && estados[j] === estados[i]) j++;
      if (j - i < MENOR_TRECHO && i > 0 && j < estados.length) for (let k = i; k < j; k++) estados[k] = !estados[k];
      i = j;
    }

    saida.quantasFeitas += estados.filter(Boolean).length / estados.length >= PARTE_PARA_CONTAR ? 1 : 0;
    for (let i = 0; i < estados.length; ) {
      let j = i;
      while (j < estados.length && estados[j] === estados[i]) j++;
      // O trecho vai até o primeiro ponto do estado seguinte, para os dois se encostarem sem buraco.
      const trecho = [pontos[i]!, pontos[Math.min(j, pontos.length - 1)]!];
      if (trecho[0] !== trecho[1]) {
        // Passada curva: os pontos do meio entram para o trecho acompanhar a curva.
        const meio = pontos.slice(i + 1, Math.min(j, pontos.length - 1));
        (estados[i] ? saida.feitas : saida.pendentes).push([trecho[0]!, ...meio, trecho[1]!]);
      }
      i = j;
    }
  }
  return saida;
}

/** A área por onde as máquinas passaram, um desenho por operação (para a camada do mapa). `rastro`: só o rastro, sem área medida. */
export type AreaFeita = GeoJSON.FeatureCollection<GeoJSON.MultiPolygon, { operacao: string; rastro: boolean }>;
export const SEM_AREA: AreaFeita = { type: 'FeatureCollection', features: [] };

type Grade = { celM: number; colunas: number; linhas: number };

/**
 * Os retângulos de um mapa de bits (linha a linha a partir do sul). Células vizinhas viram UM retângulo: primeiro as
 * faixas de cada linha, depois as faixas iguais de linhas seguidas são empilhadas. É o que mantém o desenho leve num
 * talhão grande.
 */
function retangulosDe(cobertura: CoberturaDoTalhao, grade: Grade, base64: string): GeoJSON.Position[][][] {
  const lngPorCelula = grade.celM / cobertura.mPorLng;
  const latPorCelula = grade.celM / cobertura.mPorLat;
  const bits = bytesDe(base64);
  const coberta = (l: number, c: number) => ((bits[(l * grade.colunas + c) >> 3] ?? 0) & (1 << ((l * grade.colunas + c) & 7))) !== 0;
  const retangulos: GeoJSON.Position[][][] = [];
  // Faixas em aberto: "c0-c1" -> linha em que começaram.
  let abertas = new Map<string, number>();
  const fechar = (chave: string, l0: number, l1: number) => {
    const [c0, c1] = chave.split('-').map(Number) as [number, number];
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
 * O chão por onde as máquinas passaram, como retângulos prontos para o mapa pintar: um conjunto por operação ligada.
 *
 * O desenho tem de bater com a porcentagem que a tela mostra. Por isso a operação MEDIDA (máquina com largura de
 * implemento) é pintada pelo `mapa`, o mesmo de onde sai a porcentagem. O `desenho` do servidor junta também o rastro
 * de máquina sem largura, e num talhão em que uma delas andou por tudo ele cobre o talhão inteiro com 26% medidos;
 * então só é usado na operação que NÃO tem medida ("só o rastro"), marcada com `rastro` para sair mais apagada.
 * A mesma conta está em `apps/web/app/features/mapa/areaFeita.ts`: mudou aqui, mude lá.
 */
export function areaFeita(cobertura: CoberturaDoTalhao, ligada: (operacao: CoberturaDoTalhao['porOperacao'][number]['operacao']) => boolean): AreaFeita {
  const features: AreaFeita['features'] = [];
  for (const parte of cobertura.porOperacao) {
    if (!ligada(parte.operacao)) continue;
    const rastro = !parte.medido;
    const retangulos = rastro
      ? parte.desenho && cobertura.miniatura
        ? retangulosDe(cobertura, cobertura.miniatura, parte.desenho)
        : []
      : retangulosDe(cobertura, cobertura, parte.mapa);
    if (retangulos.length > 0) features.push({ type: 'Feature', properties: { operacao: parte.operacao, rastro }, geometry: { type: 'MultiPolygon', coordinates: retangulos } });
  }
  return features.length > 0 ? { type: 'FeatureCollection', features } : SEM_AREA;
}
