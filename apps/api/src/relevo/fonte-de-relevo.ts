import { fromUrl, type GeoTIFFImage } from 'geotiff';

export const FONTE_DE_RELEVO = Symbol('FONTE_DE_RELEVO');

/** Um retângulo de pontos de altitude: `norte`/`oeste` é o centro do primeiro ponto, as linhas descem para o sul. */
export type PedidoDeAltitudes = { oeste: number; norte: number; passo: number; colunas: number; linhas: number };

/** De onde vêm as altitudes. Lança erro se não conseguir ler: nunca devolve um pedaço faltando como se fosse zero. */
export interface FonteDeRelevo {
  ler(pedido: PedidoDeAltitudes): Promise<Float32Array>;
}

const PRAZO_MS = 25_000;
const doisDigitos = (n: number, casas: number) => String(Math.abs(n)).padStart(casas, '0');

/** O arquivo do Copernicus que cobre o quadrado de 1 grau cujo canto SUDOESTE é (`lat`, `lng`). */
export function arquivoDoCopernicus(lat: number, lng: number): string {
  const nome = `Copernicus_DSM_COG_10_${lat < 0 ? 'S' : 'N'}${doisDigitos(lat, 2)}_00_${lng < 0 ? 'W' : 'E'}${doisDigitos(lng, 3)}_00_DEM`;
  return `https://copernicus-dem-30m.s3.amazonaws.com/${nome}/${nome}.tif`;
}

/**
 * Copernicus DEM GLO-30, aberto e sem chave (bucket público da AWS). Os arquivos têm 1 grau de lado e a leitura é por
 * pedaços: só vem o bloco que cobre a fazenda. A fazenda pode estar em cima da divisa de dois ou quatro arquivos.
 */
export class CopernicusRelevo implements FonteDeRelevo {
  async ler({ oeste, norte, passo, colunas, linhas }: PedidoDeAltitudes): Promise<Float32Array> {
    const saida = new Float32Array(colunas * linhas);
    const leste = oeste + (colunas - 1) * passo;
    const sul = norte - (linhas - 1) * passo;
    const quadrados: [number, number][] = [];
    for (let lat = Math.floor(sul); lat <= Math.floor(norte); lat++) for (let lng = Math.floor(oeste); lng <= Math.floor(leste); lng++) quadrados.push([lat, lng]);
    await Promise.all(
      quadrados.map(async ([lat, lng]) => {
        const imagem = await this.abrir(lat, lng);
        // Quadrado que não existe é só água (mar): altitude zero.
        if (!imagem) return;
        const [ox, oy] = imagem.getOrigin() as [number, number];
        const [rx, ry] = imagem.getResolution() as [number, number];
        const largura = imagem.getWidth();
        const altura = imagem.getHeight();
        const coluna = (c: number) => Math.max(0, Math.min(largura - 1, Math.floor((oeste + c * passo - ox) / rx)));
        const linha = (l: number) => Math.max(0, Math.min(altura - 1, Math.floor((norte - l * passo - oy) / ry)));
        // Os pontos do pedido que caem neste quadrado.
        const cs = [...Array(colunas).keys()].filter((c) => Math.floor(oeste + c * passo) === lng);
        const ls = [...Array(linhas).keys()].filter((l) => Math.floor(norte - l * passo) === lat);
        if (cs.length === 0 || ls.length === 0) return;
        const x0 = coluna(cs[0]!);
        const y0 = linha(ls[0]!);
        const x1 = coluna(cs.at(-1)!) + 1;
        const y1 = linha(ls.at(-1)!) + 1;
        const [banda] = (await imagem.readRasters({ window: [x0, y0, x1, y1], samples: [0], signal: AbortSignal.timeout(PRAZO_MS) })) as unknown as [ArrayLike<number>];
        for (const l of ls) for (const c of cs) saida[l * colunas + c] = banda[(linha(l) - y0) * (x1 - x0) + coluna(c) - x0]!;
      }),
    );
    if (saida.some((v) => !Number.isFinite(v) || v < -500 || v > 9000)) throw new Error('altitude impossível no arquivo do relevo');
    return saida;
  }

  private async abrir(lat: number, lng: number): Promise<GeoTIFFImage | null> {
    const endereco = arquivoDoCopernicus(lat, lng);
    const existe = await fetch(endereco, { method: 'HEAD', signal: AbortSignal.timeout(PRAZO_MS) });
    if (existe.status === 404) return null;
    if (!existe.ok) throw new Error(`o arquivo do relevo respondeu HTTP ${existe.status}`);
    const arquivo = await fromUrl(endereco, {}, AbortSignal.timeout(PRAZO_MS));
    return arquivo.getImage();
  }
}
