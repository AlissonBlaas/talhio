import { FOTO } from "./MapaBase";

type Quadro = { foto: ImageBitmap; oeste: number; leste: number; norte: number; sul: number };
const JUNTOS = 12;
const TENTATIVAS = 3;

async function lerQuadro(z: number, x: number, y: number): Promise<ImageBitmap> {
  const endereco = FOTO.tiles![0]!.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
  for (let vez = 1; ; vez++) {
    try {
      const resposta = await fetch(endereco, { signal: AbortSignal.timeout(15_000) });
      if (!resposta.ok) throw new Error(`foto de satélite: ${resposta.status}`);
      return await createImageBitmap(await resposta.blob());
    } catch (erro) {
      if (vez === TENTATIVAS) throw erro;
    }
  }
}

/**
 * A mesma foto de satélite do mapa, em quadros soltos, para montar uma imagem fora dele. `pixelsPorGrau` (de longitude)
 * escolhe o zoom que dá essa nitidez. Entrega um quadro por vez, para não ficarem todos na memória do celular; quadro
 * que não vem é erro: imagem com buraco não serve para mandar a ninguém.
 */
export async function lerFotoDeSatelite([oeste, sul, leste, norte]: [number, number, number, number], pixelsPorGrau: number, desenhar: (quadro: Quadro) => void) {
  const z = Math.max(0, Math.min(FOTO.maxzoom!, Math.round(Math.log2((pixelsPorGrau * 360) / 256))));
  const colunaDe = (lng: number) => ((lng + 180) / 360) * 2 ** z;
  const linhaDe = (lat: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;
  const lngDe = (x: number) => (x / 2 ** z) * 360 - 180;
  const latDe = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
  const fila: [number, number][] = [];
  for (let y = Math.floor(linhaDe(norte)); y <= Math.floor(linhaDe(sul)); y++) for (let x = Math.floor(colunaDe(oeste)); x <= Math.floor(colunaDe(leste)); x++) fila.push([x, y]);
  const trabalhar = async () => {
    for (let proximo = fila.shift(); proximo; proximo = fila.shift()) {
      const [x, y] = proximo;
      const foto = await lerQuadro(z, x, y);
      desenhar({ foto, oeste: lngDe(x), leste: lngDe(x + 1), norte: latDe(y), sul: latDe(y + 1) });
      foto.close();
    }
  };
  await Promise.all(Array.from({ length: JUNTOS }, trabalhar));
}
