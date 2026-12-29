export const FOTO_DE_FUNDO = Symbol('FOTO_DE_FUNDO');

/** Um quadro da foto e onde ele fica, em graus. */
export type QuadroDaFoto = { foto: Buffer; oeste: number; leste: number; norte: number; sul: number };

/** A foto de satélite que fica embaixo do mapa: a mesma do painel. Lança se faltar um pedaço. */
export interface FotoDeFundo {
  ler(caixa: { oeste: number; sul: number; leste: number; norte: number }, pixelsPorGrau: number): Promise<QuadroDaFoto[]>;
}

export const CREDITO_DA_FOTO = 'Foto de fundo: Esri, Maxar, Earthstar Geographics';
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
/** Acima disto a Esri não tem foto no campo. */
const ZOOM_MAXIMO = 17;
const JUNTOS = 12;
const TENTATIVAS = 3;

export class FotoDaEsri implements FotoDeFundo {
  constructor(private readonly endereco = ESRI) {}

  async ler({ oeste, sul, leste, norte }: { oeste: number; sul: number; leste: number; norte: number }, pixelsPorGrau: number): Promise<QuadroDaFoto[]> {
    const z = Math.max(0, Math.min(ZOOM_MAXIMO, Math.round(Math.log2((pixelsPorGrau * 360) / 256))));
    const n = 2 ** z;
    const coluna = (lng: number) => Math.floor(((lng + 180) / 360) * n);
    const linha = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
    const lngDe = (x: number) => (x / n) * 360 - 180;
    const latDe = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    const fila: [number, number][] = [];
    for (let y = linha(norte); y <= linha(sul); y++) for (let x = coluna(oeste); x <= coluna(leste); x++) fila.push([x, y]);
    const quadros: QuadroDaFoto[] = [];
    const trabalhar = async () => {
      for (let proximo = fila.shift(); proximo; proximo = fila.shift()) {
        const [x, y] = proximo;
        quadros.push({ foto: await this.quadro(z, x, y), oeste: lngDe(x), leste: lngDe(x + 1), norte: latDe(y), sul: latDe(y + 1) });
      }
    };
    await Promise.all(Array.from({ length: JUNTOS }, trabalhar));
    return quadros;
  }

  private async quadro(z: number, x: number, y: number): Promise<Buffer> {
    const endereco = this.endereco.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
    for (let vez = 1; ; vez++) {
      try {
        const resposta = await fetch(endereco, { signal: AbortSignal.timeout(15_000) });
        if (!resposta.ok) throw new Error(`a foto de fundo respondeu HTTP ${resposta.status}`);
        return Buffer.from(await resposta.arrayBuffer());
      } catch (erro) {
        if (vez === TENTATIVAS) throw erro;
      }
    }
  }
}
